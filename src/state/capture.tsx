import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { FrameLoop, browserCamDeps, cameraErrorMessage, type Roi } from '../vision/camera';
import {
  CameraController, DEFAULT_CAMERA_PREFS, EyeTracker, continuityImpact, orientationOf, roiMatchesOrientation,
  type BreakReason, type CamInfo, type CamStatus, type CameraPrefs, type ContinuityImpact,
} from '../vision/cameraController';
import { crop, matchTemplateMax, sameImage, type GrayImage } from '../vision/match';
import { BlinkDetector, DEFAULT_DETECTOR, captureComplete, removeBlink, type BlinkEvent } from '../vision/blinkDetector';
import { QualityMonitor, type QualityReport } from '../vision/quality';
import { nowMs, perfToEpoch } from '../lib/time';
import { latencyFor, useStore, type EyeProfile, type Scene } from './store';
import type { DeviceLike } from '../vision/cameraController';
import { EMPTY_INFO } from '../vision/cameraController';
import { classifySource, type SourceKind } from '../vision/sources';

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
  /** the camera lost frames during this measurement: its blinks are not continuous and must not be analyzed */
  interrupted?: { reason: BreakReason; at: number; impact: ContinuityImpact } | null;
}

interface CaptureCtx {
  attachVideo: (v: HTMLVideoElement | null) => void;
  cameraOn: boolean;
  cameraError: string | null;
  camStatus: CamStatus;
  camInfo: CamInfo;
  startCamera: () => Promise<void>;
  stopCamera: () => void;
  /** fresh stream, same learned settings */
  reconnectCamera: () => Promise<void>;
  /** stop, forget learned lens/fps/lock, start again */
  resetCamera: () => Promise<void>;
  /** camera prefs back to defaults (eye boxes untouched) */
  resetCameraSettings: () => void;
  /** video inputs the browser lists (labels after the first permission grant) */
  devices: DeviceLike[];
  refreshDevices: () => Promise<void>;
  /** force one input device (null = automatic choice) */
  selectDevice: (id: string | null) => Promise<void>;
  /** kind of the source in use (or the forced one while off) */
  source: SourceKind;
  /** delay subtracted from blink times for this source, and setter (null = back to the general value) */
  latencyMs: number;
  latencyIsCustom: boolean;
  setLatency: (ms: number | null) => void;
  /** whole-picture samples for the latency test: (time on the performance clock, mean brightness 0..255) */
  subscribeContent: (fn: (time: number, mean: number) => void) => () => void;
  tapToPlay: () => Promise<void>;
  /** camera page visible (App) */
  setActive: (a: boolean) => void;
  /** last break that affected (or could have affected) measurements */
  lastBreak: { reason: BreakReason; at: number; impact: ContinuityImpact } | null;
  /** video was rotated after the eye box was drawn */
  roiMismatch: boolean;
  /** latest gray eye box + match, for the zoom view */
  zoom: () => { gray: GrayImage | null; x: number; y: number; tw: number; th: number; score: number };
  notice: string | null;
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

const IDLE: CaptureState = { running: false, mode: 'camera', goal: 40, purpose: '', blinks: [], startedAt: 0, droppedFrames: 0, frames: 0, motions: 0, scene: 'room', interrupted: null };

/** turn the camera off after this long on pages without the camera (no measurement): battery and heat */
export const IDLE_OFF_MS = 120_000;

const BREAK_TEXT: Record<BreakReason, string> = {
  stall: '영상이 멈춤',
  background: '앱이 백그라운드로 감',
  rotate: '화면 방향이 바뀜',
  ended: '카메라 연결이 끊김',
  reconnect: '카메라를 다시 연결함',
  stop: '카메라를 끔',
  still: '영상이 정지 화면이 됨',
};
export const breakText = (r: BreakReason) => BREAK_TEXT[r];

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
  const camRef = useRef<CameraController | null>(null);
  const loopRef = useRef<FrameLoop | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [camStatus, setCamStatus] = useState<CamStatus>('off');
  const [camInfo, setCamInfo] = useState<CamInfo>({ ...EMPTY_INFO });
  const [devices, setDevices] = useState<DeviceLike[]>([]);
  const contentSubs = useRef(new Set<(time: number, mean: number) => void>());
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lastBreak, setLastBreak] = useState<CaptureCtx['lastBreak']>(null);
  const [roiMismatch, setRoiMismatch] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const activeRef = useRef(true);
  const idleSince = useRef<number | null>(null);
  const trackerRef = useRef(new EyeTracker());
  const lastTrackSave = useRef(0);
  const zoomRef = useRef<{ gray: GrayImage | null; x: number; y: number; tw: number; th: number; score: number }>({ gray: null, x: 0, y: 0, tw: 0, th: 0, score: 0 });
  const dimsRef = useRef({ w: 0, h: 0 });
  const cameraOn = camStatus === 'live' || camStatus === 'stalled';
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
  const setSettingsRef = useRef(setSettings);
  setSettingsRef.current = setSettings;
  const lastUi = useRef(0);
  const histRef = useRef<number[]>([]);

  useEffect(() => {
    const t = eye.template;
    tplRef.current = t ? { w: t.w, h: t.h, data: Float32Array.from(t.data) } : null;
    qmRef.current.reset();
  }, [eye.template]);

  useEffect(() => {
    if (loopRef.current) loopRef.current.roi = eye.roi;
    trackerRef.current.reset();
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
    const prof = settingsRef.current.eyes[sceneRef.current];
    // a box drawn in landscape points elsewhere after a rotation: do not measure with it
    if (!roiMatchesOrientation(prof.orient, dimsRef.current.w, dimsRef.current.h)) return;
    const tpl = tplRef.current;
    zoomRef.current = { ...zoomRef.current, gray: f.gray };
    if (!tpl || f.gray.w < tpl.w || f.gray.h < tpl.h) return;
    if (sameImage(prevGray.current, f.gray)) {
      camRef.current?.noteRepeat(); // duplicate frame (Project_Xs skips these too)
      return;
    }
    prevGray.current = f.gray;
    const m = matchTemplateMax(f.gray, tpl);
    const score = m.score;
    const threshold = prof.threshold;
    zoomRef.current = { gray: f.gray, x: m.x, y: m.y, tw: tpl.w, th: tpl.h, score };
    // follow a slowly drifting eye (median of open-eye frames; blinks never move the box)
    const shift = trackerRef.current.push(m, f.gray.w, f.gray.h, tpl.w, tpl.h, threshold);
    if (shift && prof.roi && performance.now() - lastTrackSave.current > 2000) {
      lastTrackSave.current = performance.now();
      const r = prof.roi;
      const nr = { ...r, x: Math.min(1 - r.w, Math.max(0, r.x + shift.fx * r.w)), y: Math.min(1 - r.h, Math.max(0, r.y + shift.fy * r.h)) };
      if (loopRef.current) loopRef.current.roi = nr;
      const cur = settingsRef.current.eyes;
      setSettingsRef.current({ eyes: { ...cur, [sceneRef.current]: { ...cur[sceneRef.current], roi: nr } } });
      qmRef.current.reset();
      logRef.current('camera', `눈 영역 자동 추적: (${(shift.fx * 100).toFixed(0)}%, ${(shift.fy * 100).toFixed(0)}%) 이동`);
    }
    const q = qmRef.current.push(f.gray, m, f.time, threshold, camRef.current?.stats.fps ?? 0);
    histRef.current.push(score);
    if (histRef.current.length > 240) histRef.current.shift();
    const now = performance.now();
    if (now - lastUi.current > 100) {
      lastUi.current = now;
      setLiveScore(score);
      setScoreHistory(histRef.current.slice());
      setFps(camRef.current?.stats.fps ?? 0);
      setQuality(q);
      setPaused(!!detRef.current?.pausedForMotion && capRef.current.running);
    }
    const c = capRef.current;
    const det = detRef.current;
    if (!c.running || c.mode !== 'camera' || !det) return;
    det.cfg.threshold = threshold;
    const t = perfToEpoch(f.time) - latencyFor(settingsRef.current, camRef.current?.info.source);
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

  const prefsIO = useRef({
    load: (): CameraPrefs => ({ ...DEFAULT_CAMERA_PREFS, ...settingsRef.current.camera }),
    // also update the ref right away: the controller often saves and loads again in the same tick (auto lens /
    // device choice then restart), before React re-renders — it used to read the old value there
    save: (p: CameraPrefs) => {
      settingsRef.current = { ...settingsRef.current, camera: p };
      setSettingsRef.current({ camera: p });
    },
  });

  /** Measurement layer: a break during a running camera measurement makes the record non-continuous. */
  /** for the JSON log: what the browser reported when the picture stopped (paused / off screen / frozen) */
  const stallDetail = (reason: BreakReason) => {
    const s = camRef.current?.info.stall;
    if (reason !== 'stall' || !s) return '';
    const v = videoRef.current;
    const tr = (v?.srcObject as MediaStream | null)?.getVideoTracks?.()[0];
    return ` · ${s === 'paused' ? '영상 일시정지' : s === 'hidden' ? '영상이 화면 밖' : '재생 중인데 프레임 없음'} (paused=${v?.paused}, track=${tr?.readyState ?? '-'}${tr?.muted ? ' muted' : ''}, page=${document.visibilityState})`;
  };
  const onBreak = useCallback((reason: BreakReason) => {
    const c = capRef.current;
    const running = c.running && c.mode === 'camera';
    const impact = continuityImpact(running, c.purpose);
    const info = { reason, at: Date.now(), impact };
    setLastBreak(info);
    if (running) {
      detRef.current = null;
      updateCapture({ ...c, running: false, interrupted: info });
      logRef.current('camera', `측정 중단: ${BREAK_TEXT[reason]}${stallDetail(reason)} — 기록이 이어지지 않아 ${impact === 'remeasure-seed' ? '시드 측정을 처음부터 다시' : '다시 찾기 측정을 다시'} 해야 합니다`);
    } else {
      logRef.current('camera', `카메라 끊김(${BREAK_TEXT[reason]}${stallDetail(reason)}) — 측정 중이 아니어서 저장된 값에는 영향 없음`);
    }
  }, []);

  const ensureController = useCallback((): CameraController | null => {
    if (camRef.current) return camRef.current;
    const v = videoRef.current;
    if (!v) return null;
    const ctl = new CameraController(browserCamDeps(v, prefsIO.current), cameraErrorMessage);
    const loop = new FrameLoop(v);
    loop.roi = settingsRef.current.eyes[sceneRef.current].roi;
    loop.onFrame = onFrame;
    loop.onTick = (t, distinct, w, h) => {
      if (!distinct) {
        ctl.noteRepeat();
        return;
      }
      if (w !== dimsRef.current.w || h !== dimsRef.current.h) {
        dimsRef.current = { w, h };
        setRoiMismatch(!roiMatchesOrientation(settingsRef.current.eyes[sceneRef.current].orient, w, h));
      }
      ctl.noteFrame(t, w, h);
    };
    loop.onContent = (t, changed, mean) => {
      ctl.noteContent(t, changed);
      contentSubs.current.forEach((fn) => fn(t, mean));
    };
    ctl.onBreak = onBreak;
    ctl.onChange = () => {
      setCamStatus(ctl.status);
      setCameraError(ctl.error);
      setCamInfo({ ...ctl.refreshInfo() });
      if (ctl.status === 'live') loop.start();
      else if (ctl.status !== 'stalled') loop.stop();
      if (ctl.status === 'failed' && ctl.error) {
        logRef.current('error', ctl.error);
        void ctl.listDevices().then(setDevices); // a forced device that vanished shows as "(연결 안 됨)" in the menu
      }
      if (ctl.status === 'live') {
        logRef.current('camera', `카메라 실행 ${ctl.info.width}×${ctl.info.height} (요청 ${ctl.info.requestedFps ?? '-'}fps, 장치 ${ctl.info.reportedFps ?? '-'}fps) ${ctl.info.label}${ctl.info.forced ? ' [직접 지정]' : ''}`);
        void ctl.listDevices().then(setDevices);
      }
    };
    camRef.current = ctl;
    loopRef.current = loop;
    return ctl;
  }, [onFrame, onBreak]);

  const startCamera = useCallback(async () => {
    setNotice(null);
    const ctl = ensureController();
    if (!ctl) return;
    await ctl.start();
  }, [ensureController]);

  const stopCamera = useCallback(() => {
    camRef.current?.stop();
    loopRef.current?.stop();
  }, []);

  const reconnectCamera = useCallback(async () => {
    setNotice(null);
    const ctl = ensureController();
    if (!ctl) return;
    await ctl.reconnect('reconnect');
  }, [ensureController]);

  const resetCamera = useCallback(async () => {
    setNotice(null);
    const ctl = ensureController();
    if (!ctl) return;
    loopRef.current?.stop();
    await ctl.reset();
    log('camera', '카메라 초기화 (렌즈·프레임·초점 고정 기록 삭제 후 다시 시작)');
  }, [ensureController, log]);

  const resetCameraSettings = useCallback(() => {
    prefsIO.current.save(DEFAULT_CAMERA_PREFS);
    log('camera', '카메라 설정 초기화 (눈 영역·지연 보정값은 유지, 직접 고른 입력 장치는 해제)');
    if (camRef.current && camRef.current.status !== 'off') void camRef.current.reconnect('reconnect');
  }, [log]);

  const refreshDevices = useCallback(async () => {
    const ctl = ensureController();
    const list = ctl ? await ctl.listDevices() : [];
    setDevices(list);
  }, [ensureController]);

  const selectDevice = useCallback(async (id: string | null) => {
    const ctl = ensureController();
    if (!ctl) return;
    const label = id ? devices.find((d) => d.deviceId === id)?.label ?? null : null;
    log('camera', id ? `입력 장치 직접 지정: ${label ?? id}` : '입력 장치 강제 지정 해제 (자동 선택)');
    await ctl.selectDevice(id, label);
    setCamInfo({ ...ctl.refreshInfo() });
  }, [ensureController, devices, log]);

  // Camo/Iriun/OBS appear and disappear while the page is open: keep the menu current
  useEffect(() => {
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!md?.addEventListener) return;
    const on = () => void refreshDevices();
    md.addEventListener('devicechange', on);
    void refreshDevices();
    return () => md.removeEventListener('devicechange', on);
  }, [refreshDevices]);

  const subscribeContent = useCallback((fn: (time: number, mean: number) => void) => {
    contentSubs.current.add(fn);
    return () => void contentSubs.current.delete(fn);
  }, []);

  const tapToPlay = useCallback(async () => {
    await camRef.current?.tapToPlay();
  }, []);

  const setActive = useCallback((a: boolean) => {
    activeRef.current = a;
    const running = capRef.current.running && capRef.current.mode === 'camera';
    camRef.current?.setActive(a || running);
    if (loopRef.current) {
      const was = loopRef.current.processing;
      loopRef.current.processing = a || running;
      if (!was && loopRef.current.processing) loopRef.current.resetGap();
    }
    idleSince.current = a || running ? null : Date.now();
  }, []);

  // camera page hidden, no measurement: turn the camera off after a while (iPhone heat and battery)
  useEffect(() => {
    const t = setInterval(() => {
      const ctl = camRef.current;
      if (!ctl || ctl.status === 'off' || ctl.status === 'failed') return;
      const running = capRef.current.running;
      if (activeRef.current || running) {
        idleSince.current = null;
        return;
      }
      idleSince.current ??= Date.now();
      if (Date.now() - idleSince.current > IDLE_OFF_MS) {
        ctl.stop();
        loopRef.current?.stop();
        setNotice('카메라 화면을 떠난 지 2분이 지나 배터리·발열을 줄이려고 카메라를 껐습니다. 다시 켜도 눈 영역 설정은 그대로입니다.');
        logRef.current('camera', '사용하지 않아 카메라 자동 끔');
      }
    }, 5000);
    return () => clearInterval(t);
  }, []);

  // iOS suspends the camera of a backgrounded PWA: check it when the app comes back
  useEffect(() => {
    const on = () => camRef.current?.visibility(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  // measured values (fps, drops) for the status panel
  useEffect(() => {
    const t = setInterval(() => {
      const ctl = camRef.current;
      if (ctl && ctl.status === 'live') setCamInfo({ ...ctl.refreshInfo() });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => () => {
    camRef.current?.stop();
    loopRef.current?.stop();
  }, []);

  const captureTemplate = useCallback(() => {
    const g = loopRef.current?.grabRoi();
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
    updateCapture({ running: true, mode, goal, purpose, blinks: [], startedAt: start, droppedFrames: 0, frames: 0, motions: 0, scene: sceneRef.current, interrupted: null });
    setLastBreak(null);
    if (loopRef.current) {
      loopRef.current.processing = true;
      loopRef.current.resetGap();
    }
    camRef.current?.setActive(true);
    // keep the camera picture on screen while measuring: iPhone Safari may pause a video that is scrolled away,
    // which would interrupt the measurement (small screens such as iPhone mini have to scroll to the start button)
    if (mode === 'camera') videoRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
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

  const setRoi = useCallback((r: Roi) => {
    const { w, h } = dimsRef.current;
    setRoiMismatch(false);
    patchEye({ roi: r, template: null, orient: w && h ? orientationOf(w, h) : null });
  }, [patchEye]);
  const setThreshold = useCallback((v: number) => patchEye({ threshold: v }), [patchEye]);

  // source in use; while the camera is off, the forced device tells what will be used
  const forcedLabel = settings.camera.forcedLabel ?? null;
  const source: SourceKind = camStatus !== 'off' && camInfo.label ? classifySource(camInfo.label) : forcedLabel ? classifySource(forcedLabel) : camInfo.source ?? 'other';
  const latencyIsCustom = typeof settings.videoDelayMs?.[source] === 'number';
  const latencyMs = latencyFor(settings, source);
  const setLatency = useCallback((ms: number | null) => {
    const cur = { ...settingsRef.current.videoDelayMs };
    if (ms === null) delete cur[source];
    else cur[source] = Math.round(Math.max(-500, Math.min(2000, ms)));
    setSettingsRef.current({ videoDelayMs: cur });
  }, [source]);

  return (
    <Ctx.Provider
      value={{
        attachVideo, cameraOn, cameraError, camStatus, camInfo, startCamera, stopCamera, reconnectCamera, resetCamera,
        resetCameraSettings, tapToPlay, setActive, lastBreak, roiMismatch, notice, fps,
        devices, refreshDevices, selectDevice, source, latencyMs, latencyIsCustom, setLatency, subscribeContent,
        zoom: () => zoomRef.current,
        trackInfo: camInfo.width ? `${camInfo.width}×${camInfo.height} · 요청 ${camInfo.requestedFps ?? '-'}fps · 장치 ${camInfo.reportedFps ? camInfo.reportedFps.toFixed(0) : '-'}fps · 실제 ${camInfo.measuredFps.toFixed(0)}fps` : '', liveScore, scoreHistory, captureTemplate, setRoi,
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
