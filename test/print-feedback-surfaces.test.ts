import { expect, test } from "bun:test";
import { DEFAULTS, K, PATTERNS, buildAll, buildDeck, buildEndWall, buildWall, laneOf, solve, type Options } from "../src/geometry";
import type { Manifold } from "manifold-3d";
import { geo } from "./geo";

function expectSameMaterial(first: Manifold, second: Manifold, context: string) {
  expect(Math.abs(geo.diff(first, [second]).volume()), `${context}: material only on first face`).toBeLessThan(1e-7);
  expect(Math.abs(geo.diff(second, [first]).volume()), `${context}: material only on second face`).toBeLessThan(1e-7);
  expect(first.volume(), `${context}: nonempty comparison`).toBeGreaterThan(1);
}

for (const pattern of PATTERNS) for (const design of ["standard", "minimal"] as const)
  test(`${design} ${pattern} wall fields have identical flush faces`, () => geo.arena(() => {
    const options: Options = { ...DEFAULTS, pattern, design, length: 240 };
    const derived = solve(options), lane = laneOf(options, derived, "bottom");
    const thickness = 0.1, lowerHeight = 25, upperHeight = lane.H - K.border;
    for (const side of [-1, 1]) {
      const wall = buildWall(geo, options, derived, lane, side);
      const centres = [side * (derived.IW / 2 + thickness / 2), side * (derived.OW / 2 - thickness / 2)];
      const faces = centres.map(centre => geo.isect(wall, geo.box(derived.L - 2 * K.border, thickness,
        upperHeight - lowerHeight, 0, centre, (upperHeight + lowerHeight) / 2)).translate([0, -centre, 0]));
      expectSameMaterial(faces[0], faces[1], `side ${side}`);
    }
    const endWall = buildEndWall(geo, options, derived, lane);
    const centres = [lane.xe + thickness / 2, lane.xe + options.wall - thickness / 2];
    const faces = centres.map(centre => geo.isect(endWall, geo.box(thickness, derived.IW - 2 * K.border,
      lane.ewh - lane.te - 2 * K.border, centre, 0, (lane.ewh + lane.te) / 2)).translate([-centre, 0, 0]));
    expectSameMaterial(faces[0], faces[1], "end wall");
  }));

function verifyCentreSupport(options: Options, gridBase = false) {
  const derived = solve(options), margin = 0.01, planeTolerance = 0.001;
  for (const role of options.cascade ? ["bottom", "mid", "top"] as const : ["top"] as const) {
    const lane = laneOf(options, derived, role);
    let deck: Manifold;
    if (gridBase && role === "bottom") {
      const plate = buildAll(geo, options, derived).gridDeck!;
      expect(derived.split).toBe(true);
      deck = geo.union(plate.sections ?? (plate.whole ? [plate.whole] : [plate.front!, plate.rear!]));
    } else deck = buildDeck(geo, options, derived, lane);
    let checkedOpenings = 0;
    for (let index = 0; index + 1 < lane.edges.length; index += 2) {
      const start = lane.edges[index], end = lane.edges[index + 1];
      if (end - start <= 12) continue;
      const first = start + margin, last = end - margin;
      const halfWidth = K.minimalT / 2, probeHalfWidth = (halfWidth + derived.railHy) / 2;
      const heightAt = (position: number) => K.deckLo + (position - lane.xd) * derived.tan;
      const probe = geo.box(last - first, 2 * probeHalfWidth, lane.dhi + 1, (first + last) / 2, 0, (lane.dhi + 1) / 2);
      const actual = geo.isect(deck, probe), bounds = actual.boundingBox();
      expect(Math.abs(bounds.min[1] + halfWidth)).toBeLessThan(planeTolerance);
      expect(Math.abs(bounds.max[1] - halfWidth)).toBeLessThan(planeTolerance);
      actual.warpBatch(coordinates => {
        for (let offset = 0; offset < coordinates.length; offset += 3) {
          const x = coordinates[offset], y = coordinates[offset + 1], z = coordinates[offset + 2];
          const distanceToBoundary = Math.min(Math.abs(Math.abs(y) - halfWidth), Math.abs(z),
            Math.abs(z - heightAt(x)), Math.abs(x - first), Math.abs(x - last));
          expect(distanceToBoundary).toBeLessThan(planeTolerance);
        }
      }).boundingBox();
      const interior = geo.prismY(geo.poly([[first + margin, margin], [last - margin, margin],
        [last - margin, heightAt(last - margin) - margin], [first + margin, heightAt(first + margin) - margin]]),
      K.minimalT - 2 * margin, -halfWidth + margin);
      expect(geo.diff(interior, [deck]).isEmpty()).toBe(true);
      const envelope = geo.prismY(geo.poly([[first - margin, -margin], [last + margin, -margin],
        [last + margin, heightAt(last + margin) + margin], [first - margin, heightAt(first - margin) + margin]]),
      K.minimalT + 2 * margin, -halfWidth - margin);
      expect(geo.diff(actual, [envelope]).isEmpty()).toBe(true);
      for (const side of [-1, 1]) {
        const cavity = geo.box(last - first, derived.railHy - halfWidth - 2 * margin, lane.dhi + 1,
          (first + last) / 2, side * (derived.railHy + halfWidth) / 2, (lane.dhi + 1) / 2 + margin);
        expect(geo.isect(deck, cavity).isEmpty()).toBe(true);
      }
      checkedOpenings++;
    }
    expect(checkedOpenings).toBeGreaterThan(0);
  }
}

for (const pattern of PATTERNS) for (const design of ["standard", "minimal"] as const)
  for (const cascade of [false, true]) test(`${design} ${pattern} cascade ${cascade} keeps a deck-height centre support`, () => geo.arena(() => {
    verifyCentreSupport({ ...DEFAULTS, length: 240, pattern, design, cascade });
  }));

for (const slope of [0, 10]) for (const fit of [-0.2, 0, 0.3]) for (const base of ["flat", "feet", "gridfinity"] as const)
  test(`${base} slope ${slope} fit ${fit} preserves the centre support at dimension boundaries`, () => geo.arena(() => {
    verifyCentreSupport({ ...DEFAULTS, length: 240, slope, fit, base, cascade: true, design: "minimal" }, base === "gridfinity");
  }));
