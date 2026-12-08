/**
 * Timing-scene data shared by TimingScene (UI) and tests.
 * Pure module: no React, no DOM, so the "measure vs A" separation can be unit-tested.
 */

export type Scene = 'measure' | 'a1' | 'a2' | 'final';

/** What the player does in this scene. 'measure' = camera only, never press A. */
export type SceneRole = 'measure' | 'press' | 'untimed';

export const SCENE_ROLE: Record<Scene, SceneRole> = {
  measure: 'measure',
  a1: 'press',
  a2: 'press',
  final: 'untimed',
};

export const SCENE_LABEL: Record<Scene, string> = {
  measure: '용식 눈 측정',
  a1: '1차 A · 호수 대사',
  a2: '2차 A · 찌르꼬 등장',
  final: '마지막 · 스타팅 선택',
};

/** Big badge shown on every scene card so the eye-measurement scene is never mistaken for a press scene. */
export const ROLE_BADGE: Record<SceneRole, { text: string; tone: 'yellow' | 'blue' | 'green' }> = {
  measure: { text: '👁 눈 측정 장면 · 여기서는 A를 누르지 않습니다', tone: 'yellow' },
  press: { text: '🅰 A 입력 장면 · 긴 삐 소리에 A 1번', tone: 'blue' },
  untimed: { text: '🅰 마지막 선택 · 타이밍 상관없음 (실기 미검증)', tone: 'green' },
};

/**
 * Reference dialogue. Korean in-game text could not be confirmed from a source, so it is never filled in here:
 * the user types the line they see on their own Switch. Only the English hints from Project_Xs (starter.py) are given.
 */
export const DIALOGUE_HINT: Record<Scene, string> = {
  measure: '용식의 눈이 잘 보이는 대사 창 (대사를 넘기지 않고 측정)',
  a1: '영문판 기준: 1차 A를 누르면 “I heard them say professor…” 대사가 나옵니다 (원본 도구 Project_Xs 안내)',
  a2: '영문판 기준: 1차 A 뒤 “What\'s going on?!” 이후 찌르꼬가 등장한 대사 창에서 대기 (Project_Xs 안내)',
  final: '스타팅 포켓몬 확인 창에서 ‘예’ (한국어 문구 미확인)',
};

/** Which scene the countdown screen shows for each live phase. Never 'measure'. */
export function countdownScene(phase: 'before1' | 'between' | 'done'): Scene {
  return phase === 'before1' ? 'a1' : phase === 'between' ? 'a2' : 'final';
}

const REMOTE_A = 'https://blog.kakaocdn.net/dna/';
/**
 * Hot-linked Korean-version reference captures (from the user-supplied patch; source: 포포로그 공략).
 * Not bundled or cached by the app. The signed links carry expires=1798729199 (2026-12-31 UTC);
 * after that the card falls back to the diagram. Content of each image is not verified by the app.
 */
export const REMOTE_REFS: Record<string, string> = {
  measure: REMOTE_A + 'kAMBZ/btrlLwrb3wr/AAAAAAAAAAAAAAAAAAAAAOMN0toK8av1PUldQ7RWIAs9HHnGtSzp2cGSvqQnFfoq/img.jpg?allow_ip=&allow_referer=&credential=yqXZFxpELC7KVnFOS48ylbz2pIh7yKj8&expires=1798729199&signature=5pc3fkgc%2F7CFt%2BLMbb9REUL0TGk%3D',
  a1: REMOTE_A + 'cDXcwj/btrlFLpkIMh/AAAAAAAAAAAAAAAAAAAAAEBxLWx7vzItphrqxLQ2ulzQA1jt9whpnwd93K7O-AMW/img.jpg?allow_ip=&allow_referer=&credential=yqXZFxpELC7KVnFOS48ylbz2pIh7yKj8&expires=1798729199&signature=SJ1RBEifpQCICsuskPhuVooMdmI%3D',
  '모부기': REMOTE_A + 'cpwxhX/btrlQ1jBIdG/AAAAAAAAAAAAAAAAAAAAACt5u8l8tEmQsC7VSZQlRedBqgAIkl1V3c8m1nrf8zlF/img.jpg?allow_ip=&allow_referer=&credential=yqXZFxpELC7KVnFOS48ylbz2pIh7yKj8&expires=1798729199&signature=IrXYcZznf2qNyfsZ7IjCHYARHh8%3D',
  '불꽃숭이': REMOTE_A + 'bvKWVz/btrlS2oNbQt/AAAAAAAAAAAAAAAAAAAAAE4Hsb3spH6PN5Hpu0UkmsS852ukr6EujGypgTw28DE6/img.jpg?allow_ip=&allow_referer=&credential=yqXZFxpELC7KVnFOS48ylbz2pIh7yKj8&expires=1798729199&signature=p1t4aiYedj9yMBQ61l091tipcs8%3D',
  '팽도리': REMOTE_A + 'G03HZ/btrlGIMHFEA/AAAAAAAAAAAAAAAAAAAAAIn8nuZ17Ex29800AgFooBA1ecbhfUw-wbDIiIrZMrKo/img.jpg?allow_ip=&allow_referer=&credential=yqXZFxpELC7KVnFOS48ylbz2pIh7yKj8&expires=1798729199&signature=oxcsmnoHH2uM9N5oW6rKpADzBNE%3D',
};
export const REMOTE_EXPIRES = 1798729199 * 1000;

/** Remote reference for a scene, or '' when none / expired. The 2nd A has no reference capture. */
export function remoteRef(scene: Scene, starter: string, now = Date.now()): string {
  if (now >= REMOTE_EXPIRES) return '';
  if (scene === 'a2') return '';
  return (scene === 'final' ? REMOTE_REFS[starter] : REMOTE_REFS[scene]) ?? '';
}

export const imageKey = (scene: Scene, starter: string) => 'bdsp-timing-image-v1-' + scene + (scene === 'final' ? '-' + starter : '');
export const lineKey = (scene: Scene, starter: string) => 'bdsp-timing-line-v1-' + scene + (scene === 'final' ? '-' + starter : '');

/**
 * Returns the scenes whose saved photo is byte-identical to `data` but have a different role.
 * Used to warn when the same capture is put in both the eye-measurement slot and an A slot.
 */
export function conflictingScenes(data: string, scene: Scene, starter: string, read: (key: string) => string): Scene[] {
  const all: Scene[] = ['measure', 'a1', 'a2', 'final'];
  return all.filter((s) => s !== scene && SCENE_ROLE[s] !== SCENE_ROLE[scene] && !!data && read(imageKey(s, starter)) === data);
}
