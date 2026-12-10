/**
 * Browser side of the camera: the <video> binding used by CameraController, and the per-frame loop.
 *  - getUserMedia needs HTTPS (or localhost); <video> must be muted + playsinline before srcObject is set
 *  - requestVideoFrameCallback (Safari ≥ 15.4) gives one callback per decoded frame with timestamps; it does not fire
 *    for a frozen video, which is what the watchdog relies on. Fallback: requestAnimationFrame + currentTime
 *  - only the ROI is copied into one small reused canvas (≤ MAX_SIDE px) to keep per-frame cost and heat low
 */
import { toGray, type GrayImage } from './match';
import type { CamDeps, CameraPrefs, StreamLike } from './cameraController';

export interface Roi {
  x: number; // normalized 0..1 of the video frame
  y: number;
  w: number;
  h: number;
}

export interface FrameInfo {
  gray: GrayImage;
  /** performance.now() timebase, ms */
  time: number;
  /** ms since the previous delivered frame */
  gap: number;
}

const MAX_SIDE = 56;

export function cameraErrorMessage(e: unknown): string {
  const name = (e as { name?: string })?.name ?? '';
  if (typeof window !== 'undefined' && !window.isSecureContext) return 'HTTPS 주소에서만 카메라를 쓸 수 있습니다. Vercel 배포 주소(https://…)로 접속하세요.';
  if (name === 'NotAllowedError') return '카메라 권한이 거부되었습니다. 설정 › Safari › 카메라 › "허용"(또는 "묻기")으로 바꾼 뒤 ‘카메라 다시 연결’을 누르세요.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return '사용할 수 있는 후면 카메라를 찾지 못했습니다. ‘카메라 설정 초기화’를 눌러 보세요.';
  if (name === 'SecurityError') return '보안 설정 때문에 카메라를 쓸 수 없습니다. Safari 주소창에 https:// 주소로 직접 접속했는지 확인하세요.';
  if (name === 'NotSupportedError') return '이 브라우저(또는 현재 모드)에서는 카메라를 지원하지 않습니다. iOS 15 이상의 Safari를 사용하세요.';
  if (name === 'NotReadableError' || name === 'AbortError') return '다른 앱이 카메라를 쓰고 있거나 카메라가 응답하지 않습니다. 다른 앱(카메라·영상통화)을 닫고 ‘카메라 다시 연결’을 누르세요.';
  if (name === 'BlackScreen') return '카메라 권한은 있지만 영상이 나오지 않습니다(검은 화면). ‘카메라 다시 연결’을 누르고, 계속되면 ‘카메라 초기화’를 누르세요.';
  if (name === 'Stalled') return '영상이 멈춘 뒤 자동 재연결에 실패했습니다. ‘카메라 다시 연결’을 누르세요. 계속되면 앱을 완전히 닫았다 다시 여세요.';
  return `카메라를 시작하지 못했습니다: ${String((e as Error)?.message ?? e)}`;
}

type RVFCVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: { captureTime?: number; mediaTime?: number; presentedFrames?: number }) => void) => number;
  cancelVideoFrameCallback?: (h: number) => void;
};

function waitFor(video: HTMLVideoElement, ev: string, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      video.removeEventListener(ev, on);
      reject(Object.assign(new Error('timeout'), { name: 'BlackScreen' }));
    }, ms);
    const on = () => {
      clearTimeout(t);
      video.removeEventListener(ev, on);
      resolve();
    };
    video.addEventListener(ev, on);
  });
}

/** a cold iPhone camera can take a few seconds to deliver its first picture */
const FIRST_FRAME_MS = 6000;

/** Resolve when the video actually shows a frame (size known and a new frame presented). */
function firstFrame(video: RVFCVideo, ms: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const t = setTimeout(() => {
      if (done) return;
      done = true;
      reject(Object.assign(new Error('no frame'), { name: 'BlackScreen' }));
    }, ms);
    const ok = () => {
      if (done) return;
      done = true;
      clearTimeout(t);
      resolve();
    };
    if (video.requestVideoFrameCallback) {
      const wait = () => video.requestVideoFrameCallback!(() => (done ? undefined : video.videoWidth > 0 ? ok() : wait()));
      wait();
    } else {
      // currentTime of a camera stream may never move on old iOS: a decoded picture (readyState ≥ 2) is enough
      const poll = () => {
        if (done) return;
        if (video.videoWidth > 0 && video.readyState >= 2) ok();
        else requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    }
  });
}

/** CamDeps for a real <video>. Prefs live in the app settings (passed in). */
export function browserCamDeps(video: HTMLVideoElement, prefs: { load(): CameraPrefs; save(p: CameraPrefs): void }): CamDeps {
  const v = video as RVFCVideo;
  return {
    getUserMedia: (c) => {
      if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(Object.assign(new Error('no camera api'), { name: 'NotSupportedError' }));
      return navigator.mediaDevices.getUserMedia(c) as unknown as Promise<StreamLike>;
    },
    enumerateDevices: async () => (navigator.mediaDevices?.enumerateDevices ? (await navigator.mediaDevices.enumerateDevices()).map((d) => ({ deviceId: d.deviceId, label: d.label, kind: d.kind })) : []),
    attach: async (stream) => {
      // order matters on iOS: inline + muted before the stream is attached, or play() is refused / goes full screen
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.muted = true;
      // no autoplay attribute: iOS pauses "autoplaying" muted videos when it considers them invisible
      v.srcObject = stream as unknown as MediaStream;
      if (v.readyState < 1) await waitFor(v, 'loadedmetadata', 5000);
      await v.play(); // NotAllowedError → controller shows "영상 시작" (needs a tap)
      await firstFrame(v, FIRST_FRAME_MS);
    },
    replay: async () => {
      await v.play();
      await firstFrame(v, FIRST_FRAME_MS);
    },
    detach: () => {
      try {
        v.pause();
      } catch {
        /* ignore */
      }
      v.srcObject = null;
      v.removeAttribute('src');
      try {
        v.load(); // releases the decoder on Safari
      } catch {
        /* ignore */
      }
    },
    loadPrefs: prefs.load,
    savePrefs: prefs.save,
    probe: () => {
      const r = v.getBoundingClientRect();
      const onScreen = r.width > 8 && r.height > 8 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
      return { paused: v.paused, visible: onScreen && document.visibilityState === 'visible' };
    },
    nudge: async () => {
      if (v.srcObject && v.paused) await v.play();
    },
  };
}

/**
 * Per-frame loop. Calls `onTick` for every new decoded frame (distinct = a new picture, not a repeat of the last one)
 * and `onFrame` with the gray ROI when processing is enabled.
 */
export class FrameLoop {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private running = false;
  private handle = 0;
  private lastTime: number | null = null;
  private lastMedia = -1;
  private stuckSince = 0;
  roi: Roi | null = null;
  /** only grab/match pixels while somebody needs them (camera page visible or a measurement running) */
  processing = true;
  onTick: ((time: number, distinct: boolean, w: number, h: number) => void) | null = null;
  onFrame: ((f: FrameInfo) => void) | null = null;

  constructor(private video: HTMLVideoElement) {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  }

  /** forget the previous frame time (after processing was paused, the next gap is not a dropped frame) */
  resetGap(): void {
    this.lastTime = null;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = null;
    this.lastMedia = -1;
    this.loop();
  }

  stop(): void {
    this.running = false;
    const v = this.video as RVFCVideo;
    if (v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(this.handle);
    else cancelAnimationFrame(this.handle);
  }

  private loop = (): void => {
    if (!this.running) return;
    const v = this.video as RVFCVideo;
    if (v.requestVideoFrameCallback) {
      this.handle = v.requestVideoFrameCallback((now, meta) => {
        // captureTime is closer to the real exposure, but only trust it if it is on the
        // performance.now() timebase (within 1 s of the callback time) — browsers differ.
        // Every callback is a newly presented frame (that is when requestVideoFrameCallback fires). mediaTime is NOT
        // used to spot repeats: on iPhone Safari it does not reliably advance for a camera stream, which made every
        // frame look like a repeat and the camera "freeze" → reconnect in a loop. Repeats are found by comparing
        // pixels (sameImage) instead.
        const ct = meta.captureTime;
        this.process(ct !== undefined && Math.abs(now - ct) < 1000 ? ct : now, true);
        this.loop();
      });
    } else {
      this.handle = requestAnimationFrame((now) => {
        // old Safari without requestVideoFrameCallback: currentTime of a camera stream may never advance there,
        // so once it has been stuck for a second while playing, count every painted frame
        const media = v.currentTime;
        if (media !== this.lastMedia) {
          this.lastMedia = media;
          this.stuckSince = now;
          this.process(now, true);
        } else if (!v.paused && now - this.stuckSince > 1000) {
          this.process(now, true);
        }
        this.loop();
      });
    }
  };

  /** Grab the ROI as gray (also used to capture the eye template and for the zoom view). */
  grabRoi(): GrayImage | null {
    const v = this.video;
    const r = this.roi;
    if (!r || !v.videoWidth) return null;
    const sx = r.x * v.videoWidth;
    const sy = r.y * v.videoHeight;
    const sw = Math.max(4, r.w * v.videoWidth);
    const sh = Math.max(4, r.h * v.videoHeight);
    const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh));
    const w = Math.max(8, Math.round(sw * scale));
    const h = Math.max(8, Math.round(sh * scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.ctx.drawImage(v, sx, sy, sw, sh, 0, 0, w, h);
    return toGray(this.ctx.getImageData(0, 0, w, h).data, w, h);
  }

  private process(time: number, distinct: boolean): void {
    this.onTick?.(time, distinct, this.video.videoWidth, this.video.videoHeight);
    if (!distinct || !this.processing || !this.onFrame) return;
    const gray = this.grabRoi();
    if (!gray) return;
    const gap = this.lastTime === null ? 0 : time - this.lastTime;
    this.lastTime = time;
    this.onFrame({ gray, time, gap });
  }
}
