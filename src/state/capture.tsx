import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CameraSession, cameraErrorMessage, type Roi } from '../vision/camera';
import { crop, matchTemplateMax, sameImage, type GrayImage } from '../vision/match';
import { BlinkDetector, DEFAULT_DETECTOR, removeBlink, type BlinkEvent } from '../vision/blinkDetector';
import { nowMs, perfToEpoch } from '../lib/time';
import { useStore } from './store';

export type CaptureMode = 'camera' | 'manual';

export interface CaptureState {
  running: boolean;
  mode: CaptureMode;
  goal: number;
  purpose: string;
  blinks: BlinkEvent[];
  startedAt: number;
  droppedFrames: number;
  frames: number;
}

interface CaptureCtx {
  attachVideo: (v: HTMLVideoElement | null) => void;
  cameraOn: boolean;
  cameraError: string | null;
  startCamera: () => Promise<void>;
  stopCamera: () => void;
  fps: number;
  trackInfo: string;
  liveScore: number | null;
  scoreHistory: number[];
  captureTemplate: () => boolean;
  setRoi: (r: Roi) => void;
  capture: CaptureState;
  startCapture: (goal: number, mode: CaptureMode, purpose: string) => void;
  stopCapture: () => void;
  tap: () => void;
  removeAt: (i: number) => void;
  toggleType: (i: number) => void;
  resetCapture: () => void;
}

const Ctx = createContext<CaptureCtx | null>(null);

const IDLE: CaptureState = { running: false, mode: 'camera', goal: 40, purpose: '', blinks: [], startedAt: 0, droppedFrames: 0, frames: 0 };

export function makeTemplate(g: GrayImage): GrayImage {
  const mx = Math.max(1, Math.round(g.w * 0.12));
  const my = Math.max(1, Math.round(g.h * 0.12));
  return crop(g, mx, my, g.w - 2 * mx, g.h - 2 * my);
}

export function CaptureProvider({ children }: { children: ReactNode }) {
  const { settings, setSettings, log } = useStore();
  const camRef = useRef<CameraSession | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [fps, setFps] = useState(0);
  const [liveScore, setLiveScore] = useState<number | null>(null);
  const [scoreHistory, setScoreHistory] = useState<number[]>([]);
  const [capture, setCapture] = useState<CaptureState>(IDLE);
  const detRef = useRef<BlinkDetector | null>(null);
  const capRef = useRef<CaptureState>(IDLE);
  const prevGray = useRef<GrayImage | null>(null);
  const tplRef = useRef<GrayImage | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const lastUi = useRef(0);
  const histRef = useRef<number[]>([]);

  useEffect(() => {
    const t = settings.template;
    tplRef.current = t ? { w: t.w, h: t.h, data: Float32Array.from(t.data) } : null;
  }, [settings.template]);

  useEffect(() => {
    if (camRef.current) camRef.current.roi = settings.roi;
  }, [settings.roi]);

  const updateCapture = (c: CaptureState) => {
    capRef.current = c;
    setCapture(c);
  };

  const onFrame = useCallback((f: { gray: GrayImage; time: number; gap: number }) => {
    const tpl = tplRef.current;
    if (!tpl || f.gray.w < tpl.w || f.gray.h < tpl.h) return;
    if (sameImage(prevGray.current, f.gray)) return; // duplicate frame (Project_Xs skips these too)
    prevGray.current = f.gray;
    const score = matchTemplateMax(f.gray, tpl).score;
    histRef.current.push(score);
    if (histRef.current.length > 240) histRef.current.shift();
    const now = performance.now();
    if (now - lastUi.current > 100) {
      lastUi.current = now;
      setLiveScore(score);
      setScoreHistory(histRef.current.slice());
      setFps(camRef.current?.fps ?? 0);
    }
    const c = capRef.current;
    const det = detRef.current;
    if (!c.running || c.mode !== 'camera' || !det) return;
    det.cfg.threshold = settingsRef.current.threshold;
    const t = perfToEpoch(f.time) - settingsRef.current.cameraLatencyMs;
    const ev = det.push(score, t);
    const dropped = c.droppedFrames + (f.gap > 50 ? Math.round(f.gap / 16.7) - 1 : 0);
    if (ev || dropped !== c.droppedFrames || c.frames % 30 === 0) {
      const blinks = det.blinks.map((b) => ({ ...b }));
      updateCapture({ ...c, blinks, droppedFrames: dropped, frames: c.frames + 1 });
    } else {
      capRef.current = { ...c, frames: c.frames + 1 };
    }
    // stop once the goal is reached and the last blink is fully classified (≥ 0.7 s later)
    const cc = capRef.current;
    if (cc.blinks.length >= cc.goal && t - cc.blinks[cc.blinks.length - 1].time > 750) {
      updateCapture({ ...cc, running: false });
    }
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!videoRef.current) return;
    const cam = new CameraSession(videoRef.current);
    cam.roi = settingsRef.current.roi;
    cam.onFrame = onFrame;
    try {
      await cam.start();
      camRef.current = cam;
      setCameraOn(true);
      log('camera', `카메라 시작 ${cam.trackInfo()}`);
    } catch (e) {
      setCameraError(cameraErrorMessage(e));
      log('error', cameraErrorMessage(e));
    }
  }, [onFrame, log]);

  const stopCamera = useCallback(() => {
    camRef.current?.stop();
    camRef.current = null;
    setCameraOn(false);
  }, []);

  useEffect(() => () => camRef.current?.stop(), []);

  const captureTemplate = useCallback(() => {
    const g = camRef.current?.grabRoi();
    if (!g) return false;
    const t = makeTemplate(g);
    setSettings({ template: { w: t.w, h: t.h, data: Array.from(t.data, (v) => Math.round(v)) } });
    log('camera', `눈 템플릿 저장 ${t.w}×${t.h}`);
    return true;
  }, [setSettings, log]);

  const startCapture = useCallback((goal: number, mode: CaptureMode, purpose: string) => {
    const start = nowMs();
    detRef.current = new BlinkDetector({ ...DEFAULT_DETECTOR, threshold: settingsRef.current.threshold }, start);
    prevGray.current = null;
    updateCapture({ running: true, mode, goal, purpose, blinks: [], startedAt: start, droppedFrames: 0, frames: 0 });
  }, []);

  const stopCapture = useCallback(() => updateCapture({ ...capRef.current, running: false }), []);

  /** Manual fallback (Project_Xs tracking_blink_manual): a second tap within 0.7 s marks a double blink. */
  const tap = useCallback(() => {
    const c = capRef.current;
    if (!c.running || c.mode !== 'manual') return;
    const t = nowMs();
    const blinks = c.blinks.map((b) => ({ ...b }));
    const last = blinks[blinks.length - 1];
    if (last && t - last.time < 700) {
      last.type = 1;
    } else {
      const prev = last ? last.time : c.startedAt;
      const raw = (t - prev) / 1000 / 1.018;
      const interval = Math.round(raw);
      blinks.push({
        time: t, type: 0, interval, rawInterval: raw,
        intervalUncertain: !!last && Math.abs(raw - interval) >= 0.2,
        typeUncertain: false, maxFrameGap: 0,
      });
    }
    updateCapture({ ...c, blinks });
  }, []);

  const removeAt = useCallback((i: number) => {
    const c = capRef.current;
    const blinks = removeBlink(c.blinks, i);
    if (detRef.current) {
      detRef.current.blinks.splice(0, detRef.current.blinks.length, ...blinks);
    }
    updateCapture({ ...c, blinks });
  }, []);

  const toggleType = useCallback((i: number) => {
    const c = capRef.current;
    const blinks = c.blinks.map((b, j) => (j === i ? { ...b, type: (1 - b.type) as 0 | 1 } : b));
    if (detRef.current) detRef.current.blinks[i].type = blinks[i].type;
    updateCapture({ ...c, blinks });
  }, []);

  const resetCapture = useCallback(() => {
    detRef.current = null;
    updateCapture(IDLE);
  }, []);

  const attachVideo = useCallback((v: HTMLVideoElement | null) => {
    videoRef.current = v;
  }, []);

  const setRoi = useCallback((r: Roi) => setSettings({ roi: r, template: null }), [setSettings]);

  return (
    <Ctx.Provider
      value={{
        attachVideo, cameraOn, cameraError, startCamera, stopCamera, fps,
        trackInfo: camRef.current?.trackInfo() ?? '', liveScore, scoreHistory, captureTemplate, setRoi,
        capture, startCapture, stopCapture, tap, removeAt, toggleType, resetCapture,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useCapture(): CaptureCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('CaptureProvider missing');
  return c;
}
