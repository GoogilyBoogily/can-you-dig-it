import { expect, test } from "bun:test";
import { DEFAULTS } from "../src/model";
import { fitSpace, resolveUniformArrangement } from "../src/solver";

test("resolve a valid exact arrangement outside the recommendation shortlist", () => {
  const space = { w: 200, d: 305, h: 700, front: 0 }, base = { ...DEFAULTS, left: "none" as const, right: "none" as const };
  const request = { style: "flat" as const, tiers: 2, lanesWide: 1, length: 240 };
  const ranked = fitSpace(space, base, { cascade: false });
  expect(ranked.some(layout => layout.options.tiers === request.tiers && layout.derived.L === request.length)).toBe(false);
  const exact = resolveUniformArrangement(space, base, request, { cascade: false });
  expect(exact.options.tiers).toBe(2); expect(exact.options.lanesWide).toBe(1); expect(exact.derived.L).toBe(240);
});

test("exact resolution shares dimensions, warnings and capacity with every current recommendation", () => {
  const space = { w: 450, d: 520, h: 400, front: 0 };
  for (const base of ["flat", "feet", "gridfinity"] as const) {
    const options = { ...DEFAULTS, base };
    for (const layout of fitSpace(space, options, { cascade: true }))
      expect(resolveUniformArrangement(space, options, { style: layout.style, tiers: layout.options.tiers, lanesWide: layout.options.lanesWide, length: layout.derived.L }, { cascade: true })).toEqual(layout);
  }
});

test("unfitting and hostile counts fail without replacing or mutating the request", () => {
  const space = { w: 200, d: 305, h: 210, front: 0 };
  for (const request of [
    { style: "flat" as const, tiers: Number.MAX_SAFE_INTEGER, lanesWide: 1, length: 240 },
    { style: "flat" as const, tiers: 2, lanesWide: Number.MAX_SAFE_INTEGER, length: 240 },
    { style: "flat" as const, tiers: 2, lanesWide: 1, length: 600 },
    { style: "cascade" as const, tiers: 2, lanesWide: 1, length: 240 },
  ]) {
    const copy = structuredClone(request);
    expect(() => resolveUniformArrangement(space, DEFAULTS, request, { cascade: false })).toThrow();
    expect(request).toEqual(copy);
  }
});
