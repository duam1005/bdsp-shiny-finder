import { describe, expect, it } from 'vitest';
import {
  PROJECT_XS_STARTER, calibrateFromResult, counterAt, planForTarget, planFromTicks, pressToGeneration,
} from '../src/core/starterTimeline';
import tl from './fixtures/timeline.json';

describe('starter timeline vs Project_Xs timeline transcription', () => {
  (tl.cases as any[]).forEach((c, i) => {
    it(`case ${i}: same press-1 counter, Starly event times/counters and final counter`, () => {
      const anchor = { state: c.state, counter: c.startCounter, tickTime0: 0 };
      const plan = planFromTicks(anchor, PROJECT_XS_STARTER, c.ticks);
      expect(plan.c1).toBe(c.c1);
      expect(plan.press1Time).toBeCloseTo(c.press1 * 1000, 6);
      const press2 = c.events.find((e: any) => e.isPress2);
      expect(plan.press2Time).toBeCloseTo(press2.time * 1000, 6);
      expect(plan.targetCounter).toBe(c.finalCounter);
      c.events.forEach((e: any, j: number) => {
        expect(plan.events[j].time).toBeCloseTo(e.time * 1000, 6);
        expect(plan.events[j].counter).toBe(e.counter);
        expect(plan.events[j].isPress2).toBe(e.isPress2);
      });
    });
  });
});

describe('planning for a target advance', () => {
  const anchor = { state: [1, 2, 3, 4] as [number, number, number, number], counter: 1000, tickTime0: 0 };
  it('hits an exact target with the default 11th-event press', () => {
    const target = 1000 + 2 * 50 + pressToGeneration(PROJECT_XS_STARTER);
    const r = planForTarget(anchor, PROJECT_XS_STARTER, target, 0);
    expect(r.plan?.targetCounter).toBe(target);
    expect(r.press2Event).toBe(11);
    expect(r.plan?.ticks).toBe(50);
  });
  it('fixes odd parity by pressing on the 12th Starly event', () => {
    const target = 1000 + 2 * 50 + pressToGeneration(PROJECT_XS_STARTER) + 1;
    const r = planForTarget(anchor, PROJECT_XS_STARTER, target, 0);
    expect(r.plan?.targetCounter).toBe(target);
    expect(r.press2Event).toBe(12);
  });
  it('refuses targets that are already too close', () => {
    const r = planForTarget(anchor, PROJECT_XS_STARTER, 1000 + pressToGeneration(PROJECT_XS_STARTER) + 20, 60_000);
    expect(r.plan).toBeNull();
    expect(r.reason).toBe('too-late');
  });
  it('counterAt advances npc+1 per tick', () => {
    expect(counterAt(anchor, PROJECT_XS_STARTER, -1)).toBe(1000);
    expect(counterAt(anchor, PROJECT_XS_STARTER, 0)).toBe(1002);
    expect(counterAt(anchor, PROJECT_XS_STARTER, 1018 * 3 + 1)).toBe(1008);
  });
  it('calibration moves advance_delay_2 by the observed offset', () => {
    const r = calibrateFromResult(PROJECT_XS_STARTER, 5000, 5003);
    expect(r.offset).toBe(3);
    expect(r.suggested.advanceDelay2).toBe(51);
  });
});
