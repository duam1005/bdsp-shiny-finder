/**
 * Starter (Turtwig / Chimchar / Piplup) two-press timeline.
 *
 * This reproduces the timeline of Project_Xs src/player_blink_gui.py
 * (monitoring_work / reidentifying_work, MIT) driven by configs/config_starter.json:
 *
 *   "npc": 1, "advance_delay": 41, "advance_delay_2": 48,
 *   "pokemon_npc": 2, "timeline_npc": -1, "white_delay": 0.0
 *
 * Project_Xs semantics, step by step (counter = "advances" shown to the user,
 * rng = the internal Xorshift used to predict Starly blinks):
 *  1. tracking: every tick (1.018 s) counter += npc+1, rng advances npc+1
 *  2. press A #1 at a tick boundary: rng.next() (NOT counted); sleep white_delay;
 *     rng.advance(advance_delay), counter += advance_delay
 *  3. for each pokemon npc (the 2 Starly): rng.rangefloat(3,12)+0.285 -> first blink time (NOT counted)
 *  4. each Starly blink event (in time order): counter += 1; the countdown runs for 10 events;
 *     on the 11th event the user presses A #2: rng.advance(advance_delay_2), counter += advance_delay_2;
 *     then that Starly re-rolls its interval (rng +1)
 *  5. the counter after step 4 is the advance compared against PokeFinder's list.
 *
 * The constants are community-measured values from Project_Xs. They are NOT verified on a
 * Switch by this project; use the result-based calibration (calibrateFromResult) to correct them.
 *
 * Deviation from Project_Xs: tick times are anchored to the observed last blink
 * (offset + n·period) instead of `time.perf_counter()` after the solver finished, which in
 * Project_Xs can shift the tick phase by up to ±0.5 s. The advance arithmetic is identical.
 */
import { Xorshift, type State } from './xorshift';

export interface StarterTimelineConfig {
  /** seconds per blink tick (Project_Xs uses 1.018 while tracking) */
  tickPeriod: number;
  /** other characters rolling for blinks each tick before press #1 (Barry = 1) */
  npc: number;
  /** advance_delay — counted advances right after press #1 */
  advanceDelay1: number;
  /** advance_delay_2 — counted advances on press #2 */
  advanceDelay2: number;
  /** blinking Pokémon after press #1 (2 Starly) */
  pokemonNpc: number;
  /** white_delay seconds between press #1 and the start of the Starly schedule */
  whiteDelay: number;
  /** press #2 happens on this Starly blink event (Project_Xs: countdown 10 → 11th event) */
  press2Event: number;
  /** Starly interval constant added to rangefloat(3,12) */
  pokemonBlinkOffset: number;
}

export const PROJECT_XS_STARTER: StarterTimelineConfig = {
  tickPeriod: 1.018,
  npc: 1,
  advanceDelay1: 41,
  advanceDelay2: 48,
  pokemonNpc: 2,
  whiteDelay: 0,
  press2Event: 11,
  pokemonBlinkOffset: 0.285,
};

/** Tracking anchor: `state` corresponds to `counter`; the first tick (consuming npc+1 rands) is at `tickTime0` (ms). */
export interface TrackAnchor {
  state: State;
  counter: number;
  tickTime0: number;
}

export function ticksPerAdvance(cfg: StarterTimelineConfig): number {
  return cfg.npc + 1;
}

/** Counter value after all ticks up to time `t` (ms) have happened. */
export function counterAt(anchor: TrackAnchor, cfg: StarterTimelineConfig, t: number): number {
  if (t < anchor.tickTime0) return anchor.counter;
  const n = Math.floor((t - anchor.tickTime0) / (cfg.tickPeriod * 1000)) + 1;
  return anchor.counter + n * (cfg.npc + 1);
}

export interface StarlyEvent {
  index: number; // 1-based event number after press #1
  time: number; // ms
  counter: number; // counter after the event (incl. delay 2 on the press-2 event)
  interval: number; // seconds until this Starly's next blink (re-roll)
  isPress2: boolean;
}

export interface StarterPlan {
  /** counter at press #1 */
  c1: number;
  /** ticks after the anchor's first tick: press #1 is at tickTime0 + ticks·period */
  ticks: number;
  press1Time: number;
  press2Time: number;
  /** generation advance as Project_Xs counts it (compare to PokeFinder list) */
  targetCounter: number;
  events: StarlyEvent[];
  /** internal rng state right after press #2 delay (for diagnostics) */
  rngAfterPress2: State;
}

/**
 * Plan press #1 after `ticks` ticks (ticks ≥ 1: at least the anchor tick has happened).
 * Deterministic given the anchor; replays Project_Xs' heap-ordered Starly schedule.
 */
export function planFromTicks(anchor: TrackAnchor, cfg: StarterTimelineConfig, ticks: number): StarterPlan {
  const k = cfg.npc + 1;
  const rng = Xorshift.fromState(anchor.state).advance(ticks * k);
  let counter = anchor.counter + ticks * k;
  const c1 = counter;
  const press1Time = anchor.tickTime0 + ticks * cfg.tickPeriod * 1000;
  // press #1
  rng.next();
  const waitUntil = press1Time + cfg.whiteDelay * 1000;
  rng.advance(cfg.advanceDelay1);
  counter += cfg.advanceDelay1;
  // initial Starly rolls (timeline_npc = -1 -> no player entries)
  const queue: { t: number; seq: number }[] = [];
  let seq = 0;
  for (let i = 0; i < cfg.pokemonNpc; i++) {
    const iv = rng.rangeFloat(3, 12) + cfg.pokemonBlinkOffset;
    queue.push({ t: waitUntil + iv * 1000, seq: seq++ });
  }
  const events: StarlyEvent[] = [];
  let press2Time = NaN;
  let rngAfterPress2: State = rng.getState();
  const maxEvents = cfg.press2Event + 4; // show a few events after press #2 too
  for (let e = 1; e <= maxEvents && queue.length; e++) {
    // heapq pops the smallest (time, ...) tuple
    queue.sort((a, b) => a.t - b.t || a.seq - b.seq);
    const w = queue.shift()!;
    counter += 1;
    const isPress2 = e === cfg.press2Event;
    if (isPress2) {
      rng.advance(cfg.advanceDelay2);
      counter += cfg.advanceDelay2;
      press2Time = w.t;
      rngAfterPress2 = rng.getState();
    }
    const iv = rng.rangeFloat(3, 12) + cfg.pokemonBlinkOffset;
    queue.push({ t: w.t + iv * 1000, seq: seq++ });
    events.push({ index: e, time: w.t, counter, interval: iv, isPress2 });
  }
  const targetCounter = c1 + cfg.advanceDelay1 + cfg.press2Event + cfg.advanceDelay2;
  return { c1, ticks, press1Time, press2Time, targetCounter, events, rngAfterPress2 };
}

/** Fixed counter cost from press #1 to generation (Project_Xs counting). */
export function pressToGeneration(cfg: StarterTimelineConfig): number {
  return cfg.advanceDelay1 + cfg.press2Event + cfg.advanceDelay2;
}

export interface PlanSearch {
  plan: StarterPlan | null;
  /** why no exact plan exists */
  reason?: 'parity' | 'too-late';
  /** nearest reachable target counters when the requested one is not reachable */
  nearest?: number[];
  /** Starly event used for press #2 in the returned plan */
  press2Event?: number;
}

/**
 * Find the press-#1 tick for an exact target counter.
 * With npc = 1 the counter moves 2 per tick, so only every other target is reachable with the
 * Project_Xs 11th-event press. If `allowLaterPress2`, press #2 may move to the next Starly event
 * (each event is one counted advance) to fix the parity — the game simply keeps waiting for A.
 * @param earliest ms — press #1 must not be earlier than this (gives the user lead time)
 */
export function planForTarget(
  anchor: TrackAnchor,
  cfg: StarterTimelineConfig,
  target: number,
  earliest: number,
  allowLaterPress2 = true,
): PlanSearch {
  const k = cfg.npc + 1;
  const minTicks = Math.max(1, Math.ceil((earliest - anchor.tickTime0) / (cfg.tickPeriod * 1000)));
  const extra = allowLaterPress2 ? k - 1 : 0;
  let reason: PlanSearch['reason'] = 'parity';
  for (let e = 0; e <= extra; e++) {
    const c = { ...cfg, press2Event: cfg.press2Event + e };
    const diff = target - pressToGeneration(c) - anchor.counter;
    if (diff % k !== 0) continue;
    const ticks = diff / k;
    if (ticks < minTicks) {
      reason = 'too-late';
      continue;
    }
    return { plan: planFromTicks(anchor, c, ticks), press2Event: c.press2Event };
  }
  const d = target - pressToGeneration(cfg) - anchor.counter;
  const lo = Math.max(minTicks * k, Math.floor(d / k) * k);
  const nearest = [lo, lo + k].map((x) => anchor.counter + x + pressToGeneration(cfg));
  return { plan: null, reason, nearest };
}

/**
 * Result-based calibration: the user got the Pokémon that PokeFinder lists at `hitAdvance`
 * while aiming at `targetAdvance`. Project_Xs users adjust advance_delay_2 by the difference.
 */
export function calibrateFromResult(
  cfg: StarterTimelineConfig,
  targetAdvance: number,
  hitAdvance: number,
): { offset: number; suggested: StarterTimelineConfig } {
  const offset = hitAdvance - targetAdvance;
  return { offset, suggested: { ...cfg, advanceDelay2: cfg.advanceDelay2 + offset } };
}
