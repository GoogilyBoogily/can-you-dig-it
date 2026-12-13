import { expect, test } from "bun:test";
import { DEFAULTS, baseHeight, solve, type Options } from "../src/geometry";
import { coverThicknessOf, snapTop } from "../src/features/joints";
import { fitSpace, resolveUniformArrangement } from "../src/solver";

test("covered feet sizing pairs accept their exact nominal height and reject a 0.001 mm shortage", () => {
  for (const [canD, expectedTierHeight, height] of [[175, 227, 257.6330127018922], [180, 232, 262.6330127018922]]) {
    const options: Options = { ...DEFAULTS, canD, base: "feet", cover: true, cascade: false,
      slope: 10, tiers: 1, lanesWide: 1, length: 260, left: "tongue", right: "tongue" };
    expect(solve(options).H).toBe(expectedTierHeight);
    const space = { w: 146, d: 260, h: height, front: 0 };
    const arrangement = { style: "flat" as const, tiers: 1, lanesWide: 1, length: 260 };
    expect(resolveUniformArrangement(space, options, arrangement, { cascade: false }).options.tiers).toBe(1);
    expect(fitSpace(space, options, { cascade: false }).length).toBeGreaterThan(0);
    expect(() => resolveUniformArrangement({ ...space, h: height - 0.001 }, options, arrangement, { cascade: false })).toThrow("shelf height");
    expect(fitSpace({ ...space, h: height - 0.001 }, options, { cascade: false })).toEqual([]);
  }
});

test("exact uniform tier heights round-trip across bases, covers, styles and tier counts", () => {
  for (const canD of [66, 94, 120, 175, 180]) for (const base of ["flat", "feet", "gridfinity"] as const)
    for (const cascade of [false, true]) for (const tiers of cascade ? [2, 3] : [1, 3]) for (const cover of [false, true]) {
      const options: Options = { ...DEFAULTS, canD, base, cascade, tiers, cover, slope: 10, length: 600,
        lanesWide: 1, left: "none", right: "none", bed: [1000, 1000, 1000] };
      const derived = solve(options);
      const top = cover ? Math.max(coverThicknessOf(options), snapTop(options)) : 0;
      const height = baseHeight(options) + (cascade ? derived.Hb + (tiers - 1) * derived.H : tiers * derived.H) + top;
      const space = { w: 500, d: 800, h: height, front: 0 };
      const arrangement = { style: cascade ? "cascade" as const : "flat" as const, tiers, lanesWide: 1, length: 600 };
      const context = JSON.stringify({ canD, base, cascade, tiers, cover, height });
      expect(resolveUniformArrangement(space, options, arrangement, { cascade: true }).options.tiers, context).toBe(tiers);
      expect(() => resolveUniformArrangement({ ...space, h: height - 0.001 }, options, arrangement, { cascade: true }), context).toThrow("shelf height");
    }
});
