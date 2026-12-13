import { expect, test } from "bun:test";
import type { Manifold } from "manifold-3d";
import { DEFAULTS, type Options } from "../src/model";
import { solve, buildAll, partList } from "../src/geometry";
import { assemblyPlacements, mixedAssemblyPlacements, type AssemblyPlacement } from "../src/assembly";
import { buildMixedGeometry } from "../src/mixed-geometry";
import { resolveMixedBuild } from "../src/solver";
import { queueGeometry } from "../src/queue";
import { stand } from "../src/features/pose";
import { geo } from "./geo";

function enclosingCylinder(diameter: number, length: number) {
  const segments = 360;
  return geo.cyl(diameter / 2 / Math.cos(Math.PI / segments), length, 0, 0, -length / 2, segments)
    .rotate([0, 0, 180 / segments]).rotate([90, 0, 0]);
}

function standingParts(parts: { name: string; mesh: Manifold }[], placements: AssemblyPlacement[]) {
  const catalogue = new Map(parts.map(part => [part.name, part.mesh]));
  return placements.map(placement => {
    const source = catalogue.get(placement.name);
    if (!source) throw new Error(`Missing printable source ${placement.name}`);
    return { name: placement.name, pose: placement.pose, mesh: stand(source, placement.pose) };
  });
}

function contact(first: Manifold, second: Manifold) {
  const firstBounds = first.boundingBox(), secondBounds = second.boundingBox();
  if ([0, 1, 2].some(axis => Math.min(firstBounds.max[axis], secondBounds.max[axis])
    - Math.max(firstBounds.min[axis], secondBounds.min[axis]) <= 1e-7)) return 0;
  return geo.isect(first, second).volume();
}

function horizontalEntry(options: Options, placed: ReturnType<typeof standingParts>, origin: [number, number, number], prefix: string) {
  const derived = solve(options);
  const tierOrigin = origin[2] + (options.cascade ? derived.Hb + (options.tiers - 2) * derived.H : (options.tiers - 1) * derived.H);
  const decks = placed.filter(part => part.name.startsWith(prefix) && part.name.includes("deck")
    && Math.abs(part.pose.translate[2] - tierOrigin) < 1e-7);
  if (!decks.length) throw new Error(`No top deck sources for ${prefix}`);
  const floor = Math.max(...decks.map(part => part.mesh.boundingBox().max[2]));
  const ceiling = tierOrigin + derived.H;
  expect(ceiling - floor).toBeGreaterThan(options.canD);
  const centreHeight = (floor + ceiling) / 2;
  const last = queueGeometry(options, derived.L).last + origin[0];
  const assemblyEnd = Math.max(...placed.map(part => part.mesh.boundingBox().max[0]));
  const outside = assemblyEnd + options.canD;
  const play = derived.IW - options.canL;
  expect(play).toBeGreaterThanOrEqual(0);
  const cylinder = enclosingCylinder(options.canD, options.canL);
  const sweep = geo.hull([-play / 2, play / 2].flatMap(axial => [last, outside]
    .map(along => cylinder.translate([along, origin[1] + axial, centreHeight]))));
  expect(sweep.boundingBox().min[0]).toBeLessThan(assemblyEnd);
  expect(outside - options.canD / 2).toBeGreaterThan(assemblyEnd);
  return sweep;
}

for (const cascade of [false, true]) for (const cover of [false, true]) for (const fit of [-.2, 0, .3]) {
  test(`full cylinder enters horizontally over all axial play: cascade${cascade},cover${cover},fit${fit}`, () => geo.arena(() => {
    const options = { ...DEFAULTS, cascade, cover, fit, rearLoad: true, stackable: false, tiers: 3, lanesWide: 1 };
    const derived = solve(options);
    const parts = partList(buildAll(geo, options, derived), options);
    const placed = standingParts(parts, [...assemblyPlacements(options, derived)]);
    const sweep = horizontalEntry(options, placed, [0, 0, 0], "lane-");
    for (const part of placed) expect(contact(sweep, part.mesh), part.name).toBeLessThan(1e-5);
    const closed = { ...options, rearLoad: false };
    const closedParts = standingParts(partList(buildAll(geo, closed, solve(closed)), closed), [...assemblyPlacements(closed, solve(closed))]);
    expect(Math.max(...closedParts.filter(part => part.name.includes("end-wall")).map(part => contact(sweep, part.mesh)))).toBeGreaterThan(1);
  }));
}

for (const sharing of [false, true]) for (const fit of [-.2, 0, .3]) {
  test(`mixed rear entries clear retained or shared complete assemblies: sharing${sharing},fit${fit}`, () => geo.arena(() => {
    const layout = resolveMixedBuild({ w: 600, d: 520, h: 400, front: 40 }, {
      shared: { ...DEFAULTS, base: "flat", rearLoad: true, fit }, shareCompatibleWalls: sharing,
      stacks: [{ canDiameter: 66, canHeight: 122.5, depth: 410, tiers: 3 }, { canDiameter: 66, canHeight: 134, depth: 410, tiers: 3 }],
    });
    if (sharing) expect(layout.boundaries?.[0].kind).toBe("shared");
    const placed = standingParts(buildMixedGeometry(geo, layout), [...mixedAssemblyPlacements(layout)]);
    for (const stack of layout.stacks) {
      const sweep = horizontalEntry(stack.options, placed, stack.origin, `stack-${stack.index + 1}-`);
      for (const part of placed) expect(contact(sweep, part.mesh), `stack${stack.index + 1}/${part.name}`).toBeLessThan(1e-5);
    }
  }));
}
