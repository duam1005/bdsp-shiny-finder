/**
 * Xorshift state recovery from observed blinks (GF(2) linear algebra) and
 * re-identification of a known state.
 *
 * Ported from Project_Xs (MIT, (c) 2021 niart120; maintained by Lincoln-LM / papajefe):
 *   src/calc.py    getTrans / getS / gauss_jordan / reverseStates
 *   src/rngtool.py recov / reidentifyByBlinks / reidentifyByIntervals
 *
 * Model (same as Project_Xs):
 *  - every ~1.018 s each blinking character (player + `npc` others) consumes one rand
 *  - a character blinks when (r & 0b1110) == 0; r & 1 is the blink type (0 single, 1 double)
 *  - an observed blink therefore fixes bits 3..0 of that rand: 4 linear equations in the 128-bit state
 *
 * Instead of building the 128×128 transition matrix and powering it like calc.py,
 * each equation row is built by running the generator on the 128 basis states.
 * Xorshift is linear over GF(2), so this yields exactly the same rows as T^k.
 */
import { Xorshift, isBlinkRand, type State } from './xorshift';

/** A 128-bit row stored as four uint32 words in state order [s0, s1, s2, s3]. */
type Row = Uint32Array;

/** outputs[p][b] = output of next() #p (1-based) when the initial state is basis vector b. */
function basisOutputs(maxPos: number): Uint32Array[] {
  const out: Uint32Array[] = [];
  for (let p = 0; p <= maxPos; p++) out.push(new Uint32Array(128));
  for (let b = 0; b < 128; b++) {
    const w = b >> 5;
    const bit = b & 31;
    const st = [0, 0, 0, 0];
    st[w] = (1 << bit) >>> 0;
    const x = Xorshift.fromState(st);
    for (let p = 1; p <= maxPos; p++) out[p][b] = x.next();
  }
  return out;
}

function rowFor(basis: Uint32Array, outBit: number): Row {
  const row = new Uint32Array(4);
  for (let b = 0; b < 128; b++) {
    if ((basis[b] >>> outBit) & 1) row[b >> 5] |= (1 << (b & 31)) >>> 0;
  }
  return row;
}

function rowBit(r: Row, b: number): number {
  return (r[b >> 5] >>> (b & 31)) & 1;
}

function xorRow(a: Row, b: Row): void {
  a[0] ^= b[0];
  a[1] ^= b[1];
  a[2] ^= b[2];
  a[3] ^= b[3];
}

export interface SolveResult {
  state: State | null;
  rank: number;
  /** number of equations left over that were inconsistent (0 = 1) — >0 means bad observations */
  inconsistent: number;
}

/** Gauss–Jordan elimination over GF(2): rows·x = rhs. */
export function solveGF2(rowsIn: Row[], rhsIn: number[]): SolveResult {
  const rows = rowsIn.map((r) => Uint32Array.from(r));
  const rhs = rhsIn.slice();
  let pivot = 0;
  const pivotCols: number[] = [];
  for (let col = 0; col < 128 && pivot < rows.length; col++) {
    let sel = -1;
    for (let i = pivot; i < rows.length; i++) {
      if (rowBit(rows[i], col)) {
        sel = i;
        break;
      }
    }
    if (sel < 0) continue;
    [rows[pivot], rows[sel]] = [rows[sel], rows[pivot]];
    [rhs[pivot], rhs[sel]] = [rhs[sel], rhs[pivot]];
    for (let i = 0; i < rows.length; i++) {
      if (i !== pivot && rowBit(rows[i], col)) {
        xorRow(rows[i], rows[pivot]);
        rhs[i] ^= rhs[pivot];
      }
    }
    pivotCols.push(col);
    pivot++;
  }
  let inconsistent = 0;
  for (let i = pivot; i < rows.length; i++) if (rhs[i]) inconsistent++;
  if (pivot < 128) return { state: null, rank: pivot, inconsistent };
  const st = [0, 0, 0, 0];
  for (let i = 0; i < 128; i++) {
    const col = pivotCols[i];
    if (rhs[i]) st[col >> 5] = (st[col >> 5] | (1 << (col & 31))) >>> 0;
  }
  return { state: st as State, rank: 128, inconsistent };
}

export type RecoverFailure =
  | 'too-few-blinks'
  | 'rank-deficient'
  | 'inconsistent'
  | 'validation-failed';

export interface RecoverResult {
  ok: boolean;
  failure?: RecoverFailure;
  /**
   * Project_Xs convention: the state reached after sum(intervals) advances from the
   * first used blink's pre-state, i.e. the state whose NEXT rand is the last observed blink.
   */
  state?: State;
  /** state whose next() is the first used blink (blink index 0 after dropping rawIntervals[0]) */
  initialState?: State;
  /** advances from initialState to state */
  advancedFrame?: number;
  rank?: number;
  inconsistent?: number;
  /** blinks that were checked against the recovered state */
  validatedBlinks?: number;
}

/** Project_Xs uses the first 39 interval rows (156 equations). */
export const RECOV_ROWS = 39;

/**
 * Port of rngtool.recov(blinks, rawintervals, npc).
 * @param blinks blink types (0 single / 1 double), one per observed blink
 * @param rawIntervals intervals in ticks (rounded time/1.017); rawIntervals[0] is discarded (time from start of monitoring)
 * @param npc number of other characters rolling for blinks every tick
 */
export function recov(blinks: number[], rawIntervals: number[], npc = 0): RecoverResult {
  const k = npc + 1;
  const intervals = rawIntervals.slice(1).map((x) => x * k);
  if (blinks.length < 33 || intervals.length < blinks.length - 1) {
    return { ok: false, failure: 'too-few-blinks' };
  }
  const rowsUsed = Math.min(RECOV_ROWS, blinks.length - 1, intervals.length);
  // positions (1-based next() count) of each blink
  const pos: number[] = [1];
  for (let i = 0; i < blinks.length - 1; i++) pos.push(pos[i] + intervals[i]);
  const maxPos = pos[rowsUsed - 1];
  const basis = basisOutputs(maxPos);

  const rows: Row[] = [];
  const rhs: number[] = [];
  for (let i = 0; i < rowsUsed; i++) {
    // bit3..bit1 must be 0 (blink), bit0 = type — same as calc.reverseStates([0,0,0,b])
    for (let bit = 3; bit >= 0; bit--) {
      rows.push(rowFor(basis[pos[i]], bit));
      rhs.push(bit === 0 ? blinks[i] & 1 : 0);
    }
  }
  const sol = solveGF2(rows, rhs);
  if (!sol.state) return { ok: false, failure: 'rank-deficient', rank: sol.rank };
  if (sol.inconsistent > 0) {
    return { ok: false, failure: 'inconsistent', rank: sol.rank, inconsistent: sol.inconsistent };
  }

  // Validation (stronger than Project_Xs' assert): every observed blink must be a blink
  // of the right type, and the observed character must NOT blink between observed blinks.
  const x = Xorshift.fromState(sol.state);
  const lastPos = pos[pos.length - 1];
  const blinkAt = new Map<number, number>();
  pos.forEach((p, i) => blinkAt.set(p, blinks[i] & 1));
  for (let p = 1; p <= lastPos; p++) {
    const r = x.next();
    if ((p - 1) % k !== 0) continue; // another character's roll
    const expected = blinkAt.get(p);
    if (expected === undefined) {
      if (isBlinkRand(r)) return { ok: false, failure: 'validation-failed', rank: 128 };
    } else if (!isBlinkRand(r) || (r & 1) !== expected) {
      return { ok: false, failure: 'validation-failed', rank: 128 };
    }
  }
  const advancedFrame = intervals.slice(0, blinks.length - 1).reduce((a, b) => a + b, 0);
  const final = Xorshift.fromState(sol.state).advance(advancedFrame).getState();
  return {
    ok: true,
    state: final,
    initialState: sol.state,
    advancedFrame,
    rank: 128,
    inconsistent: 0,
    validatedBlinks: blinks.length,
  };
}

export interface ReidentResult {
  /** index (0-based, in the full rand sequence from the base state) of the last observed blink rand */
  advance: number;
  /** base state advanced by `advance` (next() returns the last observed blink) */
  state: State;
  /** phase among the npc+1 interleaved characters */
  phase: number;
  /** how many positions in [searchMin, searchMax) matched — 1 means unambiguous */
  matches: number;
}

function blinkStream(base: State, searchMax: number): Uint8Array {
  // 0 = no blink, 1 = single, 2 = double
  const x = Xorshift.fromState(base);
  const out = new Uint8Array(searchMax);
  for (let i = 0; i < searchMax; i++) {
    const r = x.next();
    out[i] = isBlinkRand(r) ? 1 + (r & 1) : 0;
  }
  return out;
}

/**
 * Port of rngtool.reidentifyByBlinks: match the sequence of blink TYPES.
 * Returns the first match (as Project_Xs does) plus the total match count.
 */
export function reidentifyByBlinks(
  base: State,
  observed: number[],
  npc = 0,
  searchMax = 1_000_000,
  searchMin = 0,
  stream?: Uint8Array,
): ReidentResult | null {
  if (searchMax < searchMin) [searchMin, searchMax] = [searchMax, searchMin];
  const n = observed.length;
  if (n === 0 || 2 ** n < searchMax - searchMin) return null;
  const s = stream ?? blinkStream(base, searchMax);
  const k = npc + 1;
  let first: ReidentResult | null = null;
  let matches = 0;
  for (let d = 0; d < k; d++) {
    // collect blink positions of this phase, check sliding windows
    const idx: number[] = [];
    for (let i = d; i < searchMax; i += k) if (s[i]) idx.push(i);
    for (let e = n - 1; e < idx.length; e++) {
      let ok = true;
      for (let j = 0; j < n; j++) {
        if (s[idx[e - n + 1 + j]] - 1 !== observed[j]) {
          ok = false;
          break;
        }
      }
      if (ok && idx[e] >= searchMin) {
        matches++;
        if (!first) first = { advance: idx[e], state: base, phase: d, matches: 0 };
      }
    }
    if (first && k === 1) break;
  }
  if (!first) return null;
  first.state = Xorshift.fromState(base).advance(first.advance).getState();
  first.matches = matches;
  return first;
}

/**
 * Port of rngtool.reidentifyByIntervals: match the blink/no-blink pattern given by the
 * intervals (rawIntervals[0] discarded). Intervals are in ticks of this character's stream.
 */
export function reidentifyByIntervals(
  base: State,
  rawIntervals: number[],
  npc = 0,
  searchMax = 1_000_000,
  searchMin = 0,
  stream?: Uint8Array,
): ReidentResult | null {
  if (searchMax < searchMin) [searchMin, searchMax] = [searchMax, searchMin];
  const intervals = rawIntervals.slice(1);
  if (intervals.length === 0) return null;
  // pattern: blink, (interval-1 non-blinks, blink)*
  const pattern: number[] = [1];
  for (const iv of intervals) {
    for (let i = 0; i < iv - 1; i++) pattern.push(0);
    pattern.push(1);
  }
  const L = pattern.length;
  const s = stream ?? blinkStream(base, searchMax);
  const k = npc + 1;
  let first: ReidentResult | null = null;
  let matches = 0;
  for (let d = 0; d < k; d++) {
    const count = Math.floor((searchMax - d + k - 1) / k);
    for (let e = L - 1; e < count; e++) {
      const last = d + e * k;
      if (!s[last]) continue;
      let ok = true;
      for (let j = L - 2; j >= 0; j--) {
        const v = s[d + (e - (L - 1 - j)) * k] ? 1 : 0;
        if (v !== pattern[j]) {
          ok = false;
          break;
        }
      }
      if (ok && last >= searchMin) {
        matches++;
        if (!first) first = { advance: last, state: base, phase: d, matches: 0 };
      }
    }
    if (first && k === 1) break;
  }
  if (!first) return null;
  first.state = Xorshift.fromState(base).advance(first.advance).getState();
  first.matches = matches;
  return first;
}
