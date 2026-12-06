/**
 * Camera-noise simulation at the detector level: 30 fps, frame-time jitter, dropped frames,
 * real tick 1.018 s vs Project_Xs' 1.017 divisor. Measures how often the seed is recovered
 * and asserts that a WRONG seed is never accepted.
 */
import { describe, expect, it } from 'vitest';
import { BlinkDetector, DEFAULT_DETECTOR } from '../src/vision/blinkDetector';
import { robustRecov } from '../src/core/robust';
import { Xorshift, isBlinkRand } from '../src/core/xorshift';

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function run(seed: number, fps: number, jitterMs: number, dropRate: number) {
  const rnd = lcg(seed);
  const st = [seed, seed * 7 + 1, seed ^ 0xdeadbeef, 0x9e3779b9 ^ seed].map((x) => x >>> 0);
  const x = Xorshift.fromState(st);
  const win: [number, number][] = [];
  const rolls: number[] = [];
  let tick = 0;
  let nb = 0;
  while (nb < 42) {
    tick++;
    const r = x.next();
    rolls.push(r);
    if (isBlinkRand(r)) {
      nb++;
      const t0 = tick * 1018;
      const dur = 100 + rnd() * 80;
      win.push([t0, t0 + dur]);
      if (r & 1) win.push([t0 + 380 + rnd() * 70, t0 + 380 + 70 + dur]);
    }
  }
  const det = new BlinkDetector({ ...DEFAULT_DETECTOR }, 0);
  for (let t = 0; t < tick * 1018 + 2000; t += 1000 / fps) {
    if (rnd() < dropRate) continue;
    const ft = t + (rnd() * 2 - 1) * jitterMs;
    const closed = win.some(([a, b]) => ft >= a && ft <= b);
    det.push(closed ? 0.3 : 0.98, ft);
  }
  const obs = det.blinks.slice(0, 40);
  const res = robustRecov(obs, 0);
  if (!res.ok) return 'fail';
  // truth: the state before roll #k where k is the tick of the 40th observed blink
  const k = Math.round(obs[obs.length - 1].time / 1018);
  const truth = Xorshift.fromState(st).advance(k - 1).getState();
  return res.state!.join() === truth.join() ? 'ok' : 'WRONG';
}

describe('camera-noise simulation', () => {
  for (const [fps, jitter, drop] of [[60, 5, 0], [30, 10, 0.02], [30, 25, 0.05]] as const) {
    it(`${fps}fps jitter±${jitter}ms drop ${drop * 100}%: no wrong seed, high success`, () => {
      const out = { ok: 0, fail: 0, WRONG: 0 };
      for (let s = 1; s <= 25; s++) out[run(s * 2654435761, fps, jitter, drop)]++;
      console.log(`noise ${fps}fps ±${jitter}ms drop ${drop}:`, out);
      expect(out.WRONG).toBe(0);
      expect(out.ok).toBeGreaterThanOrEqual(20);
    });
  }
});
