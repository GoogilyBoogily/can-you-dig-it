import { expect, test } from "bun:test";
import { DEFAULTS, type Options } from "../src/model";
import { check, laneLengthFor } from "../src/geometry";
import { rearTier } from "../src/layout";
import { fitSpace, resolveMixedBuild, resolveUniformArrangement } from "../src/solver";

const separate: Options = { ...DEFAULTS, cascade: false, left: "none", right: "none", cover: false, stackable: false };

for (const scenario of [
  { diameter: 66.1, slope: 9.78, depth: 220, height: 220, perTier: 3, capacity: 6 },
  { diameter: 59, slope: 10, depth: 330, height: 243, perTier: 5, capacity: 10 },
  { diameter: 200, slope: 6.2, depth: 221, height: 460, perTier: 1, capacity: 2 },
]) test(`fractional capacity survives a feasible rounded candidate: ${JSON.stringify(scenario)}`, () => {
  const options = { ...separate, canD: scenario.diameter, slope: scenario.slope };
  const space = { w: 150, d: scenario.depth, h: scenario.height, front: 0 };
  const length = laneLengthFor(options, scenario.perTier);
  const exact = resolveUniformArrangement(space, options, { style: "flat", tiers: 2, lanesWide: 1, length }, { cascade: false });
  expect(exact.cans).toBe(scenario.capacity);
  const recommendations = fitSpace(space, options, { cascade: false });
  expect(recommendations[0].cans).toBe(scenario.capacity);
  expect(recommendations[0].derived.L).toBe(length);
  expect(recommendations[0].options.tiers).toBe(2);
  expect(check(recommendations[0].options, recommendations[0].derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
});

for (const canLength of [220, 230]) test(`shelf widening retains the printable lower lane family for ${canLength} mm cans`, () => {
  const options = { ...separate, canL: canLength, cover: true };
  const narrow = { w: 300, d: 240, h: 210, front: 0 };
  const narrowLayouts = fitSpace(narrow, options, { cascade: false });
  expect(narrowLayouts[0].cans).toBe(6);
  for (const width of [400, 600, 1000, 2000]) {
    const layouts = fitSpace({ ...narrow, w: width }, options, { cascade: false });
    expect(layouts[0].cans).toBeGreaterThanOrEqual(narrowLayouts[0].cans);
    for (const layout of layouts) {
      expect(layout.options.lanesWide).toBe(1);
      expect(layout.options.left).toBe("none");
      expect(layout.options.right).toBe("none");
      expect(check(layout.options, layout.derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
    }
  }
});

for (const scenario of [
  { cascade: false, canDiameter: 53, slope: 3, fit: 0, tiers: 3 },
  { cascade: true, canDiameter: 180, slope: 10, fit: .3, tiers: 2 },
]) for (const sharing of [false, true]) test(`mixed nominal height round-trips without accepting a shortage: ${JSON.stringify({ scenario, sharing })}`, () => {
  const request = { shared: { ...DEFAULTS, base: "flat" as const, cascade: scenario.cascade, slope: scenario.slope, fit: scenario.fit,
    bed: [1000, 1000, 1000] as [number, number, number] }, shareCompatibleWalls: sharing,
    stacks: [0, 1].map(() => ({ canDiameter: scenario.canDiameter, canHeight: 122.5, depth: 480, tiers: scenario.tiers })) };
  const shelf = { w: 600, d: 520, h: 1200, front: 40 };
  const baseline = resolveMixedBuild(shelf, request);
  const nominal = { ...shelf, h: baseline.footprint[2] };
  const exact = resolveMixedBuild(nominal, request);
  expect(exact.stacks.map(stack => stack.options.tiers)).toEqual([scenario.tiers, scenario.tiers]);
  expect(exact.cans).toBe(baseline.cans);
  const automatic = resolveMixedBuild(nominal, { ...request, stacks: request.stacks.map(stack => ({ ...stack, tiers: "auto" as const })) });
  expect(automatic.cans).toBe(baseline.cans);
  if (!sharing) expect(() => resolveMixedBuild({ ...nominal, h: nominal.h - .001 }, request)).toThrow("shelf height");
  if (sharing) {
    // A boundary can retain its two walls instead of reserving the shared crest.
    const shorter = resolveMixedBuild({ ...nominal, h: nominal.h - .001 }, request);
    expect(shorter.boundaries?.every(boundary => boundary.kind === "retained")).toBe(true);
    expect(shorter.footprint[2]).toBeLessThanOrEqual(nominal.h - .001);
  }
});

test("rear-loading recommendations open the back and use odd cascade tiers within height", () => {
  const options = { ...DEFAULTS, rearLoad: true };
  for (const height of [240, 350, 440]) {
    const shelf = { w: 400, d: 520, h: height, front: 40 };
    const layouts = fitSpace(shelf, options, { cascade: true });
    expect(layouts.length).toBeGreaterThan(0);
    for (const layout of layouts) {
      expect(rearTier(layout.options)).toBe(layout.options.tiers - 1);
      expect(layout.footprint[2]).toBeLessThanOrEqual(height);
      if (layout.style === "cascade") {
        expect(layout.options.tiers).toBeGreaterThanOrEqual(3);
        expect(layout.options.tiers % 2).toBe(1);
      }
      expect(resolveUniformArrangement(shelf, options, { style: layout.style, tiers: layout.options.tiers,
        lanesWide: layout.options.lanesWide, length: layout.derived.L }, { cascade: true }).cans).toBe(layout.cans);
    }
    if (height === 240) expect(layouts.every(layout => layout.style === "flat")).toBe(true);
  }
});

test("exact rear-loading requests preserve incompatible intent as an explicit failure", () => {
  const shelf = { w: 400, d: 520, h: 500, front: 40 };
  const options = { ...DEFAULTS, rearLoad: true };
  expect(() => resolveUniformArrangement(shelf, options, { style: "cascade", tiers: 2, lanesWide: 1, length: 480 }, { cascade: true })).toThrow("odd");
  expect(() => resolveUniformArrangement(shelf, { ...options, stackable: true }, { style: "cascade", tiers: 3, lanesWide: 1, length: 480 }, { cascade: true })).toThrow("stackable");
  const layouts = fitSpace(shelf, { ...options, stackable: true }, { cascade: true });
  expect(layouts.length).toBeGreaterThan(0);
  expect(layouts.every(layout => layout.style === "flat" && rearTier(layout.options) >= 0)).toBe(true);
});
