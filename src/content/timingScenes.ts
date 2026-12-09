/**
 * The starter-RNG screen sequence, as one source of truth for the A-button page, the lake step and the countdown.
 * Pure module (no React/DOM) so the order can be unit-tested against the timing engine.
 *
 * Source: Project_Xs src/starter.py (Lincoln-LM fork) and configs/config_starter.json.
 *   - after re-identifying on the lake text box it prints  next message 'I heard them say professor...'
 *     → the 1st A is pressed on the lake text box; the box that appears next is the "professor" line.
 *   - right after the 1st press it prints               next massage:'What's going on?!'
 *     → the 2nd A is pressed on the "professor" box; "What's going on?!" (the Starly attack) comes AFTER the 2nd A.
 *   - after the 2nd press: advance_delay_2 (48 in the config, 49 in starter.py) and the comment "+1 when select starter".
 *     → choosing the starter in the briefcase is a separate, later step; it is not one of the timed presses.
 * README: "Time Delay … time it takes to get to next text box for starters" (between the 1st A and the next box).
 *
 * Korean text: no verifiable source for the official Korean script was available, so no Korean in-game line is
 * written here as fact. The English lines are the ones printed by Project_Xs; the user records the Korean line
 * (and a screenshot) from their own Switch.
 */

/** A text box / screen the user can photograph. Two guide steps can share a box (same screen, different moment). */
export type Box = 'lakeBox' | 'professorBox' | 'afterA2' | 'briefcase';

export type StepId = 'measure' | 'a1' | 'a1after' | 'a2' | 'a2after' | 'final';

/** measure = camera only, never press A · press = timed A (1 or 2) · info = what appears, nothing to press yet · untimed = no countdown */
export type SceneRole = 'measure' | 'press' | 'info' | 'untimed';

export interface TimingStep {
  id: StepId;
  box: Box;
  role: SceneRole;
  /** 1 or 2 for the two timed presses; null otherwise */
  press: 1 | 2 | null;
  title: string;
  /** what to do, in plain Korean */
  action: string;
  /** English line printed by Project_Xs for this moment (reference only) */
  enLine: string | null;
  /** what is not verified on a real Switch for this step */
  unverified: string;
}

export const BOXES: Record<Box, { label: string; hint: string }> = {
  lakeBox: {
    label: '호수 · 용식과의 대사 창 (‘박사’ 대사 바로 앞)',
    hint: '용식의 눈이 보이는 대사 창. 다음 대사가 영문판 기준 “I heard them say professor…”인 창입니다.',
  },
  professorBox: {
    label: '‘박사’ 이야기 대사 창',
    hint: '1차 A를 누르면 나오는 대사 창 (영문판 “I heard them say professor…”).',
  },
  afterA2: {
    label: '2차 A 뒤 · 찌르꼬 습격',
    hint: '2차 A를 누르면 나오는 장면 (영문판 “What\'s going on?!”).',
  },
  briefcase: {
    label: '가방 · 스타팅 포켓몬 선택 확인',
    hint: '가방에서 포켓몬을 고르면 나오는 확인 창.',
  },
};

export const TIMING_STEPS: TimingStep[] = [
  {
    id: 'measure', box: 'lakeBox', role: 'measure', press: null,
    title: '다시 찾기 측정 (3단계)',
    action: '이 대사 창에서 멈추고 A를 누르지 마세요. 카메라로 용식의 깜빡임만 측정합니다.',
    enLine: null,
    unverified: '한국어판 대사 문구',
  },
  {
    id: 'a1', box: 'lakeBox', role: 'press', press: 1,
    title: '1차 A',
    action: '측정했던 그 대사 창 그대로입니다. 첫 번째 카운트다운의 긴 삐 소리에 A를 1번 누르세요.',
    enLine: '누르면 다음 대사: “I heard them say professor…”',
    unverified: '한국어판 대사 문구',
  },
  {
    id: 'a1after', box: 'professorBox', role: 'info', press: null,
    title: '1차 A 직후',
    action: '‘박사’ 이야기 대사 창이 나옵니다. 이 창에서 멈추고 아무것도 누르지 마세요. 두 번째 카운트다운을 기다립니다.',
    enLine: '“I heard them say professor…”',
    unverified: '한국어판 대사 문구, 1차 A와 이 창 사이에 다른 대사 창이 있는지',
  },
  {
    id: 'a2', box: 'professorBox', role: 'press', press: 2,
    title: '2차 A',
    action: '‘박사’ 이야기 대사 창에서 두 번째 카운트다운의 긴 삐 소리에 A를 1번 누르세요. 찌르꼬는 이 A 뒤에 나옵니다.',
    enLine: '누르면 다음 대사: “What\'s going on?!”',
    unverified: '한국어판 대사 문구, 이때 찌르꼬가 화면에 보이는지 (계산에서는 1차 A 뒤부터 찌르꼬 2마리의 깜빡임이 난수를 씀)',
  },
  {
    id: 'a2after', box: 'afterA2', role: 'info', press: null,
    title: '2차 A 직후',
    action: '찌르꼬 습격 장면이 이어집니다. 이후 대사는 평소처럼 넘기며 가방 장면까지 진행하세요. 더 이상 맞춰 누를 A는 없습니다.',
    enLine: '“What\'s going on?!”',
    unverified: '한국어판 대사 문구',
  },
  {
    id: 'final', box: 'briefcase', role: 'untimed', press: null,
    title: '마지막 · 스타팅 선택 확정',
    action: '목표 포켓몬을 고르고 확인 창에서 ‘예’를 누르세요. 2차 A와는 다른 과정이며 카운트다운이 없습니다.',
    enLine: null,
    unverified: '선택 시점이 결과에 영향이 없는지 (Project_Xs 설정은 2차 A 뒤 48 고정, starter.py 주석에는 “선택할 때 +1”)',
  },
];

export const STEP = Object.fromEntries(TIMING_STEPS.map((s) => [s.id, s])) as Record<StepId, TimingStep>;

export const ROLE_BADGE: Record<SceneRole, { text: string; tone: 'yellow' | 'blue' | 'green' | 'gray' }> = {
  measure: { text: '👁 눈 측정 장면 · 여기서는 A를 누르지 않습니다', tone: 'yellow' },
  press: { text: '🅰 A 입력 · 긴 삐 소리에 A 1번', tone: 'blue' },
  info: { text: 'ℹ️ 나타나는 화면 · 누르지 말고 기다리기', tone: 'gray' },
  untimed: { text: '✅ 스타팅 선택 확정 · 타이밍 없음 (실기 미검증)', tone: 'green' },
};

/** Countdown phase (from the engine's two press times) → the step the user is in, and the one that follows. */
export function countdownSteps(phase: 'before1' | 'between' | 'done'): { now: StepId; next: StepId | null } {
  if (phase === 'before1') return { now: 'a1', next: 'a1after' };
  if (phase === 'between') return { now: 'a2', next: 'a2after' };
  return { now: 'a2after', next: 'final' };
}

export const imageKey = (box: Box, starter: string) => 'bdsp-box-image-v2-' + box + (box === 'briefcase' ? '-' + starter : '');
export const lineKey = (box: Box, starter: string) => 'bdsp-box-line-v2-' + box + (box === 'briefcase' ? '-' + starter : '');

/** Boxes (other than `box`) that already hold exactly this photo: a different screen with the same picture is a mix-up. */
export function conflictingBoxes(data: string, box: Box, starter: string, read: (key: string) => string): Box[] {
  const all = Object.keys(BOXES) as Box[];
  return all.filter((b) => b !== box && !!data && read(imageKey(b, starter)) === data);
}
