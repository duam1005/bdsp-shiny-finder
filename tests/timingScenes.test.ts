import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  SCENE_ROLE, ROLE_BADGE, countdownScene, remoteRef, REMOTE_REFS, REMOTE_EXPIRES, conflictingScenes, imageKey,
} from '../src/content/timingScenes';

describe('timing scenes: eye measurement vs A press are never mixed up', () => {
  it('countdown phases only ever show A-press / final scenes', () => {
    expect(countdownScene('before1')).toBe('a1');
    expect(countdownScene('between')).toBe('a2');
    expect(countdownScene('done')).toBe('final');
    for (const p of ['before1', 'between', 'done'] as const) expect(SCENE_ROLE[countdownScene(p)]).not.toBe('measure');
  });

  it('roles and badges', () => {
    expect(SCENE_ROLE.measure).toBe('measure');
    expect(SCENE_ROLE.a1).toBe('press');
    expect(SCENE_ROLE.a2).toBe('press');
    expect(ROLE_BADGE.measure.text).toContain('A를 누르지 않습니다');
    expect(ROLE_BADGE.press.text).toContain('A');
  });

  it('measurement and press scenes use different reference images', () => {
    const t = REMOTE_EXPIRES - 1;
    const m = remoteRef('measure', '모부기', t);
    expect(m).not.toBe('');
    for (const s of ['a1', 'a2', 'final'] as const) expect(remoteRef(s, '모부기', t)).not.toBe(m);
    expect(remoteRef('a2', '모부기', t)).toBe(''); // no verified capture: diagram + own capture only
    const urls = Object.values(REMOTE_REFS);
    expect(new Set(urls).size).toBe(urls.length);
    expect(remoteRef('final', '불꽃숭이', t)).toBe(REMOTE_REFS['불꽃숭이']);
  });

  it('expired hot-links fall back to the diagram', () => {
    expect(remoteRef('a1', '모부기', REMOTE_EXPIRES)).toBe('');
  });

  it('flags the same photo saved for eye measurement and an A scene', () => {
    const store: Record<string, string> = { [imageKey('measure', '모부기')]: 'data:same' };
    const read = (k: string) => store[k] ?? '';
    expect(conflictingScenes('data:same', 'a1', '모부기', read)).toEqual(['measure']);
    expect(conflictingScenes('data:other', 'a1', '모부기', read)).toEqual([]);
    expect(conflictingScenes('data:same', 'measure', '모부기', read)).toEqual([]);
  });

  it('screens wire the right scenes', () => {
    const lake = readFileSync('src/components/steps/LakeStep.tsx', 'utf8');
    const countdown = readFileSync('src/components/steps/CountdownStep.tsx', 'utf8');
    const eye = readFileSync('src/components/steps/EyeStep.tsx', 'utf8');
    expect(lake).toContain('<TimingScene scene="measure"');
    expect(lake).not.toMatch(/TimingScene scene="(a1|a2|final)"/);
    expect(countdown).toContain('scene={countdownScene(live.phase)}');
    expect(countdown).not.toContain('scene="measure"');
    expect(eye).not.toContain('TimingScene'); // room (seed) step: player's eye, not the lake scene
  });
});
