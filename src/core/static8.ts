/**
 * BDSP static / gift Pokémon generation (non-roamer).
 *
 * Ported from PokeFinder (GPL-3.0, Admiral_Fish, bumba, EzPzStreamz)
 *   Core/Gen8/Generators/StaticGenerator8.cpp  generateNonRoamer()
 *   Core/RNG/RNGList.hpp                        next(max) = value % max
 *   Core/Util/Utilities.hpp                     getShiny / isShiny (gen 8: xor < 16)
 * Cross-checked with PokemonRNGTools wasm/chatot/src/bdsp/stationary/generator.rs (GPL-3.0).
 *
 * Every value is drawn as gen(rng) = Xorshift::next(0x80000000, 0x7fffffff)
 *   = (next() % 0xFFFFFFFF) + 0x80000000  (uint32 wrap)
 */
import { Xorshift, type State } from './xorshift';
import type { StaticTemplate } from './species';

export const NATURES_KO = [
  '노력', '외로움', '용감', '고집', '개구쟁이',
  '대담', '온순', '무사태평', '장난꾸러기', '촐랑',
  '겁쟁이', '성급', '성실', '명랑', '천진난만',
  '조심', '의젓', '냉정', '수줍음', '덜렁',
  '차분', '얌전', '건방', '신중', '변덕',
];
export const NATURES_EN = [
  'Hardy', 'Lonely', 'Brave', 'Adamant', 'Naughty', 'Bold', 'Docile', 'Relaxed', 'Impish', 'Lax',
  'Timid', 'Hasty', 'Serious', 'Jolly', 'Naive', 'Modest', 'Mild', 'Quiet', 'Bashful', 'Rash',
  'Calm', 'Gentle', 'Sassy', 'Careful', 'Quirky',
];

/** 0 = not shiny, 1 = star, 2 = square (PokeFinder convention) */
export type ShinyType = 0 | 1 | 2;
/** 0 = male, 1 = female, 2 = genderless */
export type Gender = 0 | 1 | 2;

export interface Static8Result {
  advances: number;
  ec: number;
  pid: number;
  ivs: [number, number, number, number, number, number]; // HP Atk Def SpA SpD Spe
  ability: number; // 0 / 1 (2 = hidden)
  gender: Gender;
  nature: number;
  shiny: ShinyType;
  height: number;
  weight: number;
}

const gen = (x: Xorshift): number => ((x.next() % 0xffffffff) + 0x80000000) >>> 0;

function getShiny(pid: number, tsv: number): ShinyType {
  const psv = ((pid >>> 16) ^ (pid & 0xffff)) & 0xffff;
  if (tsv === psv) return 2;
  if ((tsv ^ psv) < 16) return 1;
  return 0;
}
const isShiny = (pid: number, tsv: number) => ((((pid >>> 16) ^ (pid & 0xffff)) & 0xffff) ^ tsv) < 16;

/**
 * Generate the Pokémon produced when generation starts from `rng` (rng is consumed).
 * @param tsv player's TID ^ SID; only affects the PID re-write, never shininess/IVs/nature.
 */
export function generateStatic8(rng: Xorshift, t: StaticTemplate, tsv: number, advances = 0): Static8Result {
  const ec = gen(rng);
  const sidtid = gen(rng);
  let pid = gen(rng);
  let shiny: ShinyType;
  if (t.shiny === 'never') {
    shiny = 0;
    if (isShiny(pid, tsv)) pid = (pid ^ 0x10000000) >>> 0;
  } else {
    shiny = getShiny(pid, ((sidtid >>> 16) ^ (sidtid & 0xffff)) & 0xffff);
    if (shiny) {
      if (t.fateful) shiny = 2;
      if (getShiny(pid, tsv) !== shiny) {
        const high = ((pid & 0xffff) ^ tsv ^ (2 - shiny)) & 0xffff;
        pid = ((high << 16) | (pid & 0xffff)) >>> 0;
      }
    } else if (isShiny(pid, tsv)) {
      pid = (pid ^ 0x10000000) >>> 0;
    }
  }

  const ivs = [255, 255, 255, 255, 255, 255] as Static8Result['ivs'];
  for (let i = 0; i < t.ivCount; ) {
    const index = gen(rng) % 6;
    if (ivs[index] === 255) {
      ivs[index] = 31;
      i++;
    }
  }
  for (let i = 0; i < 6; i++) if (ivs[i] === 255) ivs[i] = gen(rng) % 32;

  let ability: number;
  if (t.ability === 0 || t.ability === 1) ability = t.ability;
  else if (t.ability === 2) {
    ability = 2;
    gen(rng);
  } else ability = gen(rng) % 2;

  let gender: Gender;
  switch (t.genderRatio) {
    case 255:
      gender = 2;
      break;
    case 254:
      gender = 1;
      break;
    case 0:
      gender = 0;
      break;
    default:
      gender = (gen(rng) % 253) + 1 < t.genderRatio ? 1 : 0;
  }

  // Lead::None (no Synchronize) — the only lead used by this app
  const nature = gen(rng) % 25;
  const height = (gen(rng) % 129) + (gen(rng) % 128);
  const weight = (gen(rng) % 129) + (gen(rng) % 128);

  return { advances, ec, pid, ivs, ability, gender, nature, shiny, height: height & 0xff, weight: weight & 0xff };
}

export interface Static8Filter {
  shinyOnly?: boolean;
  natures?: number[]; // empty/undefined = any
  gender?: Gender | null;
  ability?: number | null;
  ivMin?: number[];
  ivMax?: number[];
}

export function passes(r: Static8Result, f: Static8Filter): boolean {
  if (f.shinyOnly && !r.shiny) return false;
  if (f.natures && f.natures.length && !f.natures.includes(r.nature)) return false;
  if (f.gender != null && r.gender !== f.gender) return false;
  if (f.ability != null && r.ability !== f.ability) return false;
  for (let i = 0; i < 6; i++) {
    if (f.ivMin && r.ivs[i] < f.ivMin[i]) return false;
    if (f.ivMax && r.ivs[i] > f.ivMax[i]) return false;
  }
  return true;
}

/** Search advances [initial, initial+max] starting from `state` (PokeFinder Static generator semantics). */
export function searchStatic8(
  state: State,
  t: StaticTemplate,
  tsv: number,
  initial: number,
  max: number,
  filter: Static8Filter,
  limit = 500,
): Static8Result[] {
  const base = Xorshift.fromState(state).advance(initial);
  const out: Static8Result[] = [];
  for (let cnt = 0; cnt <= max; cnt++) {
    const r = generateStatic8(base.clone(), t, tsv, initial + cnt);
    if (passes(r, filter)) {
      out.push(r);
      if (out.length >= limit) break;
    }
    base.next();
  }
  return out;
}
