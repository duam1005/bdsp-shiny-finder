import { describe, expect, it } from 'vitest';
import { AlarmManager } from '../src/lib/alarm';
import { PROJECT_XS_STARTER, counterAt, planForTarget, pressToGeneration, type TrackAnchor } from '../src/core/starterTimeline';
import { RESET_INFO, SYNC_LIMITS, diagnose, recalcTiming, resetEffects, resetPatch, syncStatus, type ResetScope } from '../src/core/recovery';
import { DEFAULT_SETTINGS } from '../src/state/store';

/** Fake beep scheduler: records which beeps are still pending; "fires" those whose time has come. */
function fakeAudio() {
  const pending = new Set<{ at: number }>();
  const fired: number[] = [];
  const schedule = (at: number) => {
    const b = { at };
    pending.add(b);
    return () => pending.delete(b);
  };
  const runUntil = (t: number) => {
    for (const b of [...pending]) if (b.at <= t) {
      fired.push(b.at);
      pending.delete(b);
    }
  };
  return { schedule, pending, fired, runUntil };
}

const anchor: TrackAnchor = { state: [0x11111111, 0x22222222, 0x33333333, 0x44444444], counter: 1000, tickTime0: 1_000_000 };
const A = { anchor, npc: 1, matches: 1 };
const cfg = PROJECT_XS_STARTER;
const period = cfg.tickPeriod * 1000;

describe('timer: no duplicates, no stale beeps', () => {
  it('arming twice keeps only the second set', () => {
    const a = fakeAudio();
    const m = new AlarmManager(a.schedule);
    m.arm(1, [5000, 50000]);
    m.arm(1, [5000, 50000]); // double tap on "알림 켜기"
    expect(a.pending.size).toBe(2);
    m.arm(2, [6000, 60000]); // new plan
    expect(a.pending.size).toBe(2);
    a.runUntil(100000);
    expect(a.fired.sort((x, y) => x - y)).toEqual([6000, 60000]);
  });

  it('after a timer reset the old alarms never ring', () => {
    const a = fakeAudio();
    const m = new AlarmManager(a.schedule);
    m.arm(7, [5000, 50000]);
    m.sync(null, false); // plan cleared (타이머 초기화 / 전체 초기화)
    a.runUntil(100000);
    expect(a.fired).toEqual([]);
    expect(m.key).toBeNull();
  });

  it('stopping or replacing the plan cancels its alarms; the running plan keeps them', () => {
    const a = fakeAudio();
    const m = new AlarmManager(a.schedule);
    m.arm(7, [5000, 50000]);
    m.sync(7, false);
    expect(a.pending.size).toBe(2);
    m.sync(7, true); // 타이머 중지
    expect(a.pending.size).toBe(0);
    m.arm(8, [9000]);
    m.sync(9, false); // recalculated plan (new createdAt) → old key cancelled
    expect(a.pending.size).toBe(0);
  });
});

describe('sync status', () => {
  it('levels by time since the re-identified blink', () => {
    expect(syncStatus(null, 0).level).toBe('none');
    expect(syncStatus(A, anchor.tickTime0 + 60_000).level).toBe('good');
    expect(syncStatus(A, anchor.tickTime0 + (SYNC_LIMITS.goodS + 60) * 1000).level).toBe('caution');
    expect(syncStatus(A, anchor.tickTime0 + (SYNC_LIMITS.cautionS + 60) * 1000).level).toBe('uncertain');
    expect(syncStatus({ ...A, matches: 3 }, anchor.tickTime0).level).toBe('uncertain');
  });
});

describe('recalculation before the 1st A uses the current time, not the old countdown', () => {
  const target = anchor.counter + 2 * 300 + pressToGeneration(cfg); // reachable: 300 ticks after the anchor
  it('same target, same press times when still reachable (the game kept ticking, the plan is unchanged)', () => {
    const first = planForTarget({ ...anchor }, cfg, target, anchor.tickTime0 + 10_000);
    const r = recalcTiming(A, cfg, target, anchor.tickTime0 + 60_000, 30_000);
    expect(r.kind).toBe('same-target');
    if (r.kind !== 'same-target') return;
    expect(r.plan.press1Time).toBe(first.plan!.press1Time);
    expect(r.plan.targetCounter).toBe(target);
    // the 1st A is still in the future with the required lead
    expect(r.plan.press1Time).toBeGreaterThanOrEqual(anchor.tickTime0 + 60_000 + 30_000);
    // the press sits on a tick boundary: just before it, the counter (which advances on its own) equals c1
    expect(counterAt(anchor, cfg, r.plan.press1Time - 1)).toBe(r.plan.c1);
  });

  it('target already passed → a new target is required (never "reset the number")', () => {
    const late = anchor.tickTime0 + 300 * period; // the planned 1st A time has passed
    const r = recalcTiming(A, cfg, target, late, 30_000);
    expect(r.kind).toBe('need-new-target');
    if (r.kind === 'need-new-target') expect(r.currentCounter).toBe(counterAt(anchor, cfg, late));
  });

  it('stale or ambiguous sync → re-identify instead of trusting the old anchor', () => {
    const r = recalcTiming(A, cfg, target, anchor.tickTime0 + (SYNC_LIMITS.cautionS + 1) * 1000, 30_000);
    expect(r.kind).toBe('need-reident');
    expect(recalcTiming(null, cfg, target, 0, 0).kind).toBe('need-reident');
  });
});

describe('mistake situations', () => {
  it('A: app-only mistake, game still on the 1st-A box → keep data, cancel alarms, recalc', () => {
    const d = diagnose(true, 'lakeBox');
    expect(d.situation).toBe('A');
    expect(d.recoverable).toBe(true);
    expect(d.actions).toEqual(expect.arrayContaining(['cancel-alarms', 'recalc']));
    expect(d.actions).not.toContain('invalidate-rng');
    // a Switch press that did not advance the box is the same situation
    expect(diagnose(false, 'lakeBox').situation).toBe('A');
  });

  it('B: 1st A already in the game → stop, no verified recovery, restart from the save', () => {
    const d = diagnose(false, 'professorBox');
    expect(d.situation).toBe('B');
    expect(d.recoverable).toBe(false);
    expect(d.verified).toBe(false);
    expect(d.actions).toContain('cancel-alarms');
    expect(d.actions).not.toContain('recalc');
  });

  it('C: 2nd A missed → stop, no verified recovery', () => {
    const d = diagnose(false, 'afterA2');
    expect(d.situation).toBe('C');
    expect(d.recoverable).toBe(false);
    expect(d.actions).toContain('cancel-alarms');
    expect(d.steps.join(' ')).toContain('다시 시작');
  });

  it('D: game restarted → RNG data invalid, settings kept', () => {
    const d = diagnose(false, 'restarted');
    expect(d.situation).toBe('D');
    expect(d.actions).toContain('invalidate-rng');
    expect(d.steps.join(' ')).toContain('설정은 그대로');
  });
});

describe('granular resets keep the settings', () => {
  const session = { seed: { state: [1, 2, 3, 4], blinks: [1, 2] }, anchor: { a: 1 }, target: { t: 1 }, plan: { p: 1 }, calibrations: [{ x: 1 }], outcomes: [{ y: 1 }] };
  const cases: [ResetScope, string[]][] = [
    ['timer', ['plan']],
    ['target', ['target', 'plan']],
    ['reident', ['anchor', 'plan']],
    ['seed', ['seed', 'anchor', 'target', 'plan']],
    ['all', ['seed', 'anchor', 'target', 'plan']],
    ['camera', []],
  ];
  for (const [scope, cleared] of cases) {
    it(`${scope}: clears exactly ${cleared.join(', ') || 'no session data'}`, () => {
      const p = resetPatch(scope, session) as Record<string, unknown>;
      expect(Object.keys(p).sort()).toEqual([...cleared].sort());
      for (const k of cleared) expect(p[k]).toBeNull();
      // history and every setting are never part of a reset patch
      expect(p).not.toHaveProperty('calibrations');
      expect(p).not.toHaveProperty('outcomes');
      for (const k of Object.keys(DEFAULT_SETTINGS)) expect(p).not.toHaveProperty(k);
      expect(RESET_INFO[scope].deletes.length).toBeGreaterThan(0);
      expect(RESET_INFO[scope].keeps.length).toBeGreaterThan(0);
    });
  }
  it('blinks: drops the stored blink record but keeps the seed value', () => {
    const p = resetPatch('blinks', session) as { seed: { state: number[]; blinks?: unknown } };
    expect(p.seed.state).toEqual([1, 2, 3, 4]);
    expect(p.seed.blinks).toBeUndefined();
  });
  it('side effects: timer-type resets cancel alarms; camera reset only touches the camera', () => {
    expect(resetEffects('timer')).toEqual({ cancelAlarms: true, clearCapture: false, resetCamera: false });
    expect(resetEffects('camera')).toEqual({ cancelAlarms: false, clearCapture: false, resetCamera: true });
    expect(resetEffects('all').cancelAlarms).toBe(true);
    expect(resetEffects('all').clearCapture).toBe(true);
  });
});

describe('countdown display', () => {
  it('long waits stay on one line as h:mm:ss.mmm', async () => {
    const { fmtCountdown } = await import('../src/lib/time');
    expect(fmtCountdown(6039327)).toBe('1:40:39.327');
    expect(fmtCountdown(65_432)).toBe('1:05.432');
    expect(fmtCountdown(4_005)).toBe('4.005');
  });
});
