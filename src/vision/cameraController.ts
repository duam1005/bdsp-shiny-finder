/**
 * Camera lifecycle for iPhone Safari / home-screen PWA, written as an explicit state machine so the failure modes
 * reported on iPhone can be handled one by one (and unit-tested with fake media devices):
 *
 *  - black screen on start            → attach() waits for a real first frame; no frame → next constraint rung
 *  - permission granted but no video  → play() rejected (autoplay) → 'needTap' state: one tap on "영상 시작" plays
 *  - double-tapping "카메라 켜기"     → start() is single-flight (same promise while starting)
 *  - restart colliding with old stream→ every start first releases the previous stream; a superseded start stops
 *                                        whatever stream it obtained (generation counter)
 *  - frozen / repeating frames         → watchdog: no new frame for STALL_MS → 'stalled' → automatic reconnect
 *  - focus / resolution change freezes → applyConstraints is guarded: no frame afterwards → undo by reconnecting
 *                                        without that feature, and remember it (prefs.lockBroken / fpsCap)
 *  - back from background              → tracks checked on visibilitychange; ended/muted → reconnect
 *  - rotation                          → video size orientation change reported as a continuity break
 *  - heat / memory                     → one canvas, no per-frame allocations here, streams always stopped
 *
 * Every interruption that loses frames is reported through onBreak so the measurement layer can decide whether the
 * collected blinks are still continuous (they are not: see continuityImpact).
 *
 * Safari feature support is checked before use (getCapabilities / applyConstraints / focusMode / exposureMode);
 * unsupported features are skipped, never forced.
 *
 * PC mode (Windows Chrome/Edge + Camo / Iriun / OBS virtual camera): the user can force one input device. A forced
 * device is never silently replaced by another camera (that would measure the laptop webcam instead of the TV): if
 * it is missing the start fails with 'ForcedMissing'. A picture that stops changing while frames keep coming (a
 * virtual camera that lost the phone) is reported as a 'still' break.
 */

import { StillDetector, classifySource, findForcedDevice, pickPreferredCamera, type SourceKind } from './sources';

// ------------------------------------------------------------------------------------------- types

export type CamStatus = 'off' | 'starting' | 'needTap' | 'live' | 'stalled' | 'reconnecting' | 'failed';
export type BreakReason = 'stall' | 'background' | 'rotate' | 'ended' | 'reconnect' | 'stop' | 'still';

export interface CameraPrefs {
  /** 'auto' = try 60 fps, fall back to 30 when unstable */
  fps: 'auto' | 60 | 30;
  /** lock focus/exposure when the camera supports it */
  lock: boolean;
  /** main (wide) rear camera, found after the first permission grant */
  deviceId: string | null;
  /** locking froze the video on this device: do not try again */
  lockBroken: boolean;
  /** 60 fps was unstable on this device: start at 30 */
  fpsCap: 30 | null;
  /** input device chosen by the user (PC: Camo / Iriun / OBS). null = automatic */
  forcedId?: string | null;
  /** its label, to find it again when the browser hands out a new device id */
  forcedLabel?: string | null;
}

export const DEFAULT_CAMERA_PREFS: CameraPrefs = { fps: 'auto', lock: true, deviceId: null, lockBroken: false, fpsCap: null, forcedId: null, forcedLabel: null };

export interface TrackLike {
  stop(): void;
  readonly readyState: string;
  readonly muted?: boolean;
  readonly label?: string;
  getSettings(): { width?: number; height?: number; frameRate?: number; deviceId?: string };
  getCapabilities?(): Record<string, unknown>;
  applyConstraints?(c: MediaTrackConstraints): Promise<void>;
  addEventListener?(type: string, fn: () => void): void;
  removeEventListener?(type: string, fn: () => void): void;
}

export interface StreamLike {
  getVideoTracks(): TrackLike[];
  getTracks(): TrackLike[];
}

export interface DeviceLike {
  deviceId: string;
  label: string;
  kind: string;
}

export interface CamDeps {
  getUserMedia(c: MediaStreamConstraints): Promise<StreamLike>;
  enumerateDevices(): Promise<DeviceLike[]>;
  /** put the stream into the <video>, play it, and resolve once a real frame is shown */
  attach(stream: StreamLike): Promise<void>;
  /** play again from a user tap (autoplay blocked) */
  replay(): Promise<void>;
  detach(): void;
  loadPrefs(): CameraPrefs;
  savePrefs(p: CameraPrefs): void;
  /** is the <video> paused, and is it on screen? (iOS pauses a video it considers hidden) */
  probe?(): { paused: boolean; visible: boolean };
  /** resume a paused <video> without opening a new stream */
  nudge?(): Promise<void>;
  /** browser frame counters, where available: <video> playback quality and MediaStreamTrack.stats (Chromium) */
  frameCounters?(): FrameCounters;
}

export interface FrameCounters {
  /** frames the <video> dropped (getVideoPlaybackQuality) */
  videoDropped?: number;
  videoTotal?: number;
  /** frames the camera track discarded before delivery (MediaStreamTrack.stats) */
  trackDiscarded?: number;
  trackTotal?: number;
}

export interface CamInfo {
  width: number;
  height: number;
  requestedFps: number | null;
  measuredFps: number;
  label: string;
  lock: 'locked' | 'unsupported' | 'off' | 'failed' | 'pending';
  drops: number;
  repeats: number;
  reconnects: number;
  /** why the picture stopped, while 'stalled' */
  stall: StallKind | null;
  /** device in use and what kind of source it is */
  deviceId?: string;
  source?: SourceKind;
  /** the user forced this device */
  forced?: boolean;
  /** frame rate the driver reports (track settings) — the measured one is measuredFps */
  reportedFps?: number | null;
  /** frames arrive but the picture has not changed for STILL_MS */
  still?: boolean;
  /** pixel-identical consecutive frames (whole picture) since the stream started, and their share of all frames */
  dupes?: number;
  dupeRate?: number;
  /** frames dropped / discarded by the browser since the stream started (null: browser does not report it) */
  browserDrops?: number | null;
}
/** paused: the browser paused the <video> (not the camera) · hidden: the video is off screen · frozen: playing but no frames */
export type StallKind = 'paused' | 'hidden' | 'frozen';
export const STALL_HINT: Record<StallKind, string> = {
  paused: '브라우저가 영상을 일시정지했습니다. 카메라는 그대로이고 자동으로 다시 재생을 시도합니다.',
  hidden: '카메라 화면이 화면 밖에 있어 Safari가 영상을 멈췄을 수 있습니다. 카메라 화면이 보이도록 위로 올려 주세요 (카메라는 다시 켜지 않습니다).',
  frozen: '영상이 멈췄습니다. 잠시 뒤 자동으로 다시 연결합니다.',
};

export const EMPTY_INFO: CamInfo = {
  width: 0, height: 0, requestedFps: null, measuredFps: 0, label: '', lock: 'pending', drops: 0, repeats: 0, reconnects: 0, stall: null,
  deviceId: '', source: 'other', forced: false, reportedFps: null, still: false, dupes: 0, dupeRate: 0, browserDrops: null,
};

/** no new video frame for this long while live → frozen */
export const STALL_MS = 2500;
/** after applyConstraints, frames must resume within this time */
const GUARD_MS = 2500;
const FPS_CHECK_MS = 3000;
const LOCK_AFTER_MS = 1500;
const MAX_AUTO_RECONNECT = 3;
const BACKOFF_MS = [500, 1500, 3000];

// ------------------------------------------------------------------------------------------- pure helpers

/** Constraint ladder: 1080p60 (rear, main lens) → 1080p30 → 720p30 → rear any → any camera. `ideal` only, never `exact` size. */
export function constraintLadder(p: CameraPrefs): MediaStreamConstraints[] {
  const forced = p.forcedId ?? null;
  const id = forced ?? p.deviceId;
  const lens: MediaTrackConstraints = id ? { deviceId: { exact: id } } : { facingMode: { ideal: 'environment' } };
  const fpsList: number[] = p.fps === 30 || p.fpsCap === 30 ? [30] : p.fps === 60 ? [60] : [60, 30];
  const out: MediaStreamConstraints[] = [];
  for (const f of fpsList) out.push({ audio: false, video: { ...lens, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: f } } });
  out.push({ audio: false, video: { ...lens, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } });
  // a forced device is never swapped for another camera; its own native mode is the last try
  // (some virtual camera drivers refuse any size/fps request they were not configured for)
  if (forced) {
    out.push({ audio: false, video: { deviceId: { exact: forced } } });
    return out;
  }
  if (p.deviceId) out.push({ audio: false, video: { facingMode: { ideal: 'environment' } } });
  else out.push({ audio: false, video: { facingMode: { ideal: 'environment' } } });
  out.push({ audio: false, video: true });
  return out;
}

export function requestedFpsOf(c: MediaStreamConstraints): number | null {
  const v = c.video;
  if (typeof v !== 'object' || !v || !v.frameRate) return null;
  const f = v.frameRate as { ideal?: number };
  return typeof f === 'object' ? f.ideal ?? null : (f as number);
}

/**
 * The single wide ("main") rear lens. iPhone Pro models also expose virtual multi-lens cameras (Dual/Triple) that
 * switch lenses by themselves (e.g. macro at close range), which makes the eye jump and the focus pump — avoid them.
 * Labels: English "Back Camera", Korean "후면 카메라".
 */
export function pickMainCamera(devices: DeviceLike[]): string | null {
  const vids = devices.filter((d) => d.kind === 'videoinput' && d.label);
  const exact = vids.find((d) => /^(back camera|후면 카메라)$/i.test(d.label.trim()));
  if (exact) return exact.deviceId;
  const back = vids.find((d) => /back|rear|후면/i.test(d.label) && !/ultra|울트라|tele|망원|dual|듀얼|triple|트리플|front|전면/i.test(d.label));
  return back ? back.deviceId : null;
}

/** Focus/exposure lock constraints the track says it supports; nothing for unsupported features. */
export function pickLockConstraints(caps: Record<string, unknown> | undefined): MediaTrackConstraintSet[] {
  if (!caps) return [];
  const out: MediaTrackConstraintSet[] = [];
  const modes = (k: string) => (Array.isArray(caps[k]) ? (caps[k] as string[]) : []);
  const focus = ['manual', 'single-shot'].find((m) => modes('focusMode').includes(m));
  if (focus) out.push({ focusMode: focus } as MediaTrackConstraintSet);
  const exposure = ['manual', 'single-shot'].find((m) => modes('exposureMode').includes(m));
  if (exposure) out.push({ exposureMode: exposure } as MediaTrackConstraintSet);
  return out;
}

/** 60 fps requested but not delivered steadily → use 30. */
export function shouldDropTo30(requested: number | null, measuredFps: number, dropRate: number): boolean {
  return requested !== null && requested >= 50 && (measuredFps < 45 || dropRate > 0.1);
}

export type Orientation = 'landscape' | 'portrait';
export const orientationOf = (w: number, h: number): Orientation => (w >= h ? 'landscape' : 'portrait');

/** An eye box is drawn in normalized video coordinates; after a rotation they point at another part of the picture. */
export function roiMatchesOrientation(roiOrient: Orientation | null | undefined, w: number, h: number): boolean {
  if (!roiOrient || !w || !h) return true;
  return orientationOf(w, h) === roiOrient;
}

/** Sliding-window frame statistics (distinct frames only). */
export class FrameStats {
  private times: number[] = [];
  drops = 0;
  repeats = 0;
  constructor(private windowMs = 3000) {}
  reset() {
    this.times = [];
    this.drops = 0;
    this.repeats = 0;
  }
  push(t: number) {
    const last = this.times[this.times.length - 1];
    if (last !== undefined && this.times.length >= 10) {
      const gaps = this.times.slice(1).map((x, i) => x - this.times[i]).sort((a, b) => a - b);
      const med = gaps[gaps.length >> 1];
      if (med > 0 && t - last > med * 1.75) this.drops += Math.max(1, Math.round((t - last) / med) - 1);
    }
    this.times.push(t);
    while (this.times.length > 2 && t - this.times[0] > this.windowMs) this.times.shift();
  }
  repeat() {
    this.repeats++;
  }
  get fps(): number {
    const n = this.times.length;
    if (n < 2) return 0;
    const span = this.times[n - 1] - this.times[0];
    return span > 0 ? ((n - 1) * 1000) / span : 0;
  }
  dropRate(total: number): number {
    return total > 0 ? this.drops / (total + this.drops) : 0;
  }
}

/**
 * Follows a slowly drifting eye (phone sliding, TV picture shifting): the template is matched inside the box with a
 * margin, so the best-match position tells how far the eye moved from the box centre. Only open-eye frames count;
 * the median over a window is used so blinks and noise never move the box. Returns the box shift as a fraction of
 * the box size, or null.
 */
export class EyeTracker {
  private dx: number[] = [];
  private dy: number[] = [];
  constructor(private window = 30, private minPx = 1.5, private maxStep = 0.15) {}
  reset() {
    this.dx = [];
    this.dy = [];
  }
  push(m: { x: number; y: number; score: number }, grayW: number, grayH: number, tplW: number, tplH: number, threshold: number): { fx: number; fy: number } | null {
    if (m.score < Math.max(threshold, 0.5)) return null;
    this.dx.push(m.x + tplW / 2 - grayW / 2);
    this.dy.push(m.y + tplH / 2 - grayH / 2);
    if (this.dx.length < this.window) return null;
    const med = (a: number[]) => a.slice().sort((p, q) => p - q)[a.length >> 1];
    const mx = med(this.dx);
    const my = med(this.dy);
    this.reset();
    if (Math.abs(mx) < this.minPx && Math.abs(my) < this.minPx) return null;
    const clamp = (v: number) => Math.max(-this.maxStep, Math.min(this.maxStep, v));
    return { fx: Math.abs(mx) >= this.minPx ? clamp(mx / grayW) : 0, fy: Math.abs(my) >= this.minPx ? clamp(my / grayH) : 0 };
  }
}

export interface CamDiagnosis {
  grade: 'good' | 'ok' | 'bad';
  notes: string[];
}

/** Plain-language camera quality summary for the status panel. */
export function diagnoseCamera(info: CamInfo, status: CamStatus): CamDiagnosis {
  const notes: string[] = [];
  let bad = false;
  let ok = false;
  if (status !== 'live') return { grade: 'bad', notes: ['카메라가 실행 중이 아닙니다.'] };
  if (info.measuredFps && info.measuredFps < 20) {
    bad = true;
    notes.push(`초당 ${info.measuredFps.toFixed(0)}프레임 — 너무 적습니다. 저전력 모드를 끄고 휴대폰을 식혀 주세요.`);
  } else if (info.measuredFps && info.measuredFps < 28) {
    ok = true;
    notes.push(`초당 ${info.measuredFps.toFixed(0)}프레임 — 측정은 되지만 두 번 깜빡임 판정이 불안정할 수 있습니다.`);
  }
  const total = info.measuredFps * 3;
  const dr = total > 0 ? info.drops / (total + info.drops) : 0;
  if (dr > 0.1) {
    bad = true;
    notes.push('프레임이 자주 빠집니다. 다른 앱을 닫고 화면 밝기를 낮춰 보세요.');
  } else if (info.drops > 0 && dr > 0.03) {
    ok = true;
    notes.push('가끔 프레임이 빠집니다.');
  }
  if (info.width && Math.min(info.width, info.height) < 700) {
    ok = true;
    notes.push(`해상도가 낮습니다 (${info.width}×${info.height}). 눈 영역을 조금 크게 잡으세요.`);
  }
  if (info.still) {
    bad = true;
    notes.push('영상이 정지 화면입니다 (프레임은 오지만 그림이 바뀌지 않음). 아이폰 앱·가상 카메라 연결을 확인하세요.');
  }
  if (info.dupeRate && info.dupeRate > 0.2 && !info.still) {
    // only a note: a perfectly static scene through a compressed virtual camera can repeat frames too
    notes.push(`완전히 같은 프레임이 ${(info.dupeRate * 100).toFixed(0)}% — 가상 카메라가 같은 그림을 반복해 보내는 중일 수 있습니다 (새 영상 기준 약 ${(info.measuredFps * (1 - info.dupeRate)).toFixed(0)}fps).`);
  }
  if (info.browserDrops) {
    if (info.browserDrops > 30) ok = true;
    notes.push(`브라우저가 버린 프레임 ${info.browserDrops}개 (PC 부하·탭 전환 때문일 수 있음).`);
  }
  if (info.reportedFps && info.measuredFps && info.measuredFps < info.reportedFps * 0.7) {
    ok = true;
    notes.push(`장치가 알린 ${info.reportedFps.toFixed(0)}fps보다 실제로 적게(${info.measuredFps.toFixed(0)}fps) 들어옵니다. ${info.source && info.source !== 'iphone' && info.source !== 'builtin' && info.source !== 'other' ? '아이폰 앱의 fps 설정과 USB/Wi-Fi 연결을 확인하세요.' : ''}`.trim());
  }
  if (info.lock === 'failed') notes.push('초점 고정을 적용하면 영상이 멈춰서 고정 없이 사용합니다.');
  if (info.reconnects > 0) notes.push(`카메라를 ${info.reconnects}번 다시 연결했습니다.`);
  if (!notes.length) notes.push('카메라 상태 좋음.');
  return { grade: bad ? 'bad' : ok ? 'ok' : 'good', notes };
}

/** What a break means for the data collected so far. */
export type ContinuityImpact = 'none' | 'remeasure-seed' | 'remeasure-reident';

export function continuityImpact(captureRunning: boolean, purpose: string): ContinuityImpact {
  if (!captureRunning) return 'none';
  return purpose === 'seed' ? 'remeasure-seed' : purpose.startsWith('reident') ? 'remeasure-reident' : 'none';
}

export const STATUS_TEXT: Record<CamStatus, string> = {
  off: '카메라 꺼짐',
  starting: '카메라 준비 중…',
  needTap: '영상 시작을 눌러 주세요',
  live: '카메라 실행 중',
  stalled: '영상이 멈췄습니다',
  reconnecting: '카메라 다시 연결 중…',
  failed: '카메라 연결 실패',
};

// ------------------------------------------------------------------------------------------- controller

export class CameraController {
  status: CamStatus = 'off';
  error: string | null = null;
  info: CamInfo = { ...EMPTY_INFO };
  stats = new FrameStats();
  onChange: (() => void) | null = null;
  onBreak: ((r: BreakReason) => void) | null = null;
  /** camera page visible or a measurement running: only then is a frozen stream reconnected automatically */
  active = true;

  private stream: StreamLike | null = null;
  private gen = 0;
  private starting: Promise<void> | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private lastFrame = 0;
  private guardUntil = 0;
  private autoTries = 0;
  private orient: Orientation | null = null;
  private trackLost = () => this.lost('ended');
  private checkedMain = false;
  /** a stall was already reported to the measurement layer (once per stall) */
  private stallReported = false;
  /** a soft resume (play()) was tried for this stall before reconnecting */
  private nudged = false;
  private still = new StillDetector();
  /** browser frame counters when the stream went live (drops are counted from there) */
  private counterBase: { dropped: number; discarded: number } | null = null;

  constructor(private deps: CamDeps, private errorText: (e: unknown) => string = (e) => String(e)) {}

  /** User pressed "카메라 켜기" (or reconnect). Single-flight. */
  start(): Promise<void> {
    if (this.starting) return this.starting;
    if (this.status === 'live') return Promise.resolve();
    const g = ++this.gen;
    this.set('starting');
    const p = this.run(g).finally(() => {
      if (this.starting === p) this.starting = null;
    });
    this.starting = p;
    return p;
  }

  /** "카메라 끄기" */
  stop(): void {
    this.gen++;
    this.starting = null;
    this.release();
    this.autoTries = 0;
    this.set('off');
  }

  /** "카메라 다시 연결": fresh stream with the learned settings. */
  reconnect(reason: BreakReason = 'reconnect'): Promise<void> {
    if (this.status === 'live' || this.status === 'stalled' || this.status === 'needTap') this.onBreak?.(reason);
    this.gen++;
    this.starting = null;
    this.release();
    this.info.reconnects++;
    this.set('reconnecting'); // not 'live' any more, so start() really opens a new stream
    return this.start();
  }

  /** "카메라 초기화": forget everything learned about this camera and start over. */
  reset(): Promise<void> {
    // the device the user chose stays chosen ("강제 지정 해제" is a separate button)
    const p = this.deps.loadPrefs();
    this.deps.savePrefs({ ...DEFAULT_CAMERA_PREFS, fps: p.fps, lock: p.lock, forcedId: p.forcedId ?? null, forcedLabel: p.forcedLabel ?? null });
    this.checkedMain = false;
    this.stop();
    this.info = { ...EMPTY_INFO };
    return this.start();
  }

  /**
   * Use this input device from now on (menu choice), or go back to automatic choice with null.
   * Reopens the camera when it is on; returns without starting it otherwise.
   */
  selectDevice(id: string | null, label: string | null = null): Promise<void> {
    const prefs = this.deps.loadPrefs();
    // a manual choice also replaces the automatically learned lens and its fps/lock history (another device)
    this.deps.savePrefs({ ...prefs, forcedId: id, forcedLabel: id ? label : null, deviceId: null, fpsCap: null, lockBroken: false });
    this.checkedMain = !!id;
    if (this.status === 'off' || this.status === 'failed') {
      if (this.status === 'failed') return this.start();
      return Promise.resolve();
    }
    return this.reconnect('reconnect');
  }

  /** list of video inputs (labels appear only after camera permission was granted once) */
  async listDevices(): Promise<{ deviceId: string; label: string; kind: string }[]> {
    try {
      return (await this.deps.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    } catch {
      return [];
    }
  }

  /** autoplay was blocked: play from this tap */
  async tapToPlay(): Promise<void> {
    if (this.status !== 'needTap') return;
    const g = this.gen;
    try {
      await this.deps.replay();
      if (g === this.gen) this.goLive(null);
    } catch (e) {
      if (g === this.gen) this.fail(e);
    }
  }

  /** a distinct (new) video frame was delivered */
  noteFrame(t: number, w = 0, h = 0): void {
    // lastFrame is wall-clock (the watchdog compares with Date.now()); t is the video's own timebase for the stats
    this.lastFrame = Date.now();
    this.stats.push(t);
    if (w && h) {
      const o = orientationOf(w, h);
      if (this.orient && o !== this.orient) this.onBreak?.('rotate');
      this.orient = o;
      if (w !== this.info.width || h !== this.info.height) {
        this.info.width = w;
        this.info.height = h;
        this.emit();
      }
    }
    if (this.status === 'stalled') {
      this.info.stall = null;
      this.stallReported = false;
      this.nudged = false;
      this.set('live');
    }
  }

  /** the same picture as last time (repeated frame) */
  noteRepeat(): void {
    this.stats.repeat();
  }

  /** whole-picture comparison with the previous frame: `changed` = number of sample pixels that differ */
  noteContent(t: number, changed: number): void {
    if (this.status !== 'live') return;
    const r = this.still.push(t, changed);
    if (r === 'start') {
      this.info.still = true;
      this.onBreak?.('still'); // nothing can be seen in a still picture: a running measurement is not continuous
      this.emit();
    } else if (r === 'end') {
      this.info.still = false;
      this.emit();
    }
  }

  setActive(a: boolean): void {
    const was = this.active;
    this.active = a;
    if (!a || was || (this.status !== 'live' && this.status !== 'stalled')) return;
    // back on a camera page: iOS may have paused the off-screen video. Resume it instead of opening a new stream;
    // the watchdog reconnects only if frames still do not come.
    const tr = this.stream?.getVideoTracks()[0];
    if (!tr || tr.readyState === 'ended') {
      void this.reconnect('ended');
      return;
    }
    this.lastFrame = Date.now();
    this.nudged = false;
    void this.deps.nudge?.().catch(() => {});
  }

  /** page hidden / shown (iOS suspends the camera of a backgrounded PWA) */
  visibility(hidden: boolean): void {
    if (hidden) {
      if (this.status === 'live' || this.status === 'stalled') this.onBreak?.('background');
      return;
    }
    if (this.status !== 'live' && this.status !== 'stalled') return;
    const tracks = this.stream?.getVideoTracks() ?? [];
    const dead = !tracks.length || tracks.some((t) => t.readyState === 'ended');
    if (dead) void this.reconnect('background');
    else this.lastFrame = Date.now(); // grace period; the watchdog catches a stream that never resumes
  }

  /** for tests and the UI: current measured values */
  refreshInfo(): CamInfo {
    this.info.measuredFps = this.stats.fps;
    this.info.drops = this.stats.drops;
    this.info.repeats = this.stats.repeats;
    this.info.dupes = this.still.dupes;
    this.info.dupeRate = this.still.frames ? this.still.dupes / this.still.frames : 0;
    this.info.still = this.still.still;
    const c = this.status === 'live' || this.status === 'stalled' ? this.deps.frameCounters?.() : undefined;
    if (c && (c.videoDropped !== undefined || c.trackDiscarded !== undefined)) {
      const now = { dropped: c.videoDropped ?? 0, discarded: c.trackDiscarded ?? 0 };
      this.counterBase ??= now;
      this.info.browserDrops = Math.max(0, now.dropped - this.counterBase.dropped) + Math.max(0, now.discarded - this.counterBase.discarded);
    } else {
      this.info.browserDrops = null;
    }
    return this.info;
  }

  // ----------------------------------------------------------------------------------------- internals

  private async run(g: number): Promise<void> {
    this.release();
    let prefs = this.deps.loadPrefs();
    let lastErr: unknown = null;
    if (prefs.forcedId) {
      // the forced device may have a new id (site data cleared, driver reinstalled): find it again by its label
      let found: string | null = prefs.forcedId;
      try {
        found = findForcedDevice(await this.deps.enumerateDevices(), prefs.forcedId, prefs.forcedLabel ?? null);
      } catch {
        /* no device list: trust the stored id */
      }
      if (g !== this.gen) return;
      if (!found) {
        this.fail(Object.assign(new Error(prefs.forcedLabel ?? ''), { name: 'ForcedMissing' }));
        return;
      }
      if (found !== prefs.forcedId) {
        prefs = { ...prefs, forcedId: found };
        this.deps.savePrefs(prefs);
      }
    }
    for (const c of constraintLadder(prefs)) {
      if (g !== this.gen) return;
      let s: StreamLike;
      try {
        s = await this.deps.getUserMedia(c);
      } catch (e) {
        lastErr = e;
        const n = (e as { name?: string })?.name;
        if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'NotSupportedError') break;
        if (n === 'OverconstrainedError' && prefs.deviceId && !prefs.forcedId) this.deps.savePrefs({ ...prefs, deviceId: null });
        continue;
      }
      if (g !== this.gen) {
        stopAll(s);
        return;
      }
      this.stream = s;
      try {
        await this.deps.attach(s);
      } catch (e) {
        if (g !== this.gen) return;
        if ((e as { name?: string })?.name === 'NotAllowedError') {
          this.info.requestedFps = requestedFpsOf(c);
          this.set('needTap');
          return;
        }
        lastErr = e;
        stopAll(s);
        this.stream = null;
        this.deps.detach();
        continue;
      }
      if (g !== this.gen) {
        stopAll(s);
        return;
      }
      // prefer the single wide lens over virtual multi-lens cameras (iPhone), or a phone virtual camera over the
      // laptop webcam (PC) — once per device, and never when the user chose the device
      if (!prefs.forcedId && !prefs.deviceId && !this.checkedMain) {
        this.checkedMain = true;
        try {
          const main = pickPreferredCamera(await this.deps.enumerateDevices());
          const cur = s.getVideoTracks()[0]?.getSettings().deviceId;
          if (main && cur && main !== cur && g === this.gen) {
            this.deps.savePrefs({ ...this.deps.loadPrefs(), deviceId: main });
            stopAll(s);
            this.stream = null;
            this.deps.detach();
            return this.run(g);
          }
          if (main) this.deps.savePrefs({ ...this.deps.loadPrefs(), deviceId: main });
        } catch {
          /* enumerateDevices unsupported: keep this camera */
        }
      }
      this.goLive(c);
      return;
    }
    if (g === this.gen) {
      // a forced device that exists but cannot be opened: say which one, not a generic camera error
      const n = (lastErr as { name?: string })?.name;
      if (prefs.forcedId && (n === 'OverconstrainedError' || n === 'NotFoundError')) {
        lastErr = Object.assign(new Error(prefs.forcedLabel ?? ''), { name: 'ForcedMissing' });
      }
      this.fail(lastErr);
    }
  }

  private goLive(c: MediaStreamConstraints | null): void {
    const tr = this.stream?.getVideoTracks()[0];
    const st = tr?.getSettings() ?? {};
    if (c) this.info.requestedFps = requestedFpsOf(c);
    this.info.width = st.width ?? this.info.width;
    this.info.height = st.height ?? this.info.height;
    this.info.label = tr?.label ?? '';
    this.info.deviceId = st.deviceId ?? '';
    this.info.source = classifySource(this.info.label);
    this.info.forced = !!this.deps.loadPrefs().forcedId;
    this.info.reportedFps = typeof st.frameRate === 'number' ? st.frameRate : null;
    this.info.still = false;
    this.still.reset();
    this.counterBase = null;
    // orientation comes from the decoded frames only: iOS can report 1920×1080 in the settings while the frames are
    // portrait, which would look like a rotation on the first frame
    this.orient = null;
    this.info.stall = null;
    this.stallReported = false;
    this.nudged = false;
    this.stats.reset();
    this.error = null;
    tr?.addEventListener?.('ended', this.trackLost);
    this.lastFrame = Date.now();
    this.set('live');
    this.startWatchdog();
    const g = this.gen;
    const prefs = this.deps.loadPrefs();
    // 60 → 30 when unstable
    this.later(FPS_CHECK_MS, () => {
      if (g !== this.gen || this.status !== 'live') return;
      const fps = this.stats.fps;
      // no frames at all (hidden/paused video, off a camera page) says nothing about the camera's frame rate;
      // judging it here used to restart the camera for no reason
      if (!this.active || fps < 5 || Date.now() - this.lastFrame > 1000) {
        this.emit();
        return;
      }
      const rate = this.stats.dropRate(fps * 3);
      this.refreshInfo();
      if (shouldDropTo30(this.info.requestedFps, fps, rate)) {
        this.deps.savePrefs({ ...this.deps.loadPrefs(), fpsCap: 30 });
        this.guarded(tr, { frameRate: { ideal: 30 } }, () => void this.reconnect('reconnect'));
        this.info.requestedFps = 30;
      }
      this.emit();
    });
    // focus/exposure lock, only what the camera reports as supported
    if (!prefs.lock) this.info.lock = 'off';
    else if (prefs.lockBroken) this.info.lock = 'failed';
    else {
      const tryLock = (left: number): void => this.later(LOCK_AFTER_MS, () => {
        if (g !== this.gen || this.status !== 'live') return;
        // only judge the lock while frames are flowing; otherwise a hidden/paused video looks like a lock freeze
        if (!this.active || Date.now() - this.lastFrame > 1000) {
          if (left > 0) tryLock(left - 1);
          return;
        }
        const sets = tr?.getCapabilities && tr.applyConstraints ? pickLockConstraints(tr.getCapabilities()) : [];
        if (!sets.length) {
          this.info.lock = 'unsupported';
          this.emit();
          return;
        }
        this.guarded(tr, { advanced: sets }, () => {
          this.deps.savePrefs({ ...this.deps.loadPrefs(), lockBroken: true });
          this.info.lock = 'failed';
          void this.reconnect('reconnect');
        }, () => {
          this.info.lock = 'locked';
          this.emit();
        });
      });
      tryLock(20);
    }
  }

  /** applyConstraints, then make sure frames keep coming; otherwise run `onFreeze`. */
  private guarded(tr: TrackLike | undefined, c: MediaTrackConstraints, onFreeze: () => void, onOk?: () => void): void {
    if (!tr?.applyConstraints) return;
    const g = this.gen;
    const before = this.lastFrame;
    tr.applyConstraints(c).then(
      () => {
        if (g !== this.gen) return;
        this.guardUntil = Date.now() + GUARD_MS;
        this.later(GUARD_MS, () => {
          if (g !== this.gen) return;
          // the video was hidden meanwhile (not the camera's fault): no verdict
          const pr = this.deps.probe?.();
          if (!this.active || (pr && (pr.paused || !pr.visible))) return;
          // frames must still be arriving at the end of the guard window, not just right after applying
          if (this.lastFrame > before && Date.now() - this.lastFrame < 1000) onOk?.();
          else onFreeze();
        });
      },
      () => {
        if (g !== this.gen) return;
        if (onOk) {
          this.info.lock = 'unsupported';
          this.emit();
        }
      },
    );
  }

  private startWatchdog(): void {
    this.stopWatchdog();
    this.watchdog = setInterval(() => {
      if (this.status !== 'live' && this.status !== 'stalled') return;
      // off a camera page iOS may pause the hidden video: that is not a camera failure, and nothing is measured there
      if (!this.active) return;
      const now = Date.now();
      if (now < this.guardUntil) return; // the guard handles freezes right after applyConstraints
      if (now - this.lastFrame > STALL_MS) {
        const tr = this.stream?.getVideoTracks()[0];
        if (!tr || tr.readyState === 'ended') {
          this.lost('ended');
          return;
        }
        const pr = this.deps.probe?.();
        const soft = !!pr && (pr.paused || !pr.visible);
        this.info.stall = soft ? (pr!.visible ? 'paused' : 'hidden') : 'frozen';
        if (!this.stallReported) {
          this.stallReported = true;
          this.onBreak?.('stall'); // frames were lost: a running measurement is not continuous any more
        }
        if (soft) {
          // the browser paused/hid the video; the camera itself is fine → resume, never reopen the camera for this
          this.lastFrame = now; // check again after another STALL_MS
          if (this.status !== 'stalled') this.set('stalled');
          else this.emit();
          if (pr.visible) {
            void this.deps.nudge?.().catch((e) => {
              if ((e as { name?: string })?.name === 'NotAllowedError' && this.status === 'stalled') this.set('needTap');
            });
          }
          return;
        }
        if (!this.nudged && this.deps.nudge) {
          // playing and visible but no frames: try a soft resume once before a new stream
          this.nudged = true;
          this.info.stall = 'frozen';
          this.lastFrame = now - STALL_MS + 1500;
          this.set('stalled');
          void this.deps.nudge().catch(() => {});
          return;
        }
        this.info.stall = 'frozen';
        this.set('stalled');
        this.autoReconnect();
      } else if (this.autoTries && now - this.lastFrame < 500) {
        // healthy again for a while: allow future automatic reconnects
        this.autoTries = 0;
      }
    }, 500);
  }

  private autoReconnect(): void {
    if (this.autoTries >= MAX_AUTO_RECONNECT) {
      this.fail(Object.assign(new Error('자동 재연결을 3번 시도했지만 영상이 다시 나오지 않습니다.'), { name: 'Stalled' }));
      return;
    }
    const wait = BACKOFF_MS[this.autoTries] ?? 3000;
    this.autoTries++;
    this.set('reconnecting');
    const g = ++this.gen;
    this.release();
    this.later(wait, () => {
      if (g !== this.gen) return;
      this.info.reconnects++;
      this.starting = null;
      const p = this.run(g).finally(() => {
        if (this.starting === p) this.starting = null;
      });
      this.starting = p;
    });
  }

  private lost(r: BreakReason): void {
    if (this.status !== 'live' && this.status !== 'stalled') return;
    this.onBreak?.(r);
    if (this.active) this.autoReconnect();
    else this.set('stalled');
  }

  private stopWatchdog(): void {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
  }

  private later(ms: number, fn: () => void): void {
    this.timers.push(setTimeout(fn, ms));
  }

  private release(): void {
    this.stopWatchdog();
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
    this.guardUntil = 0;
    const tr = this.stream?.getVideoTracks()[0];
    tr?.removeEventListener?.('ended', this.trackLost);
    if (this.stream) stopAll(this.stream);
    this.stream = null;
    this.deps.detach();
  }

  private fail(e: unknown): void {
    this.release();
    this.error = this.errorText(e);
    this.set('failed');
  }

  private set(s: CamStatus): void {
    this.status = s;
    this.emit();
  }

  private emit(): void {
    this.onChange?.();
  }
}

function stopAll(s: StreamLike) {
  s.getTracks().forEach((t) => {
    try {
      t.stop();
    } catch {
      /* already stopped */
    }
  });
}
