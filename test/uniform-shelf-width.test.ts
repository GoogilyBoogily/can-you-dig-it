import { expect, test } from "bun:test";
import { DEFAULTS, solve, laneOf, buildAll, partList, type Options, type Side } from "../src/geometry";
import { assemblyPlacements } from "../src/assembly";
import { stand } from "../src/features/pose";
import { fitSpace, laneNeeds, resolveUniformArrangement } from "../src/solver";
import { geo } from "./geo";

function physicalWidth(options: Options): number {
  const derived = solve(options);
  return geo.arena(() => {
    const meshes = new Map(partList(buildAll(geo, options, derived), options).map(part => [part.name, part.mesh]));
    let minimum = Infinity, maximum = -Infinity;
    for (const placement of assemblyPlacements(options, derived)) {
      const mesh = meshes.get(placement.name);
      if (!mesh) throw new Error(`Missing assembly source ${placement.name}`);
      const bounds = stand(mesh, placement.pose).boundingBox();
      minimum = Math.min(minimum, bounds.min[1]);
      maximum = Math.max(maximum, bounds.max[1]);
    }
    return maximum - minimum;
  });
}

function exact(options: Options, width = 2000) {
  return resolveUniformArrangement({ w: width, d: options.length, h: 1500, front: 0 }, options,
    { style: options.cascade ? "cascade" : "flat", tiers: options.tiers, lanesWide: options.lanesWide, length: options.length },
    { cascade: options.cascade });
}

test("uniform footprints equal complete production assemblies for every outer-side choice", () => {
  for (const lanesWide of [1, 2, 3]) for (const left of ["none", "socket", "tongue"] as Side[]) for (const right of ["none", "socket", "tongue"] as Side[]) {
    const options = { ...DEFAULTS, cascade: false, lanesWide, tiers: 2, length: 480, left, right };
    expect(exact(options).footprint[0], `${lanesWide} lanes, ${left}/${right}`).toBeCloseTo(physicalWidth(options), 5);
  }
}, 60_000);

test("a two-tongue two-lane row is 313 mm, and needs 317 mm of shelf width", () => {
  const options: Options = { ...DEFAULTS, cascade: false, lanesWide: 2, tiers: 2, length: 480, left: "tongue", right: "tongue" };
  expect(physicalWidth(options)).toBeCloseTo(313, 6);
  expect(exact(options, 317).footprint[0]).toBe(313);
  expect(() => exact(options, 316.999)).toThrow("shelf width");
});

test("ordinary exact width thresholds reserve 4 mm per lone side and 2 mm per joined side", () => {
  for (const lanesWide of [1, 2, 3]) for (const [left, right] of [["none", "none"], ["tongue", "socket"], ["tongue", "tongue"]] as [Side, Side][]) {
    const options: Options = { ...DEFAULTS, cascade: false, lanesWide, tiers: 2, length: 480, left, right };
    const measured = physicalWidth(options), required = measured + (lanesWide === 1 ? 8 : 4);
    expect(exact(options, required).footprint[0]).toBeCloseTo(measured, 5);
    expect(() => exact(options, required - 0.001)).toThrow("shelf width");
  }
}, 60_000);

test("short lanes charge only tongues that their actual role schedules produce", () => {
  for (const [cascade, tiers, length] of [[false, 1, 115], [true, 4, 260]] as [boolean, number, number][]) {
    const options: Options = { ...DEFAULTS, cascade, tiers, length, lanesWide: 2, left: "tongue", right: "tongue", cover: false };
    const derived = solve(options);
    for (const role of cascade ? ["bottom", "mid", "top"] as const : ["top"] as const) expect(laneOf(options, derived, role).tongues).toEqual([]);
    const width = derived.OW + derived.gangPitch;
    expect(physicalWidth(options)).toBeCloseTo(width, 5);
    expect(exact(options, width + 4).footprint[0]).toBe(width);
    const candidates = fitSpace({ w: width + 4, d: length, h: cascade ? 500 : derived.H, front: 0 }, options, { cascade });
    expect(candidates.some(layout => layout.options.lanesWide === 2 && layout.derived.L === length)).toBe(true);
  }
});

test("cascade bottom tongues count even when reversed upper roles have none", () => {
  const options: Options = { ...DEFAULTS, cascade: true, tiers: 4, lanesWide: 2, length: 160, left: "tongue", right: "tongue" };
  const derived = solve(options);
  expect(laneOf(options, derived, "bottom").tongues.length).toBeGreaterThan(0);
  expect(laneOf(options, derived, "top").tongues).toEqual([]);
  expect(exact(options).footprint[0]).toBeCloseTo(physicalWidth(options), 5);
  expect(() => exact(options, 316.999)).toThrow("shelf width");
});

test("supported feet and pins stay within the measured row across terminal and covered tiers", () => {
  for (const base of ["flat", "feet"] as const) for (const tiers of [1, 3]) for (const cover of [false, true]) for (const stackable of [false, true]) {
    const options: Options = { ...DEFAULTS, base, tiers, cover, stackable, wall: 4, cascade: false, lanesWide: 2, length: 480, left: "none", right: "none" };
    const measured = physicalWidth(options);
    expect(exact(options).footprint[0], `${base}/${tiers}/${cover}/${stackable}`).toBeCloseTo(measured, 5);
    expect(() => exact(options, measured + 4 - 0.001)).toThrow("shelf width");
  }
}, 60_000);

test("candidate lengths and multi-section schedules keep automatic footprints within their clearance budget", () => {
  for (const base of ["flat", "feet"] as const) for (const width of [146, 163, 283, 300, 314, 317, 450]) for (const depth of [115, 260, 480, 900]) {
    const options: Options = { ...DEFAULTS, base, left: "tongue", right: "tongue", cascade: true };
    for (const layout of fitSpace({ w: width, d: depth, h: 500, front: 0 }, options, { cascade: true })) {
      const measured = physicalWidth(layout.options);
      expect(layout.footprint[0]).toBeCloseTo(measured, 5);
      expect(measured + (layout.options.lanesWide === 1 ? 8 : 4)).toBeLessThanOrEqual(width + 1e-5);
    }
  }
}, 120_000);

test("laneNeeds reports an attainable single-lane width and height from actual depth candidates", () => {
  for (const base of ["flat", "feet"] as const) for (const depth of [115, 160, 260, 480]) for (const [left, right] of [["none", "none"], ["tongue", "socket"], ["tongue", "tongue"]] as [Side, Side][]) {
    const options: Options = { ...DEFAULTS, base, left, right };
    const space = { w: 2000, d: depth, h: 1500, front: 0 };
    const need = laneNeeds(options, space);
    expect(need.alternatives).toBeUndefined();
    const candidates = fitSpace({ ...space, w: need.w, h: need.h }, options, { cascade: false });
    expect(candidates.length, `${base}/${depth}/${left}/${right}`).toBeGreaterThan(0);
    for (const layout of candidates) {
      expect(layout.options.lanesWide).toBe(1);
      expect(physicalWidth(layout.options) + 8).toBeLessThanOrEqual(need.w + 1e-5);
    }
  }
}, 60_000);

test("Gridfinity retains its cell-fit policy without ordinary side clearance", () => {
  const options: Options = { ...DEFAULTS, base: "gridfinity", cascade: false, tiers: 1, lanesWide: 1, length: 240, left: "tongue", right: "tongue" };
  const layout = exact(options, 168);
  expect(layout.footprint[0]).toBe(layout.derived.foot[3] - layout.derived.foot[1]);
  expect(layout.derived.floorCells[1]).toBe(4);
  expect(layout.footprint[0]).toBeCloseTo(167.5, 5);
});

test("fractional exact shelf boundaries survive binary rounding without losing a joined lane", () => {
  for (const canL of [40.2, 40.7, 60.9, 122.6]) for (const lanesWide of [1, 2, 3]) {
    const options: Options = { ...DEFAULTS, canL, cascade: false, tiers: 1, lanesWide, length: 480, left: "none", right: "none", cover: false };
    // Integer tenths independently describe the entered dimensions and inter-lane gaps.
    const outerWidthTenths = Math.round((canL + 3.5) * 10) + 120;
    const width = (lanesWide * outerWidthTenths + (lanesWide - 1) * 30 + (lanesWide === 1 ? 80 : 40)) / 10;
    expect(exact(options, width).options.lanesWide).toBe(lanesWide);
    expect(() => exact(options, width - 0.001)).toThrow("shelf width");
    expect(fitSpace({ w: width, d: 480, h: 300, front: 0 }, options, { cascade: false })[0].options.lanesWide).toBe(lanesWide);
  }
});

test("minimum width and minimum height can belong to different valid lengths", () => {
  const options: Options = { ...DEFAULTS, canD: 120, cascade: false, tiers: 1, lanesWide: 1, length: 260, slope: 10, cover: false, left: "tongue", right: "tongue" };
  expect(laneNeeds(options, { w: 2000, d: 260, h: 1500, front: 0 })).toEqual({
    w: 146, h: 151, alternatives: [{ w: 146, h: 172 }, { w: 180, h: 151 }],
  });
  const resolve = (w: number, h: number, length: number) => resolveUniformArrangement({ w, d: 260, h, front: 0 }, options,
    { style: "flat", tiers: 1, lanesWide: 1, length }, { cascade: false });
  expect(resolve(146, 172, 260).footprint[0]).toBe(138);
  expect(resolve(180, 151, 141).footprint[0]).toBe(172);
  for (const [w, h] of [[146, 172], [180, 151]]) {
    const space = { w, d: 260, h, front: 0 };
    expect(fitSpace(space, options, { cascade: false }).length).toBeGreaterThan(0);
    expect(fitSpace({ ...space, w: w - 1 }, options, { cascade: false })).toEqual([]);
    expect(fitSpace({ ...space, h: h - 1 }, options, { cascade: false })).toEqual([]);
  }
  expect(fitSpace({ w: 146, d: 260, h: 151, front: 0 }, options, { cascade: false })).toEqual([]);
});
