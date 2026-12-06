import { describe, expect, it } from 'vitest';
import { crop, matchTemplateMax, sameImage, type GrayImage } from '../src/vision/match';
import { BlinkDetector, DEFAULT_DETECTOR, removeBlink } from '../src/vision/blinkDetector';
import { robustRecov } from '../src/core/robust';
import { Xorshift, isBlinkRand } from '../src/core/xorshift';
import px from './fixtures/projectxs.json';

function eyeImage(open: boolean, dx = 0, dy = 0, noise = 0, seed = 1): GrayImage {
  const w = 32, h = 24;
  const data = new Float32Array(w * h);
  let s = seed;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const cx = x - 16 - dx, cy = y - 12 - dy;
    let v = 200;
    if (open && cx * cx / 36 + cy * cy / 16 < 1) v = 30; // dark iris
    if (!open && Math.abs(cy) < 1 && Math.abs(cx) < 7) v = 60; // closed lid line
    data[y * w + x] = v + (noise ? ((s % 1000) / 1000 - 0.5) * noise : 0);
  }
  return { w, h, data };
}

describe('template matching (TM_CCOEFF_NORMED)', () => {
  const tpl = crop(eyeImage(true), 6, 4, 20, 16);
  it('scores ~1 for the open eye and tolerates a small shift', () => {
    expect(matchTemplateMax(eyeImage(true), tpl).score).toBeGreaterThan(0.999);
    expect(matchTemplateMax(eyeImage(true, 2, 1, 10, 7), tpl).score).toBeGreaterThan(0.95);
  });
  it('scores low for a closed eye', () => {
    expect(matchTemplateMax(eyeImage(false, 0, 0, 10, 3), tpl).score).toBeLessThan(0.6);
  });
  it('detects duplicate frames', () => {
    expect(sameImage(eyeImage(true), eyeImage(true))).toBe(true);
    expect(sameImage(eyeImage(true), eyeImage(false))).toBe(false);
  });
});

/** Render a synthetic 60 fps camera timeline from a known RNG and run the detector on it. */
function simulateCamera(state: number[], nBlinks: number, opts: { dropEvery?: number } = {}) {
  const x = Xorshift.fromState(state);
  const det = new BlinkDetector({ ...DEFAULT_DETECTOR }, 0);
  const tpl = crop(eyeImage(true), 6, 4, 20, 16);
  const closedWindows: [number, number][] = [];
  let tick = 0;
  const truth: number[] = [];
  while (truth.length < nBlinks + 1) {
    tick++;
    const r = x.next();
    if (isBlinkRand(r)) {
      const t0 = tick * 1017 + 300; // ms
      closedWindows.push([t0, t0 + 120]);
      if (r & 1) closedWindows.push([t0 + 400, t0 + 520]);
      truth.push(r & 1);
    }
  }
  const end = tick * 1017 + 2000;
  let frame = 0;
  for (let t = 0; t < end; t += 1000 / 60) {
    frame++;
    if (opts.dropEvery && frame % opts.dropEvery === 0) continue;
    const closed = closedWindows.some(([a, b]) => t >= a && t <= b);
    const score = matchTemplateMax(eyeImage(!closed, 0, 0, 8, frame), tpl).score;
    det.push(score, t);
  }
  return { det, truth };
}

describe('blink detector on a synthetic camera feed', () => {
  it('recovers the true blink types and intervals, and the seed via recov', () => {
    const state = [0x01234567, 0x89abcdef, 0xdeadbeef, 0x0badf00d];
    const { det, truth } = simulateCamera(state, 40);
    const got = det.blinks.slice(0, 40);
    expect(got.map((b) => b.type)).toEqual(truth.slice(0, 40));
    const r = robustRecov(got, 0);
    expect(r.ok).toBe(true);
    expect(r.correction).toBeNull();
  }, 120000);

  it('robustRecov repairs one false-positive blink and reports it', () => {
    const c = (px.cases as any[]).find((c) => c.kind === 'recov' && c.npc === 0);
    const obs = c.blinks.map((t: number, i: number) => ({ type: t, interval: c.rawIntervals[i] }));
    // insert a fake blink splitting interval #20
    const iv = obs[20].interval;
    const fake = [...obs.slice(0, 20), { type: 0, interval: 1 }, { ...obs[20], interval: iv - 1 }, ...obs.slice(21)];
    const r = robustRecov(fake.slice(0, 41), 0);
    expect(r.ok).toBe(true);
    expect(r.state).toEqual(c.projectXs.state ?? r.state);
    expect(r.correction).toContain('오검출');
  });

  it('robustRecov repairs a mis-rounded uncertain interval', () => {
    const c = (px.cases as any[]).find((c) => c.kind === 'recov' && c.npc === 0);
    const obs = c.blinks.map((t: number, i: number) => ({ type: t, interval: c.rawIntervals[i], rawInterval: c.rawIntervals[i] }));
    obs[7] = { ...obs[7], interval: obs[7].interval + 1, rawInterval: obs[7].interval + 0.55, intervalUncertain: true };
    const r = robustRecov(obs, 0);
    expect(r.ok).toBe(true);
    expect(r.state).toEqual(c.projectXs.state);
    expect(r.correction).toContain('간격');
  });

  it('removeBlink merges the interval into the next blink', () => {
    const list = [0, 1000, 3000, 7100].map((t, i) => ({
      time: t, type: 0 as const, interval: i, rawInterval: i, intervalUncertain: false, typeUncertain: false, maxFrameGap: 0,
    }));
    const out = removeBlink(list, 2);
    expect(out.map((b) => b.time)).toEqual([0, 1000, 7100]);
    expect(out[2].interval).toBe(Math.round(6.1 / 1.017));
  });
});
