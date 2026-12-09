import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { BOXES, STEP, TIMING_STEPS, ROLE_BADGE, countdownSteps, conflictingBoxes, imageKey, lineKey } from '../src/content/timingScenes';
import { PROJECT_XS_STARTER, planFromTicks, pressToGeneration } from '../src/core/starterTimeline';

const srcFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? srcFiles(join(dir, d.name)) : [join(dir, d.name)]));

describe('A-button sequence (Project_Xs starter.py order)', () => {
  it('order: measure → 1st A → professor box → 2nd A → Starly → briefcase', () => {
    expect(TIMING_STEPS.map((s) => s.id)).toEqual(['measure', 'a1', 'a1after', 'a2', 'a2after', 'final']);
  });

  it('the 1st A is pressed on the same box that was measured (no press while measuring)', () => {
    expect(STEP.measure.box).toBe(STEP.a1.box);
    expect(STEP.measure.role).toBe('measure');
    expect(STEP.measure.press).toBeNull();
    expect(ROLE_BADGE.measure.text).toContain('A를 누르지 않습니다');
  });

  it('the 2nd A is pressed on the box that appears after the 1st A — not on the Starly scene', () => {
    // starter.py: before press 1 → next message 'I heard them say professor...'; after press 1 → next "What's going on?!"
    expect(STEP.a1after.box).toBe('professorBox');
    expect(STEP.a2.box).toBe('professorBox');
    expect(STEP.a1after.enLine).toContain('I heard them say professor');
    expect(STEP.a1.enLine).toContain('I heard them say professor');
    expect(STEP.a2.enLine).toContain("What's going on?!");
    expect(STEP.a2after.enLine).toContain("What's going on?!");
    expect(STEP.a2after.box).not.toBe(STEP.a2.box);
    expect(STEP.a2.action).toContain('찌르꼬는 이 A 뒤에');
  });

  it('2nd A and the starter confirmation are different steps; the confirmation is not timed', () => {
    expect(STEP.final.box).toBe('briefcase');
    expect(STEP.final.press).toBeNull();
    expect(STEP.final.role).toBe('untimed');
    expect(STEP.a2.box).not.toBe(STEP.final.box);
  });

  it('countdown phases never show the eye-measurement step', () => {
    for (const p of ['before1', 'between', 'done'] as const) {
      const s = countdownSteps(p);
      expect(STEP[s.now].role).not.toBe('measure');
      if (s.next) expect(STEP[s.next].role).not.toBe('measure');
    }
    expect(countdownSteps('before1').now).toBe('a1');
    expect(countdownSteps('between').now).toBe('a2');
    expect(countdownSteps('done')).toEqual({ now: 'a2after', next: 'final' });
  });
});

describe('guide matches the timing engine', () => {
  it('exactly two timed presses, and the engine produces exactly two press times', () => {
    expect(TIMING_STEPS.filter((s) => s.press !== null).map((s) => s.press)).toEqual([1, 2]);
    const anchor = { state: [0x12345678, 0x9abcdef0, 0x0fedcba9, 0x87654321] as [number, number, number, number], counter: 0, tickTime0: 0 };
    const plan = planFromTicks(anchor, PROJECT_XS_STARTER, 50);
    expect(Number.isFinite(plan.press1Time)).toBe(true);
    expect(Number.isFinite(plan.press2Time)).toBe(true);
    expect(plan.press2Time).toBeGreaterThan(plan.press1Time);
    // 2nd A happens during the Starly blink events that start after the 1st A
    const p2 = plan.events.filter((e) => e.isPress2);
    expect(p2.length).toBe(1);
    expect(p2[0].index).toBe(PROJECT_XS_STARTER.press2Event);
    // generation = 1st A counter + delay1 + Starly events up to the 2nd A + delay2 (no extra timed press for the confirmation)
    expect(plan.targetCounter).toBe(plan.c1 + pressToGeneration(PROJECT_XS_STARTER));
    expect(pressToGeneration(PROJECT_XS_STARTER)).toBe(41 + 11 + 48);
  });
});

describe('Korean line and real picture always belong to the same screen', () => {
  it('photo and line are stored per box (one screen), so a card cannot pair a line with another screen’s photo', () => {
    for (const s of TIMING_STEPS) {
      expect(imageKey(s.box, '모부기')).toContain(s.box);
      expect(lineKey(s.box, '모부기')).toContain(s.box);
    }
    // per-starter confirmation screens
    expect(imageKey('briefcase', '모부기')).not.toBe(imageKey('briefcase', '팽도리'));
  });

  it('no unverified Korean in-game text and no unverified or generated pictures are built in', () => {
    const mod = readFileSync('src/content/timingScenes.ts', 'utf8');
    const comp = readFileSync('src/components/TimingScene.tsx', 'utf8');
    expect(mod).not.toMatch(/https?:\/\//);
    expect(comp).not.toMatch(/https?:\/\//);
    expect(comp).not.toMatch(/<svg/);
    // no component draws a mock game dialogue any more
    for (const f of srcFiles('src')) expect(readFileSync(f, 'utf8')).not.toContain('MockScreen');
    // every step says what is unverified
    for (const s of TIMING_STEPS) expect(s.unverified.length).toBeGreaterThan(0);
    for (const b of Object.values(BOXES)) expect(b.label.length).toBeGreaterThan(0);
  });

  it('the same photo in two different screens is flagged', () => {
    const store: Record<string, string> = { [imageKey('lakeBox', '모부기')]: 'data:same' };
    const read = (k: string) => store[k] ?? '';
    expect(conflictingBoxes('data:same', 'professorBox', '모부기', read)).toEqual(['lakeBox']);
    expect(conflictingBoxes('data:other', 'professorBox', '모부기', read)).toEqual([]);
    expect(conflictingBoxes('data:same', 'lakeBox', '모부기', read)).toEqual([]);
  });

  it('screens use the right steps', () => {
    const lake = readFileSync('src/components/steps/LakeStep.tsx', 'utf8');
    const countdown = readFileSync('src/components/steps/CountdownStep.tsx', 'utf8');
    expect(lake).toContain('<TimingScene step="measure"');
    expect(countdown).toContain('countdownSteps(live.phase)');
    expect(countdown).not.toContain('step="measure"');
  });
});
