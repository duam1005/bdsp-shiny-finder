/**
 * BDSP Xorshift128 RNG.
 *
 * Ported from:
 *  - Project_Xs src/xorshift.py (MIT, (c) 2021 niart120) — next/prev/rangefloat
 *  - PokeFinder Core/RNG/Xorshift.cpp (GPL-3.0, Admiral_Fish et al.) — next, seed0/seed1 layout
 *
 * State words are s0..s3 (uint32). PokeFinder's 64-bit seeds are
 *   seed0 = s0 << 32 | s1,  seed1 = s2 << 32 | s3
 */
export type State = [number, number, number, number];

export class Xorshift {
  s0: number;
  s1: number;
  s2: number;
  s3: number;

  constructor(s0: number, s1: number, s2: number, s3: number) {
    this.s0 = s0 >>> 0;
    this.s1 = s1 >>> 0;
    this.s2 = s2 >>> 0;
    this.s3 = s3 >>> 0;
  }

  static fromState(s: readonly number[]): Xorshift {
    return new Xorshift(s[0], s[1], s[2], s[3]);
  }

  clone(): Xorshift {
    return new Xorshift(this.s0, this.s1, this.s2, this.s3);
  }

  /** Raw 32-bit output (Project_Xs Xorshift.next / PokeFinder Xorshift::next). */
  next(): number {
    let t = this.s0;
    const s = this.s3;
    t ^= t << 11;
    t ^= t >>> 8;
    t ^= s ^ (s >>> 19);
    this.s0 = this.s1;
    this.s1 = this.s2;
    this.s2 = this.s3;
    this.s3 = t >>> 0;
    return this.s3;
  }

  /** Inverse step (Project_Xs Xorshift.prev). Returns the new s3. */
  prev(): number {
    const { s0, s1, s2, s3 } = this;
    let t = (s2 >>> 19) ^ s2 ^ s3;
    t ^= t >>> 8;
    t ^= t >>> 16;
    t ^= t << 11;
    t ^= t << 22;
    this.s0 = t >>> 0;
    this.s1 = s0;
    this.s2 = s1;
    this.s3 = s2;
    return this.s3;
  }

  advance(n: number): this {
    for (let i = 0; i < n; i++) this.next();
    return this;
  }

  /** Project_Xs Xorshift.float: (r & 0x7fffff) / 8388607 */
  randFloat(): number {
    return (this.next() & 0x7fffff) / 8388607.0;
  }

  /** Project_Xs Xorshift.rangefloat(mi, ma) = t*mi + (1-t)*ma */
  rangeFloat(mi: number, ma: number): number {
    const t = this.randFloat();
    return t * mi + (1 - t) * ma;
  }

  getState(): State {
    return [this.s0, this.s1, this.s2, this.s3];
  }
}

export function toHex32(n: number): string {
  return (n >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function stateToHex(s: readonly number[]): string[] {
  return s.map(toHex32);
}

/** PokeFinder-style 64-bit seed pair. */
export function stateToSeed64(s: readonly number[]): [string, string] {
  return [toHex32(s[0]) + toHex32(s[1]), toHex32(s[2]) + toHex32(s[3])];
}

/** Parse 4×32-bit hex words, or 2×64-bit hex words. Returns null if malformed. */
export function parseState(text: string): State | null {
  const parts = text
    .trim()
    .split(/[\s,]+/)
    .map((p) => p.replace(/^0x/i, ''))
    .filter(Boolean);
  if (parts.some((p) => !/^[0-9a-fA-F]+$/.test(p))) return null;
  if (parts.length === 4 && parts.every((p) => p.length <= 8)) {
    return parts.map((p) => parseInt(p, 16) >>> 0) as State;
  }
  if (parts.length === 2 && parts.every((p) => p.length <= 16)) {
    const a = parts[0].padStart(16, '0');
    const b = parts[1].padStart(16, '0');
    return [a.slice(0, 8), a.slice(8), b.slice(0, 8), b.slice(8)].map((p) => parseInt(p, 16) >>> 0) as State;
  }
  return null;
}

/** Blink rule from Project_Xs: a character blinks when (r & 0b1110) == 0; r & 1 is the type (0 single, 1 double). */
export const isBlinkRand = (r: number): boolean => (r & 0b1110) === 0;
