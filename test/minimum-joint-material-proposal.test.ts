import { expect, test } from "bun:test";
import { DEFAULTS, K, buildAll, check, laneOf, partList, solve, type Derived, type Options } from "../src/geometry";
import { assemblyPlacements } from "../src/assembly";
import { clearanceOf, earJoint, earNotchH, pinJoint, pinSnap, placeSide, seamKeyRadius, seamKeySocket, tabSnap, wallSeamHeights } from "../src/features/joints";
import { platePose, stand } from "../src/features/pose";
import { geo } from "./geo";

function collisionVolumes(options: Options, derived: Derived): number[] {
  const parts = partList(buildAll(geo, options, derived), options);
  const catalogue = new Map(parts.map(part => [part.name, part.mesh]));
  const placed = [...assemblyPlacements(options, derived)].map(placement => stand(catalogue.get(placement.name)!, placement.pose));
  const volumes: number[] = [];
  for (let first = 0; first < placed.length; first++) for (let second = first + 1; second < placed.length; second++) {
    const a = placed[first].boundingBox(), b = placed[second].boundingBox();
    if ([0, 1, 2].every(axis => Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]) > 1e-6))
      volumes.push(geo.isect(placed[first], placed[second]).volume());
  }
  return volumes;
}

function verifyWallMaterial(options: Options, derived: Derived) {
  const clearance = clearanceOf(options), set = buildAll(geo, options, derived);
  for (const part of partList(set, options)) {
    expect(part.mesh.status(), part.name).toBe("NoError");
    expect(part.mesh.decompose(), part.name).toHaveLength(1);
  }
  for (const role of options.cascade ? ["bottom", "top"] as const : ["top"] as const) {
    const lane = laneOf(options, derived, role), joint = earJoint(geo, { wall: options.wall, through: lane.dhi, clearance });
    const prongs = geo.diff(geo.box(K.earW, options.wall, earNotchH(clearance), 0, 0, earNotchH(clearance) / 2), [joint.notch]).decompose();
    expect(prongs).toHaveLength(2);
    const snap = tabSnap(clearance, earNotchH(clearance), K.tabW), rootHeight = K.snapLen - snap.peak;
    for (const plate of set.lanes.find(entry => entry.role === role)!.plates.filter(plate => plate.name.startsWith("wall-"))) {
      const side = plate.name.startsWith("wall-left") ? 1 : -1;
      const sections = plate.whole ? [plate.whole] : plate.sections ?? [plate.front!, plate.rear!];
      const standingSections = sections.map(section => stand(section, platePose(plate.name, derived.IW, lane.xe)));
      const wall = geo.union(standingSections);
      for (const ear of lane.tabs) {
        const expectedProngs = prongs.map(prong => placeSide(prong, side, ear, side * derived.py, 0));
        const roots = [-1, 1].map(direction => placeSide(geo.box(K.snapT, options.wall, rootHeight,
          direction * (K.tabW / 2 - K.snapT / 2), 0, earNotchH(clearance) + rootHeight / 2), side, ear, side * derived.py, 0));
        for (const feature of [...expectedProngs, ...roots]) expect(geo.diff(feature, [wall]).volume()).toBeLessThan(1e-6);
        const completeBearing = geo.union([...expectedProngs, ...roots]);
        expect(standingSections.filter(section => geo.diff(completeBearing, [section]).volume() < 1e-6),
          `${plate.name} bearing ${ear}`).toHaveLength(1);
      }
      if (!plate.name.includes("-terminal")) for (const position of derived.pinPositions) {
        const pin = pinJoint(geo, { wall: options.wall, clearance });
        const depth = K.snapLen - pinSnap(clearance).peak;
        const roots = [-1, 1].map(direction => geo.box(K.snapT, options.wall, depth,
          position + direction * (K.tabW / 2 - K.snapT / 2), side * derived.py, lane.H - depth / 2));
        const expectedPin = placeSide(pin.pin, side, position, side * derived.py, lane.H);
        for (const feature of [expectedPin, ...roots]) expect(geo.diff(feature, [wall]).volume()).toBeLessThan(1e-6);
        const completePin = geo.union([expectedPin, ...roots]);
        expect(standingSections.filter(section => geo.diff(completePin, [section]).volume() < 1e-6),
          `${plate.name} pin ${position}`).toHaveLength(1);
      }
    }
  }
}

for (const [canD, unsafeLength, proposedLength] of [[53, 128, 146], [66, 154, 159]])
  for (const fit of [-.2, 0, .3]) test(`proposed ${proposedLength} mm cascade retains joints and clears assembly for D${canD}, fit ${fit}`, () => geo.arena(() => {
    const options: Options = { ...DEFAULTS, canD, length: proposedLength, fit, base: "flat", left: "none", right: "none",
      lanesWide: 1, tiers: 2, bed: [1000, 1000, 1000] };
    const derived = solve(options);
    expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
    expect(derived.n).toBeGreaterThanOrEqual(1);
    expect(derived.nBottom).toBeGreaterThanOrEqual(1);
    verifyWallMaterial(options, derived);
    for (const volume of collisionVolumes(options, derived)) expect(volume).toBeLessThan(1e-5);
    const unsafeOptions = { ...options, length: unsafeLength }, unsafe = solve(unsafeOptions);
    expect(check(unsafeOptions, unsafe).some(message => message.includes("ears overlap retaining-pin"))).toBe(true);
    expect(collisionVolumes(unsafeOptions, unsafe).some(volume => volume > 1e-5)).toBe(true);
  }));

test("small center-split cover preserves complete roots while cross-cut pin roots are rejected", () => geo.arena(() => {
  const options: Options = { ...DEFAULTS, canD: 20, canL: 40, length: 120, cascade: false, slope: 0, fit: .3, bed: [100, 100, 50] };
  const derived = solve(options);
  expect(derived.seams).toEqual([0]);
  expect(derived.pinPositions).toEqual([-15, 15]);
  expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
  verifyWallMaterial(options, derived);
  for (const volume of collisionVolumes(options, derived)) expect(volume).toBeLessThan(1e-5);
  const crossCut = { ...derived, pinPositions: [...derived.pinPositions, 0] };
  expect(check(options, crossCut).some(message => message.includes("print seams cut protected bearing or pin-root material"))).toBe(true);
}));

for (const fit of [-.2, 0, .3]) for (const bed of [[150, 250, 256], [250, 150, 256]] as Options["bed"][])
  test(`rectangular cascade keeps each near-seam bearing on one source: fit ${fit}, bed ${bed}`, () => geo.arena(() => {
    const options: Options = { ...DEFAULTS, canD: 100, canL: 122.5, length: 280, slope: 10, left: "none", right: "none",
      lanesWide: 1, tiers: 2, cascade: true, cover: true, fit, bed };
    const derived = solve(options);
    expect(derived.seams).toEqual([0]);
    expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
    verifyWallMaterial(options, derived);
    for (const volume of collisionVolumes(options, derived)) expect(volume).toBeLessThan(1e-5);
    const set = buildAll(geo, options, derived), clearance = clearanceOf(options);
    for (const roleSet of set.lanes) {
      const lane = laneOf(options, derived, roleSet.role);
      const joint = earJoint(geo, { wall: options.wall, through: lane.dhi, clearance });
      if (roleSet.role === "top") expect(lane.tabs).toContain(-15);
      for (const plate of roleSet.plates.filter(plate => plate.name.startsWith("deck"))) {
        const sections = plate.whole ? [plate.whole] : plate.sections ?? [plate.front!, plate.rear!];
        for (const ear of lane.tabs) for (const side of [-1, 1]) {
          const expectedEar = placeSide(geo.diff(joint.ear, [joint.slot]), side, ear, side * derived.py, 0);
          const root = placeSide(geo.diff(geo.box(K.earW, K.earRoot, K.deckLo, 0,
            -options.wall / 2 - K.earRoot / 2, K.deckLo / 2), [joint.slot]), side, ear, side * derived.py, 0);
          expect(root.volume()).toBeGreaterThan(0);
          const earOwners = sections.flatMap((section, index) => geo.diff(expectedEar, [section]).volume() < 1e-6 ? [index] : []);
          const rootOwners = sections.flatMap((section, index) => geo.diff(root, [section]).volume() < 1e-6 ? [index] : []);
          expect(earOwners).toHaveLength(1);
          expect(rootOwners).toEqual(earOwners);
          if (roleSet.role === "top" && ear === -15) expect(earOwners).toEqual([0]);
        }
      }
    }
  }));

test("minimum-height walls separate seam keys from complete joints owned by one section", () => geo.arena(() => {
  const options: Options = { ...DEFAULTS, canD: 20, canL: 40, length: 120, cascade: false, slope: 0, lipGap: 0,
    fit: .3, bed: [100, 100, 50] };
  const derived = solve(options), clearance = clearanceOf(options), lane = laneOf(options, derived, "top");
  expect(derived.H).toBe(44);
  expect(derived.seams).toEqual([0]);
  expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
  verifyWallMaterial(options, derived);
  for (const volume of collisionVolumes(options, derived)) expect(volume).toBeLessThan(1e-5);
  const set = buildAll(geo, options, derived), joint = earJoint(geo, { wall: options.wall, through: lane.dhi, clearance });
  const pin = pinJoint(geo, { wall: options.wall, clearance }), socket = seamKeySocket(geo, options);
  const depth = K.snapLen - pinSnap(clearance).peak;
  const socketHeights = wallSeamHeights(lane.H);
  expect(socketHeights[0] - seamKeyRadius - (8.5 - clearance)).toBeGreaterThan(K.ligMin);
  expect(socketHeights[0] - seamKeyRadius - (pinSnap(clearance).tip + clearance)).toBeGreaterThan(K.ligMin);
  expect(lane.H - depth - (socketHeights.at(-1)! + seamKeyRadius)).toBeGreaterThan(K.ligMin);
  for (const plate of set.lanes.find(entry => entry.role === "top")!.plates.filter(plate => plate.name.startsWith("wall-"))) {
    const side = plate.name.startsWith("wall-left") ? 1 : -1;
    for (const seam of derived.seams) for (const height of socketHeights) {
      const placedSocket = socket.translate([seam, side * derived.py, height]);
      for (const ear of lane.tabs) {
        const notch = placeSide(joint.notch, side, ear, side * derived.py, 0);
        expect(placedSocket.minGap(notch, 1000), `${plate.name} ear notch ${ear}`).toBeGreaterThanOrEqual(K.ligMin);
      }
      for (const position of derived.pinPositions) {
        const receiver = placeSide(pin.notch, side, position, side * derived.py, 0);
        expect(placedSocket.minGap(receiver, 1000), `${plate.name} receiver ${position}`).toBeGreaterThanOrEqual(K.ligMin);
        if (!plate.name.includes("-terminal")) for (const direction of [-1, 1]) {
          const root = geo.box(K.snapT, options.wall, depth, position + direction * (K.tabW / 2 - K.snapT / 2),
            side * derived.py, lane.H - depth / 2);
          expect(placedSocket.minGap(root, 1000), `${plate.name} pin root ${position}/${direction}`).toBeGreaterThanOrEqual(K.ligMin);
        }
      }
    }
  }
  // Deliberately split a complete pin between sources. The union contains all
  // intended material, while the single-source oracle must report no owner.
  const divided = { ...derived, pinPositions: [0] };
  expect(check(options, divided).some(message => message.includes("print seams cut protected bearing or pin-root material"))).toBe(true);
  const dividedSet = buildAll(geo, options, divided);
  const walls = dividedSet.lanes.find(entry => entry.role === "top")!.plates.filter(plate => plate.name.startsWith("wall-") && !plate.name.includes("-terminal"));
  expect(walls.length).toBeGreaterThan(0);
  for (const plate of walls) {
    const side = plate.name.startsWith("wall-left") ? 1 : -1;
    const sections = plate.sections ?? [plate.front!, plate.rear!];
    const standingSections = sections.map(section => stand(section, platePose(plate.name, divided.IW, lane.xe)));
    const roots = [-1, 1].map(direction => geo.box(K.snapT, options.wall, depth,
      direction * (K.tabW / 2 - K.snapT / 2), side * divided.py, lane.H - depth / 2));
    const completePin = geo.union([placeSide(pin.pin, side, 0, side * divided.py, lane.H), ...roots]);
    expect(geo.diff(completePin, [geo.union(standingSections)]).volume()).toBeLessThan(1e-6);
    expect(standingSections.filter(section => geo.diff(completePin, [section]).volume() < 1e-6)).toHaveLength(0);
  }
}));
