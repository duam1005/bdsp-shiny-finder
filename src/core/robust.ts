/**
 * Seed recovery that tolerates a few camera mis-detections.
 * Every candidate is accepted ONLY if recov()'s full validation passes (all observed blinks are
 * blinks of the right type, and the observed character never blinks in between), so a
 * correction can never produce an unvalidated seed. Each applied correction is reported.
 */
import { recov, type RecoverResult } from './recover';

export interface ObservedBlink {
  type: 0 | 1;
  interval: number;
  rawInterval?: number;
  intervalUncertain?: boolean;
  typeUncertain?: boolean;
}

export interface RobustResult extends RecoverResult {
  correction: string | null;
  trials: number;
}

const MAX_TRIALS = 600;

export function robustRecov(obs: ObservedBlink[], npc = 0): RobustResult {
  let trials = 0;
  const attempt = (o: ObservedBlink[]) => {
    trials++;
    return recov(o.map((b) => b.type), o.map((b) => b.interval), npc);
  };
  const first = attempt(obs);
  if (first.ok || first.failure === 'too-few-blinks') return { ...first, correction: null, trials };

  // 1) uncertain intervals: try the other rounding (combinations, nearest-to-.5 first)
  const unc = obs
    .map((b, i) => ({ i, b }))
    .filter(({ i, b }) => i > 0 && b.intervalUncertain)
    .sort((a, b) => fracDist(a.b) - fracDist(b.b))
    .slice(0, 8);
  for (let mask = 1; mask < 1 << unc.length && trials < MAX_TRIALS; mask++) {
    const o = obs.map((b) => ({ ...b }));
    const changed: string[] = [];
    unc.forEach(({ i, b }, j) => {
      if (mask & (1 << j)) {
        const alt = altRound(b);
        if (alt >= 1) {
          o[i].interval = alt;
          changed.push(`#${i + 1} 간격 ${b.interval}→${alt}`);
        }
      }
    });
    const r = attempt(o);
    if (r.ok) return { ...r, correction: `불확실 간격 보정: ${changed.join(', ')}`, trials };
  }

  // 2) uncertain blink types: flip one at a time
  for (let i = 0; i < obs.length && trials < MAX_TRIALS; i++) {
    if (!obs[i].typeUncertain) continue;
    const o = obs.map((b) => ({ ...b }));
    o[i].type = (1 - o[i].type) as 0 | 1;
    const r = attempt(o);
    if (r.ok) return { ...r, correction: `#${i + 1} 깜빡임 유형 반전`, trials };
  }

  // 3) one false-positive blink: drop it and merge its interval into the next one
  for (let i = 1; i < obs.length - 1 && trials < MAX_TRIALS; i++) {
    const o = obs.map((b) => ({ ...b }));
    o[i + 1].interval += o[i].interval;
    o.splice(i, 1);
    const r = attempt(o);
    if (r.ok) return { ...r, correction: `#${i + 1} 깜빡임을 오검출로 제외`, trials };
  }
  // 4) last resort: any single interval ±1 or any single type flip (unflagged errors)
  for (let i = 1; i < obs.length && trials < MAX_TRIALS; i++) {
    for (const dlt of [1, -1]) {
      if (obs[i].interval + dlt < 1) continue;
      const o = obs.map((b) => ({ ...b }));
      o[i].interval += dlt;
      const r = attempt(o);
      if (r.ok) return { ...r, correction: `#${i + 1} 간격 ${obs[i].interval}→${obs[i].interval + dlt} (표시 없던 오류)`, trials };
    }
  }
  for (let i = 0; i < obs.length && trials < MAX_TRIALS; i++) {
    if (obs[i].typeUncertain) continue;
    const o = obs.map((b) => ({ ...b }));
    o[i].type = (1 - o[i].type) as 0 | 1;
    const r = attempt(o);
    if (r.ok) return { ...r, correction: `#${i + 1} 깜빡임 유형 반전 (표시 없던 오류)`, trials };
  }
  return { ...first, correction: null, trials };
}

function altRound(b: ObservedBlink): number {
  if (b.rawInterval === undefined) return b.interval + 1;
  return b.rawInterval >= b.interval ? b.interval + 1 : b.interval - 1;
}
function fracDist(b: ObservedBlink): number {
  if (b.rawInterval === undefined) return 0.5;
  return Math.abs(Math.abs(b.rawInterval - Math.round(b.rawInterval)) - 0.5);
}
