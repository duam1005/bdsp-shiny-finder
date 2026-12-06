import { describe, expect, it } from 'vitest';
import { recov, reidentifyByBlinks, reidentifyByIntervals } from '../src/core/recover';
import { Xorshift } from '../src/core/xorshift';
import px from './fixtures/projectxs.json';

const recovCases = (px.cases as any[]).filter((c) => c.kind === 'recov');
const reidentCases = (px.cases as any[]).filter((c) => c.kind === 'reident');

describe('recov (GF(2) state recovery) vs original Project_Xs', () => {
  it('has fixtures', () => expect(recovCases.length).toBeGreaterThanOrEqual(10));
  recovCases.forEach((c, i) => {
    it(`case ${i} (npc=${c.npc}) gives the same state as Project_Xs and the true state`, () => {
      const r = recov(c.blinks, c.rawIntervals, c.npc);
      expect(c.projectXs.ok).toBe(true);
      expect(r.ok).toBe(true);
      expect(r.state).toEqual(c.projectXs.state);
      // independent truth check: true initial state advanced to the pre-last-blink state
      const k = c.npc + 1;
      const sum = c.rawIntervals.slice(1).reduce((a: number, b: number) => a + b, 0) * k;
      // the true state, advanced past the unknown pre-roll, must equal the recovered state
      let found = false;
      for (let skip = 0; skip < 400 * k && !found; skip++) {
        const t = Xorshift.fromState(c.trueInitialState).advance(skip + sum);
        found = JSON.stringify(t.getState()) === JSON.stringify(r.state);
      }
      expect(found).toBe(true);
    });
  });

  it('rejects a corrupted observation instead of returning a wrong seed', () => {
    const c = recovCases[0];
    const raw = c.rawIntervals.slice();
    raw[10] += 1; // one mis-rounded interval
    const r = recov(c.blinks, raw, 0);
    expect(r.ok).toBe(false);
    const blinks = c.blinks.slice();
    blinks[5] ^= 1; // one misread blink type
    expect(recov(blinks, c.rawIntervals, 0).ok).toBe(false);
  });

  it('rejects too few blinks', () => {
    expect(recov([0, 1, 0], [5, 6, 7], 0)).toMatchObject({ ok: false, failure: 'too-few-blinks' });
  });
});

describe('reidentification vs original Project_Xs', () => {
  reidentCases.forEach((c, i) => {
    it(`case ${i} (npc=${c.npc}) byBlinks / byIntervals give the same advance + state`, () => {
      const b = reidentifyByBlinks(c.baseState, c.blinks, c.npc, c.searchMax);
      const v = reidentifyByIntervals(c.baseState, c.rawIntervals, c.npc, c.searchMax);
      if (c.projectXs.byBlinks) {
        expect(b?.advance).toBe(c.projectXs.byBlinks.advance);
        expect(b?.state).toEqual(c.projectXs.byBlinks.state);
      } else expect(b).toBeNull();
      if (c.projectXs.byIntervals) {
        expect(v?.advance).toBe(c.projectXs.byIntervals.advance);
        expect(v?.state).toEqual(c.projectXs.byIntervals.state);
      } else expect(v).toBeNull();
      // and the truth: observation started right after trueSkip advances
      expect(b!.advance).toBeGreaterThan(c.trueSkip);
      expect(b!.matches).toBeGreaterThanOrEqual(1);
    });
  });
});
