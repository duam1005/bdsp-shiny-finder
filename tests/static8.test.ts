import { describe, expect, it } from 'vitest';
import { generateStatic8, searchStatic8 } from '../src/core/static8';
import { STARTERS } from '../src/core/species';
import { Xorshift } from '../src/core/xorshift';
import pf from './fixtures/pokefinder.json';

const cases = (pf.cases as any[]).filter((c) => c.kind === 'static');

describe('starter generation vs original PokeFinder StaticGenerator8', () => {
  cases.forEach((c, i) => {
    const t = STARTERS.find((s) => s.species === c.species)!;
    it(`case ${i}: species ${c.species}, ${c.results.length} rows (incl. shinies) identical`, () => {
      const tsv = c.tid ^ c.sid;
      for (const exp of c.results) {
        const rng = Xorshift.fromState(c.state).advance(exp.advances);
        const got = generateStatic8(rng, t, tsv, exp.advances);
        expect({ ...got, ivs: [...got.ivs] }).toEqual(exp);
      }
    });
  });

  it('shiny search finds exactly the shinies PokeFinder found', () => {
    for (const c of cases.filter((c) => c.maxAdvances === 60000)) {
      const t = STARTERS.find((s) => s.species === c.species)!;
      const got = searchStatic8(c.state, t, c.tid ^ c.sid, 0, c.maxAdvances, { shinyOnly: true }, 10000);
      const exp = c.results.filter((r: any) => r.shiny);
      expect(got.map((g) => g.advances)).toEqual(exp.map((e: any) => e.advances));
      expect(exp.length).toBeGreaterThan(0);
    }
  });

  it('matches PokemonRNGTools stationary test vector for state [1,2,3,4] (fields both tools compute)', () => {
    // wasm/chatot/src/bdsp/stationary/generator.rs should_generate_pokemon
    const exp = [
      { pid: 2147483652, ec: 2147485709, nature: 9, ivs: [0, 13, 26, 14, 30, 11], ability: 1 },
      { pid: 2147491872, ec: 2147489823, nature: 11, ivs: [13, 26, 14, 30, 11, 25], ability: 1 },
      { pid: 2151678029, ec: 2147483652, nature: 19, ivs: [26, 14, 30, 11, 25, 15], ability: 0 },
    ];
    const x = new Xorshift(1, 2, 3, 4);
    exp.forEach((e) => {
      const g = generateStatic8(x.clone(), STARTERS[0], 0);
      expect({ pid: g.pid, ec: g.ec, nature: g.nature, ivs: [...g.ivs], ability: g.ability }).toEqual(e);
      x.next();
    });
  });
});
