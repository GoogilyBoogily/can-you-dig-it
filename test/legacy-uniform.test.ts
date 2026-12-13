import {expect,test} from 'bun:test';
import {createHash} from 'node:crypto';
import {legacyRank,LEGACY_DEFAULTS} from '../src/legacy-uniform';
const corpusBytes=await Bun.file(`${import.meta.dir}/fixtures/legacy-uniform/legacy-corpus.json`).text(); // Missing fixture fails; never regenerate in tests.
const EXPECTED_SHA256='d89f08ba7e87d146532f2ef4520d844a749e8bcdf5159186d0b38f3e614749bf';
if(createHash('sha256').update(corpusBytes).digest('hex')!==EXPECTED_SHA256)throw new Error('Immutable pinned-commit corpus checksum mismatch');
type Options=Parameters<typeof legacyRank>[1];
type Space=Parameters<typeof legacyRank>[0];
const corpus=JSON.parse(corpusBytes)as {baseline:string;defaults:Options;cases:{name:string;space:Space;base:Options;cascade:boolean;expected:ReturnType<typeof shape>}[]};
const shape=(list:ReturnType<typeof legacyRank>)=>list.map(layout=>({arrangement:{style:layout.style,tiers:layout.options.tiers,lanesWide:layout.options.lanesWide,length:layout.derived.L},cans:layout.cans,footprint:layout.footprint,warnings:layout.warnings,derived:layout.derived}));

// JSC/V8 differ by at most 1.974 scaled Number.EPSILON in the audited corpus.
// Only these four unrounded Math.tan-derived values receive a four-epsilon budget.
// Identity, rank, capacity, warnings, footprint and every other derived field stay exact.
function expectBaselineLayouts(actual: ReturnType<typeof shape>, expected: ReturnType<typeof shape>, name: string) {
  const exactFields = (layout: ReturnType<typeof shape>[number]) => {
    const { tan, dhi, dhiB, plateZ, ...derived } = layout.derived;
    return { ...layout, derived };
  };
  expect(actual.map(exactFields), name).toEqual(expected.map(exactFields));
  for (let index = 0; index < actual.length; index++) {
    for (const key of ["tan", "dhi", "dhiB", "plateZ"] as const) {
      const measured = actual[index].derived[key], reference = expected[index].derived[key];
      const budget = 4 * Number.EPSILON * Math.max(1, Math.abs(reference));
      expect(Math.abs(measured - reference), `${name} layout ${index} ${key}`).toBeLessThanOrEqual(budget);
    }
  }
}

test('immutable corpus is pinned to the audited commit and frozen defaults',()=>{expect(corpus.baseline).toBe('053d00122ce247254bd734e9d979b3660a7e6592');expect(LEGACY_DEFAULTS).toEqual(corpus.defaults);expect(corpus.cases).toHaveLength(2774);});
test('frozen replay matches complete clean-commit corpus including exclusions, extrema and additional options',()=>{let layouts=0,noFit=0;for(const value of corpus.cases){const actual=legacyRank(value.space,structuredClone(value.base),{cascade:value.cascade});expectBaselineLayouts(shape(actual),value.expected,value.name);layouts+=actual.length;if(!actual.length)noFit++;}console.log(JSON.stringify({cases:corpus.cases.length,layouts,noFit}));});
test('both omitted-profile ambiguity contexts are locked to distinct baseline identities',()=>{const cases=corpus.cases.filter(value=>value.name.startsWith('ambiguity/'));expect(cases).toHaveLength(2);const lengths=cases.map(value=>legacyRank(value.space,value.base,{cascade:value.cascade})[0].derived.L);expect(lengths).toEqual([287,221]);});
