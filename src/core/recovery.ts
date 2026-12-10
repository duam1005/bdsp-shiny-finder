/**
 * Recovery after a mistake, and the granular resets.
 *
 * Key fact: the game's RNG keeps advancing on its own (player + rival blink rolls every tick at the lake), whatever
 * the app does. So "restarting the countdown" never means resetting a number: a new plan is always computed from
 * the re-identified anchor at the CURRENT time, and only while the game is still on the 1st-A text box.
 * After the 1st A has been pressed in the game, the app has no verified way to re-identify (the lake tick model
 * stops; Project_Xs has no re-identification for the Starly phase), so the attempt must restart from the save.
 *
 * Pure functions only — the React layer applies the returned patches.
 */
import { counterAt, planForTarget, type StarterPlan, type StarterTimelineConfig, type TrackAnchor } from './starterTimeline';

// ---------------------------------------------------------------- sync status

export type SyncLevel = 'good' | 'caution' | 'uncertain' | 'none';

export interface SyncStatus {
  level: SyncLevel;
  /** seconds since the last observed rival blink the anchor is based on */
  elapsedS: number;
  text: string;
}

/**
 * How much to trust the anchor now. The app extrapolates ticks with a fixed period (1.018 s, Project_Xs);
 * any small error in that period grows with time, so an old anchor is less reliable.
 * The limits are the app's own conservative choice — how fast the error really grows was NOT measured on a Switch.
 * (The nearest shiny is often 30–90 minutes away, so a normal wait must not be flagged as broken.)
 */
export const SYNC_LIMITS = { goodS: 15 * 60, cautionS: 90 * 60 };

export function syncStatus(anchor: { anchor: TrackAnchor; matches?: number } | null, now: number): SyncStatus {
  if (!anchor) return { level: 'none', elapsedS: 0, text: '동기화 없음 — 3단계 다시 찾기가 필요합니다' };
  if ((anchor.matches ?? 1) > 1) return { level: 'uncertain', elapsedS: 0, text: '후보가 여러 개 — 다시 찾기를 다시 하세요' };
  const elapsedS = Math.max(0, (now - anchor.anchor.tickTime0) / 1000);
  const m = Math.floor(elapsedS / 60);
  if (elapsedS <= SYNC_LIMITS.goodS) return { level: 'good', elapsedS, text: `동기화 양호 (다시 찾기 ${m}분 전)` };
  if (elapsedS <= SYNC_LIMITS.cautionS) return { level: 'caution', elapsedS, text: `동기화 주의 (다시 찾기 ${m}분 전) — 오래 지날수록 오차 가능, 실기 미검증` };
  return { level: 'uncertain', elapsedS, text: `동기화 불확실 (다시 찾기 ${m}분 전) — 다시 찾기가 필요합니다` };
}

// ---------------------------------------------------------------- recalculation

export type RecalcResult =
  | { kind: 'same-target'; plan: StarterPlan; press2Event: number }
  | { kind: 'need-new-target'; reason: 'too-late' | 'parity'; currentCounter: number }
  | { kind: 'need-reident'; reason: string };

/**
 * New timing for the same target from the current time. Never reuses old press times.
 * @param leadMs the 1st A must be at least this far in the future
 */
export function recalcTiming(
  anchor: { anchor: TrackAnchor; npc: number; matches?: number } | null,
  cfg: StarterTimelineConfig,
  target: number | null,
  now: number,
  leadMs: number,
): RecalcResult {
  const sync = syncStatus(anchor, now);
  if (!anchor || sync.level === 'none' || sync.level === 'uncertain') return { kind: 'need-reident', reason: sync.text };
  const c = { ...cfg, npc: anchor.npc };
  const currentCounter = counterAt(anchor.anchor, c, now);
  if (target === null) return { kind: 'need-new-target', reason: 'too-late', currentCounter };
  const r = planForTarget({ ...anchor.anchor }, c, target, now + leadMs);
  if (!r.plan) return { kind: 'need-new-target', reason: r.reason ?? 'too-late', currentCounter };
  return { kind: 'same-target', plan: r.plan, press2Event: r.press2Event! };
}

// ---------------------------------------------------------------- mistake situations

/** A: only the app button was wrong · B: 1st A pressed wrongly on the Switch · C: 2nd A missed/wrong · D: game closed/restarted */
export type Situation = 'A' | 'B' | 'C' | 'D';

/** What the user says the game shows right now (asked by the "잘못 눌렀어요" flow). */
export type GameScreen =
  | 'lakeBox' // still the 1st-A text box, A not pressed
  | 'professorBox' // the box after the 1st A (2nd A not pressed yet)
  | 'afterA2' // Starly attack or later
  | 'restarted'; // game closed / restarted / save loaded

export interface Diagnosis {
  situation: Situation;
  /** can this attempt continue without restarting the game? */
  recoverable: boolean;
  /** the recovery is a calculation the app trusts (true) or none is verified (false) */
  verified: boolean;
  steps: string[];
  /** what the app does automatically */
  actions: ('cancel-alarms' | 'stop-plan' | 'recalc' | 'reident' | 'invalidate-rng')[];
}

/**
 * Decide the situation from what went wrong and what the game shows now.
 * `appOnly` = the user says the mistake was only in the app (no A pressed on the Switch).
 */
export function diagnose(appOnly: boolean, screen: GameScreen): Diagnosis {
  if (screen === 'restarted') {
    return {
      situation: 'D', recoverable: false, verified: true,
      steps: [
        '게임을 다시 켜면 난수 시드가 새로 정해집니다. 이전 시드·다시 찾기·목표·타이밍은 더 이상 맞지 않아 모두 지웁니다.',
        '카메라·눈 영역·기준 이미지·지연 보정 같은 설정은 그대로 둡니다.',
        '저장한 곳(주인공 방)에서 2단계 눈 분석부터 다시 하세요.',
      ],
      actions: ['cancel-alarms', 'invalidate-rng'],
    };
  }
  if (screen === 'lakeBox') {
    // the game never left the 1st-A box: whatever happened in the app, the lake tick model still holds
    return {
      situation: 'A', recoverable: true, verified: true,
      steps: [
        appOnly ? '앱 버튼만 잘못 눌렀습니다. 시드와 다시 찾기 결과는 그대로 씁니다.' : '게임이 아직 1차 A 대사 창이면 스위치 입력은 없던 것과 같습니다. 시드와 다시 찾기 결과를 그대로 씁니다.',
        '예약된 알림을 모두 취소했습니다.',
        '게임 속 난수는 계속 진행 중이므로, 지금 시각을 기준으로 새 타이밍을 계산합니다. 같은 목표가 너무 가까우면 다음 이로치를 찾습니다.',
        '동기화가 불확실하면(다시 찾기 후 오래 지남) 3단계에서 다시 찾기를 한 번 더 합니다.',
      ],
      actions: ['cancel-alarms', 'stop-plan', 'recalc'],
    };
  }
  if (screen === 'professorBox') {
    return {
      situation: 'B', recoverable: false, verified: false,
      steps: [
        '타이머와 알림을 멈췄습니다.',
        '1차 A가 이미 게임에 입력되어 ‘박사’ 대사 창으로 넘어갔습니다. 이 뒤로는 찌르꼬 깜빡임이 난수를 쓰는데, 이 구간에서 위치를 다시 찾는 검증된 방법이 없습니다 (원본 도구 Project_Xs에도 없음).',
        appOnly ? '1차 A가 계획된 시각에 정확히 눌렸다면 그대로 진행해도 됩니다. 확실하지 않으면 다시 시작하세요.' : '1차 A가 계획과 다른 시각에 눌렸다면 이 시도로는 목표를 맞출 수 없습니다.',
        '저장한 곳(주인공 방)에서 게임을 다시 시작하고 2단계부터 하세요. 게임을 다시 켜면 시드가 바뀝니다.',
      ],
      actions: ['cancel-alarms', 'stop-plan'],
    };
  }
  return {
    situation: 'C', recoverable: false, verified: false,
    steps: [
      '타이머와 알림을 멈췄습니다.',
      '2차 A를 놓치거나 다른 시각에 누르면 스타팅이 정해지는 난수 위치가 달라집니다. 지금 상태를 맞추는 검증된 복구 방법이 없습니다.',
      '이 시도는 연습으로 끝까지 진행해 결과를 5단계에 기록해도 됩니다(어긋남 확인용).',
      '다시 하려면 저장한 곳에서 게임을 다시 시작하고 2단계부터 하세요.',
    ],
    actions: ['cancel-alarms', 'stop-plan'],
  };
}

// ---------------------------------------------------------------- granular resets

export type ResetScope = 'timer' | 'target' | 'reident' | 'blinks' | 'seed' | 'camera' | 'all';

export interface ResetInfo {
  label: string;
  deletes: string[];
  keeps: string[];
}

export const RESET_INFO: Record<ResetScope, ResetInfo> = {
  timer: {
    label: '타이머만 초기화',
    deletes: ['예약된 알림(삐 소리)', '계산된 1차·2차 A 시각'],
    keeps: ['시드', '호수 다시 찾기 결과', '현재 목표', '카메라·눈 영역·설정'],
  },
  target: {
    label: '현재 목표만 초기화',
    deletes: ['현재 이로치 목표', '계산된 타이밍', '예약된 알림'],
    keeps: ['시드', '호수 다시 찾기 결과', '카메라·눈 영역·설정'],
  },
  reident: {
    label: '호수 재식별 초기화',
    deletes: ['호수 다시 찾기 결과(현재 난수 위치)', '계산된 타이밍', '예약된 알림', '진행 중인 다시 찾기 측정'],
    keeps: ['시드', '현재 목표(다시 찾은 뒤 다시 계산)', '카메라·눈 영역·설정'],
  },
  blinks: {
    label: '눈 깜빡임 측정 초기화',
    deletes: ['진행 중이거나 남아 있는 깜빡임 기록', '시드에 붙어 있는 측정 기록'],
    keeps: ['이미 찾은 시드 값', '카메라·눈 영역·기준 이미지·설정'],
  },
  seed: {
    label: 'RNG 시드 초기화',
    deletes: ['시드', '호수 다시 찾기 결과', '현재 목표', '계산된 타이밍', '예약된 알림', '깜빡임 기록'],
    keeps: ['카메라·눈 영역·기준 이미지', '지연 보정값·사용자 설정', '결과·보정 기록'],
  },
  camera: {
    label: '카메라 초기화',
    deletes: ['카메라 연결(끄고 다시 시작)', '카메라 설정(렌즈 선택·초당 프레임·초점 고정 기록)'],
    keeps: ['직접 고른 입력 장치(PC 가상 카메라)', '눈 영역·기준 이미지', '시드·다시 찾기·목표', '사용자 설정'],
  },
  all: {
    label: '모든 진행 상태 초기화',
    deletes: ['시드', '호수 다시 찾기 결과', '현재 목표', '계산된 타이밍', '예약된 알림', '깜빡임 기록'],
    keeps: ['카메라·눈 영역·기준 이미지', '지연 보정값·사용자 설정·모드', '결과·보정 기록(5단계 기록)'],
  },
};

export interface ResettableSession {
  seed: { blinks?: unknown } | null;
  anchor: unknown;
  target: unknown;
  plan: unknown;
}

/** Session fields to clear for a scope. Settings (eyes, camera prefs, timeline, mode) are never touched here. */
export function resetPatch<S extends ResettableSession>(scope: ResetScope, s: S): Partial<S> {
  switch (scope) {
    case 'timer':
      return { plan: null } as Partial<S>;
    case 'target':
      return { target: null, plan: null } as Partial<S>;
    case 'reident':
      return { anchor: null, plan: null } as Partial<S>;
    case 'blinks':
      return (s.seed ? { seed: { ...s.seed, blinks: undefined } } : {}) as Partial<S>;
    case 'seed':
    case 'all':
      return { seed: null, anchor: null, target: null, plan: null } as Partial<S>;
    case 'camera':
      return {};
  }
}

/** Which side effects a scope needs besides the session patch. */
export function resetEffects(scope: ResetScope): { cancelAlarms: boolean; clearCapture: boolean; resetCamera: boolean } {
  return {
    cancelAlarms: scope !== 'blinks' && scope !== 'camera',
    clearCapture: scope === 'blinks' || scope === 'seed' || scope === 'all' || scope === 'reident',
    resetCamera: scope === 'camera',
  };
}
