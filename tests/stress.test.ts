/**
 * Large randomized comparison against the ORIGINAL Project_Xs.
 * Runs only when STRESS_FIXTURE points to the output of tools/reference/gen_projectxs_stress.py.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { recov, reidentifyByBlinks, reidentifyByIntervals } from '../src/core/recover';
import { robustRecov } from '../src/core/robust';
import { Xorshift } from '../src/core/xorshift';

const path = process.env.STRESS_FIXTURE;
const d = path ? JSON.parse(readFileSync(path, 'utf8')) : null;

/** Exact truth: the state just before the roll of the last observed blink (Project_Xs convention). */
function truthMatches(c: any, state: number[]): boolean {
  const k = c.npc + 1;
  const x = Xorshift.fromState(c.trueInitialState);
  let rolls = 0;
  let seen = 0;
  while (seen < c.blinks.length) {
    for (let j = 0; j < k; j++) {
      const r = x.next();
      rolls++;
      if (j === 0 && (r & 0b1110) === 0) {
        seen++;
        if (seen === c.blinks.length) {
          return Xorshift.fromState(c.trueInitialState).advance(rolls - 1).getState().join() === state.join();
        }
      }
    }
  }
  return false;
}

describe.skipIf(!d)('stress vs original Project_Xs', () => {
  it('recov: identical to Project_Xs on clean data, never a wrong seed on corrupted data', () => {
    const stats = { clean: 0, cleanSame: 0, under40: 0, under40Truth: 0, under40Rejected: 0, corrupted: 0, pxAccepted: 0, pxWrong: 0, oursRejected: 0, repaired: 0, wrong: 0 };
    for (const c of d.cases.filter((c: any) => c.kind === 'recov')) {
      const r = recov(c.blinks, c.rawIntervals, c.npc);
      if (!c.corrupt && c.blinks.length < 40) {
        // Project_Xs needs ≥ 40 blinks (getS uses 39 rows → IndexError); judge against the truth instead
        expect(c.projectXs.ok).toBe(false);
        stats.under40++;
        if (!r.ok) stats.under40Rejected++;
        else if (truthMatches(c, r.state!)) stats.under40Truth++;
        else stats.wrong++;
      } else if (!c.corrupt) {
        stats.clean++;
        expect(c.projectXs.ok).toBe(true);
        expect(r.ok).toBe(true);
        expect(r.state).toEqual(c.projectXs.state);
        expect(truthMatches(c, r.state!)).toBe(true);
        stats.cleanSame++;
      } else {
        stats.corrupted++;
        if (c.projectXs.ok) {
          stats.pxAccepted++;
          if (!truthMatches(c, c.projectXs.state)) stats.pxWrong++;
        }
        if (!r.ok) stats.oursRejected++;
        if (r.ok && !truthMatches(c, r.state!)) stats.wrong++;
        const rr = robustRecov(c.blinks.map((t: number, i: number) => ({ type: t, interval: c.rawIntervals[i] })), c.npc);
        if (rr.ok) {
          if (truthMatches(c, rr.state!)) stats.repaired++;
          else stats.wrong++;
        }
      }
    }
    console.log('recov stress', JSON.stringify(stats));
    expect(stats.wrong).toBe(0);
    expect(stats.cleanSame).toBe(stats.clean);
  });

  it('reidentify: same advance/state as Project_Xs', () => {
    let n = 0;
    for (const c of d.cases.filter((c: any) => c.kind === 'reident')) {
      const b = reidentifyByBlinks(c.baseState, c.blinks, c.npc, c.searchMax);
      const v = reidentifyByIntervals(c.baseState, c.rawIntervals, c.npc, c.searchMax);
      expect(b?.advance ?? null).toBe(c.projectXs.byBlinks?.advance ?? null);
      expect(v?.advance ?? null).toBe(c.projectXs.byIntervals?.advance ?? null);
      if (b) expect(b.state).toEqual(c.projectXs.byBlinks.state);
      if (v) expect(v.state).toEqual(c.projectXs.byIntervals.state);
      n++;
    }
    console.log('reident stress cases', n);
  });
});

// ---------------------------------------------------------------------------
// PokeFinder (original StaticGenerator8 via tools/reference/pokefinder-harness)
import { generateStatic8, searchStatic8, type Static8Filter } from '../src/core/static8';
import { STARTERS } from '../src/core/species';

const pfPath = process.env.PF_STRESS_FIXTURE;
const pf = pfPath ? JSON.parse(readFileSync(pfPath, 'utf8')) : null;
const toRow = (r: ReturnType<typeof generateStatic8>) =>
  [r.advances, r.ec, r.pid, ...r.ivs, r.ability, r.gender, r.nature, r.shiny, r.height, r.weight];

describe.skipIf(!pf)('stress vs original PokeFinder', () => {
  it('every field of every row identical (EC, PID, IVs, ability, gender, nature, shiny, height, weight)', () => {
    let rows = 0;
    let shinies = 0;
    for (const c of pf.cases.filter((c: any) => !c.shinyOnly)) {
      const t = STARTERS.find((s) => s.species === c.species)!;
      const x = Xorshift.fromState(c.state).advance(c.initial);
      for (const exp of c.rows) {
        expect(toRow(generateStatic8(x.clone(), t, c.tid ^ c.sid, exp[0]))).toEqual(exp);
        x.next();
        rows++;
        if (exp[12]) shinies++;
      }
    }
    console.log(`PokeFinder rows compared: ${rows} (shiny ${shinies})`);
  });

  it('shiny-only search over 200,000 advances returns exactly PokeFinder’s shinies (all 3 starters)', () => {
    let total = 0;
    const kinds = { star: 0, square: 0 };
    for (const c of pf.cases.filter((c: any) => c.shinyOnly)) {
      const t = STARTERS.find((s) => s.species === c.species)!;
      const got = searchStatic8(c.state, t, c.tid ^ c.sid, 0, c.max, { shinyOnly: true }, 100000).map(toRow);
      expect(got).toEqual(c.rows);
      total += got.length;
      for (const r of c.rows) r[12] === 2 ? kinds.square++ : kinds.star++;
    }
    console.log('shiny search rows', total, kinds);
  });

  it('filtered search (nature / gender / IV) equals PokeFinder rows filtered the same way', () => {
    const filters: Static8Filter[] = [
      { natures: [3, 13] },
      { gender: 1 },
      { ivMin: [20, 0, 0, 0, 0, 25] },
      { natures: [10], gender: 0, ivMin: [10, 0, 10, 10, 10, 10] },
      { ivMax: [31, 0, 31, 31, 31, 31] },
    ];
    let checked = 0;
    for (const c of pf.cases.filter((c: any) => !c.shinyOnly)) {
      const t = STARTERS.find((s) => s.species === c.species)!;
      for (const f of filters) {
        const exp = c.rows.filter((r: number[]) =>
          (!f.natures || f.natures.includes(r[11])) &&
          (f.gender == null || r[10] === f.gender) &&
          r.slice(3, 9).every((iv, i) => iv >= (f.ivMin?.[i] ?? 0) && iv <= (f.ivMax?.[i] ?? 31)));
        const got = searchStatic8(c.state, t, c.tid ^ c.sid, c.initial, c.rows.length - 1, f, 100000).map(toRow);
        expect(got).toEqual(exp);
        checked++;
      }
    }
    console.log('filtered searches compared', checked);
  });
});
