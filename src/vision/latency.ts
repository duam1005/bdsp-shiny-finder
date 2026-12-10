/**
 * Video delay test ("화면 깜빡임 측정"): the page flashes black/white while the phone films the PC monitor; the delay
 * from drawing a flash to seeing it in the camera picture is TV-less loopback latency of the whole chain
 * (monitor → phone camera → Camo/Iriun/OBS → browser). It stands in for the TV → PC delay, which cannot be measured
 * without extra hardware; a TV in game mode and a PC monitor differ by a few tens of ms, so it is a starting value
 * that the result step (5단계) corrects.
 */

export interface Flip {
  /** performance.now() of the animation frame that drew the new colour */
  time: number;
  /** the screen became white (true) or black (false) */
  white: boolean;
}

export interface Sample {
  /** frame time on the performance clock (same as FrameLoop) */
  time: number;
  /** mean brightness of the picture 0..255 */
  mean: number;
}

export interface LatencyResult {
  ok: boolean;
  /** median delay, ms */
  delayMs: number;
  /** interquartile range of the individual delays, ms (how much it varies) */
  spreadMs: number;
  /** flips that were seen */
  seen: number;
  flips: number;
  /** picture brightness difference between black and white screens */
  contrast: number;
  reason?: string;
}

const pct = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)))];

/** the camera has to see at least this brightness step between the black and the white screen */
export const MIN_CONTRAST = 12;
/** a flip not seen within this time is not counted */
const MAX_DELAY_MS = 1500;

export function analyzeLatency(flips: Flip[], samples: Sample[]): LatencyResult {
  const base = { delayMs: 0, spreadMs: 0, seen: 0, flips: flips.length, contrast: 0 };
  if (flips.length < 3 || samples.length < 10) return { ...base, ok: false, reason: '측정 데이터가 부족합니다. 카메라가 켜져 있는지 확인하고 다시 하세요.' };
  const means = samples.map((s) => s.mean).sort((a, b) => a - b);
  const lo = pct(means, 0.1);
  const hi = pct(means, 0.9);
  const contrast = hi - lo;
  if (contrast < MIN_CONTRAST) {
    return { ...base, contrast, ok: false, reason: '카메라 영상에서 화면 밝기 변화가 거의 보이지 않습니다. 아이폰 카메라가 PC 모니터를 크게 비추게 한 뒤 다시 하세요.' };
  }
  const mid = (lo + hi) / 2;
  const delays: number[] = [];
  for (let i = 0; i < flips.length; i++) {
    const f = flips[i];
    const until = i + 1 < flips.length ? flips[i + 1].time + MAX_DELAY_MS : f.time + MAX_DELAY_MS;
    const hit = samples.find((s) => s.time > f.time && s.time < Math.min(until, f.time + MAX_DELAY_MS) && (f.white ? s.mean > mid : s.mean < mid));
    if (hit) delays.push(hit.time - f.time);
  }
  // the first flip may be seen late (exposure settling); keep it unless it is the only outlier
  const sorted = delays.slice().sort((a, b) => a - b);
  if (sorted.length < Math.max(3, Math.ceil(flips.length / 2))) {
    return { ...base, contrast, seen: sorted.length, ok: false, reason: '화면 깜빡임을 절반 넘게 놓쳤습니다. 영상이 끊기거나 너무 느립니다. 연결(USB 권장)을 확인하고 다시 하세요.' };
  }
  const delayMs = Math.round(pct(sorted, 0.5));
  const spreadMs = Math.round(pct(sorted, 0.75) - pct(sorted, 0.25));
  return { ok: true, delayMs, spreadMs, seen: sorted.length, flips: flips.length, contrast };
}
