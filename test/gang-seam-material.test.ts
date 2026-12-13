import { expect, test } from "bun:test";
import { DEFAULTS, K, SIDES, buildAll, buildDeck, buildLanePlates, check, gangInner, laneOf, partList, solve, splitDeck, tierRole, type Options } from "../src/geometry";
import { assemblyPlacements, partManifest } from "../src/assembly";
import { fitSpace, resolveUniformArrangement } from "../src/solver";
import { clearanceOf, earJoint, earNotchH, gangJoint, placeSide, tabSnap, tSlotJoint } from "../src/features/joints";
import { platePose, stand } from "../src/features/pose";
import { meshDataOf, packPlan, type MeshData } from "../src/export";
import { geo, overhangArea } from "./geo";

function indexedComponents(mesh: MeshData): number {
  const parents = Array.from({ length: mesh.pos.length / 3 }, (_, index) => index);
  function root(vertex: number): number {
    while (parents[vertex] !== vertex) {
      parents[vertex] = parents[parents[vertex]];
      vertex = parents[vertex];
    }
    return vertex;
  }
  for (let triangle = 0; triangle < mesh.idx.length; triangle += 3) {
    parents[root(mesh.idx[triangle + 1])] = root(mesh.idx[triangle]);
    parents[root(mesh.idx[triangle + 2])] = root(mesh.idx[triangle]);
  }
  return new Set(Array.from(mesh.idx, root)).size;
}

const shelf = { w: 180, d: 442, h: 300, front: 0 };

for (const fit of [-0.2, 0, 0.3]) for (const design of ["standard", "minimal"] as const)
  test(`the offered 442 mm cascade prints every source as one connected part: ${design}, fit ${fit}`, () => geo.arena(() => {
    const seed: Options = { ...DEFAULTS, canL: 40, length: 442, fit, design };
    const layout = fitSpace(shelf, seed, { cascade: true }).find(candidate => candidate.style === "cascade" && candidate.derived.L === 442);
    expect(layout).toBeDefined();
    const { options, derived } = layout!;
    expect([options.tiers, options.lanesWide]).toEqual([3, 2]);
    expect(check(options, derived)).toEqual([]);
    const requested = resolveUniformArrangement(shelf, seed, { style: "cascade", tiers: 3, lanesWide: 2, length: 442 }, { cascade: true });
    expect(requested.options.length).toBe(442);
    expect(requested.footprint).toEqual(layout!.footprint);
    const parts = partList(buildAll(geo, options, derived), options);
    expect(parts).toHaveLength(25);
    expect(parts.reduce((total, part) => total + part.qty, 0)).toBe(76);
    const printable = parts.map(part => {
      expect(part.mesh.status(), part.name).toBe("NoError");
      expect(part.mesh.decompose(), part.name).toHaveLength(1);
      expect(overhangArea(part.mesh), part.name).toBeLessThan(1e-6);
      const mesh = meshDataOf(part.name, part.mesh.getMesh());
      expect(indexedComponents(mesh), part.name).toBe(1);
      return { mesh, qty: part.qty };
    });
    expect(packPlan(printable, options.bed, options.bedMargin).placements).toHaveLength(76);
  }));

for (const fit of [-0.2, 0, 0.3]) for (const design of ["standard", "minimal"] as const)
  test(`the complete 442 mm assembly seats and both deck halves retain their neighbour: ${design}, fit ${fit}`, () => geo.arena(() => {
    const options: Options = { ...DEFAULTS, canL: 40, length: 442, tiers: 3, lanesWide: 2, fit, design };
    const derived = solve(options);
    const parts = partList(buildAll(geo, options, derived), options);
    const catalogue = new Map(parts.map(part => [part.name, part.mesh]));
    const descriptors = new Map(partManifest(options, derived).map(part => [part.name, part]));
    const placed = [...assemblyPlacements(options, derived)].map(placement => ({ ...placement, mesh: stand(catalogue.get(placement.name)!, placement.pose) }));
    for (let first = 0; first < placed.length; first++) for (let second = first + 1; second < placed.length; second++) {
      const firstBounds = placed[first].mesh.boundingBox(), secondBounds = placed[second].mesh.boundingBox();
      if ([0, 1, 2].every(axis => Math.min(firstBounds.max[axis], secondBounds.max[axis]) - Math.max(firstBounds.min[axis], secondBounds.min[axis]) > 1e-6))
        expect(geo.isect(placed[first].mesh, placed[second].mesh).volume(), `${placed[first].name}/${placed[second].name}`).toBeLessThan(1e-5);
    }
    for (let tier = 0; tier < options.tiers; tier++) for (const half of ["front", "rear"] as const) {
      const height = tier === 0 ? 0 : derived.Hb + (tier - 1) * derived.H;
      const decks = placed.filter(placement => {
        const source = descriptors.get(placement.name)!.source;
        return source.plate?.startsWith("deck") && source.half === half && placement.pose.translate[2] === height;
      }).sort((first, second) => first.pose.translate[1] - second.pose.translate[1]);
      expect(decks).toHaveLength(2);
      // Measure every scheduled joint in this source half. Its head shoulders
      // have total width head - neck - 2c and penetrate 1 - c after a 1 mm pull.
      const clearance = clearanceOf(options);
      const jointCount = laneOf(options, derived, tierRole(options, tier)).tongues
        .filter(position => half === "front" ? position < derived.seams[0] : position > derived.seams[0]).length;
      expect(jointCount).toBeGreaterThan(0);
      const expectedYOverlap = jointCount * (K.gangHead - K.earW - 2 * clearance) * (1 - clearance) * K.deckLo;
      expect(geo.isect(decks[0].mesh, decks[1].mesh.translate([0, 1, 0])).volume(), `tier ${tier}/${half}/Y`).toBeCloseTo(expectedYOverlap, 6);
      for (const shift of [[-1, 0, 0], [1, 0, 0]] as [number, number, number][])
        expect(geo.isect(decks[0].mesh, decks[1].mesh.translate(shift)).volume(), `tier ${tier}/${half}/${shift}`).toBeGreaterThan(10);
    }
  }));

for (const fit of [-0.2, 0, 0.3]) for (const design of ["standard", "minimal"] as const)
  test(`the transverse protection boundary keeps actual sockets and deck sections safe: ${design}, fit ${fit}`, () => {
    const clearance = K.cl + fit;
    const threshold = 2 * (K.spliceDepth + K.spliceTip / 2 + 2 * clearance + K.ligMin) - DEFAULTS.clearance;
    for (const canL of [threshold - 0.1, threshold, threshold + 0.1]) geo.arena(() => {
      const options: Options = { ...DEFAULTS, canL, length: 442, tiers: 5, fit, design };
      const derived = solve(options);
      for (const role of ["bottom", "mid", "top"] as const) {
        const lane = laneOf(options, derived, role);
        const splice = tSlotJoint(geo, { neck: K.spliceBase, head: K.spliceTip, clearance, zb: 0, H: lane.H }).female.splitByPlane([1, 0, 0], 0)[1];
        const socket = gangJoint(geo, { run: 1, clearance, through: lane.dhi, wall: options.wall }).female;
        for (const position of lane.tongues)
          expect(splice.minGap(placeSide(socket, 1, position, -derived.IW / 2, 0), 1000)).toBeGreaterThanOrEqual(K.ligMin - 1e-6);
        for (const section of splitDeck(geo, options, derived, lane, buildDeck(geo, options, derived, lane))) {
          expect(section.status()).toBe("NoError");
          expect(section.decompose()).toHaveLength(1);
        }
      }
    });
  });

for (const length of [285, 300, 440, 442]) for (const fit of [-0.2, 0, 0.3])
  for (const design of ["standard", "minimal"] as const)
    test(`narrow-can deck sections retain material around gang/splice sockets: ${length}, ${design}, fit ${fit}`, () => geo.arena(() => {
      const options: Options = { ...DEFAULTS, canL: 40, length, fit, design, tiers: 5 };
      const derived = solve(options);
      expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
      for (const role of ["bottom", "mid", "top"] as const) {
        const lane = laneOf(options, derived, role);
        const splice = tSlotJoint(geo, { neck: K.spliceBase, head: K.spliceTip, clearance: clearanceOf(options), zb: 0, H: lane.H });
        const socket = gangJoint(geo, { run: 1, clearance: clearanceOf(options), through: lane.dhi, wall: options.wall }).female;
        for (const seam of derived.seams) for (const position of lane.tongues) {
          const frontSocket = splice.female.translate([seam, 0, 0]).splitByPlane([1, 0, 0], seam)[1];
          const gangSocket = placeSide(socket, 1, position, -derived.IW / 2, 0);
          expect(frontSocket.minGap(gangSocket, 1000), `${role} socket ${position} / seam ${seam}`).toBeGreaterThanOrEqual(K.ligMin - 1e-6);
        }
        for (const plate of buildLanePlates(geo, options, derived, role, new Set(["deck", "deck-mirrored"]))) {
          const sections = plate.whole ? [plate.whole] : plate.sections ?? [plate.front!, plate.rear!];
          for (const section of sections) {
            expect(section.status(), `${role}/${plate.name}`).toBe("NoError");
            expect(section.decompose(), `${role}/${plate.name}`).toHaveLength(1);
          }
        }
      }
    }));

test("the material oracle catches the original detached socket shoulder", () => geo.arena(() => {
  const options: Options = { ...DEFAULTS, canL: 40, length: 442 };
  const derived = solve(options);
  const lane = { ...laneOf(options, derived, "top"), tongues: [-23.1] };
  const sections = splitDeck(geo, options, derived, lane, buildDeck(geo, options, derived, lane));
  expect(sections[0].decompose()).toHaveLength(2);
  expect(indexedComponents(meshDataOf("negative-control", sections[0].getMesh()))).toBe(2);
}));

test("existing clear default schedules and wide-can both-half ganging stay unchanged", () => {
  for (const canL of [40, 122.5]) {
    const options = { ...DEFAULTS, canL };
    const derived = solve(options);
    expect(laneOf(options, derived, "top").tongues).toEqual([-114.4, -37.4, 33.8, 110.7]);
    expect(laneOf(options, derived, "bottom").tongues).toEqual([-119.2, -38, 33.5, 110.3]);
  }
  const options = { ...DEFAULTS, length: 292 };
  const derived = solve(options);
  expect(laneOf(options, derived, "top").tongues).toEqual([-25, 70.3]);
  expect(laneOf(options, derived, "bottom").tongues).toEqual([-77.8, 73.4]);
});

for (const left of SIDES) for (const right of SIDES)
  test(`narrow-can split decks mate in both repeated mid hands: ${left}/${right}`, () => {
    for (const tiers of [4, 5]) geo.arena(() => {
      const options: Options = { ...DEFAULTS, canL: 40, length: 442, lanesWide: 3, tiers, left, right, fit: 0.3, design: "minimal" };
      const derived = solve(options);
      expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
      const parts = partList(buildAll(geo, options, derived), options);
      const catalogue = new Map(parts.map(part => [part.name, part.mesh]));
      const deckNames = new Set(partManifest(options, derived).filter(part => part.source.plate?.startsWith("deck")).map(part => part.name));
      const rows = new Map<string, ReturnType<typeof buildDeck>[]>();
      for (const placement of assemblyPlacements(options, derived)) {
        if (!deckNames.has(placement.name)) continue;
        const mesh = catalogue.get(placement.name)!;
        expect(mesh.status(), placement.name).toBe("NoError");
        expect(mesh.decompose(), placement.name).toHaveLength(1);
        const key = `${placement.pose.translate[2]},${placement.pose.translate[1]}`;
        rows.set(key, [...(rows.get(key) ?? []), stand(mesh, placement.pose)]);
      }
      expect(rows.size).toBe(3 * tiers);
      for (let tier = 0; tier < tiers; tier++) {
        const height = tier === 0 ? 0 : derived.Hb + (tier - 1) * derived.H;
        const decks = Array.from({ length: 3 }, (_, lane) => geo.union(rows.get(`${height},${lane * derived.gangPitch}`)!));
        for (let lane = 1; lane < decks.length; lane++) {
          expect(geo.isect(decks[lane - 1], decks[lane]).volume()).toBeLessThan(1e-5);
          for (const shift of [[0, 1, 0], [-1, 0, 0], [1, 0, 0]] as [number, number, number][])
            expect(geo.isect(decks[lane - 1], decks[lane].translate(shift)).volume()).toBeGreaterThan(10);
        }
      }
    });
  });

for (const fit of [-0.2, 0, 0.3]) for (const design of ["standard", "minimal"] as const)
  test(`narrow-can joint shoulders and complete wall bearings belong to one print: ${design}, fit ${fit}`, () => geo.arena(() => {
    const options: Options = { ...DEFAULTS, canL: 40, length: 442, tiers: 5, fit, design };
    const derived = solve(options), clearance = clearanceOf(options);
    for (const role of ["bottom", "mid", "top"] as const) {
      const lane = laneOf(options, derived, role);
      const plates = buildLanePlates(geo, options, derived, role);
      const decks = plates.filter(plate => plate.name === "deck").flatMap(plate => plate.whole ? [plate.whole] : plate.sections ?? [plate.front!, plate.rear!]);
      // Independently sized boxes just outside each grown socket head must
      // remain solid shoulders, owned completely by a single deck section.
      for (const position of lane.tongues) for (const direction of [-1, 1]) {
        const shoulder = geo.box(K.ligMin, 2, 2, position + direction * (K.gangHead / 2 + clearance + K.ligMin / 2),
          -derived.IW / 2 + (K.spliceNeck + K.spliceDepth) / 2, 2);
        expect(decks.filter(section => geo.diff(shoulder, [section]).volume() < 1e-6), `${role} socket shoulder ${position}/${direction}`).toHaveLength(1);
      }
      const joint = earJoint(geo, { wall: options.wall, through: lane.dhi, clearance });
      for (const position of lane.tabs) for (const side of [-1, 1]) {
        const ear = placeSide(geo.diff(joint.ear, [joint.slot]), side, position, side * derived.py, 0);
        const root = placeSide(geo.diff(geo.box(K.earW, K.earRoot, K.deckLo, 0,
          -options.wall / 2 - K.earRoot / 2, K.deckLo / 2), [joint.slot]), side, position, side * derived.py, 0);
        const bearing = geo.union([ear, root]);
        expect(decks.filter(section => geo.diff(bearing, [section]).volume() < 1e-6), `${role} deck bearing ${position}/${side}`).toHaveLength(1);
      }
      const notchHeight = earNotchH(clearance);
      const prongs = geo.diff(geo.box(K.earW, options.wall, notchHeight, 0, 0, notchHeight / 2), [joint.notch]);
      const rootHeight = K.snapLen - tabSnap(clearance, notchHeight, K.tabW).peak;
      for (const plate of plates.filter(plate => plate.name.startsWith("wall-"))) {
        const side = plate.name.startsWith("wall-left") ? 1 : -1;
        const sections = (plate.whole ? [plate.whole] : plate.sections ?? [plate.front!, plate.rear!])
          .map(section => stand(section, platePose(plate.name, derived.IW, lane.xe)));
        for (const position of lane.tabs) {
          const roots = [-1, 1].map(direction => geo.box(K.snapT, options.wall, rootHeight,
            direction * (K.tabW / 2 - K.snapT / 2), 0, notchHeight + rootHeight / 2));
          const bearing = placeSide(geo.union([prongs, ...roots]), side, position, side * derived.py, 0);
          expect(sections.filter(section => geo.diff(bearing, [section]).volume() < 1e-6), `${role}/${plate.name} bearing ${position}`).toHaveLength(1);
        }
      }
    }
  }));

test("material checks reject an undersized web even when the deck remains one piece", () => geo.arena(() => {
  const options: Options = { ...DEFAULTS, canL: 40, length: 442 };
  const derived = solve(options), clearance = clearanceOf(options);
  const distance = K.gangHead / 2 + clearance + K.spliceDepth + clearance + K.ligMin;
  const position = -distance + 0.5;
  const lane = { ...laneOf(options, derived, "top"), tongues: [position] };
  const front = splitDeck(geo, options, derived, lane, buildDeck(geo, options, derived, lane))[0];
  expect(front.decompose()).toHaveLength(1);
  const splice = tSlotJoint(geo, { neck: K.spliceBase, head: K.spliceTip, clearance, zb: 0, H: lane.H }).female;
  const gang = gangJoint(geo, { run: 1, clearance, through: lane.dhi, wall: options.wall }).female;
  expect(splice.splitByPlane([1, 0, 0], 0)[1].minGap(placeSide(gang, 1, position, -derived.IW / 2, 0), 1000)).toBeLessThan(K.ligMin);
}));

test("a wide deck keeps the geometrically safe near-seam joint at 292 mm", () => geo.arena(() => {
  const options = { ...DEFAULTS, length: 292 };
  const derived = solve(options), lane = laneOf(options, derived, "top"), clearance = clearanceOf(options);
  expect(lane.tongues).toContain(-25);
  const splice = tSlotJoint(geo, { neck: K.spliceBase, head: K.spliceTip, clearance, zb: 0, H: lane.H }).female;
  const gang = gangJoint(geo, { run: 1, clearance, through: lane.dhi, wall: options.wall }).female;
  expect(splice.splitByPlane([1, 0, 0], 0)[1].minGap(placeSide(gang, 1, -25, -derived.IW / 2, 0), 1000)).toBeGreaterThan(K.ligMin);
}));

for (const fit of [-0.2, 0, 0.3]) for (const design of ["standard", "minimal"] as const)
  test(`complete gang males and narrow splice heads retain one section owner: ${design}, fit ${fit}`, () => {
    for (const length of [442, 520, 1000]) geo.arena(() => {
      const options: Options = { ...DEFAULTS, canL: 40, length, tiers: 5, fit, design };
      const derived = solve(options);
      expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
      for (const role of ["bottom", "mid", "top"] as const) {
        const lane = laneOf(options, derived, role);
        const gang = gangJoint(geo, { run: gangInner(options, derived) - (derived.IW / 2 - 1),
          clearance: clearanceOf(options), through: lane.dhi, wall: options.wall });
        const wedge = geo.prismY(geo.poly([[lane.xd, 0], [derived.L / 2, 0], [derived.L / 2, lane.te], [lane.xe, lane.te], [lane.xd, K.deckLo]]), derived.IW, -derived.IW / 2);
        // Independent T outline, including its positive-X root, clipped only
        // to the unperforated wedge rather than to the already-cut parent deck.
        const outline = geo.poly([[0.5, -15], [0.5, 15], [-3, 15], [-3, 20], [-8, 20], [-8, -20], [-3, -20], [-3, -15]]);
        for (const plate of buildLanePlates(geo, options, derived, role, new Set(["deck", "deck-mirrored"]))) {
          const sections = plate.sections ?? [plate.front!, plate.rear!];
          const reflect = (mesh: ReturnType<typeof buildDeck>) => plate.name === "deck-mirrored" ? mesh.mirror([0, 1, 0]) : mesh;
          for (const position of lane.tongues) {
            const male = reflect(placeSide(gang.male, 1, position, gangInner(options, derived), 0));
            expect(sections.filter(section => geo.diff(male, [section]).volume() < 1e-6), `${role}/${plate.name} male ${position}`).toHaveLength(1);
          }
          for (const seam of derived.seams) {
            const male = reflect(geo.isect(wedge, geo.prismZ(outline, lane.H).translate([seam, 0, 0])));
            const root = reflect(geo.box(5, 30, 2, seam + 3, 0, 2));
            const feature = geo.union([male, root]);
            expect(sections.filter(section => geo.diff(feature, [section]).volume() < 1e-6), `${role}/${plate.name} splice ${seam}`).toHaveLength(1);
          }
        }
      }
    });
  });
