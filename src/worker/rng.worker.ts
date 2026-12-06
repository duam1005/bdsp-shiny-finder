/// <reference lib="webworker" />
/** Heavy RNG work off the UI thread: seed recovery, re-identification, target search. */
import { robustRecov, type ObservedBlink } from '../core/robust';
import { reidentifyByBlinks, reidentifyByIntervals } from '../core/recover';
import { searchStatic8, type Static8Filter } from '../core/static8';
import { getStarter } from '../core/species';
import type { State } from '../core/xorshift';

export type WorkerRequest =
  | { id: number; op: 'recov'; blinks: ObservedBlink[]; npc: number }
  | { id: number; op: 'reident'; mode: 'blinks' | 'intervals'; base: State; blinks: number[]; intervals: number[]; npc: number; searchMin: number; searchMax: number }
  | { id: number; op: 'search'; state: State; starterId: string; tsv: number; initial: number; max: number; filter: Static8Filter; limit: number };

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  const t0 = performance.now();
  try {
    let result: unknown;
    if (req.op === 'recov') result = robustRecov(req.blinks, req.npc);
    else if (req.op === 'reident') {
      result =
        req.mode === 'blinks'
          ? reidentifyByBlinks(req.base, req.blinks, req.npc, req.searchMax, req.searchMin)
          : reidentifyByIntervals(req.base, req.intervals, req.npc, req.searchMax, req.searchMin);
    } else if (req.op === 'search') {
      result = searchStatic8(req.state, getStarter(req.starterId), req.tsv, req.initial, req.max, req.filter, req.limit);
    }
    (self as unknown as Worker).postMessage({ id: req.id, ok: true, result, ms: performance.now() - t0 });
  } catch (e) {
    (self as unknown as Worker).postMessage({ id: req.id, ok: false, error: String(e) });
  }
};
