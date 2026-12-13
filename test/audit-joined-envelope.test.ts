import { expect, test } from "bun:test";
import { DEFAULTS, SIDES } from "../src/model";
import { check, solve } from "../src/geometry";

test("joined lane families have equivalent manufacturing envelopes while lone lanes stay independent", () => {
  for (const base of ["flat", "feet", "gridfinity"] as const) for (const left of SIDES) for (const right of SIDES)
    for (const fit of [-.2, .3]) for (const length of [113, 480]) {
      const options = { ...DEFAULTS, base, left, right, fit, length, tiers: 3, lanesWide: 2 };
      const joined = solve(options), warnings = check(options, joined);
      for (const lanesWide of [3, 4, 8]) {
        const actual = { ...options, lanesWide };
        const derived = solve(actual);
        expect(derived).toEqual(joined);
        expect(check(actual, derived)).toEqual(warnings);
      }
    }
  const plain = { ...DEFAULTS, canL: 230, cascade: false, left: "none" as const, right: "none" as const, length: 220 };
  expect(check({ ...plain, lanesWide: 1 }, solve({ ...plain, lanesWide: 1 })).filter(message => message.startsWith("FAIL"))).toEqual([]);
  expect(check({ ...plain, lanesWide: 2 }, solve({ ...plain, lanesWide: 2 })).some(message => message.startsWith("FAIL"))).toBe(true);
});
