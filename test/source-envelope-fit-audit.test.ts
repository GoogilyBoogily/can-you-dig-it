import { expect, test } from "bun:test";
import { DEFAULTS, solve, check, sharedPrintSeamRanges, buildAll, partList, type Options } from "../src/geometry";
import { meshDataOf, packPlan, type PackedPlan } from "../src/export";
import { partManifest, mixedPartManifest } from "../src/assembly";
import { buildMixedGeometry } from "../src/mixed-geometry";
import { fitSpace, resolveMixedBuild } from "../src/solver";
import { geo } from "./geo";

function verifyPackedVertices(plan: PackedPlan, options: Options) {
  for (const placement of plan.placements) {
    const mesh = plan.geometries[placement.geometry];
    const minimum = [Infinity, Infinity, Infinity], maximum = [-Infinity, -Infinity, -Infinity];
    for (let index = 0; index < mesh.pos.length; index += 3) {
      const point = [placement.rotation90 ? -mesh.pos[index + 1] : mesh.pos[index],
        placement.rotation90 ? mesh.pos[index] : mesh.pos[index + 1], mesh.pos[index + 2]];
      for (let axis = 0; axis < 3; axis++) {
        minimum[axis] = Math.min(minimum[axis], point[axis] + placement.translation[axis]);
        maximum[axis] = Math.max(maximum[axis], point[axis] + placement.translation[axis]);
      }
    }
    for (const axis of [0, 1]) {
      expect(minimum[axis]).toBeGreaterThanOrEqual(options.bedMargin - 1e-6);
      expect(maximum[axis]).toBeLessThanOrEqual(options.bed[axis] - options.bedMargin + 1e-6);
    }
    for (const [left, bottom, right, top] of options.bedKeepOut ?? [])
      expect(maximum[0] <= left - options.bedMargin + 1e-6 || minimum[0] >= right + options.bedMargin - 1e-6
        || maximum[1] <= bottom - options.bedMargin + 1e-6 || minimum[1] >= top + options.bedMargin - 1e-6).toBe(true);
  }
}

for (const cascade of [false, true]) for (const bed of [[150, 250, 256], [250, 150, 256]] as Options["bed"][]) {
  test(`deck and wall sections print in independent orientations on ${bed} cascade ${cascade}`, () => geo.arena(() => {
    const options: Options = { ...DEFAULTS, canD: 100, canL: 122.5, length: 280, slope: 10,
      left: "none", right: "none", lanesWide: 1, tiers: cascade ? 2 : 1, cascade, cover: true, bed };
    const derived = solve(options);
    const square = solve({ ...options, bed: [256, 256, 256] });
    expect(derived.seams).toEqual([0]);
    expect(derived.plateX).toBe(square.plateX);
    expect(derived.plateY).toBe(square.plateY);
    expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
    const parts = partList(buildAll(geo, options, derived), options);
    for (const part of parts) {
      expect(part.mesh.status()).toBe("NoError");
      expect(part.mesh.decompose()).toHaveLength(1);
    }
    const manifest = partManifest(options, derived);
    const deckName = manifest.find(part => part.source.kind === "lane" && part.source.plate?.startsWith("deck") && part.source.half === "rear")!.name;
    const wallName = manifest.find(part => part.source.kind === "lane" && part.source.plate?.startsWith("wall"))!.name;
    const deck = parts.find(part => part.name === deckName)!;
    const wall = parts.find(part => part.name === wallName)!;
    const deckBounds = deck.mesh.boundingBox(), wallBounds = wall.mesh.boundingBox();
    expect(deckBounds.max[0] - deckBounds.min[0]).toBeCloseTo(148, 5);
    expect(wallBounds.max[0] - wallBounds.min[0]).toBeCloseTo(140, 5);
    expect(wallBounds.max[1] - wallBounds.min[1]).toBeGreaterThan(144);
    const plan = packPlan(parts.map(part => ({ mesh: meshDataOf(part.name, part.mesh.getMesh()), qty: part.qty })), bed, options.bedMargin);
    expect(plan.placements).toHaveLength(cascade ? 27 : 16);
    verifyPackedVertices(plan, options);
  }));
}

const large: Options = { ...DEFAULTS, length: 440, canD: 200, canL: 230, slope: 0, lipGap: 11,
  cascade: false, cover: false, stackable: false, lanesWide: 1, tiers: 1, left: "none", right: "none" };
for (const exclusion of [[0, 0, 18, 28], [238, 0, 256, 28], [0, 228, 18, 256], [238, 228, 256, 256]] as [number, number, number, number][]) {
  test(`unsplit end-wall exclusion ${exclusion} fails before export and matches actual packing`, () => geo.arena(() => {
    const options = { ...large, bedKeepOut: [exclusion] };
    const derived = solve(options);
    expect(check(large, solve(large)).filter(message => message.startsWith("FAIL"))).toEqual([]);
    expect(check(options, derived).some(message => /FAIL end wall.*printer exclusions/.test(message))).toBe(true);
    const parts = partList(buildAll(geo, options, derived), options);
    const endWallName = partManifest(options, derived).find(part => part.source.plate === "end-wall")!.name;
    const endWall = parts.find(part => part.name === endWallName)!;
    const mesh = meshDataOf(endWall.name, endWall.mesh.getMesh());
    expect(endWall.mesh.boundingBox().max[0] - endWall.mesh.boundingBox().min[0]).toBeCloseTo(235, 5);
    expect(endWall.mesh.boundingBox().max[1] - endWall.mesh.boundingBox().min[1]).toBeCloseTo(245.5, 5);
    expect(packPlan([{ mesh, qty: 1 }], options.bed, options.bedMargin).placements).toHaveLength(1);
    expect(() => packPlan([{ mesh, qty: 1 }], options.bed, options.bedMargin, 6, [exclusion])).toThrow();
    const rearLoading = { ...options, rearLoad: true };
    expect(check(rearLoading, solve(rearLoading)).some(message => message.startsWith("FAIL end wall"))).toBe(false);
    expect(partManifest(rearLoading, solve(rearLoading)).some(part => part.source.plate === "end-wall")).toBe(false);
  }));
}

test("a rounded print failure falls back to an exact queue threshold with packable source meshes", () => geo.arena(() => {
  const options: Options = { ...DEFAULTS, canD: 66.1, canL: 50, cascade: false, lanesWide: 1, tiers: 2,
    left: "none", right: "none", bed: [82.8, 256, 256] };
  const rounded = { ...options, length: 154 };
  expect(check(rounded, solve(rounded)).some(message => message.startsWith("FAIL"))).toBe(true);
  const layout = fitSpace({ w: 100, d: 180, h: 210, front: 0 }, options, { cascade: false })[0];
  expect(layout.derived.L).toBeCloseTo(153.2, 8);
  expect(layout.cans).toBe(4);
  expect(layout.derived.seams).toEqual([0]);
  const parts = partList(buildAll(geo, layout.options, layout.derived), layout.options);
  const plan = packPlan(parts.map(part => ({ mesh: meshDataOf(part.name, part.mesh.getMesh()), qty: part.qty })), options.bed, options.bedMargin);
  expect(plan.placements.length).toBe(parts.reduce((total, part) => total + part.qty, 0));
  verifyPackedVertices(plan, options);
}));

for (const along of ["front", "centre", "back"] as const) {
  test(`Gridfinity ${along} depth accounts for the actual printed floor`, () => geo.arena(() => {
    const layouts = fitSpace({ w: 180, d: 170.5, h: 210, front: 0 },
      { ...DEFAULTS, base: "gridfinity", along, left: "none", right: "none" }, { cascade: false });
    expect(layouts.length).toBeGreaterThan(0);
    for (const layout of layouts) {
      const parts = partList(buildAll(geo, layout.options, layout.derived), layout.options);
      const deckName = partManifest(layout.options, layout.derived).find(part => part.source.kind === "grid")!.name;
      const deck = parts.find(part => part.name === deckName)!;
      const bounds = deck.mesh.boundingBox();
      const actualDepth = bounds.max[0] - bounds.min[0];
      expect(actualDepth).toBeLessThanOrEqual(170.5 + 1e-6);
      expect(layout.footprint[1]).toBeCloseTo(actualDepth, 5);
    }
  }));
}

test("shared cut ranges respect outward-rounded two-tongue deck endpoints", () => geo.arena(() => {
  const options: Options = { ...DEFAULTS, cascade: false, length: 326, canL: 121.8,
    lanesWide: 1, tiers: 1, left: "tongue", right: "tongue", bed: [177.3, 256, 256] };
  const derived = solve(options);
  expect(derived.seams).toEqual([0]);
  const parts = partList(buildAll(geo, options, derived), options);
  const rearName = partManifest(options, derived).find(part => part.source.plate === "deck" && part.source.half === "rear")!.name;
  const rear = parts.find(part => part.name === rearName)!;
  const mesh = meshDataOf(rear.name, rear.mesh.getMesh());
  const transverse = mesh.bbox[4] - mesh.bbox[1];
  expect(transverse).toBeGreaterThan(options.bed[0] - 2 * options.bedMargin);
  const ranges = sharedPrintSeamRanges(options, derived, derived.plateY);
  expect(ranges.length).toBeGreaterThan(0);
  expect(ranges.every(([minimum]) => minimum > -1)).toBe(true);
  const plan = packPlan(parts.map(part => ({ mesh: meshDataOf(part.name, part.mesh.getMesh()), qty: part.qty })), options.bed, options.bedMargin);
  verifyPackedVertices(plan, options);
  // A one-millimetre forward cut leaves an actual wide rear deck that cannot
  // rotate onto the short bed axis, even though its nominal width fits exactly.
  const rejected = solve(options, 0, [-1]);
  expect(check(options, rejected).some(message => message.startsWith("FAIL deck section"))).toBe(true);
  const rejectedParts = partList(buildAll(geo, options, rejected), options);
  const rejectedRear = rejectedParts.find(part => part.name === rearName)!;
  expect(() => packPlan([{ mesh: meshDataOf(rejectedRear.name, rejectedRear.mesh.getMesh()), qty: 1 }], options.bed, options.bedMargin)).toThrow();
}));

test("shared crest ranges exclude an unprintable divider without rejecting ordinary centre cuts", () => geo.arena(() => {
  const options: Options = { ...DEFAULTS, canD: 100, canL: 122.5, length: 400, slope: 7.5,
    cascade: false, left: "none", right: "none", lanesWide: 1, tiers: 2, bed: [169.1, 250, 256] };
  const derived = solve(options, 0, [0]);
  expect(derived.H).toBe(159);
  expect(derived.OW).toBe(138);
  expect(derived.seams).toEqual([0]);
  expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
  const ordinaryParts = partList(buildAll(geo, options, derived), options);
  const wallName = partManifest(options, derived).find(part => part.source.plate?.startsWith("wall"))!.name;
  const wallBounds = ordinaryParts.find(part => part.name === wallName)!.mesh.boundingBox();
  const ordinaryWallSpan = wallBounds.max[1] - wallBounds.min[1];
  expect(ordinaryWallSpan).toBeCloseTo(162.8330127, 5);
  expect(ordinaryWallSpan).toBeLessThan(options.bed[0] - 2 * options.bedMargin);
  const ordinaryPlan = packPlan(ordinaryParts.map(part => ({ mesh: meshDataOf(part.name, part.mesh.getMesh()), qty: part.qty })), options.bed, options.bedMargin);
  expect(ordinaryPlan.placements).toHaveLength(28);
  verifyPackedVertices(ordinaryPlan, options);
  expect(sharedPrintSeamRanges(options, derived, derived.OW)).toEqual([]);

  // Build the real shared source on a printer that supports it, then measure
  // and pack those untouched meshes against the narrow printer independently.
  const layout = resolveMixedBuild({ w: 400, d: 400, h: 500, front: 0 }, {
    shared: { ...options, base: "flat", bed: [256, 256, 256] }, shareCompatibleWalls: true,
    stacks: [0, 1].map(() => ({ canDiameter: 100, canHeight: 122.5, depth: 400, tiers: 2 })),
  });
  expect(layout.boundaries?.[0].kind).toBe("shared");
  expect(layout.stacks.map(stack => stack.derived.seams)).toEqual([[0], [0]]);
  const sharedParts = buildMixedGeometry(geo, layout);
  const dividers = mixedPartManifest(layout).filter(part => part.source.kind === "shared-divider");
  expect(dividers).toHaveLength(2);
  for (const descriptor of dividers) {
    const part = sharedParts.find(part => part.name === descriptor.name)!;
    expect(part.mesh.status()).toBe("NoError");
    expect(part.mesh.decompose()).toHaveLength(1);
    const bounds = part.mesh.boundingBox();
    expect(bounds.max[0] - bounds.min[0]).toBe(200);
    expect(bounds.max[1] - bounds.min[1] - ordinaryWallSpan).toBeCloseTo(0.6, 5);
    expect(bounds.max[1] - bounds.min[1]).toBeGreaterThan(options.bed[0] - 2 * options.bedMargin);
    const mesh = meshDataOf(part.name, part.mesh.getMesh());
    expect(packPlan([{ mesh, qty: 1 }], [256, 256, 256], options.bedMargin).placements).toHaveLength(1);
    expect(() => packPlan([{ mesh, qty: 1 }], options.bed, options.bedMargin)).toThrow(/fits no plate/);
  }
}));
