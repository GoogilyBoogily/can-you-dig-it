import { expect, test } from "bun:test";
import type { Manifold } from "manifold-3d";
import { DEFAULTS, K, PATTERNS, buildCover, check, laneOf, laneXe, solve, type MixedBuildRequest } from "../src/geometry";
import { mixedAssemblyPlacements } from "../src/assembly";
import { buildMixedGeometry } from "../src/mixed-geometry";
import { resolveMixedBuild } from "../src/solver";
import { stand } from "../src/features/pose";
import { sharedWallCoverThickness } from "../src/features/shared-wall";
import { clearanceOf, coverThicknessOf, pinJoint, placeSide } from "../src/features/joints";
import { geo, overhangArea } from "./geo";

// Each polygon face is tangent to the true circle, rather than inscribed inside it.
// The half-segment turn puts tangent faces on the X/Z axes (and integer-degree floors).
function enclosingCylinder(diameter: number, length: number) {
  const segments = 360;
  const radius = diameter / 2 / Math.cos(Math.PI / segments);
  return geo.cyl(radius, length, 0, 0, -length / 2, segments)
    .rotate([0, 0, 180 / segments]).rotate([90, 0, 0]);
}
function loadingSweep(cylinder: Manifold, centre: [number, number, number], play: number, rise: number) {
  return geo.hull([-play / 2, play / 2].flatMap(axial => [0, rise]
    .map(vertical => cylinder.translate([centre[0], centre[1] + axial, centre[2] + vertical]))));
}
function contact(first: Manifold, second: Manifold) {
  const firstBounds = first.boundingBox(), secondBounds = second.boundingBox();
  if ([0, 1, 2].some(axis => Math.min(firstBounds.max[axis], secondBounds.max[axis])
    - Math.max(firstBounds.min[axis], secondBounds.min[axis]) <= 1e-7)) return 0;
  return geo.isect(first, second).volume();
}

test("the loading oracle encloses the entered cylinder and detects the old rounded-corner obstruction", () => geo.arena(() => {
  const cylinder = enclosingCylinder(66, 122.5), bounds = cylinder.boundingBox();
  expect(bounds.min[0]).toBeCloseTo(-33, 8); expect(bounds.max[0]).toBeCloseTo(33, 8);
  expect(bounds.min[1]).toBeCloseTo(-61.25, 8); expect(bounds.max[1]).toBeCloseTo(61.25, 8);
  expect(cylinder.volume()).toBeGreaterThan(Math.PI * 33 ** 2 * 122.5);
  const sweep = loadingSweep(cylinder, [0, 0, -66], 3.5, 198);
  const oldOpening = geo.prismZ(geo.roundedRect(74, 126, 6), 12, -1);
  const oldCover = geo.diff(geo.box(100, 150, 10, 0, 0, 5), [oldOpening]);
  expect(contact(sweep, oldCover)).toBeGreaterThan(1);
}));

for (const design of ["standard", "minimal"] as const) for (const pattern of PATTERNS) {
  for (const [fitIndex, fit] of [-0.2, 0, 0.3].entries()) {
    const length = [240, 480, 900][fitIndex];
    test(`${design}/${pattern}/fit${fit}: full cylinder and full axial interval clear every ${length} mm cover section`, () => geo.arena(() => {
      const options = { ...DEFAULTS, design, pattern, fit, length };
      const derived = solve(options), thickness = sharedWallCoverThickness(options);
      expect(derived.sectionError).toBeUndefined();
      const covers = buildCover(geo, options, derived, thickness);
      expect(covers).toHaveLength(derived.seams.length + 1);
      const centre = laneXe(options, derived) - (options.canD + 8) / 2;
      const sweep = loadingSweep(enclosingCylinder(options.canD, options.canL), [centre, 0, -options.canD], options.clearance, 3 * options.canD);
      // At every cover height the complete vertical sweep projects to this exact
      // D by (entered length + full axial play) rectangle. It needs no tessellation.
      const projection = geo.box(options.canD, options.canL + options.clearance, thickness + 2, centre, 0, thickness / 2);
      for (const [section, cover] of covers.entries()) {
        expect(contact(sweep, cover), `enclosing cylinder section ${section}`).toBeLessThan(1e-5);
        expect(contact(projection, cover), `analytic projection section ${section}`).toBeLessThan(1e-5);
        expect(cover.status()).toBe("NoError");
        expect(cover.decompose()).toHaveLength(1);
        expect(overhangArea(cover)).toBeLessThan(1e-6);
      }
    }));
  }
}

for (const [diameter, length] of [[53, 100], [85, 157], [100, 200]]) {
  test(`full ${diameter} by ${length} mm cylinder clears a solid loading cover`, () => geo.arena(() => {
    const options = { ...DEFAULTS, length: 900, canD: diameter, canL: length, solid: true };
    const derived = solve(options), centre = laneXe(options, derived) - (diameter + 8) / 2;
    const sweep = loadingSweep(enclosingCylinder(diameter, length), [centre, 0, -diameter], options.clearance, 3 * diameter);
    for (const cover of buildCover(geo, options, derived)) expect(contact(sweep, cover)).toBeLessThan(1e-5);
  }));
}

test("separate-tier covers retain their intentional closed top", () => geo.arena(() => {
  const options = { ...DEFAULTS, cascade: false, length: 240 }, derived = solve(options);
  const centre = laneXe(options, derived) - (options.canD + 8) / 2;
  const sweep = loadingSweep(enclosingCylinder(options.canD, options.canL), [centre, 0, -options.canD], options.clearance, 3 * options.canD);
  expect(contact(sweep, buildCover(geo, options, derived)[0])).toBeGreaterThan(100);
}));

for (const canHeights of [[122.5, 134, 115], [122.54, 134.03, 115.08]]) {
for (const fit of [-0.2, 0, 0.3]) for (const shareCompatibleWalls of [false, true]) for (const tiers of [2, 3]) {
  test(`mixed ${canHeights[0]} mm full loading sweep fit${fit}, sharing${shareCompatibleWalls}, ${tiers} tiers clears every actual assembled part`, () => geo.arena(() => {
    const request: MixedBuildRequest = {
      shared: { ...DEFAULTS, wall: 6, fit, cascade: true, cover: true, base: "flat", design: tiers === 2 ? "standard" : "minimal" },
      shareCompatibleWalls,
      stacks: canHeights.map(canHeight => ({ canDiameter: 66, canHeight, depth: tiers === 2 ? 640 : 900, tiers })),
    };
    const layout = resolveMixedBuild({ w: 2000, d: 1200, h: 1600, front: 0 }, request);
    if (shareCompatibleWalls) expect(layout.boundaries?.filter(boundary => boundary.kind === "shared").length).toBeGreaterThan(0);
    const printables = buildMixedGeometry(geo, layout), catalogue = new Map(printables.map(part => [part.name, part.mesh]));
    const parts = [...mixedAssemblyPlacements(layout)].map(placement => ({ name: placement.name,
      mesh: stand(catalogue.get(placement.name)!, placement.pose) }));
    for (const stack of layout.stacks) {
      const { options, derived } = stack;
      const topIndex = options.tiers - 1, sign = topIndex % 2 ? -1 : 1;
      const lane = laneOf(options, derived, "top"), localX = lane.xe - (options.canD + 8) / 2;
      const elevation = derived.Hb + (topIndex - 1) * derived.H;
      const restingHeight = elevation + K.deckLo + (localX - lane.xd) * derived.tan
        + options.canD / 2 * Math.hypot(1, derived.tan);
      // The existing solver rounds inner width to 0.1 mm. The actual walls,
      // rather than a nominal pre-rounding clearance, bound permitted axial play.
      const permittedPlay = derived.IW - options.canL;
      expect(permittedPlay).toBeGreaterThan(0);
      const sweep = loadingSweep(enclosingCylinder(options.canD, options.canL),
        [stack.origin[0] + sign * localX, stack.origin[1], restingHeight], permittedPlay, 3 * options.canD);
      for (const part of parts) expect(contact(sweep, part.mesh), `${stack.index}/${part.name}`).toBeLessThan(1e-5);
    }
  }));
}
}

for (const fit of [-0.2, 0, 0.3]) {
  test(`minimum-diameter cover fit${fit} stays connected and flat-printable without enabling an unsupported cascade`, () => geo.arena(() => {
    const options = { ...DEFAULTS, length: 240, canD: 20, fit }, derived = solve(options);
    expect(check(options, derived).some(message => message.startsWith("FAIL"))).toBe(true);
    const covers = buildCover(geo, options, derived);
    expect(covers).toHaveLength(1);
    expect(covers[0].status()).toBe("NoError");
    expect(covers[0].decompose()).toHaveLength(1);
    expect(overhangArea(covers[0])).toBeLessThan(1e-6);
  }));
}

for (const fit of [-0.2, 0, 0.3]) for (const design of ["standard", "minimal"] as const) {
  test(`supported 43 mm cascade cover fit${fit}/${design} preserves actual concealed-pin retention and roof support`, () => geo.arena(() => {
    const options = { ...DEFAULTS, length: 240, canD: 43, fit, design }, derived = solve(options);
    expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toHaveLength(0);
    const covers = buildCover(geo, options, derived);
    expect(covers).toHaveLength(1);
    const cover = covers[0], joint = pinJoint(geo, { wall: options.wall, clearance: clearanceOf(options) });
    const closedOptions = { ...options, cascade: false };
    const closedCover = geo.union(buildCover(geo, closedOptions, solve(closedOptions)));
    for (const side of [-1, 1]) {
      const strip = geo.box(derived.L + 2, options.wall, coverThicknessOf(options) + 2,
        0, side * (derived.IW / 2 + options.wall / 2), coverThicknessOf(options) / 2);
      // Opening a loading window may remove cavity material, but must leave the
      // entire wall-supported strip identical to the closed-cover control.
      expect(geo.diff(geo.isect(cover, strip), [closedCover]).volume()).toBeLessThan(1e-8);
      expect(geo.diff(geo.isect(closedCover, strip), [cover]).volume()).toBeLessThan(1e-8);
    }
    for (const position of derived.pinPositions) for (const side of [-1, 1]) {
      const pin = placeSide(joint.pin, side, position, side * derived.py, 0);
      expect(geo.isect(cover, pin).volume()).toBeCloseTo(0, 6);
      for (const lift of [0.02, 0.05]) expect(geo.isect(cover.translate([0, 0, lift]), pin).volume()).toBeGreaterThan(0);
      const skin = geo.box(1, 1, 0.6, position, side * (derived.IW / 2 + K.tabT / 2), coverThicknessOf(options) - 0.3);
      expect(geo.isect(cover, skin).volume()).toBeCloseTo(skin.volume(), 6);
    }
    expect(cover.status()).toBe("NoError");
    expect(cover.decompose()).toHaveLength(1);
    expect(overhangArea(cover)).toBeLessThan(1e-6);
  }));
}
