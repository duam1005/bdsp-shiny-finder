/**
 * Rear-camera capture for iPhone Safari.
 *  - getUserMedia needs HTTPS (or localhost) and a user gesture; <video> must be muted + playsinline
 *  - requestVideoFrameCallback (Safari ≥ 15.4) gives one callback per decoded frame with timestamps;
 *    falls back to requestAnimationFrame
 *  - only the ROI is copied into a small canvas (≤ MAX_SIDE px) to keep per-frame cost low
 */
import { toGray, type GrayImage } from './match';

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
  if (!window.isSecureContext) return 'HTTPS 주소에서만 카메라를 쓸 수 있습니다. Vercel 배포 주소(https://…)로 접속하세요.';
  if (name === 'NotAllowedError') return '카메라 권한이 거부되었습니다. 설정 › Safari › 카메라 › "허용"으로 바꾼 뒤 다시 시도하세요.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return '사용할 수 있는 후면 카메라를 찾지 못했습니다.';
  if (name === 'SecurityError') return '보안 설정 때문에 카메라를 쓸 수 없습니다. Safari 주소창에 https:// 주소로 직접 접속했는지 확인하세요.';
  if (name === 'NotSupportedError') return '이 브라우저(또는 현재 모드)에서는 카메라를 지원하지 않습니다. iOS 15 이상의 Safari를 사용하세요.';
  if (name === 'NotReadableError') return '다른 앱이 카메라를 사용 중입니다. 다른 앱을 닫고 다시 시도하세요.';
  return `카메라를 시작하지 못했습니다: ${String((e as Error)?.message ?? e)}`;
}

export class CameraSession {
  video: HTMLVideoElement;
  stream: MediaStream | null = null;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private running = false;
  private lastTime: number | null = null;
  private handle = 0;
  roi: Roi | null = null;
  onFrame: ((f: FrameInfo) => void) | null = null;
  fps = 0;
  private fpsCount = 0;
  private fpsStart = 0;

  constructor(video: HTMLVideoElement) {
    this.video = video;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  }

  async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('이 브라우저는 카메라 API를 지원하지 않습니다.');
    const tries: MediaStreamConstraints[] = [
      { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } }, audio: false },
      { video: { facingMode: { ideal: 'environment' }, frameRate: { ideal: 30 } }, audio: false },
      { video: true, audio: false },
    ];
    let lastErr: unknown;
    for (const c of tries) {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia(c);
        break;
      } catch (e) {
        lastErr = e;
        if ((e as { name?: string }).name === 'NotAllowedError') break;
      }
    }
    if (!this.stream) throw lastErr;
    this.video.srcObject = this.stream;
    this.video.muted = true;
    this.video.setAttribute('playsinline', '');
    await this.video.play();
    this.running = true;
    this.fpsStart = performance.now();
    this.loop();
  }

  stop(): void {
    this.running = false;
    const v = this.video as HTMLVideoElement & { cancelVideoFrameCallback?: (h: number) => void };
    if (v.cancelVideoFrameCallback) v.cancelVideoFrameCallback(this.handle);
    else cancelAnimationFrame(this.handle);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  /** Current settings (Safari reports actual frame rate here). */
  trackInfo(): string {
    const s = this.stream?.getVideoTracks()[0]?.getSettings();
    return s ? `${s.width}×${s.height} @ ${Math.round(s.frameRate ?? 0)}fps` : '';
  }

  private loop = (): void => {
    if (!this.running) return;
    const v = this.video as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: (now: number, meta: { captureTime?: number; expectedDisplayTime?: number }) => void) => number;
    };
    if (v.requestVideoFrameCallback) {
      this.handle = v.requestVideoFrameCallback((now, meta) => {
        // captureTime is closer to the real exposure, but only trust it if it is on the
        // performance.now() timebase (within 1 s of the callback time) — browsers differ.
        const ct = meta.captureTime;
        this.process(ct !== undefined && Math.abs(now - ct) < 1000 ? ct : now);
        this.loop();
      });
    } else {
      this.handle = requestAnimationFrame((now) => {
        this.process(now);
        this.loop();
      });
    }
  };

  /** Grab the ROI as gray (also used to capture the eye template). */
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

  private process(time: number): void {
    this.fpsCount++;
    if (time - this.fpsStart > 1000) {
      this.fps = (this.fpsCount * 1000) / (time - this.fpsStart);
      this.fpsCount = 0;
      this.fpsStart = time;
    }
    if (!this.onFrame) return;
    const gray = this.grabRoi();
    if (!gray) return;
    const gap = this.lastTime === null ? 0 : time - this.lastTime;
    this.lastTime = time;
    this.onFrame({ gray, time, gap });
  }
}
