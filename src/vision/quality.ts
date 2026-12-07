/**
 * Live "is the picture good enough?" checks shown as warnings while measuring.
 * These are heuristics for the camera picture only — they do not change the blink data
 * (idle motions are removed by BlinkDetector itself). Thresholds were chosen on synthetic
 * images and the fake-camera test; they still need tuning on a real TV + iPhone.
 */
import type { GrayImage, MatchResult } from './match';

export type QualityIssue =
  | 'motion' // eye not visible for longer than a blink: idle motion (stretch, touching legs) or face moving
  | 'lost' // eye not visible for several seconds: box no longer on the eye
  | 'shake' // matched eye position jumps around: camera or phone moving
  | 'dark' // picture too dark / flat
  | 'lowfps' // too few frames per second for reliable single/double classification
  | 'margin'; // open-eye score barely above the threshold: blinks will be missed or invented

export interface QualityConfig {
  motionAfterMs: number;
  lostAfterMs: number;
  /** issue stays visible this long after the condition ends */
  holdMs: number;
  shakePx: number;
  darkMean: number;
  flatStd: number;
  minFps: number;
  minMargin: number;
}

export const DEFAULT_QUALITY: QualityConfig = {
  motionAfterMs: 600,
  lostAfterMs: 3000,
  holdMs: 2500,
  shakePx: 1.5,
  darkMean: 30,
  flatStd: 5,
  minFps: 20,
  minMargin: 0.03,
};

export interface QualityReport {
  issues: QualityIssue[];
  brightness: number;
  contrast: number;
  /** std-dev (px, in the downscaled eye box) of the matched eye position while open */
  jitter: number;
  /** median recent open-eye score */
  openScore: number | null;
}

export function imageStats(g: GrayImage): { mean: number; std: number } {
  let s = 0;
  let s2 = 0;
  for (const v of g.data) {
    s += v;
    s2 += v * v;
  }
  const n = g.data.length || 1;
  const mean = s / n;
  return { mean, std: Math.sqrt(Math.max(0, s2 / n - mean * mean)) };
}

function std(a: number[]): number {
  if (a.length < 2) return 0;
  const m = a.reduce((p, q) => p + q, 0) / a.length;
  return Math.sqrt(a.reduce((p, q) => p + (q - m) * (q - m), 0) / a.length);
}

export class QualityMonitor {
  cfg: QualityConfig;
  private runStart: number | null = null;
  private lastSeen: Partial<Record<QualityIssue, number>> = {};
  private pos: { t: number; x: number; y: number }[] = [];
  private open: { t: number; s: number }[] = [];

  constructor(cfg: QualityConfig = DEFAULT_QUALITY) {
    this.cfg = cfg;
  }

  reset(): void {
    this.runStart = null;
    this.lastSeen = {};
    this.pos = [];
    this.open = [];
  }

  push(gray: GrayImage, m: MatchResult, t: number, threshold: number, fps: number): QualityReport {
    const c = this.cfg;
    const flag = (i: QualityIssue) => (this.lastSeen[i] = t);
    const closed = m.score < threshold;
    if (closed) {
      this.runStart ??= t;
      const run = t - this.runStart;
      if (run > c.lostAfterMs) flag('lost');
      else if (run > c.motionAfterMs) flag('motion');
    } else {
      this.runStart = null;
      this.pos.push({ t, x: m.x, y: m.y });
      this.open.push({ t, s: m.score });
    }
    this.pos = this.pos.filter((p) => t - p.t <= 1500);
    this.open = this.open.filter((p) => t - p.t <= 3000);
    const jitter = Math.hypot(std(this.pos.map((p) => p.x)), std(this.pos.map((p) => p.y)));
    if (this.pos.length >= 8 && jitter > c.shakePx) flag('shake');
    const { mean, std: sd } = imageStats(gray);
    if (mean < c.darkMean || sd < c.flatStd) flag('dark');
    if (fps > 0 && fps < c.minFps) flag('lowfps');
    let openScore: number | null = null;
    if (this.open.length >= 10) {
      const s = this.open.map((p) => p.s).sort((a, b) => a - b);
      openScore = s[Math.floor(s.length / 2)];
      if (openScore - threshold < c.minMargin) flag('margin');
    }
    const issues = (Object.keys(this.lastSeen) as QualityIssue[]).filter((i) => t - (this.lastSeen[i] ?? -Infinity) <= c.holdMs);
    return { issues, brightness: mean, contrast: sd, jitter, openScore };
  }
}

/** Plain-Korean warning text for each issue (shown in red/yellow boxes). */
export const ISSUE_TEXT: Record<QualityIssue, { level: 'bad' | 'warn'; title: string; body: string }> = {
  motion: {
    level: 'bad',
    title: '대기 모션(기지개·다리 만지기)이나 얼굴 움직임으로 보입니다',
    body: '눈이 깜빡임보다 오래 안 보였습니다. 이 구간은 자동으로 빼고 셉니다. 자주 나오면 측정을 멈추고, 캐릭터를 잠깐 움직였다가 다시 가만히 세운 뒤 처음부터 측정하세요.',
  },
  lost: {
    level: 'bad',
    title: '눈 영역에서 벗어났습니다',
    body: '몇 초 동안 눈을 찾지 못했습니다. 카메라나 캐릭터 위치가 바뀌었을 수 있습니다. 측정을 멈추고 눈 영역을 다시 지정하세요.',
  },
  shake: {
    level: 'bad',
    title: '카메라가 흔들립니다',
    body: '아이폰을 거치대에 단단히 고정하고 손을 떼세요. 흔들리면 깜빡임이 잘못 잡힙니다.',
  },
  dark: {
    level: 'warn',
    title: '화면이 너무 어둡거나 흐립니다',
    body: 'TV 밝기를 올리거나 방 조명을 바꾸고, 초점이 맞는지 확인하세요. 화면에 빛이 반사되지 않게 각도를 조절하세요.',
  },
  lowfps: {
    level: 'warn',
    title: '카메라 프레임이 부족합니다',
    body: '저전력 모드를 끄고 다른 앱을 닫으세요. 프레임이 적으면 ‘한 번/두 번 깜빡임’ 구분이 불안정해집니다.',
  },
  margin: {
    level: 'warn',
    title: '깜빡임 판정 여유가 작습니다 (신뢰도 낮음)',
    body: '눈을 뜬 상태의 일치도가 판정 기준과 너무 가깝습니다. 눈을 뜬 순간에 기준 이미지를 다시 저장하거나, 고급 설정에서 판정 기준을 조금 낮추세요.',
  },
};
