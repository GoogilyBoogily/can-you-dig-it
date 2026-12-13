// A 12 in deep, 10 in tall shelf holds four cans a deck on two tiers. It used to hold
// three: 40 mm was kept for a hand whether the shelf had room to spare or not.
import { test, expect } from "bun:test";
import { DEFAULTS, K, laneLengthFor, solve, baseHeight, buildCover, buildDeck, laneOf } from "../src/geometry";
import { geo } from "./geo";
import { assemblyPlacements, partManifest } from "../src/assembly";
import { stand } from "../src/features/pose";
import { fitSpace, laneNeeds } from "../src/solver";

// The 155 mm lone lane reserves 4 mm on each side.
const SHELF = { w: 168, d: 305, h: 254, front: 0 };

const fourByTwo = (layouts: ReturnType<typeof fitSpace>) => layouts.find((l) => l.derived.n === 4 && l.options.tiers === 2);

test("a 12 x 10 in shelf offers four cans a deck on two flat tiers", () => {
  const layout = fourByTwo(fitSpace(SHELF, DEFAULTS, { cascade: false }))!;
  expect(layout).toBeDefined();
  expect(layout.options.lanesWide).toBe(1);
  expect(layout.cans).toBe(8);
});

test("the lane is the shortest that holds its cans, not the longest that fits", () => {
  const layout = fourByTwo(fitSpace(SHELF, DEFAULTS, { cascade: false }))!;
  expect(layout.derived.L).toBe(laneLengthFor({ ...DEFAULTS, cascade: false }, 4));
  expect(layout.derived.L).toBe(286);
  // Independently budget the front lip, four diameters, inter-can gaps and rear stop.
  const required = K.lipInset + K.lipTabT / 2 + 0.5 + 4 * DEFAULTS.canD
    + 3 * 0.5 + 0.5 + DEFAULTS.wall + K.post;
  expect(layout.derived.L).toBe(Math.ceil(required));
  expect(layout.derived.L - 1).toBeLessThan(required);
});

// Three tiers of three used to out-count two of four. They fitted only because a tier
// was sized from its high end: at 3° a short lane's front can could not get over the
// lip, and the tier that can let it out is 96 mm, three of which do not fit 254.
test("two tiers of four rank first: three short tiers cannot dispense", () => {
  const [best] = fitSpace(SHELF, DEFAULTS, { cascade: false });
  expect(best.options.tiers).toBe(2);
  expect(best.derived.n).toBe(4);
  expect(best.cans).toBe(8);
});

test("the front gap comes off the depth", () => {
  const layouts = fitSpace({ ...SHELF, front: 40 }, DEFAULTS, { cascade: false });
  expect(fourByTwo(layouts)).toBeUndefined();
  for (const layout of layouts) expect(layout.footprint[1]).toBeLessThanOrEqual(SHELF.d - 40);
});

test("a lower slope buys no tier: the lip sets the floor of a short lane's height", () => {
  const [best] = fitSpace(SHELF, { ...DEFAULTS, slope: 2 }, { cascade: false });
  expect(best.options.slope).toBe(2);
  expect(best.derived.H).toBe(96);
  expect(best.options.tiers).toBe(2);
  expect(best.cans).toBe(8);
});

test("laneLengthFor is the inverse of solve()'s deck count", () => {
  for (const cascade of [true, false]) for (const cans of [2, 3, 5]) {
    const o = { ...DEFAULTS, cascade, length: laneLengthFor({ ...DEFAULTS, cascade }, cans) };
    expect(solve(o).n).toBe(cans);
    expect(solve({ ...o, length: o.length - 1 }).n).toBe(cans - 1);
  }
});

// laneNeeds writes the "Nothing fits" message and had no test at all. It called solve()
// with whatever shelfCells the caller carried - optionsFrom never sets one, so it was
// always the DEFAULTS guess - and then added the side gap that lanesAcross deliberately
// does not apply on a grid. It told a 160 mm shelf it needed 176.
test("laneNeeds is the shelf the solver actually accepts, on every base", () => {
  for (const base of ["flat", "feet", "gridfinity"] as const) for (const canL of [60, 122.5]) {
    const options = { ...DEFAULTS, base, canL };
    const space = { w: 900, d: 400, h: 600, front: 0 };
    const need = laneNeeds(options, space);
    const fits = (over: Partial<typeof space>) => fitSpace({ ...space, ...over }, options, { cascade: false }).length > 0;
    expect(fits({ w: need.w }), `${base} canL ${canL} at the stated width`).toBe(true);
    expect(fits({ w: need.w - 1 }), `${base} canL ${canL} a millimetre under it`).toBe(false);
  }
});

// The height was pinned to a 200 mm lane while H grows with the length the depth allows,
// so at slope 10 it was out by 10 mm in both directions: it turned away shelves that fit,
// and told a user a height was enough when the same message came back at it.
test("laneNeeds states the height the solver accepts, at every slope", () => {
  for (const base of ["flat", "gridfinity"] as const) for (const canD of [40, 66, 100]) for (const slope of [0, 3, 10]) {
    const options = { ...DEFAULTS, base, canD, slope };
    const space = { w: 900, d: 520, h: 600, front: 0 };
    const need = laneNeeds(options, space);
    const fits = (h: number) => fitSpace({ ...space, h }, options, { cascade: false }).length > 0;
    const at = `${base} canD ${canD} slope ${slope}`;
    expect(fits(need.h), `${at} at the stated height`).toBe(true);
    expect(fits(need.h - 1), `${at} a millimetre under it`).toBe(false);
  }
});

// A shelf with no whole cell across made floorCells[1] zero, so lanesAcross divided by it
// and returned NaN. `NaN < 1` is false, so the "not even one lane" guard let it through
// and the user was offered two layouts holding NaN cans.
test("a grid shelf narrower than one cell offers nothing, not NaN", () => {
  const options = { ...DEFAULTS, base: "gridfinity" as const };
  expect(fitSpace({ w: 40, d: 400, h: 600, front: 0 }, options, { cascade: false })).toEqual([]);
  for (const layout of fitSpace({ w: 200, d: 400, h: 600, front: 0 }, options, { cascade: false }))
    expect(Number.isFinite(layout.cans)).toBe(true);
});

// The finished cover encloses the pins and its supported blind sockets. Measure the
// actual built cover in its assembly pose, independently of the solver allowance.
test("the finished assembled cover fits under the shelf", () => {
  for (const space of [{ w: 300, d: 240, h: 192, front: 0 }, { w: 300, d: 520, h: 240, front: 0 }]) {
    for (const cascade of [false, true]) {
      for (const layout of fitSpace(space, DEFAULTS, { cascade })) {
        const o = layout.options, d = layout.derived;
        const coverTop = geo.arena(() => {
          const covers = buildCover(geo, o, d);
          const coverSources = new Map(partManifest(o, d).filter((part) => part.source.kind === "cover").map((part) => [part.name, part.source.half]));
          return Math.max(...[...assemblyPlacements(o, d)].filter((part) => coverSources.has(part.name))
            .map((part) => stand(covers[coverSources.get(part.name) === "rear" ? 1 : 0], part.pose).boundingBox().max[2]));
        });
        const top = baseHeight(o) + coverTop;
        expect(top, `${JSON.stringify(space)} ${layout.style} ${o.tiers} tiers`).toBeLessThanOrEqual(space.h + 1e-6);
        expect(layout.footprint[2]).toBeCloseTo(top, 6);
      }
    }
  }
});

// The row's +Y end deck keeps its gang tongue, gangReach past its wall. The solver counted
// lanes by gang pitch alone and put a 296 mm row on a 290 mm shelf. The stub may use the
// side gap (owner, 2026-09-30). The 2026-10-24 policy reserves 2 mm per joined
// side or 4 mm per lone side, after including the full physical tongue.
test("a ganged row, stub included, fits the shelf and the footprint says how wide it is", () => {
  for (const w of [290, 295, 296, 300, 431, 440]) {
    for (const layout of fitSpace({ w, d: 500, h: 400, front: 0 }, DEFAULTS, { cascade: true })) {
      const o = layout.options, d = layout.derived;
      const deck = geo.arena(() => { const b = buildDeck(geo, o, d, laneOf(o, d, "top")).boundingBox(); return b.max[1] - b.min[1]; });
      const row = (o.lanesWide - 1) * d.gangPitch + deck;
      const clearance = o.lanesWide === 1 ? 8 : 4;
      expect(row, `w ${w}, ${o.lanesWide} lanes`).toBeLessThanOrEqual(w - clearance);
      expect(layout.footprint[0], `w ${w}, ${o.lanesWide} lanes`).toBeGreaterThanOrEqual(row - 1e-6);
    }
  }
  // Two 138 mm lanes, a 3 mm internal gap and one 17 mm outer tongue: 296 mm,
  // with 2 mm per side on the default 300 mm shelf.
  expect(fitSpace({ w: 300, d: 520, h: 240, front: 0 }, DEFAULTS, { cascade: true })[0].options.lanesWide).toBe(2);
});
