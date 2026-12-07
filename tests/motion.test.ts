/**
 * Idle-motion handling (stretch / touching legs / face leaving the eye box) and the live
 * picture-quality checks. Idle motions are simulated as long closed stretches (0.8–2.5 s)
 * placed between real blinks; the seed must still be the true one, and never a wrong one.
 */
import { describe, expect, it } from 'vitest';
import { BlinkDetector, DEFAULT_DETECTOR, captureComplete, cleanSegmentStart } from '../src/vision/blinkDetector';
import { QualityMonitor } from '../src/vision/quality';
import { robustRecov } from '../src/core/robust';
import { Xorshift, isBlinkRand } from '../src/core/xorshift';
import type { GrayImage } from '../src/vision/match';

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function feed(det: BlinkDetector, win: [number, number][], end: number, fps = 30) {
  for (let t = 0; t < end; t += 1000 / fps) det.push(win.some(([a, b]) => t >= a && t <= b) ? 0.3 : 0.98, t);
}

describe('BlinkDetector idle motion', () => {
  it('a long closed stretch is removed, detection pauses, and the next blink is flagged', () => {
    const det = new BlinkDetector({ ...DEFAULT_DETECTOR }, 0);
    // blink at 1 s, idle motion 3–4.5 s, blink at 6.1 s
    feed(det, [[1000, 1120], [3000, 4500], [6100, 6220]], 8000);
    expect(det.motions).toBe(1);
    expect(det.blinks.map((b) => Math.round(b.time / 100))).toEqual([10, 61]);
    const after = det.blinks[1];
    expect(after.afterMotion).toBe(true);
    expect(after.intervalUncertain).toBe(true);
    // interval is measured from the last real blink, not from the motion
    expect(after.interval).toBe(Math.round(5.1 / 1.017));
  });

  it('a double blink is not mistaken for a motion', () => {
    const det = new BlinkDetector({ ...DEFAULT_DETECTOR }, 0);
    feed(det, [[1000, 1150], [1420, 1570]], 3000);
    expect(det.motions).toBe(0);
    expect(det.blinks).toHaveLength(1);
    expect(det.blinks[0].type).toBe(1);
  });

  it('seed is still the true one when idle motions happen between blinks (never wrong)', () => {
    const out = { ok: 0, fail: 0, WRONG: 0 };
    for (let n = 1; n <= 20; n++) {
      const seed = (n * 2654435761) >>> 0;
      const rnd = lcg(seed);
      const st = [seed, seed * 7 + 1, seed ^ 0xdeadbeef, 0x9e3779b9 ^ seed].map((x) => x >>> 0);
      const x = Xorshift.fromState(st);
      const win: [number, number][] = [];
      let tick = 0;
      let nb = 0;
      const blinkTicks: number[] = [];
      while (nb < 42) {
        tick++;
        const r = x.next();
        if (isBlinkRand(r)) {
          nb++;
          const t0 = tick * 1018;
          blinkTicks.push(tick);
          win.push([t0, t0 + 120]);
          if (r & 1) win.push([t0 + 400, t0 + 520]);
        }
      }
      // 1–3 idle motions in gaps of ≥ 4 ticks between blinks, not overlapping any blink
      const motions = 1 + (n % 3);
      let placed = 0;
      for (let i = 5; i < blinkTicks.length - 1 && placed < motions; i += 9) {
        const gap = blinkTicks[i + 1] - blinkTicks[i];
        if (gap < 4) continue;
        const start = blinkTicks[i] * 1018 + 1200;
        const len = 800 + rnd() * 1700;
        if (start + len + 500 > blinkTicks[i + 1] * 1018) continue;
        win.push([start, start + len]);
        placed++;
      }
      const det = new BlinkDetector({ ...DEFAULT_DETECTOR }, 0);
      feed(det, win, tick * 1018 + 2000);
      expect(det.motions).toBe(placed);
      const obs = det.blinks.slice(0, 40);
      const res = robustRecov(obs, 0);
      if (!res.ok) {
        out.fail++;
        continue;
      }
      const k = Math.round(obs[obs.length - 1].time / 1018);
      const truth = Xorshift.fromState(st).advance(k - 1).getState();
      out[res.state!.join() === truth.join() ? 'ok' : 'WRONG']++;
    }
    console.log('idle-motion simulation:', out);
    expect(out.WRONG).toBe(0);
    expect(out.ok).toBe(20);
  });
});

describe('idle motion that hides a real blink', () => {
  it('never yields a wrong seed (it may fail and ask for a re-measure)', () => {
    const out = { ok: 0, fail: 0, WRONG: 0 };
    for (let n = 1; n <= 30; n++) {
      const seed = (n * 40503 + 977) >>> 0;
      const st = [seed, seed * 3 + 5, seed ^ 0x12345678, 0x7f4a7c15 ^ seed].map((x) => x >>> 0);
      const x = Xorshift.fromState(st);
      const win: [number, number][] = [];
      let tick = 0;
      const blinkTicks: number[] = [];
      while (blinkTicks.length < 44) {
        tick++;
        const r = x.next();
        if (isBlinkRand(r)) {
          blinkTicks.push(tick);
          win.push([tick * 1018, tick * 1018 + 120]);
          if (r & 1) win.push([tick * 1018 + 400, tick * 1018 + 520]);
        }
      }
      // motion covering blink #(10 + n % 20) completely
      const hb = blinkTicks[10 + (n % 20)] * 1018;
      win.push([hb - 400, hb + 900]);
      const det = new BlinkDetector({ ...DEFAULT_DETECTOR }, 0);
      feed(det, win, tick * 1018 + 2000);
      const obs = det.blinks.slice(0, 40);
      const res = robustRecov(obs, 0);
      if (!res.ok) {
        out.fail++;
        continue;
      }
      const k = Math.round(obs[obs.length - 1].time / 1018);
      const truth = Xorshift.fromState(st).advance(k - 1).getState();
      out[res.state!.join() === truth.join() ? 'ok' : 'WRONG']++;
    }
    console.log('hidden-blink simulation:', out);
    expect(out.WRONG).toBe(0);
  });
});

describe('extended measurement after a hidden blink', () => {
  it('keeps measuring after the motion and recovers the true seed from the clean part', () => {
    const out = { ok: 0, fail: 0, WRONG: 0 };
    let maxBlinks = 0;
    for (let n = 1; n <= 20; n++) {
      const seed = (n * 7919 + 104729) >>> 0;
      const st = [seed, seed * 5 + 3, seed ^ 0x0badf00d, 0x6a09e667 ^ seed].map((x) => x >>> 0);
      const x = Xorshift.fromState(st);
      const win: [number, number][] = [];
      let tick = 0;
      const blinkTicks: number[] = [];
      while (blinkTicks.length < 100) {
        tick++;
        const r = x.next();
        if (isBlinkRand(r)) {
          blinkTicks.push(tick);
          win.push([tick * 1018, tick * 1018 + 120]);
          if (r & 1) win.push([tick * 1018 + 400, tick * 1018 + 520]);
        }
      }
      const hb = blinkTicks[3 + n] * 1018; // the motion hides blink #4..#23
      win.push([hb - 400, hb + 900]);
      const det = new BlinkDetector({ ...DEFAULT_DETECTOR }, 0);
      // feed until the capture would stop (captureComplete + last blink classified)
      for (let t = 0; t < tick * 1018; t += 1000 / 30) {
        det.push(win.some(([a, b]) => t >= a && t <= b) ? 0.3 : 0.98, t);
        const bl = det.blinks;
        if (captureComplete(bl, 40, det.motions) && t - bl[bl.length - 1].time > 750) break;
      }
      const obs = det.blinks.slice();
      maxBlinks = Math.max(maxBlinks, obs.length);
      let res = robustRecov(obs, 0);
      let used = obs;
      if (!res.ok) {
        used = obs.slice(cleanSegmentStart(obs));
        res = robustRecov(used, 0);
      }
      if (!res.ok) {
        out.fail++;
        continue;
      }
      const k = Math.round(used[used.length - 1].time / 1018);
      const truth = Xorshift.fromState(st).advance(k - 1).getState();
      out[res.state!.join() === truth.join() ? 'ok' : 'WRONG']++;
    }
    console.log('extended measurement:', out, 'longest record', maxBlinks);
    expect(out.WRONG).toBe(0);
    expect(out.ok).toBe(20);
  });
});

function img(mean: number, amp: number): GrayImage {
  const w = 20;
  const h = 14;
  const data = new Float32Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = mean + (i % 2 ? amp : -amp);
  return { w, h, data };
}

describe('QualityMonitor', () => {
  const good = img(120, 40);
  it('flags nothing for a steady, bright open eye', () => {
    const q = new QualityMonitor();
    let r;
    for (let t = 0; t < 3000; t += 33) r = q.push(good, { score: 0.98, x: 2, y: 2 }, t, 0.9, 30);
    expect(r!.issues).toEqual([]);
  });
  it('flags motion, then lost, for a long hidden eye', () => {
    const q = new QualityMonitor();
    for (let t = 0; t < 1000; t += 33) q.push(good, { score: 0.98, x: 2, y: 2 }, t, 0.9, 30);
    let r;
    for (let t = 1000; t < 1900; t += 33) r = q.push(good, { score: 0.4, x: 2, y: 2 }, t, 0.9, 30);
    expect(r!.issues).toContain('motion');
    for (let t = 1900; t < 4500; t += 33) r = q.push(good, { score: 0.4, x: 2, y: 2 }, t, 0.9, 30);
    expect(r!.issues).toContain('lost');
  });
  it('flags shake, darkness, low fps and low margin', () => {
    const q = new QualityMonitor();
    let r;
    for (let t = 0; t < 1500; t += 33) r = q.push(good, { score: 0.98, x: (t / 33) % 2 ? 0 : 5, y: 2 }, t, 0.9, 30);
    expect(r!.issues).toContain('shake');
    const q2 = new QualityMonitor();
    for (let t = 0; t < 1500; t += 33) r = q2.push(img(15, 2), { score: 0.91, x: 2, y: 2 }, t, 0.9, 12);
    expect(r!.issues).toEqual(expect.arrayContaining(['dark', 'lowfps', 'margin']));
  });
});
