/**
 * Blink state machine — mirrors Project_Xs rngtool.tracking_blink:
 *   eye "closed" when 0.01 < match < threshold
 *   IDLE  + closed               -> new blink (single), remember time
 *   SINGLE + closed, dt > 0.3 s  -> upgrade to double
 *   state != IDLE and dt > 0.7 s -> back to IDLE
 * Interval in ticks = round(dt / 1.017)   (Project_Xs)
 *
 * Additions for camera robustness (iPhone filming a TV):
 *  - every blink records the frame gap around it; large gaps (dropped frames) mark it uncertain
 *  - intervals with |x - round(x)| >= 0.2 are marked uncertain (Project_Xs prints '*')
 */
export interface BlinkEvent {
  /** ms, corrected for camera latency by the caller */
  time: number;
  type: 0 | 1; // 0 single, 1 double
  /** rounded ticks since previous blink (first one is meaningless, as in Project_Xs) */
  interval: number;
  rawInterval: number; // seconds/1.017, unrounded
  intervalUncertain: boolean;
  typeUncertain: boolean;
  /** largest frame gap (ms) seen while this blink was being classified */
  maxFrameGap: number;
}

export interface DetectorConfig {
  threshold: number;
  minScore: number; // 0.01 in Project_Xs
  doubleAfter: number; // s
  idleAfter: number; // s
  intervalDivisor: number; // 1.017
  /** frame gap (ms) above which the blink type is considered uncertain */
  maxGapForType: number;
  /** interval uncertain when |x - round(x)| >= this (Project_Xs prints '*' at 0.2) */
  intervalFlagFrac: number;
}

export const DEFAULT_DETECTOR: DetectorConfig = {
  threshold: 0.9,
  minScore: 0.01,
  doubleAfter: 0.3,
  idleAfter: 0.7,
  intervalDivisor: 1.017,
  maxGapForType: 120,
  intervalFlagFrac: 0.2,
};

type St = 'idle' | 'single' | 'double';

export class BlinkDetector {
  cfg: DetectorConfig;
  private st: St = 'idle';
  private prevTime: number;
  private lastFrame: number | null = null;
  private current: BlinkEvent | null = null;
  readonly blinks: BlinkEvent[] = [];

  constructor(cfg: DetectorConfig, startTime: number) {
    this.cfg = cfg;
    this.prevTime = startTime;
  }

  isClosed(score: number): boolean {
    return score > this.cfg.minScore && score < this.cfg.threshold;
  }

  /** Feed one (non-duplicate) frame. Returns the blink created/updated by this frame, if any. */
  push(score: number, t: number): { kind: 'blink' | 'double'; blink: BlinkEvent } | null {
    const gap = this.lastFrame === null ? 0 : t - this.lastFrame;
    this.lastFrame = t;
    if (this.current && this.st !== 'idle') this.current.maxFrameGap = Math.max(this.current.maxFrameGap, gap);
    let out: { kind: 'blink' | 'double'; blink: BlinkEvent } | null = null;
    if (this.isClosed(score)) {
      if (this.st === 'idle') {
        const raw = (t - this.prevTime) / 1000 / this.cfg.intervalDivisor;
        const interval = Math.round(raw);
        const frac = Math.abs(raw - interval);
        const b: BlinkEvent = {
          time: t,
          type: 0,
          interval,
          rawInterval: raw,
          intervalUncertain: frac >= this.cfg.intervalFlagFrac && this.blinks.length > 0,
          typeUncertain: false,
          maxFrameGap: gap,
        };
        this.blinks.push(b);
        this.current = b;
        this.st = 'single';
        this.prevTime = t;
        out = { kind: 'blink', blink: b };
      } else if (this.st === 'single' && (t - this.prevTime) / 1000 > this.cfg.doubleAfter) {
        this.current!.type = 1;
        this.st = 'double';
        out = { kind: 'double', blink: this.current! };
      }
    }
    if (this.st !== 'idle' && (t - this.prevTime) / 1000 > this.cfg.idleAfter) {
      if (this.current) this.current.typeUncertain = this.current.maxFrameGap > this.cfg.maxGapForType;
      this.st = 'idle';
      this.current = null;
    }
    return out;
  }
}

/** Remove a (false-positive) blink: its interval is merged into the following blink. */
export function removeBlink(list: BlinkEvent[], index: number, divisor = 1.017): BlinkEvent[] {
  const out = list.map((b) => ({ ...b }));
  const [removed] = out.splice(index, 1);
  if (index < out.length && index > 0) {
    const nb = out[index];
    const raw = (nb.time - out[index - 1].time) / 1000 / divisor;
    nb.rawInterval = raw;
    nb.interval = Math.round(raw);
  } else if (index === 0 && out.length) {
    out[0].interval = out[0].interval + removed.interval;
  }
  return out;
}
