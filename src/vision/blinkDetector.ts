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
 *  - NOT in Project_Xs: a closed-eye stretch longer than `motionAfter` (0.6 s) cannot be a blink
 *    (a double blink is two short closures) — it is treated as an idle motion / face moving out of
 *    the box: the blink(s) it produced are removed and detection pauses until the eye has been
 *    open again for `resumeAfterOpen`. The next blink is flagged interval-uncertain.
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
  /** first blink after an idle motion / lost eye — a real blink may have been hidden before it */
  afterMotion?: boolean;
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
  /** s — a continuous closed stretch longer than this is an idle motion, not a blink */
  motionAfter: number;
  /** s — after a motion, the eye must be open this long before blinks are counted again */
  resumeAfterOpen: number;
}

export type DetectorEvent =
  | { kind: 'blink' | 'double'; blink: BlinkEvent }
  | { kind: 'motion'; removed: number };

export const DEFAULT_DETECTOR: DetectorConfig = {
  threshold: 0.9,
  minScore: 0.01,
  doubleAfter: 0.3,
  idleAfter: 0.7,
  intervalDivisor: 1.017,
  maxGapForType: 120,
  intervalFlagFrac: 0.2,
  motionAfter: 0.6,
  resumeAfterOpen: 0.3,
};

type St = 'idle' | 'single' | 'double';

export class BlinkDetector {
  cfg: DetectorConfig;
  private st: St = 'idle';
  private prevTime: number;
  private lastFrame: number | null = null;
  private current: BlinkEvent | null = null;
  private readonly startTime: number;
  private runStart: number | null = null;
  private inMotion = false;
  private openSince: number | null = null;
  private pendingAfterMotion = false;
  /** number of idle motions / lost-eye stretches seen */
  motions = 0;
  readonly blinks: BlinkEvent[] = [];

  constructor(cfg: DetectorConfig, startTime: number) {
    this.cfg = cfg;
    this.prevTime = startTime;
    this.startTime = startTime;
  }

  get pausedForMotion(): boolean {
    return this.inMotion;
  }

  isClosed(score: number): boolean {
    return score > this.cfg.minScore && score < this.cfg.threshold;
  }

  /** Feed one (non-duplicate) frame. Returns the blink created/updated by this frame, if any. */
  push(score: number, t: number): DetectorEvent | null {
    const gap = this.lastFrame === null ? 0 : t - this.lastFrame;
    this.lastFrame = t;
    const closed = this.isClosed(score);
    if (closed) {
      if (this.runStart === null) this.runStart = t;
      this.openSince = null;
    } else {
      this.runStart = null;
      if (this.inMotion) {
        if (this.openSince === null) this.openSince = t;
        if ((t - this.openSince) / 1000 >= this.cfg.resumeAfterOpen) {
          this.inMotion = false;
          this.openSince = null;
        }
      }
    }
    if (this.inMotion) return null;
    if (closed && this.runStart !== null && (t - this.runStart) / 1000 > this.cfg.motionAfter) {
      // not a blink: drop whatever this closed stretch registered and pause
      let removed = 0;
      while (this.blinks.length && this.blinks[this.blinks.length - 1].time >= this.runStart) {
        this.blinks.pop();
        removed++;
      }
      const last = this.blinks[this.blinks.length - 1];
      // a blink shortly before the stretch may have been upgraded to "double" by it
      if (last && this.runStart - last.time < this.cfg.idleAfter * 1000) last.typeUncertain = true;
      this.prevTime = last ? last.time : this.startTime;
      this.st = 'idle';
      this.current = null;
      this.inMotion = true;
      this.pendingAfterMotion = true;
      this.motions++;
      return { kind: 'motion', removed };
    }
    if (this.current && this.st !== 'idle') this.current.maxFrameGap = Math.max(this.current.maxFrameGap, gap);
    let out: DetectorEvent | null = null;
    if (closed) {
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
        if (this.pendingAfterMotion) {
          b.afterMotion = true;
          if (this.blinks.length > 0) b.intervalUncertain = true;
          this.pendingAfterMotion = false;
        }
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

/** Index of the first blink after the most recent idle motion (0 when there was none). */
export function cleanSegmentStart(list: { afterMotion?: boolean }[]): number {
  for (let i = list.length - 1; i >= 0; i--) if (list[i].afterMotion) return i;
  return 0;
}

/**
 * When to end a measurement: normally at `goal` blinks. After an idle motion a real blink may
 * have been hidden, so keep measuring until `goal` blinks were seen after the last motion
 * (the caller may finish earlier if the data already validates), up to goal + max(20, goal).
 */
export function captureComplete(list: { afterMotion?: boolean }[], goal: number, motions: number): boolean {
  if (list.length < goal) return false;
  if (motions === 0) return true;
  return list.length - cleanSegmentStart(list) >= goal || list.length >= goal + Math.max(20, goal);
}
