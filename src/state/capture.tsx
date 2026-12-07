import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CameraSession, cameraErrorMessage, type Roi } from '../vision/camera';
import { crop, matchTemplateMax, sameImage, type GrayImage } from '../vision/match';
import { BlinkDetector, DEFAULT_DETECTOR, captureComplete, removeBlink, type BlinkEvent } from '../vision/blinkDetector';
import { QualityMonitor, type QualityReport } from '../vision/quality';
import { nowMs, perfToEpoch } from '../lib/time';
import { useStore, type EyeProfile, type Scene } from './store';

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
  /** idle motions / lost-eye stretches removed from this measurement */
  motions: number;
  scene: Scene;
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
  /** which saved eye box is in use: player in the room, or rival at the lake */
  scene: Scene;
  setScene: (s: Scene) => void;
  eye: EyeProfile;
  setThreshold: (v: number) => void;
  quality: QualityReport | null;
  /** detection paused because the eye is hidden (idle motion) */
  paused: boolean;
  capture: CaptureState;
  startCapture: (goal: number, mode: CaptureMode, purpose: string) => void;
  stopCapture: () => void;
  tap: () => void;
  removeAt: (i: number) => void;
  toggleType: (i: number) => void;
  resetCapture: () => void;
}

const Ctx = createContext<CaptureCtx | null>(null);

const IDLE: CaptureState = { running: false, mode: 'camera', goal: 40, purpose: '', blinks: [], startedAt: 0, droppedFrames: 0, frames: 0, motions: 0, scene: 'room' };

export function makeTemplate(g: GrayImage): GrayImage {
  const mx = Math.max(1, Math.round(g.w * 0.12));
  const my = Math.max(1, Math.round(g.h * 0.12));
  return crop(g, mx, my, g.w - 2 * mx, g.h - 2 * my);
}

export function CaptureProvider({ children }: { children: ReactNode }) {
  const { settings, setSettings, log } = useStore();
  const [scene, setSceneState] = useState<Scene>('room');
  const sceneRef = useRef<Scene>('room');
  const eye = settings.eyes[scene];
  const [quality, setQuality] = useState<QualityReport | null>(null);
  const [paused, setPaused] = useState(false);
  const qmRef = useRef(new QualityMonitor());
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
  const logRef = useRef(log);
  logRef.current = log;
  const lastUi = useRef(0);
  const histRef = useRef<number[]>([]);

  useEffect(() => {
    const t = eye.template;
    tplRef.current = t ? { w: t.w, h: t.h, data: Float32Array.from(t.data) } : null;
    qmRef.current.reset();
  }, [eye.template]);

  useEffect(() => {
    if (camRef.current) camRef.current.roi = eye.roi;
  }, [eye.roi]);

  const setScene = useCallback((s: Scene) => {
    if (capRef.current.running) return; // never switch the eye box in the middle of a measurement
    sceneRef.current = s;
    setSceneState(s);
  }, []);

  const patchEye = useCallback(
    (patch: Partial<EyeProfile>) => {
      const sc = sceneRef.current;
      const cur = settingsRef.current.eyes;
      setSettings({ eyes: { ...cur, [sc]: { ...cur[sc], ...patch } } });
    },
    [setSettings],
  );

  const updateCapture = (c: CaptureState) => {
    capRef.current = c;
    setCapture(c);
  };

  const onFrame = useCallback((f: { gray: GrayImage; time: number; gap: number }) => {
    const tpl = tplRef.current;
    if (!tpl || f.gray.w < tpl.w || f.gray.h < tpl.h) return;
    if (sameImage(prevGray.current, f.gray)) return; // duplicate frame (Project_Xs skips these too)
    prevGray.current = f.gray;
    const m = matchTemplateMax(f.gray, tpl);
    const score = m.score;
    const threshold = settingsRef.current.eyes[sceneRef.current].threshold;
    const q = qmRef.current.push(f.gray, m, f.time, threshold, camRef.current?.fps ?? 0);
    histRef.current.push(score);
    if (histRef.current.length > 240) histRef.current.shift();
    const now = performance.now();
    if (now - lastUi.current > 100) {
      lastUi.current = now;
      setLiveScore(score);
      setScoreHistory(histRef.current.slice());
      setFps(camRef.current?.fps ?? 0);
      setQuality(q);
      setPaused(!!detRef.current?.pausedForMotion && capRef.current.running);
    }
    const c = capRef.current;
    const det = detRef.current;
    if (!c.running || c.mode !== 'camera' || !det) return;
    det.cfg.threshold = threshold;
    const t = perfToEpoch(f.time) - settingsRef.current.cameraLatencyMs;
    const ev = det.push(score, t);
    const dropped = c.droppedFrames + (f.gap > 50 ? Math.round(f.gap / 16.7) - 1 : 0);
    if (ev?.kind === 'motion') logRef.current('motion', `대기 모션/눈 가림 감지 — 깜빡임 ${ev.removed}개 제외`);
    if (ev || dropped !== c.droppedFrames || c.frames % 30 === 0) {
      const blinks = det.blinks.map((b) => ({ ...b }));
      updateCapture({ ...c, blinks, droppedFrames: dropped, frames: c.frames + 1, motions: det.motions });
    } else {
      capRef.current = { ...c, frames: c.frames + 1 };
    }
    // stop once the goal is reached and the last blink is fully classified (≥ 0.7 s later);
    // after an idle motion the measurement is extended (see captureComplete)
    const cc = capRef.current;
    if (captureComplete(cc.blinks, cc.goal, cc.motions) && t - cc.blinks[cc.blinks.length - 1].time > 750) {
      updateCapture({ ...cc, running: false });
    }
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!videoRef.current) return;
    const cam = new CameraSession(videoRef.current);
    cam.roi = settingsRef.current.eyes[sceneRef.current].roi;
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
    patchEye({ template: { w: t.w, h: t.h, data: Array.from(t.data, (v) => Math.round(v)) } });
    log('camera', `${sceneRef.current === 'room' ? '주인공' : '용식'} 눈 기준 이미지 저장 ${t.w}×${t.h}`);
    return true;
  }, [patchEye, log]);

  const startCapture = useCallback((goal: number, mode: CaptureMode, purpose: string) => {
    const start = nowMs();
    detRef.current = new BlinkDetector({ ...DEFAULT_DETECTOR, threshold: settingsRef.current.eyes[sceneRef.current].threshold }, start);
    prevGray.current = null;
    qmRef.current.reset();
    updateCapture({ running: true, mode, goal, purpose, blinks: [], startedAt: start, droppedFrames: 0, frames: 0, motions: 0, scene: sceneRef.current });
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

  const setRoi = useCallback((r: Roi) => patchEye({ roi: r, template: null }), [patchEye]);
  const setThreshold = useCallback((v: number) => patchEye({ threshold: v }), [patchEye]);

  return (
    <Ctx.Provider
      value={{
        attachVideo, cameraOn, cameraError, startCamera, stopCamera, fps,
        trackInfo: camRef.current?.trackInfo() ?? '', liveScore, scoreHistory, captureTemplate, setRoi,
        scene, setScene, eye, setThreshold, quality, paused,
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
