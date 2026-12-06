import { describe, expect, it } from 'vitest';
import { Xorshift, parseState, stateToSeed64 } from '../src/core/xorshift';
import pf from './fixtures/pokefinder.json';
import px from './fixtures/projectxs.json';

describe('Xorshift', () => {
  it('matches PokeFinder Xorshift::next() raw output', () => {
    const c = (pf.cases as any[]).find((c) => c.kind === 'raw');
    const s = parseState(`${c.seed0} ${c.seed1}`)!;
    const x = Xorshift.fromState(s);
    expect(c.values.map(() => x.next())).toEqual(c.values);
  });

  it('matches PokemonRNGTools xorshift.rs unit-test vector (after its range transform)', () => {
    // wasm/chatot/src/rng/xorshift.rs should_generate_u32s
    const expected = [0x220345d0, 0x9234407e, 0x220353d6, 0x92345678, 0x2aa1bc2b, 0x9a262eb1, 0x220353c0,
      0x9234566e, 0x35d3f0e7, 0x1eab134a, 0xa68ece0c];
    const x = new Xorshift(0x12345678, 0x12345678, 0x12345678, 0x12345678);
    expect(expected.map(() => (((x.next() % 0xffffffff) + 0x80000000) >>> 0))).toEqual(expected);
  });

  it('prev() inverts next()', () => {
    const x = new Xorshift(0xdeadbeef, 1, 0x80000000, 0x7fffffff);
    const start = x.getState();
    for (let i = 0; i < 1000; i++) x.next();
    for (let i = 0; i < 1000; i++) x.prev();
    expect(x.getState()).toEqual(start);
  });

  it('rangeFloat matches Project_Xs rangefloat(3,12)+0.285 exactly', () => {
    const c = (px.cases as any[]).find((c) => c.kind === 'rangefloat');
    const x = Xorshift.fromState(c.state);
    for (const v of c.values) expect(x.rangeFloat(3, 12) + 0.285).toBe(v);
  });

  it('parses 4×32 and 2×64 hex states identically', () => {
    const a = parseState('12345678 9ABCDEF0 0FEDCBA9 87654321')!;
    const b = parseState('0x123456789ABCDEF0 0FEDCBA987654321')!;
    expect(a).toEqual(b);
    expect(stateToSeed64(a)).toEqual(['123456789ABCDEF0', '0FEDCBA987654321']);
    expect(parseState('xyz')).toBeNull();
    expect(parseState('1 2 3')).toBeNull();
  });
});
