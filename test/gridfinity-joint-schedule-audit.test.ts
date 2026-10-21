import { expect, test } from "bun:test";
import { DEFAULTS, K, buildAll, check, laneOf, partList, solve, type Options } from "../src/geometry";
import { assemblyPlacements, partManifest } from "../src/assembly";
import { clearanceOf, earJoint, earNotchH, placeSide, tabSnap } from "../src/features/joints";
import { stand } from "../src/features/pose";
import { gridUnit } from "../src/features/gridfinity";
import { materializePlacement, meshDataOf, packPlan } from "../src/export";
import { geo } from "./geo";

const settings: Options = { ...DEFAULTS, canD: 77, canL: 122.5, length: 253, tiers: 1, lanesWide: 1,
  cascade: false, base: "gridfinity", shelfCells: [7, 4], bed: [180, 180, 180] };

for (const fit of [-.2, 0, .3]) for (const along of ["front", "centre", "back"] as const)
  for (const length of [253, 300]) test(`complete aligned Gridfinity joints: ${along}, ${length} mm, fit ${fit}`, () => geo.arena(() => {
    const options = { ...settings, fit, along, length }, derived = solve(options), lane = laneOf(options, derived, "top");
    const seam = along === "front" && length === 253 ? 1 : 0;
    expect(derived.seams).toEqual([seam]);
    expect(derived.pinPositions).toEqual(length === 253 ? [-81.5, 81.5] : [-105, 105]);
    expect(lane.tabs).toEqual(length === 253 ? [-113.5, 104.5, -43.2, 34.2] : [-137, 128, -51, 42]);
    expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
    expect(lane.tabs.filter(position => position < seam)).toHaveLength(2);
    expect(lane.tabs.filter(position => position > seam)).toHaveLength(2);
    const parts = partList(buildAll(geo, options, derived), options);
    expect(parts.map(({ name, qty }) => ({ name, qty }))).toEqual(partManifest(options, derived).map(({ name, qty }) => ({ name, qty })));
    const catalogue = new Map(parts.map(part => [part.name, part.mesh]));
    const placed = [...assemblyPlacements(options, derived)].map(placement => ({ ...placement,
      mesh: stand(catalogue.get(placement.name)!, placement.pose) }));
    expect(placed).toHaveLength(16);
    const deckParts = placed.filter(part => part.name.startsWith("grid-deck"));
    const deck = geo.union(deckParts.map(part => part.mesh));
    const clearance = clearanceOf(options), joint = earJoint(geo, { wall: options.wall, through: lane.dhi, clearance });
    const prongs = geo.diff(geo.box(K.earW, options.wall, earNotchH(clearance), 0, 0, earNotchH(clearance) / 2), [joint.notch]).decompose();
    expect(prongs).toHaveLength(2);
    const snap = tabSnap(clearance, earNotchH(clearance), K.tabW), rootHeight = K.snapLen - snap.peak;
    for (const side of [-1, 1]) {
      const wall = geo.union(placed.filter(part => part.name.includes(side > 0 ? "wall-left" : "wall-right")).map(part => part.mesh));
      for (const ear of lane.tabs) {
        for (const prong of prongs) {
          const expected = placeSide(prong, side, ear, side * derived.py, 0);
          expect(geo.diff(expected, [wall]).volume(), `prong at ${ear}`).toBeLessThan(1e-6);
        }
        for (const direction of [-1, 1]) {
          const root = placeSide(geo.box(K.snapT, options.wall, rootHeight,
            direction * (K.tabW / 2 - K.snapT / 2), 0, earNotchH(clearance) + rootHeight / 2), side, ear, side * derived.py, 0);
          expect(geo.diff(root, [wall]).volume(), `root at ${ear}`).toBeLessThan(1e-6);
        }
        const expectedEar = placeSide(geo.diff(joint.ear, [joint.slot]), side, ear, side * derived.py, 0);
        expect(geo.diff(expectedEar, [deck]).volume(), `deck ear at ${ear}`).toBeLessThan(1e-6);
      }
    }
    for (let first = 0; first < placed.length; first++) for (let second = first + 1; second < placed.length; second++) {
      const a = placed[first].mesh.boundingBox(), b = placed[second].mesh.boundingBox();
      if ([0, 1, 2].every(axis => Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]) > 1e-6))
        expect(geo.isect(placed[first].mesh, placed[second].mesh).volume(), `${placed[first].name}/${placed[second].name}`).toBeLessThan(1e-5);
    }
    for (const magnets of [false, true]) {
      const printableOptions = { ...options, magnets };
      const printables = magnets ? partList(buildAll(geo, printableOptions, derived), printableOptions) : parts;
      for (const part of printables) {
        expect(part.mesh.status(), part.name).toBe("NoError");
        expect(part.mesh.decompose(), part.name).toHaveLength(1);
      }
      const packed = packPlan(printables.map(part => ({ mesh: meshDataOf(part.name, part.mesh.getMesh()), qty: part.qty })), options.bed, options.bedMargin);
      expect(packed.placements).toHaveLength(16);
      for (const placement of packed.placements) {
        const bounds = materializePlacement(packed.geometries[placement.geometry], placement).bbox;
        for (const axis of [0, 1]) {
          expect(bounds[axis]).toBeGreaterThanOrEqual(3 - 1e-5);
          expect(bounds[axis + 3]).toBeLessThanOrEqual(177 + 1e-5);
        }
      }
    }
    const pockets = gridUnit(geo, derived, true, clearance).pockets;
    const centers = pockets.map(pocket => { const bounds = pocket.boundingBox();
      return [(bounds.min[0] + bounds.max[0]) / 2, (bounds.min[1] + bounds.max[1]) / 2]; });
    const [floorX, floorY] = derived.floor, [columns, rows] = derived.floorCells;
    for (let column = 0; column < columns; column++) for (let row = 0; row < rows; row++)
      for (const horizontal of [-13, 13]) for (const vertical of [-13, 13]) {
        const x = floorX - K.gridGap + (column + .5) * K.gridPitch + horizontal;
        const y = floorY - K.gridGap + (row + .5) * K.gridPitch + vertical;
        const rim = geo.diff(geo.cyl(K.magnetR + 1, K.magnetDepth, x, y, -K.unitH), [geo.cyl(K.magnetR, K.magnetDepth, x, y, -K.unitH)]);
        const owned = deckParts.some(part => geo.diff(rim, [part.mesh]).volume() < 1e-6);
        expect(centers.some(([centerX, centerY]) => Math.abs(centerX - x) < 1e-6 && Math.abs(centerY - y) < 1e-6), `magnet ${x}/${y}`).toBe(owned);
      }
  }));

test("all-ear guards reject fixed collisions while movable ears follow the generated schedule", () => geo.arena(() => {
  const options = { ...settings, along: "front" as const }, original = solve(options);
  const broken = { ...original, seams: [-167 / 3, 167 / 3], pinPositions: [-81.5, 0, 81.5] };
  expect(check(options, broken).some(message => message.includes("ears overlap retaining-pin"))).toBe(true);
  const originalLane = laneOf(options, original, "top");
  const endEars = [originalLane.xd + K.earW / 2 + 1, originalLane.xe - K.earW / 2 - 1];
  for (const ear of originalLane.tabs) {
    const movedPin = { ...original, pinPositions: [...original.pinPositions, ear] };
    const lane = laneOf(options, movedPin, "top");
    if (endEars.includes(ear)) {
      expect(lane.tabs).toContain(ear);
      expect(check(options, movedPin).some(message => message.includes("ears overlap retaining-pin"))).toBe(true);
      continue;
    }
    // Interior ties are optional bearings: laneOf has always omitted them near
    // a pin. Check the geometry that is actually generated, not an original ear
    // which no longer belongs to this altered schedule.
    expect(lane.tabs).toEqual(originalLane.tabs.filter(position => position !== ear));
    expect(lane.tabs).toHaveLength(3);
    for (const endEar of endEars) expect(lane.tabs).toContain(endEar);
    for (const remainingEar of lane.tabs) for (const pin of movedPin.pinPositions)
      expect(Math.abs(remainingEar - pin)).toBeGreaterThanOrEqual(23 - 1e-8);
    const parts = partList(buildAll(geo, options, movedPin), options);
    for (const part of parts) {
      expect(part.mesh.status(), part.name).toBe("NoError");
      expect(part.mesh.decompose(), part.name).toHaveLength(1);
    }
    const catalogue = new Map(parts.map(part => [part.name, part.mesh]));
    const placed = [...assemblyPlacements(options, movedPin)].map(placement => ({ ...placement,
      mesh: stand(catalogue.get(placement.name)!, placement.pose) }));
    const deck = geo.union(placed.filter(part => part.name.startsWith("grid-deck")).map(part => part.mesh));
    const clearance = clearanceOf(options), joint = earJoint(geo, { wall: options.wall, through: lane.dhi, clearance });
    const prongs = geo.diff(geo.box(K.earW, options.wall, earNotchH(clearance), 0, 0, earNotchH(clearance) / 2), [joint.notch]).decompose();
    expect(prongs).toHaveLength(2);
    for (const side of [-1, 1]) {
      const wall = geo.union(placed.filter(part => part.name.includes(side > 0 ? "wall-left" : "wall-right")).map(part => part.mesh));
      for (const remainingEar of lane.tabs) {
        for (const prong of prongs) expect(geo.diff(placeSide(prong, side, remainingEar, side * movedPin.py, 0), [wall]).volume()).toBeLessThan(1e-6);
        const expectedEar = placeSide(geo.diff(joint.ear, [joint.slot]), side, remainingEar, side * movedPin.py, 0);
        expect(geo.diff(expectedEar, [deck]).volume()).toBeLessThan(1e-6);
      }
    }
  }
}));

test("whole Gridfinity sources remain whole and public alternate cuts remain flat-only", () => {
  expect(solve({ ...settings, length: 140 }).seams).toEqual([]);
  expect(() => solve(settings, 0, [1])).toThrow("flat, non-cascading");
});

for (const changes of [
  { length: 520, bed: [180, 180, 256], slope: 0 },
  { length: 520, lanesWide: 1, tiers: 3, left: "none", right: "none", bed: [180, 180, 180], design: "minimal" },
] as const) test(`cascade end sections retain their protected bearing: ${JSON.stringify(changes)}`, () => {
  const options = { ...DEFAULTS, ...changes, bed: [...changes.bed] } as Options;
  const derived = solve(options);
  expect(derived.seams).toEqual([-130, 0, 130]);
  for (const role of ["mid", "top"] as const) {
    const lane = laneOf(options, derived, role), edges = [-derived.L / 2, ...derived.seams, derived.L / 2];
    const counts = edges.slice(0, -1).map((start, index) =>
      lane.tabs.filter(position => position > start && position < edges[index + 1]).length);
    expect(counts).toEqual([1, 2, 2, 2]);
    for (const ear of lane.tabs) {
      for (const seam of derived.seams) expect(Math.abs(ear - seam)).toBeGreaterThanOrEqual(23 - 1e-8);
      for (const pin of derived.pinPositions) expect(Math.abs(ear - pin)).toBeGreaterThanOrEqual(23 - 1e-8);
    }
  }
  expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
});

test("unsupported empty end and interior sections fail the independent bearing check", () => {
  const options: Options = { ...DEFAULTS, length: 520, bed: [180, 180, 256], slope: 0 };
  const original = solve(options);
  // At -248.5 the near-end section is only 11.5 mm long: its two
  // seam ears lie outside that section, and the protected front ear is at -169.
  for (const [seams, emptySection] of [[[-248.5, 0, 130], 0], [[-130, -120, 130], 1]] as const) {
    const unsupported = { ...original, seams: [...seams] };
    const lane = laneOf(options, unsupported, "top"), edges = [-unsupported.L / 2, ...seams, unsupported.L / 2];
    expect(lane.tabs.filter(position => position > edges[emptySection] && position < edges[emptySection + 1])).toHaveLength(0);
    expect(check(options, unsupported).some(message => message.startsWith("FAIL top wall sections need"))).toBe(true);
  }
});

for (const changes of [
  { length: 253.3, bedMargin: 3, bed: [180, 180, 180] },
  { length: 253.7, bedMargin: 3.1, bed: [180, 180, 180] },
  { length: 253.3, bedMargin: 3, bed: [169.65002, 180, 180] },
] as const) for (const fit of [-.2, 0, .3]) test(`decimal aligned Gridfinity cut fits actual Float32 sources: ${JSON.stringify(changes)}, fit ${fit}`, () => geo.arena(() => {
  const options: Options = { ...settings, ...changes, bed: [...changes.bed], along: "front", fit };
  const derived = solve(options), lane = laneOf(options, derived, "top");
  expect(derived.seams).toHaveLength(1);
  const [seam] = derived.seams;
  const expectedTabs = changes.length === 253.3 ? [-113.65, 104.65, -43.2, 34.2] : [-113.85, 104.85, -43.3, 34.3];
  expect(lane.tabs).toEqual(expectedTabs);
  expect(lane.tabs.filter(position => position < seam)).toHaveLength(2);
  expect(lane.tabs.filter(position => position > seam)).toHaveLength(2);
  expect(derived.pinPositions).toEqual([-derived.px, derived.px]);
  expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
  const capacity = Math.min(options.bed[0], options.bed[1]) - 2 * options.bedMargin;
  const minimumSeam = derived.foot[2] + K.spliceDepth - capacity;
  expect(seam).toBeGreaterThanOrEqual(minimumSeam);
  expect(seam).toBeLessThanOrEqual(expectedTabs[3] - 23);
  if (changes.length === 253.3) {
    expect(Math.fround(derived.foot[2]) - Math.fround(minimumSeam - K.spliceDepth)).toBeGreaterThan(capacity);
    expect(seam).toBeGreaterThan(minimumSeam);
  }
  const parts = partList(buildAll(geo, options, derived), options);
  expect(parts.reduce((count, part) => count + part.qty, 0)).toBe(16);
  for (const part of parts) {
    expect(part.mesh.status(), part.name).toBe("NoError");
    expect(part.mesh.decompose(), part.name).toHaveLength(1);
  }
  const packed = packPlan(parts.map(part => ({ mesh: meshDataOf(part.name, part.mesh.getMesh()), qty: part.qty })), options.bed, options.bedMargin);
  expect(packed.placements).toHaveLength(16);
  for (const placement of packed.placements) {
    const bounds = materializePlacement(packed.geometries[placement.geometry], placement).bbox;
    for (const axis of [0, 1]) {
      expect(bounds[axis]).toBeGreaterThanOrEqual(options.bedMargin - 1e-5);
      expect(bounds[axis + 3]).toBeLessThanOrEqual(options.bed[axis] - options.bedMargin + 1e-5);
    }
  }
}));
