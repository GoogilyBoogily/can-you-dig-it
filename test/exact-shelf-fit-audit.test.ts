import { expect, test } from "bun:test";
import { DEFAULTS, K, solve, check, minimumLaneLength, type Options } from "../src/geometry";
import { fitSpace, laneNeeds, resolveMixedBuild } from "../src/solver";

const separate: Options = { ...DEFAULTS, cascade: false, left: "none", right: "none" };

// Budget physical can diameters, inter-can clearance, lip and back stop independently.
const fourCanLength = K.lipInset + K.lipTabT / 2 + 0.5 + 4 * 66.1 + 3 * 0.5
  + 0.5 + DEFAULTS.wall + K.post;

test("fractional shelf depth retains four cans without offering an overhanging lane", () => {
  expect(fourCanLength).toBeCloseTo(286.4, 8);
  const options = { ...separate, canD: 66.1 };
  for (const front of [0, 20]) {
    const layouts = fitSpace({ w: 150, d: 286.5 + front, h: 210, front }, options, { cascade: false });
    expect(layouts[0].cans).toBe(8);
    expect(layouts[0].derived.L).toBeCloseTo(fourCanLength, 8);
    for (const layout of layouts) expect(layout.footprint[1]).toBeLessThanOrEqual(286.5);
  }
  const at = fitSpace({ w: 150, d: fourCanLength, h: 210, front: 0 }, options, { cascade: false });
  const below = fitSpace({ w: 150, d: fourCanLength - 0.001, h: 210, front: 0 }, options, { cascade: false });
  expect(at[0].cans).toBe(8);
  expect(below.every(layout => layout.cans < 8)).toBe(true);
});

test("ordinary whole millimetre cards retain their preferred seven-can length", () => {
  const layouts = fitSpace({ w: 160, d: 520, h: 254, front: 0 },
    { ...separate, bed: [150, 300, 256] }, { cascade: false });
  expect(layouts[0].derived.L).toBe(486);
  expect(layouts[0].cans).toBe(14);
  expect(layouts.some(layout => layout.derived.L === 485.5)).toBe(false);
  expect(layouts).toHaveLength(2);
});

for (const fit of [-0.2, 0, 0.3]) {
  test(`supported lanes below 120 mm remain available at fit ${fit}`, () => {
    const options = { ...separate, fit };
    const shelf = { w: 150, d: 115, h: 105, front: 0 };
    const layouts = fitSpace(shelf, options, { cascade: false });
    expect(layouts[0].derived.L).toBe(113);
    const minimum = minimumLaneLength(options);
    expect(minimum).toBeCloseTo(112.6, 8);
    const at = fitSpace({ ...shelf, d: minimum }, options, { cascade: false });
    expect(at[0].derived.L).toBe(minimum);
    expect(check(at[0].options, at[0].derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
    expect(fitSpace({ ...shelf, d: minimum - 0.001 }, options, { cascade: false })).toEqual([]);
    const shorter = { ...options, length: minimum - 0.001, tiers: 1, lanesWide: 1 };
    expect(check(shorter, solve(shorter)).some(message => message.includes("opposing tier pins"))).toBe(true);
  });
}

test("a fractional fallback can fit the shelf height when its whole millimetre preference cannot", () => {
  const options = { ...separate, canD: 200, slope: 6.2, cover: false, stackable: false };
  const space = { w: 150, d: 221, h: 230, front: 0 };
  expect(solve({ ...options, length: 220.5 }).H).toBe(230);
  expect(solve({ ...options, length: 221 }).H).toBe(231);
  const layouts = fitSpace(space, options, { cascade: false });
  expect(layouts[0].derived.L).toBe(220.5);
  expect(layouts[0].footprint[2]).toBe(230);
  const need = laneNeeds(options, { ...space, h: 600 });
  expect(need.h).toBe(230);
  expect(fitSpace({ ...space, h: need.h - 1 }, options, { cascade: false })).toEqual([]);
  expect(fitSpace({ ...space, h: 231 }, options, { cascade: false })[0].derived.L).toBe(221);
});

test("automatic rear loading explains the missing third odd tier instead of denying room for two", () => {
  const space = { w: 400, d: 300, h: 210, front: 0 };
  const shared = { ...DEFAULTS, base: "flat" as const, cascade: true, stackable: false };
  const stacks = [0, 1].map(() => ({ canDiameter: 66, canHeight: 122.5, depth: 300, tiers: "auto" as const }));
  expect(resolveMixedBuild(space, { shared: { ...shared, rearLoad: false }, stacks }).stacks.map(stack => stack.options.tiers)).toEqual([2, 2]);
  expect(() => resolveMixedBuild(space, { shared: { ...shared, rearLoad: true }, stacks }))
    .toThrow(/rear loading requires at least three odd cascade tiers/);
  expect(() => resolveMixedBuild(space, { shared: { ...shared, rearLoad: true }, stacks: stacks.map(stack => ({ ...stack, tiers: 2 })) }))
    .toThrow(/odd cascade tier count/);
  expect(() => resolveMixedBuild(space, { shared: { ...shared, rearLoad: true, stackable: true }, stacks }))
    .toThrow(/rear loading cannot be combined with a stackable cascade top/);
});

test("two physical fallbacks sharing a rounded length retain the higher can count", () => {
  const options = { ...separate, canD: 45.9, slope: 0 };
  const twoCanLength = K.lipInset + K.lipTabT / 2 + 0.5 + 2 * 45.9 + 0.5
    + 0.5 + options.wall + K.post;
  expect(twoCanLength).toBeCloseTo(112.8, 8);
  expect(minimumLaneLength(options)).toBeCloseTo(112.6, 8);
  const space = { w: 150, d: 112.9, h: 105, front: 0 };
  expect(fitSpace(space, options, { cascade: false })[0].derived.L).toBeCloseTo(twoCanLength, 8);
  expect(fitSpace(space, options, { cascade: false })[0].derived.n).toBe(2);
  const rounded = fitSpace({ ...space, d: 113 }, options, { cascade: false });
  expect(rounded.some(layout => layout.derived.L === twoCanLength)).toBe(false);
  expect(rounded[0].derived.L).toBe(113);
});
