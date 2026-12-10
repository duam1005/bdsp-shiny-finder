/**
 * Browser side of the camera: the <video> binding used by CameraController, and the per-frame loop.
 *  - getUserMedia needs HTTPS (or localhost); <video> must be muted + playsinline before srcObject is set
 *  - requestVideoFrameCallback (Safari ≥ 15.4) gives one callback per decoded frame with timestamps; it does not fire
 *    for a frozen video, which is what the watchdog relies on. Fallback: requestAnimationFrame + currentTime
 *  - only the ROI is copied into one small reused canvas (≤ MAX_SIDE px) to keep per-frame cost and heat low
 */
import { toGray, type GrayImage } from './match';
import type { CamDeps, CameraPrefs, FrameCounters, StreamLike } from './cameraController';
import { frameDiff } from './sources';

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

/** PC (Windows/macOS/Linux desktop browser) rather than iPhone Safari: error texts differ */
export function isDesktopBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (/iphone|ipad|ipod|android|mobile/i.test(navigator.userAgent)) return false;
  if (navigator.maxTouchPoints > 1 && /macintosh/i.test(navigator.userAgent)) return false; // iPadOS
  const ud = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (ud && typeof ud.mobile === 'boolean') return !ud.mobile;
  return true;
}

export function cameraErrorMessage(e: unknown): string {
  const name = (e as { name?: string })?.name ?? '';
  if (typeof window !== 'undefined' && !window.isSecureContext) return 'HTTPS 주소에서만 카메라를 쓸 수 있습니다. Vercel 배포 주소(https://…)로 접속하세요.';
  if (name === 'ForcedMissing') {
    const label = String((e as Error)?.message || '선택한 카메라');
    return `선택한 입력 장치 ‘${label}’를 찾지 못했거나 열 수 없습니다. 가상 카메라 프로그램(Camo Studio·Iriun·OBS 가상 카메라)이 켜져 있는지 확인하고 ‘목록 새로고침’ 뒤 다시 고르세요. 다른 카메라를 쓰려면 ‘강제 지정 해제’를 누르세요. (다른 카메라로 몰래 바꾸지 않습니다)`;
  }
  if (isDesktopBrowser()) {
    if (name === 'NotAllowedError') return '카메라 권한이 차단되었습니다. 주소창 왼쪽의 사이트 정보(자물쇠) › 카메라 › ‘허용’으로 바꾸고 ‘카메라 다시 연결’을 누르세요. Windows라면 설정 › 개인 정보 및 보안 › 카메라에서 ‘앱이 카메라에 액세스하도록 허용’도 켜져 있어야 합니다.';
    if (name === 'NotReadableError' || name === 'AbortError') return '카메라를 열 수 없습니다. 다른 프로그램(Zoom·Teams·다른 브라우저 탭·OBS 미리보기 등)이 같은 카메라를 쓰고 있거나, 가상 카메라 프로그램(Camo Studio·Iriun·OBS)이 아직 영상을 보내지 않습니다. 정리한 뒤 ‘카메라 다시 연결’을 누르세요.';
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return '사용할 수 있는 카메라를 찾지 못했습니다. Camo Studio·Iriun·OBS를 실행하고 ‘목록 새로고침’을 누르세요.';
    if (name === 'NotSupportedError') return '이 브라우저에서는 카메라를 지원하지 않습니다. Windows의 Chrome 또는 Edge 최신 버전을 사용하세요.';
    if (name === 'BlackScreen') return '카메라는 열렸지만 영상이 나오지 않습니다. 아이폰 앱이 켜져 있고 PC와 연결되어 있는지(OBS는 ‘가상 카메라 시작’) 확인한 뒤 ‘카메라 다시 연결’을 누르세요.';
  }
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
    frameCounters: (): FrameCounters => {
      const out: FrameCounters = {};
      const q = typeof v.getVideoPlaybackQuality === 'function' ? v.getVideoPlaybackQuality() : null;
      if (q) {
        out.videoDropped = q.droppedVideoFrames;
        out.videoTotal = q.totalVideoFrames;
      }
      // Chromium: MediaStreamTrack.stats (frames the camera pipeline discarded before they reached the page)
      const tr = (v.srcObject as MediaStream | null)?.getVideoTracks?.()[0] as (MediaStreamTrack & { stats?: { discardedFrames?: number; totalFrames?: number } }) | undefined;
      const st = tr?.stats;
      if (st && typeof st.discardedFrames === 'number') {
        out.trackDiscarded = st.discardedFrames;
        out.trackTotal = st.totalFrames;
      }
      return out;
    },
  };
}

/**
 * Per-frame loop. Calls `onTick` for every new decoded frame (distinct = a new picture, not a repeat of the last one)
 * and `onFrame` with the gray ROI when processing is enabled.
 */
/** whole-picture samples for the still-picture check and the latency test (nearest neighbour keeps sensor noise) */
const THUMB_W = 48;
const THUMB_H = 27;

export class FrameLoop {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private thumb: HTMLCanvasElement;
  private tctx: CanvasRenderingContext2D;
  private prevThumb: Uint8ClampedArray | null = null;
  private thumbBuf = new Uint8ClampedArray(THUMB_W * THUMB_H);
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
  /** whole picture vs the previous frame: changed sample pixels and mean brightness (0..255) */
  onContent: ((time: number, changed: number, mean: number) => void) | null = null;

  constructor(private video: HTMLVideoElement) {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
    this.thumb = document.createElement('canvas');
    this.thumb.width = THUMB_W;
    this.thumb.height = THUMB_H;
    this.tctx = this.thumb.getContext('2d', { willReadFrequently: true })!;
    this.tctx.imageSmoothingEnabled = false;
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
    this.prevThumb = null;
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

  /** sample the whole picture and compare it with the previous frame */
  private content(time: number): void {
    const v = this.video;
    if (!v.videoWidth) return;
    this.tctx.drawImage(v, 0, 0, v.videoWidth, v.videoHeight, 0, 0, THUMB_W, THUMB_H);
    const d = this.tctx.getImageData(0, 0, THUMB_W, THUMB_H).data;
    const cur = this.thumbBuf;
    for (let i = 0, j = 0; j < cur.length; i += 4, j++) cur[j] = (d[i] + 2 * d[i + 1] + d[i + 2]) >> 2;
    const r = frameDiff(this.prevThumb, cur);
    if (!this.prevThumb) this.prevThumb = new Uint8ClampedArray(cur.length);
    this.prevThumb.set(cur);
    this.onContent?.(time, r.changed, r.mean);
  }

  private process(time: number, distinct: boolean): void {
    this.onTick?.(time, distinct, this.video.videoWidth, this.video.videoHeight);
    if (distinct && this.processing && this.onContent) {
      try {
        this.content(time);
      } catch {
        /* a video that is not ready yet */
      }
    }
    if (!distinct || !this.processing || !this.onFrame) return;
    const gray = this.grabRoi();
    if (!gray) return;
    const gap = this.lastTime === null ? 0 : time - this.lastTime;
    this.lastTime = time;
    this.onFrame({ gray, time, gap });
  }
}
