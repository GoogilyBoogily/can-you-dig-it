import { expect, test } from "bun:test";
import { DEFAULTS } from "../src/model";
import { laneLengthFor, solve } from "../src/geometry";
import { fitSpace, resolveUniformArrangement } from "../src/solver";

test("automatic flat capacity covers validated fractional thresholds and all bounded lane counts", () => {
  let accepted = 0, rejected = 0;
  const rejections = new Map<string, number>();
  for (const diameter of [59, 66.1, 75.2]) for (const slope of [6.2, 9.78, 10]) for (const width of [150, 300]) {
    const options = { ...DEFAULTS, canD: diameter, slope, cascade: false, cover: false, stackable: false,
      left: "none" as const, right: "none" as const };
    const shelf = { w: width, d: 330, h: 243, front: 0 };
    let maximum = 0;
    for (let cans = 1; laneLengthFor(options, cans) <= shelf.d; cans++) {
      const length = laneLengthFor(options, cans);
      const derived = solve({ ...options, length });
      for (let lanes = 1; lanes <= Math.floor(width / options.canL); lanes++) {
        for (let tiers = 1; tiers <= Math.floor(shelf.h / derived.H); tiers++) {
          let exact;
          try { exact = resolveUniformArrangement(shelf, options, { style: "flat", lanesWide: lanes, tiers, length }, { cascade: false }); }
          catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            rejections.set(message, (rejections.get(message) ?? 0) + 1);
            rejected++;
            continue;
          }
          maximum = Math.max(maximum, exact.cans);
          accepted++;
        }
      }
    }
    expect(fitSpace(shelf, options, { cascade: false })[0].cans, JSON.stringify({ diameter, slope, width })).toBeGreaterThanOrEqual(maximum);
  }
  expect(accepted).toBeGreaterThan(0);
  expect(rejected).toBeGreaterThan(0);
  console.log(JSON.stringify({ exactCandidatesAccepted: accepted, exactCandidatesRejected: rejected, rejectionReasons: Object.fromEntries(rejections) }));
});
