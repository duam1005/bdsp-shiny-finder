/**
 * Encounter templates. Starter values come from PokeFinder's encounter table
 * (Admiral-Fish/EncounterTableGenerator Gen8/encounters.json, "starters") and
 * gender ratios from PokeFinder Core/Resources/Personal/Gen8/personal_bdsp.bin (offset 0x12).
 *
 * `status` separates what is verified:
 *  - 'calc-verified'   : generation matches PokeFinder output in automated tests
 *  - 'disabled'        : not implemented / not verified — hidden or disabled in the UI
 * Real-Switch verification is tracked separately (see README) and is NOT implied here.
 */
export interface StaticTemplate {
  id: string;
  species: number;
  nameKo: string;
  level: number;
  shiny: 'random' | 'never' | 'always';
  /** 255 = random (0/1), 0/1 fixed, 2 = hidden */
  ability: number;
  /** personal gender ratio: 255 genderless, 254 female only, 0 male only, else threshold */
  genderRatio: number;
  ivCount: number;
  fateful: boolean;
  abilitiesKo: [string, string];
  status: 'calc-verified' | 'disabled';
}

export const STARTERS: StaticTemplate[] = [
  {
    id: 'turtwig', species: 387, nameKo: '모부기', level: 5, shiny: 'random', ability: 255, genderRatio: 31,
    ivCount: 0, fateful: false, abilitiesKo: ['심록', '심록'], status: 'calc-verified',
  },
  {
    id: 'chimchar', species: 390, nameKo: '불꽃숭이', level: 5, shiny: 'random', ability: 255, genderRatio: 31,
    ivCount: 0, fateful: false, abilitiesKo: ['맹화', '맹화'], status: 'calc-verified',
  },
  {
    id: 'piplup', species: 393, nameKo: '팽도리', level: 5, shiny: 'random', ability: 255, genderRatio: 31,
    ivCount: 0, fateful: false, abilitiesKo: ['급류', '급류'], status: 'calc-verified',
  },
];

/** Extension targets listed so the UI can show them as disabled with the reason. */
export const DISABLED_TARGETS: { nameKo: string; reason: string }[] = [
  { nameKo: '전설·환상 (고정 심볼)', reason: '타임라인 지연값·이로치 락 검증 전 — 비활성화' },
  { nameKo: '야생 포켓몬', reason: '인카운트 슬롯·지연 처리 미구현 — 비활성화' },
  { nameKo: '화석 포켓몬', reason: '미구현 — 비활성화' },
  { nameKo: '알·교배', reason: '알 생성(Xoroshiro) 미구현 — 비활성화' },
  { nameKo: 'TID/SID', reason: '먹고자 깜빡임 역산 미구현 — 비활성화' },
];

export function getStarter(id: string): StaticTemplate {
  const t = STARTERS.find((s) => s.id === id);
  if (!t) throw new Error(`unknown starter ${id}`);
  return t;
}
