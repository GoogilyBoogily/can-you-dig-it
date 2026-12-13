import { estimateVolume } from "./estimate";
// Geometry for the can-storage system, on the manifold-3d kernel. Units: mm, Z up.
// test/regress.test.ts pins every part to the ref.json snapshot (bun run ref).

import type { CrossSection as CS, Manifold as M } from "manifold-3d";
import { clearanceOf, coverThicknessOf, earNotchH, tSlotJoint, gangJoint, lipJoint, lipSeatHeight, crossLap, pinJoint, placeSide, earJoint, tabBox, snapTop, pinSnap, tabSnap } from "./features/joints";
import { buildSeamKey, seamKeySocket, seamKeyFrameHalfWidth, wallSeamHeights, coverSeamPositions, endWallSnap, endWallTabPositions } from "./features/joints";
import { sharedWallSnapTop } from "./features/shared-wall";
import { stand, lay, platePose, riserPose } from "./features/pose";
import { cellsOf, ligFor, autoR, rowsRadius, ROWS } from "./features/lattice";
import { roundTop } from "./features/pocket";
import { gridUnit } from "./features/gridfinity";
import { cutMixedWallConnection, mixedConnectionBand, type MixedWallConnection } from "./features/mixed-connection";
import { Geo } from "./kernel";
import { partManifest } from "./assembly";
import { tierRole, laneHasLip, rearTier, stacksOnTop, laneXe, gangs, deckSides, deckVariant } from "./layout";
export { tierRole, rearTier, laneXe, deckSides, deckVariant, laneName } from "./layout";
import { chuteInset, queueGeometry, minimumQueueLength } from "./queue";
import { K, DENSITY, gridCells, gridSpan, type Options, type Derived, type Side, type LaneRole, type PlateName } from "./model";
export * from "./model";
export { Geo } from "./kernel";

/** Where the end ears sit in from the deck ends: the ear starts 1 mm inside. */
const tabIn = K.earW / 2 + 1;
/** How far an ear keeps from the seam and from a pin: the two solids touch at earW/2
 *  plus the pin's half-width, hooks and chamber included (tabW/2 + snapCatch + 2·cl),
 *  and 2 mm more is clearance, not a hair. On the plain tab's tabW/2 the chamber left a
 *  0.5 mm web beside the end ear's notch at fit 0, and none at fit 0.3. */
const tabClear = K.earW / 2 + K.tabW / 2 + K.snapCatch + 2 * K.cl + 2;
/** How far in from the lane end the wall-top pins sit (±px): just clear of the rear end
 *  ear, which stands tabIn in from the end wall. Was a fixed 40, which the 24 mm ear
 *  reached. */
const pinIn = (o: Options) => o.wall + K.post + tabIn + tabClear;
const pinKeepOut = (options: Options) => K.tabW / 2
  + Math.max(K.snapT, K.snapCatch + 2 * clearanceOf(options)) + K.ligMin;

/** Where a wall's lattice field starts. A hexagon only lands a 60° tip over an ear notch;
 *  a square's or a slat's bottom edge, or a circle's chord, would be a 1.25 mm bridge
 *  across 12.5 mm, so every other pattern starts above the solid bands that guard the
 *  tab roots (notchH + padRise). Hex keeps the border so its snapshot does not move. */
const fieldBottom = (o: Options) => (o.pattern === "hex" ? K.border : earNotchH(clearanceOf(o)) + K.padRise);

/** Drop-chute length at the low end of an upper deck: one can plus play, plus the wall. */
const insetFor = chuteInset;

/** Where a span of whole cells sits round the lane's `size`: flush with one end or
 *  centred, the spare on the other side. */
function alignSpan(size: number, cells: number, at: "lo" | "centre" | "hi"): [number, number] {
  const span = gridSpan(cells);
  const lo = at === "lo" ? -size / 2 : at === "hi" ? size / 2 - span : -span / 2;
  return [lo, lo + span];
}

export function solve(o: Options, minimumWallHeight = 0, requestedSeams?: readonly number[]): Derived {
  if (!Number.isFinite(minimumWallHeight) || minimumWallHeight < 0)
    throw new Error("Minimum wall height must be finite and nonnegative");
  const tan = Math.tan((o.slope * Math.PI) / 180);
  const inset = insetFor(o);
  const usableX = o.bed[0] - 2 * o.bedMargin;
  const usableY = o.bed[1] - 2 * o.bedMargin;
  // One margin, not two: a part has an edge at each end of X and Y, but it sits on the
  // bed, so the only thing to keep clear in Z is headroom under the gantry.
  const usableZ = o.bed[2] - o.bedMargin;
  const L = o.length;
  // the end wall and the corner post behind it take the last wall + post of every deck
  const n = queueGeometry(o, L).count;
  const nBottom = queueGeometry(o, L, true).count;
  const IW = Math.round((o.canL + o.clearance) * 10) / 10;
  const OW = IW + 2 * o.wall;
  const run = L - inset;
  const dhi = K.deckLo + run * tan;
  // the front can leaves over the lip, and at the crest its top is crest + canD: the
  // tier is as tall as that plus the lip gap needs too, or a short or level lane held
  // cans it could not give up. Upper cascade decks have no lip (their front is the
  // chute); the bottom deck always does
  const front = K.deckLo + K.lipInset * tan + K.lipH + o.canD + o.lipGap;
  const H = Math.max(minimumWallHeight, Math.ceil(Math.max(dhi + o.canD + K.topgap, o.cascade ? 0 : front)));
  const dhiB = K.deckLo + L * tan;
  const Hb = Math.max(minimumWallHeight, Math.ceil(Math.max(dhiB + o.canD + K.topgap, front)));
  const hexR = o.hexAuto ? autoR(H - K.border - fieldBottom(o), ROWS[o.pattern]) : o.hexR;
  // on a grid the lane's floor is the whole cells that cover it, or as many as the shelf
  // has (shelfCells) with the lane overhanging on a skirt, placed round the lane where
  // the alignment says. Lanes sit a floor apart: the baseplate joins them, not a
  // deck tongue. The section plan includes the lane and floor together, cutting
  // through a foot when needed; a foot cut square by the seam prints as it
  // is and the pocket locks it
  const grid = o.base === "gridfinity";
  const floorCells: [number, number] = grid ? [Math.min(gridCells(L), o.shelfCells[0]), Math.min(gridCells(OW), o.shelfCells[1])] : [0, 0];
  const [fx0, fx1] = grid ? alignSpan(L, floorCells[0], o.along === "front" ? "lo" : o.along === "back" ? "hi" : "centre") : [-L / 2, L / 2];
  const [fy0, fy1] = grid ? alignSpan(OW, floorCells[1], o.across === "right" ? "lo" : o.across === "left" ? "hi" : "centre") : [-OW / 2, OW / 2];
  const foot: Derived["foot"] = [Math.min(fx0, -L / 2), Math.min(fy0, -OW / 2), Math.max(fx1, L / 2), Math.max(fy1, OW / 2)];
  const gangPitch = grid ? Math.max(floorCells[1] * K.gridPitch, OW + 2 * K.gridGap) : OW + K.gangGap;
  // What a plate needs on the bed, not what the assembly measures. layWall lays a wall
  // down, so its height becomes the bed's Y and its thickness the bed's Z; the deck is
  // the tall one, since it carries the whole slope. Getting this wrong either offers a
  // lane that cannot be packed or refuses one that prints flat.
  // A ganged deck's tongues reach past its walls: gangReach on the +Y side alone.
  // gangPitch keeps its gap: that is the spacing between lanes on the shelf, not a
  // plate's own footprint.
  const wallPlateY = Math.max(H, Hb) + snapTop(o);
  const deckPlateY = grid ? foot[3] - foot[1] : OW + (gangs(o) ? widestTongues(o) * gangReach(o) : 0);
  const plateY = Math.max(deckPlateY, wallPlateY);
  const sectionPlan = planSections(o, L, foot, printEnvelopes(o, L, foot, OW, H, Hb), usableX, usableY, requestedSeams);
  const split = sectionPlan.seams.length > 0;
  const px = L / 2 - pinIn(o);
  const pinPositions = [-px, px];
  if (sectionPlan.seams.length > 1) {
    for (let index = 1; index < sectionPlan.seams.length; index++)
      pinPositions.push((sectionPlan.seams[index - 1] + sectionPlan.seams[index]) / 2);
    pinPositions.sort((left, right) => left - right);
  }
  const deckPlateZ = K.deckLo + (L - o.wall) * tan + (grid ? K.unitH : 0);
  const wallPlateZ = o.wall;
  const derived: Derived = {
    n, nBottom, split, ...sectionPlan, pinPositions, L, IW, OW, H, Hb, dhi, dhiB, tan, inset, hexR, lig: ligFor(hexR),
    xd: -L / 2 + inset, px, py: IW / 2 + o.wall / 2,
    lipy: IW / 2 - 14, railHy: IW / 2 - 20,
    gangPitch,
    plateX: Math.max(...[foot[0], ...sectionPlan.seams].map((start, index) =>
      (sectionPlan.seams[index] ?? foot[2]) - start + (index ? K.spliceDepth : 0))),
    plateY,
    plateZ: Math.max(deckPlateZ, wallPlateZ, o.cover ? coverThicknessOf(o) : 0), // a riser prints on its side, as thick as a wall
    usableX, usableY, usableZ, floorCells, floor: [fx0, fy0, fx1, fy1], foot,
  };
  // An aligned Gridfinity floor can overhang only one lane end. Before adding
  // more joints, move a single internal cut within the real source envelopes,
  // retaining the established center plan's complete bearing and pin schedule.
  if (requestedSeams === undefined && grid && !o.cascade && (sectionPlan.seams.length > 1 || sectionPlan.sectionError)) {
    const centered: Derived = { ...derived, split: true, seams: [0], pinPositions: [-px, px], sectionError: undefined };
    const originalTabs = laneOf(o, centered, "top").tabs;
    const ranges = printSeamRanges(o, centered, deckPlateY, snapTop(o));
    // An arithmetic capacity endpoint can round outward in Float32. Retain
    // it when valid, then try the same protected interval's interior once.
    for (const seam of ranges.sort((first, second) =>
      Math.abs(Math.max(first[0], Math.min(0, first[1]))) - Math.abs(Math.max(second[0], Math.min(0, second[1]))))
      .flatMap(([minimum, maximum]) => [Math.max(minimum, Math.min(0, maximum)), minimum + (maximum - minimum) / 2])) {
      const candidate: Derived = { ...centered, seams: [seam], plateX: sectionSpan(foot, [seam]) };
      const tabs = laneOf(o, candidate, "top").tabs;
      if (tabs.length !== originalTabs.length || tabs.some((position, index) => position !== originalTabs[index])) continue;
      if ([tabs.filter(position => position < seam), tabs.filter(position => position > seam)]
        .some(sectionTabs => sectionTabs.length < 2)) continue;
      if (check(o, candidate).some(message => message.startsWith("FAIL"))) continue;
      Object.assign(derived, candidate);
      break;
    }
  }
  if (requestedSeams !== undefined) {
    const original = solve(o, minimumWallHeight);
    const seam = requestedSeams[0];
    if (original.seams.length !== 1)
      throw new Error("Explicit print seams require an original two-section lane");
    if (!derived.sectionError && !printSeamRanges(o, original, deckPlateY, snapTop(o))
      .some(([minimum, maximum]) => seam >= minimum - 1e-8 && seam <= maximum + 1e-8))
      throw new Error("Requested print seam must preserve the original outer-wall bearings and pin roots of a two-section lane");
  }
  return derived;
}

/** Longest single rectangle beside the profile's exclusions. Match packing's bed
 * and keep-out margins, in both print orientations, without changing the bed. */
function sectionCapacity(options: Options, transverseSpan: number, usableBedX: number, usableBedY: number): number {
  const exclusions = options.bedKeepOut ?? [];
  for (const rectangle of exclusions)
    if (!rectangle.every(Number.isFinite) || rectangle[2] < rectangle[0] || rectangle[3] < rectangle[1])
      throw new Error("invalid bed keep-out rectangle");
  const margin = options.bedMargin;
  function along(width: number, depth: number, rectangles: typeof exclusions): number {
    if (transverseSpan > depth) return 0;
    let capacity = 0;
    for (const bottom of [margin, ...rectangles.map(rectangle => rectangle[3] + margin)]) {
      if (bottom < margin || bottom + transverseSpan > margin + depth) continue;
      const blocked = rectangles.filter(rectangle => bottom < rectangle[3] + margin
        && bottom + transverseSpan > rectangle[1] - margin).sort((left, right) => left[0] - right[0]);
      let cursor = margin;
      for (const rectangle of blocked) {
        capacity = Math.max(capacity, Math.min(margin + width, rectangle[0] - margin) - cursor);
        cursor = Math.max(cursor, rectangle[2] + margin);
      }
      capacity = Math.max(capacity, margin + width - cursor);
    }
    return capacity;
  }
  return Math.max(along(usableBedX, usableBedY, exclusions),
    along(usableBedY, usableBedX, exclusions.map(([left, bottom, right, top]) => [bottom, left, top, right])));
}

/** Both arithmetic and emitted Float32 bounds must fit. In particular, decimal
 * section coordinates can round outward even when their nominal length fits. */
function sectionSpan(foot: Derived["foot"], seams: readonly number[], tongue = K.spliceDepth): number {
  return Math.max(...[foot[0], ...seams].map((start, index) => {
    const end = seams[index] ?? foot[2], tongueStart = start - (index ? tongue : 0);
    return Math.max(end - tongueStart, Math.fround(end) - Math.fround(tongueStart));
  }));
}

/** Keep nominal and outward-rounded source endpoints consistent with mesh export. */
function printedSpan(minimum: number, maximum: number): number {
  return Math.max(maximum - minimum, Math.fround(maximum) - Math.fround(minimum));
}

function printEnvelopes(options: Options, length: number, foot: Derived["foot"], outerWidth: number, height: number, bottomHeight: number, wallSnapTip = snapTop(options)) {
  const plain: Derived["foot"] = [-length / 2, -outerWidth / 2, length / 2, outerWidth / 2];
  const tongues = gangs(options) ? widestTongues(options) : 0;
  const deckWidth = options.base === "gridfinity" ? printedSpan(foot[1], foot[3])
    : printedSpan(-outerWidth / 2 - (tongues === 2 ? gangReach(options) : 0), outerWidth / 2 + (tongues ? gangReach(options) : 0));
  return [
    { name: "deck section", foot, transverseSpan: deckWidth, tongue: K.spliceDepth },
    { name: "laid wall", foot: plain, transverseSpan: printedSpan(0, Math.max(height, bottomHeight) + wallSnapTip), tongue: 0 },
    ...(options.cover ? [{ name: "cover", foot: plain, transverseSpan: printedSpan(-outerWidth / 2, outerWidth / 2), tongue: 0 }] : []),
  ];
}

/** Preserve the existing center joint when it fits. Longer lanes use symmetric
 * sections, with enough end room for the chute/window and enough interior room
 * for two supporting ears and a retaining pin. Never shorten the assembly. */
function planSections(options: Options, length: number, foot: Derived["foot"], envelopes: ReturnType<typeof printEnvelopes>,
  usableBedX: number, usableBedY: number, requestedSeams?: readonly number[]): { seams: number[]; sectionError?: string } {
  const capacities = envelopes.map(envelope => sectionCapacity(options, envelope.transverseSpan, usableBedX, usableBedY));
  const fits = (seams: readonly number[]) => envelopes.every((envelope, index) =>
    sectionSpan(envelope.foot, seams, envelope.tongue) <= capacities[index]);
  if (requestedSeams !== undefined) {
    if (requestedSeams.some((position, index) => !Number.isFinite(position) || position <= -length / 2
      || position >= length / 2 || index > 0 && position <= requestedSeams[index - 1]))
      throw new Error("Requested print seams must be finite, ordered and inside the lane");
    if (options.cascade && requestedSeams.some((position, index) => Math.abs(position + requestedSeams[requestedSeams.length - 1 - index]) > 1e-8))
      throw new Error("Cascade print seams must be symmetric for reversed tiers");
    if (options.cascade || options.base !== "flat" || requestedSeams.length !== 1)
      throw new Error("Explicit print seams support only flat, non-cascading lanes with one cut");
    const seams = [...requestedSeams];
    return fits(seams) ? { seams }
      : { seams, sectionError: "Requested print sections do not fit the selected printer" };
  }
  if (fits([])) return { seams: [] };
  // Keep the established centre plan whenever each actual source can print it.
  if (fits([0])) return { seams: [0] };
  const halfSpan = Math.max(-foot[0], foot[2]);
  const frame = seamKeyFrameHalfWidth(options);
  const protectedEnd = Math.max(pinIn(options) + pinKeepOut(options) + frame,
    insetFor(options) + tabIn + tabClear,
    options.cover && options.cascade ? options.wall + K.post + options.canD + 8 + frame : 0);
  const minimumEnd = halfSpan - length / 2 + protectedEnd;
  const minimumInterior = 4 * tabClear;
  for (let sectionCount = 3; sectionCount <= Math.floor(2 * halfSpan / minimumInterior) + 2; sectionCount++) {
    const endSectionLength = Math.max(2 * halfSpan / sectionCount, minimumEnd);
    const interiorSectionLength = (2 * halfSpan - 2 * endSectionLength) / (sectionCount - 2);
    if (interiorSectionLength < minimumInterior - 1e-8) break;
    const seams = Array.from({ length: sectionCount - 1 }, (_, index) => -halfSpan + endSectionLength + index * interiorSectionLength);
    if (fits(seams)) return { seams };
  }
  return { seams: [], sectionError: "Cannot fit printable sections while preserving the chute, loading window and joint supports; use a larger printer or smaller can" };
}

/** Alternate shared-divider cuts for a flat, two-section lane, including the
 * shared pin crest. Ordinary explicit cuts retain their ordinary wall envelope. */
export function sharedPrintSeamRanges(options: Options, derived: Derived, transverseSpan: number): [number, number][] {
  if (options.base !== "flat") return [];
  return printSeamRanges(options, derived, transverseSpan, sharedWallSnapTop(options));
}

/** Preserve original outer-wall bearings and pin roots for the actual source. */
function printSeamRanges(options: Options, derived: Derived, transverseSpan: number, wallSnapTip: number): [number, number][] {
  if (options.cascade || derived.seams.length !== 1) return [];
  // The requested transverse span belongs to the deck; walls and covers have
  // their own orientation and no deck splice tongue.
  const envelopes = printEnvelopes(options, derived.L, derived.foot, derived.OW, derived.H, derived.Hb, wallSnapTip);
  const ordinaryDeck = envelopes[0];
  const deckCapacity = sectionCapacity(options, Math.max(transverseSpan, ordinaryDeck.transverseSpan,
    // Shared follower collars extend from the negative side of the outer wall.
    printedSpan(derived.OW / 2 - transverseSpan, derived.OW / 2)), derived.usableX, derived.usableY);
  const plainCapacities = envelopes.slice(1).map(envelope => sectionCapacity(options, envelope.transverseSpan, derived.usableX, derived.usableY));
  let ranges: [number, number][] = [[Math.max(-derived.L / 2, derived.foot[2] + K.spliceDepth - deckCapacity,
    ...plainCapacities.map(capacity => derived.L / 2 - capacity)),
    Math.min(derived.L / 2, derived.foot[0] + deckCapacity,
      ...plainCapacities.map(capacity => -derived.L / 2 + capacity))]];
  const frame = seamKeyFrameHalfWidth(options);
  const protectedSites = [
    ...derived.pinPositions.map(position => ({ position, radius: frame + pinKeepOut(options) })),
    ...laneOf(options, derived, "top").tabs.map(position => ({ position,
      radius: Math.max(tabClear, frame + K.earW / 2 + clearanceOf(options)) })),
  ];
  for (const { position, radius } of protectedSites) ranges = ranges.flatMap(([minimum, maximum]): [number, number][] => {
    if (maximum < minimum) return [];
    if (position + radius <= minimum || position - radius >= maximum) return [[minimum, maximum]];
    const remaining: [number, number][] = [];
    if (position - radius >= minimum) remaining.push([minimum, position - radius]);
    if (position + radius <= maximum) remaining.push([position + radius, maximum]);
    return remaining;
  });
  return ranges.filter(([minimum, maximum]) => minimum <= maximum);
}

/** Inverse of the deck count in solve(): the shortest lane whose deck holds `cans` whole
 *  cans. `bottom` is the cascade's bottom deck, which has no chute to make room for. */
export function laneLengthFor(o: Options, cans: number, bottom = false): number {
  return minimumQueueLength(o, cans, bottom);
}

/** Room for a can on every deck, opposing pin roots and cascade ear-to-pin clearance. */
export function minimumLaneLength(options: Options): number {
  return Math.max(minimumQueueLength(options, 1), 2 * (pinIn(options) + pinKeepOut(options)),
    options.cascade ? insetFor(options) + tabIn + pinIn(options) + tabClear : 0);
}

export function check(o: Options, d: Derived): string[] {
  const w: string[] = [];
  if (d.sectionError) w.push(`FAIL ${d.sectionError}`);
  for (const envelope of printEnvelopes(o, d.L, d.foot, d.OW, d.H, d.Hb)) {
    const length = sectionSpan(envelope.foot, d.seams, envelope.tongue);
    const capacity = sectionCapacity(o, envelope.transverseSpan, d.usableX, d.usableY);
    if (length > capacity) w.push(`FAIL ${envelope.name} ${length.toFixed(0)} × ${envelope.transverseSpan.toFixed(0)} mm fits the ${d.usableX.toFixed(0)} × ${d.usableY.toFixed(0)} mm bed in neither orientation${o.bedKeepOut?.length ? " clear of printer exclusions" : ""} - can is too long for this printer`);
  }
  if (d.plateZ > d.usableZ) w.push(`FAIL plate ${d.plateZ.toFixed(0)} mm is taller than the ${d.usableZ.toFixed(0)} mm of Z this printer leaves clear`);
  // The end wall lies flat as OW by H: its snap tips reach the deck underside at
  // z = 0 and its corner posts reach full tier height. Only printed end walls count.
  for (let tier = 0; tier < o.tiers; tier++) {
    if (tier === rearTier(o)) continue;
    const ln = laneOf(o, d, tierRole(o, tier));
    const [along, across] = [printedSpan(-ln.H, 0), printedSpan(-d.OW / 2, d.OW / 2)];
    const fits = along <= sectionCapacity(o, across, d.usableX, d.usableY);
    if (!fits) {
      w.push(`FAIL end wall ${along.toFixed(0)} × ${across.toFixed(0)} mm fits the ${d.usableX.toFixed(0)} × ${d.usableY.toFixed(0)} mm bed in neither orientation${o.bedKeepOut?.length ? " clear of printer exclusions" : ""} - use a smaller can or a bigger printer`);
      break;
    }
  }
  // laneOf filters only the interior tabs through clear(); the two end tabs are placed
  // unconditionally. The rear one clears the pin by construction (pinIn); the front one
  // sits inset + tabIn from the lane end and the tier below's wall-top pin at -px is
  // pinIn in, so they are |inset + tabIn - pinIn| apart whatever the lane's length. The
  // margin is laneOf's own tabClear, so the two rules agree. Every part is a valid
  // solid, one piece, no overhang, and it will not seat.
  if (d.inset && Math.abs(d.inset + tabIn - pinIn(o)) < tabClear)
    w.push(`FAIL a ${o.canD} mm can puts the deck's front ear on the pin below - the tier will not seat`);
  // Every receiver cuts the wall bottom, including the extra pins between
  // multiple seams. Validate fixed seam/end ears as well as filtered interior
  // ears: manifold validity alone cannot detect a receiver removing a prong.
  for (const role of new Set(Array.from({ length: o.tiers }, (_, tier) => tierRole(o, tier)))) {
    const lane = laneOf(o, d, role);
    if (lane.tabs.some(ear => d.pinPositions.some(pin => Math.abs(ear - pin) < tabClear - 1e-8)))
      w.push(`FAIL ${role} wall ears overlap retaining-pin receivers or their protected roots - use a larger printer or smaller can`);
    if (lane.tabs.some(ear => d.seams.some(seam => Math.abs(ear - seam)
      < K.earW / 2 + clearanceOf(o) + K.ligMin - 1e-8))
      // Protect roots at the actual cut; key sockets sit at different heights.
      || d.pinPositions.some(pin => d.seams.some(seam => Math.abs(pin - seam) < pinKeepOut(o) - 1e-8)))
      w.push(`FAIL ${role} print seams cut protected bearing or pin-root material - use a larger printer or smaller can`);
    if (d.seams.length > 1) {
      const ends = [-d.L / 2, ...d.seams, d.L / 2];
      if (ends.slice(0, -1).some((start, index) =>
        lane.tabs.filter(position => position > start && position < ends[index + 1]).length
          < (index === 0 || index === ends.length - 2 ? 1 : 2)))
        w.push(`FAIL ${role} wall sections need at least one deck bearing at each end and two in every interior section - use a larger printer or smaller can`);
    }
  }
  if (d.px + 1e-8 < pinKeepOut(o))
    w.push("FAIL opposing tier pins and their snap roots leave no solid ligament - lengthen the lane");
  if (d.n < 1) w.push("FAIL no cans fit on a deck - lengthen the lane");
  // a short lane's ears, pins and lip pockets leave no stretch of rail for a gang tongue.
  // It still stands on every ear; it just is not keyed to its neighbour
  if (gangs(o) && (["bottom", "top"] as const).some((role) => !laneOf(o, d, role).tongues.length))
    w.push("Lanes this short have no room for the joint that keys them together - they stand side by side, loose");
  if (d.split && d.xd > d.seams[0] - K.spliceDepth - 20) w.push("FAIL chute reaches the splice - lengthen the lane");
  if (o.rearLoad && rearTier(o) < 0)
    w.push(stacksOnTop(o)
      ? "Loading from the back is off: a stackable top keeps its end wall to close the chute of the tier that goes on it"
      : "Loading from the back needs an odd tier count here: the top tier's back is its chute, so every end wall stays");
  return w;
}

// ---------------------------------------------------------------- parts
// Every plate is modelled in the orientation it prints in, outer face up, so the packer
// only has to drop it on the bed. The rule each feature has to pass: it is in-plane (tab,
// notch, slot, T-slot, hex cell), it grows up from the print face (rib, pin, boss), or it
// is a pocket in the print face (recess, groove). Nothing on the bed face, nothing under
// an edge. test/overhang.test.ts holds every snapshot part to it.
export interface Plate { name: PlateName; whole?: M; front?: M; rear?: M; sections?: M[] }
export interface PartSet {
  lanes: { role: LaneRole; plates: Plate[] }[];
  lip: M; riser?: M; cover: M[]; key?: M;
  gridDeck?: Plate; // the deck of the lane on the shelf, on its Gridfinity unit
}

/** What every plate of one lane shares: where the deck is, how tall the walls are, and
 *  where the ties and tabs sit. bottom: no chute, full deck. top: a loading lip instead
 *  of a full end wall, since nothing drops in from above - unless it is stackable. */
export interface Lane {
  bottom: boolean; top: boolean;
  xd: number; // where the deck starts (-L/2 on the bottom lane)
  xe: number; // inner face of the end wall; the deck top is flat from here to L/2
  dhi: number; te: number; H: number; ewh: number;
  lapZ: number; // the corner cross-lap line: the end wall is slotted up to it, the side wall down to it
  tabs: number[]; // x of every wall tab and deck slot
  tongues: number[]; // x of every gang tongue, when the lanes gang
  edges: number[]; // pairs: the open deck bands between ties
  lipx: number;
}

const round1 = (v: number) => Math.round(v * 10) / 10;

/** Where the gang tongues go: one in each stretch of rail between the end
 *  ears that is clear of everything else under a wall - an ear's width and a 4 mm web from
 *  each ear (both walls notch over a tongue), the ears' own margin from the pins at ±px
 *  and from a seam, and off the lip pockets. Retain safe midpoints; on narrow decks,
 *  move or omit only those whose grown sockets leave too little material beside a splice.
 *  The ears keep their places, so every ear is
 *  an ear on both sides: a tongue in an ear's place left the -Y wall of the row's end
 *  lane with nothing under it, and every deck's -Y edge hanging off one ear. */
function tonguesOf(options: Options, d: Derived, tabs: number[], lipx: number): number[] {
  const blocked: [number, number][] = [
    ...tabs.map((t): [number, number] => [t - K.earW - 4, t + K.earW + 4]),
    [d.px - tabClear, d.px + tabClear], [-d.px - tabClear, -d.px + tabClear],
    [lipx - 20, lipx + 20],
  ];
  if (d.split) for (const seam of d.seams) blocked.push([seam - tabClear, seam + tabClear]);
  for (const position of d.pinPositions) blocked.push([position - tabClear, position + tabClear]);
  blocked.sort((a, b) => a[0] - b[0]);
  const intervals: [number, number][] = [];
  let from = Math.min(...tabs);
  const to = Math.max(...tabs);
  for (const [lo, hi] of blocked) {
    if (lo > from && from < to) intervals.push([from, Math.min(lo, to)]);
    from = Math.max(from, hi);
  }
  if (from < to) intervals.push([from, to]);
  const clearance = clearanceOf(options);
  // The closest corners of the two grown socket heads can be separated in
  // both X and Y. Preserve a safe diagonal web as well as a wide clear rail.
  const transverseGap = d.IW / 2 - (K.spliceDepth + clearance) - (K.spliceTip / 2 + clearance);
  const roundingAllowance = 4 * Number.EPSILON * Math.max(1, d.IW, d.L);
  if (!d.split || transverseGap >= K.ligMin - roundingAllowance) return intervals.map(([lo, hi]) => round1((lo + hi) / 2));
  const positiveTransverseGap = Math.max(0, transverseGap);
  const requiredLongitudinalGap = Math.sqrt((K.ligMin - positiveTransverseGap) * (K.ligMin + positiveTransverseGap));
  const beforeSeam = K.gangHead / 2 + clearance + K.spliceDepth + clearance + requiredLongitudinalGap;
  return intervals.flatMap(([lo, hi]) => {
    const original = round1((lo + hi) / 2);
    if (d.seams.every(seam => original <= seam - beforeSeam + roundingAllowance || original >= seam + tabClear - roundingAllowance)) return [original];
    // The original interval already excludes each seam and its rear side.
    // Only its front end can need clipping to the deeper socket protection.
    const maximum = Math.min(hi, ...d.seams.filter(seam => seam > lo).map(seam => seam - beforeSeam));
    // Round inward, so a tenth-mm coordinate never consumes the protected web.
    const first = Math.ceil((lo - roundingAllowance) * 10) / 10, last = Math.floor((maximum + roundingAllowance) * 10) / 10;
    return first <= last ? [Math.max(first, Math.min(original, last))] : [];
  });
}

export function laneOf(o: Options, d: Derived, role: LaneRole): Lane {
  const bottom = role === "bottom", top = role === "top";
  const { L } = d;
  const xd = bottom ? -L / 2 : d.xd;
  const xe = laneXe(o, d);
  const dhi = bottom ? d.dhiB : d.dhi;
  const H = bottom ? d.Hb : d.H;
  const te = K.deckLo + (xe - xd) * d.tan;
  const lipx = xd + K.lipInset;
  const minimal = o.design === "minimal";

  // deck centre band: open between the rails, cross-ties every ~80 mm, a tie at each end
  const endTie = minimal ? K.minimalT : 6;
  const x0 = xd + endTie, x1 = xe - endTie;
  const nt = Math.max(1, Math.round((x1 - x0) / 80) - 1);
  const interior: number[] = [];
  for (let i = 0; i < nt; i++) interior.push(round1(x0 + ((x1 - x0) * (i + 1)) / (nt + 1)));
  // the deck's ears, and the wall tabs through them: one near each end and one at every
  // interior tie that is clear of the seam (the deck tongue lives there) and of the pins
  // at ±px
  const seams = d.split ? d.seams : [];
  const clear = (position: number) => (seams.length ? seams : [0]).every(seam => Math.abs(position - seam) >= tabClear - 1e-8)
    && d.pinPositions.every(pin => Math.abs(position - pin) >= tabClear - 1e-8);
  const seamTabs = seams.length > 1 ? seams.flatMap(seam => [seam - tabClear, seam + tabClear]) : [];
  const endTabs = [xd + tabIn, xe - tabIn];
  const fixedTabs = [...endTabs, ...seamTabs.filter(position => endTabs.every(tab => Math.abs(position - tab) >= K.earW + 2 * K.ligMin))];
  const tabs = [...fixedTabs, ...interior.filter(position => clear(position)
    && (seams.length <= 1 || fixedTabs.every(tab => Math.abs(position - tab) >= K.earW + 2 * K.ligMin)))];
  const tongues = gangs(o) ? tonguesOf(o, d, tabs, lipx) : [];
  const ties = new Set<number>([round1(lipx), ...interior]);
  for (const seam of seams) ties.add(round1(seam - K.spliceDepth / 2));
  const tw = minimal ? K.minimalT : 8;
  // the lip tie holds the lip pockets, the splice tie the deck tongue: 10 mm each side.
  // An interior tie can land inside one of those bands; merge, or its far edge would
  // start the next opening inside the band and leave the tongue rooted on a sliver.
  const edges: number[] = [x0];
  for (const t of [...ties].sort((a, b) => a - b)) {
    const special = Math.abs(t - lipx) < 1 || seams.some(seam => Math.abs(t - seam + K.spliceDepth / 2) < 1);
    const half = special ? 10 : tw / 2;
    const last = edges.length - 1;
    if (last > 0 && t - half <= edges[last]) {
      // both ends: a narrow tie sorted just before the splice tie would otherwise leave
      // the band starting at its own edge, 1.5 mm short of the socket
      edges[last - 1] = Math.min(edges[last - 1], t - half);
      edges[last] = Math.max(edges[last], t + half);
    } else edges.push(t - half, t + half);
  }
  edges.push(x1);
  return { bottom, top, xd, xe, dhi, te, H, ewh: top && !stacksOnTop(o) ? dhi + K.lipH : H, lapZ: te + K.lap, tabs, tongues, edges, lipx };
}

/** The most tongues any one deck carries: what its plate is charged across. */
const widestTongues = (o: Options) =>
  Math.max(...Array.from({ length: o.lanesWide }, (_, lane) => deckSides(o, lane).filter((side) => side === "tongue").length));

/** Count selected outer tongues. Actual presence depends on the role's tongue schedule;
 *  an emitted tongue extends gangReach beyond its outer wall. */
export const outerTongues = (o: Options) => (gangs(o) ? [o.left, o.right].filter((side) => side === "tongue").length : 0);
/** How far a tongue runs past its own wall's outer face: the gap, the neighbour's wall
 *  and the T inside the neighbour's rail. */
export const gangReach = (o: Options) => K.gangGap + o.wall + K.spliceDepth;
/** The neighbour wall's inner face, where the T starts, in the lane frame. */
export const gangInner = (o: Options, d: Derived) => d.OW / 2 + K.gangGap + o.wall;

/** The deck's (x, z) profile: a wedge from the deck start to the end wall, flat past it,
 *  down to `zb` (below zero when a Gridfinity unit hangs under the pan). */
const deckProfile = (g: Geo, d: Derived, ln: Lane, zb = 0): CS =>
  g.poly([[ln.xd, zb], [d.L / 2, zb], [d.L / 2, ln.te], [ln.xe, ln.te], [ln.xd, K.deckLo]]);

export function buildDeck(g: Geo, o: Options, d: Derived, ln: Lane, sides: [Side, Side] = ["tongue", "socket"]): M {
  const { IW } = d;
  const minimal = o.design === "minimal";
  // the wedge sits between the walls. Under each wall it puts out an ear as tall as the
  // deck's low end, with the slot the wall's tab drops through: that is what holds the
  // deck up on the tier below, and the wall to the deck. Ganged, a tongue between the
  // ears runs out under both walls into a T socket in the neighbour's rail; both walls
  // notch over it and it stands on both wall tops below
  const adds = [g.prismY(deckProfile(g, d, ln), IW, -IW / 2)];
  const earJ = earJoint(g, { wall: o.wall, through: Math.max(ln.dhi, K.lipGuardHeight), clearance: clearanceOf(o) });
  const cuts: M[] = [];
  for (const tx of ln.tabs) adds.push(placeSide(earJ.ear, 1, tx, d.py, 0), placeSide(earJ.ear, -1, tx, -d.py, 0));
  if (ln.tongues.length) {
    const inner = gangInner(o, d);
    const gang = gangJoint(g, { run: inner - (IW / 2 - 1), clearance: clearanceOf(o), through: ln.dhi, wall: o.wall });
    // the joint is built for the +Y side; mirrored, the same tongue and socket serve -Y
    for (const [side, sy] of [[sides[0], 1], [sides[1], -1]] as const) {
      for (const gx of ln.tongues) {
        if (side === "tongue") adds.push(placeSide(gang.male, sy, gx, sy * inner, 0));
        if (side === "socket") cuts.push(placeSide(gang.female, -sy, gx, sy * IW / 2, 0));
      }
    }
  }
  if (!o.solid) {
    // minimal: the rail is a 2.5 mm fin at the inner edge of the standard rail, and the
    // strip between fin and wall opens too. A necked can is widest at its body, which
    // ends ~12 mm short of each end; pushed over by the full side play the body edge sits
    // at IW/2 - 15.5, still over the fin. It stands on the bed: compression, no bridging.
    const strip = IW / 2 - d.railHy - K.minimalT;
    // under each ear the strip keeps an ear-high plinth out to the fin, 3 mm past a
    // socket head: an ear is rooted in the deck by earRoot, and inside a 2.5 mm tie the tab
    // hole takes all of it. Six loose 12 × 6 × 4 chips a lane, once
    // Under a tongue it is 3 mm wider again: the -Y side carries the neighbour's socket,
    // and the arms beside the head are what hold the row together in Y - 2.75 mm at the
    // ear's width, 5.75 here
    const plinth = Math.max(K.earW, K.gangHead) / 2 + 3;
    const socketPlinth = plinth + 3;
    const earPads = [
      ...ln.tabs.map((tx) => g.rect(tx - plinth, -IW, tx + plinth, IW)),
      ...ln.tongues.map((tx) => g.rect(tx - socketPlinth, -IW, tx + socketPlinth, IW)),
    ];
    const earPadUnion = g.cs2d(...earPads);
    for (let i = 0; i + 1 < ln.edges.length; i += 2) {
      const a = ln.edges[i], b = ln.edges[i + 1];
      if (b - a <= 12) continue;
      // Keep a deck-height centre support for cans with a shorter straight body.
      // The existing split, receiver and base cuts still own their cavities.
      for (const side of [-1, 1]) cuts.push(g.box(b - a, d.railHy - K.minimalT / 2, ln.dhi + 4,
        (a + b) / 2, side * (d.railHy + K.minimalT / 2) / 2, ln.dhi / 2 + 1));
      if (minimal) for (const sy of [1, -1]) {
        const face = g.rect(a, sy * (IW / 2 - strip), b, sy * IW / 2);
        cuts.push(g.prismZ(face, ln.dhi + 4, K.deckLo));
        const open = face.subtract(earPadUnion); // hoisted: five bands x two sides rebuilt it
        if (!open.isEmpty()) cuts.push(g.prismZ(open, K.deckLo + 1, -1)); // a band a plinth covers whole extrudes to an invalid solid
      }
    }
  }
  const receiver = lipJoint(g, { seatHeight: lipSeatHeight(d.tan), insideWidth: IW, clearance: clearanceOf(o), concealed: laneHasLip(o, ln.bottom ? "bottom" : ln.top ? "top" : "mid") });
  adds.push(...receiver.guards.map(guard => guard.translate([ln.lipx, 0, 0])));
  for (const side of [1, -1]) {
    for (const position of ln.tabs) cuts.push(placeSide(earJ.slot, side, position, side * d.py, 0));
    cuts.push(receiver.pocket.translate([ln.lipx, side * d.lipy, 0]), receiver.flare.translate([ln.lipx, side * d.lipy, 0]));
  }
  const endSnap = endWallSnap(g, { height: ln.te, wall: o.wall, clearance: clearanceOf(o) });
  for (const position of endWallTabPositions(IW)) cuts.push(endSnap.slot.translate([ln.xe, position, 0]));
  const deck = g.assemble(adds, cuts);
  return deck;
}

/** A side wall in the lane frame, before it is laid flat: sy = +1 is the left wall, -1
 *  the right. Stands on the shelf or on the wall top of the tier below, full height, and
 *  notches over the deck's ears with a tab down through each. */
/** Explicit wall-top pins and bottom receivers. Default walls retain their original joint. */
export interface WallPinFeatures {
  joint: Pick<ReturnType<typeof pinJoint>, "pin" | "notch" | "relief">;
  receivingTip: number;
  hook: number;
  rootDepth: number;
}

export function buildWall(g: Geo, o: Options, d: Derived, ln: Lane, sy: number, pins?: WallPinFeatures): M {
  return buildWallFeatures(g, o, d, ln, sy, { gangNotches: true, topPins: true, endLap: true }, undefined, pins);
}

export function buildWallFeatures(g: Geo, o: Options, d: Derived, ln: Lane, sy: number, features: { gangNotches: boolean; topPins: boolean; endLap: boolean }, connection?: MixedWallConnection, pins?: WallPinFeatures): M {
  const { L, IW, OW } = d;
  const H = ln.H;
  const y0 = sy > 0 ? IW / 2 : -OW / 2;
  const c = clearanceOf(o);
  const notchH = earNotchH(c);
  const pinJ = pins?.joint ?? pinJoint(g, { wall: o.wall, clearance: c });
  const earJ = earJoint(g, { wall: o.wall, through: 0, clearance: c });
  const adds = [g.box(L, o.wall, H, 0, y0 + o.wall / 2, H / 2)];
  const cuts: M[] = [];
  if (features.topPins) for (const position of d.pinPositions) {
    adds.push(placeSide(pinJ.pin, sy, position, sy * d.py, H));
    cuts.push(pinJ.relief.translate([position, sy * d.py, H]));
  }
  cuts.push(...wallNotches(g, o, d, ln, sy, c, pinJ, earJ, features));
  if (d.split) {
    const socket = seamKeySocket(g, o);
    for (const seam of d.seams) for (const height of wallSeamHeights(H)) cuts.push(socket.translate([seam, sy * d.py, height]));
  }
  if (!o.solid) cuts.push(...wallPerforation(g, o, d, ln, sy, c, notchH, connection, pins));
  const m = g.assemble(adds, cuts);
  return connection ? cutMixedWallConnection(g, o, m, L, d.IW, sy, connection) : m;
}

/** What keys the wall: a notch over each deck ear with the wall's own tab left standing in
 *  it (so the ear's slot stays), the corner slot the end wall drops into from the top
 *  edge down to the lap line, and the notches for the tier below's pins or the risers'
 *  bosses. */
function wallNotches(g: Geo, o: Options, d: Derived, ln: Lane, sy: number, c: number, pinJ: Pick<ReturnType<typeof pinJoint>, "notch">, earJ: ReturnType<typeof earJoint>, features: { gangNotches: boolean; endLap: boolean }): M[] {
  const cuts = ln.tabs.map((tx) => placeSide(earJ.notch, sy, tx, sy * d.py, 0));
  if (features.gangNotches && ln.tongues.length) {
    const gang = gangJoint(g, { run: 1, clearance: c, through: 1, wall: o.wall });
    for (const gx of ln.tongues) cuts.push(gang.notch.translate([gx, sy * d.py, 0]));
  }
  const lap = crossLap(g, { wall: o.wall, lapZ: ln.lapZ, H: ln.H, clearance: c });
  if (features.endLap) cuts.push(lap.female.translate([ln.xe, sy * d.py, 0]));
  for (const position of d.pinPositions) cuts.push(pinJ.notch.translate([position, sy * d.py, 0]));
  return cuts;
}

/** What the snaps take out of a wall's edges, grown by the thinnest ligament we print
 *  so no cell runs into them: the relief over each ear tab, the relief under each
 *  wall-top pin, and the chamber over each pin of the tier below. A cell touching one is
 *  dropped, like any keep-out. */
function snapKeepOuts(g: Geo, d: Derived, ln: Lane, c: number, pins?: WallPinFeatures): CS[] {
  const pin = pinSnap(c), tab = tabSnap(c, earNotchH(c), K.tabW);
  const half = K.tabW / 2 + K.snapT + K.ligMin, chamberHalf = K.tabW / 2 + (pins?.hook ?? pin.hook) + c + K.ligMin;
  const tabTop = earNotchH(c) + K.snapLen - tab.peak + K.ligMin;
  return [
    ...ln.tabs.map((tx) => g.rect(tx - half, -1, tx + half, tabTop)),
    ...d.pinPositions.map(position => g.rect(position - half, ln.H - (pins?.rootDepth ?? K.snapLen - pin.peak) - K.ligMin, position + half, ln.H + 1)),
    ...d.pinPositions.map(position => g.rect(position - chamberHalf, -1, position + chamberHalf, (pins?.receivingTip ?? pin.tip) + c + K.ligMin)),
  ];
}

/** Through-cells keep both faces flush and symmetric, clear of joints and seams. */
function wallPerforation(g: Geo, o: Options, d: Derived, ln: Lane, sy: number, c: number, notchH: number, connection?: MixedWallConnection, pins?: WallPinFeatures): M[] {
  const { L, IW, OW } = d;
  const H = ln.H, b = K.border;
  const y0 = sy > 0 ? IW / 2 : -OW / 2;
  const keep: CS[] = [];
  const connectionBand = connection ? g.rect(...mixedConnectionBand(connection, L)) : undefined;
  if (connectionBand) keep.push(connectionBand);
  if (d.split) for (const seam of d.seams) keep.push(g.rect(seam - seamKeyFrameHalfWidth(o), 0, seam + seamKeyFrameHalfWidth(o), H));
  const endNotch = g.rect(ln.xe - 3 - c, -1, L / 2 + 1, H + 1);
  keep.push(endNotch, ...snapKeepOuts(g, d, ln, c, pins));
  const panel = g.rect(-L / 2 + b, fieldBottom(o), L / 2 - b, H - b);
  const cuts: M[] = [];
  const wcells = cellsOf(g, o.pattern, d.hexR, d.lig, panel, keep);
  if (wcells) cuts.push(g.prismY(wcells, o.wall + 2, y0 - 1));

  return cuts;
}

/** The high-end wall in the lane frame: closes the chute of the tier above, or is a
 *  20 mm loading lip on a top lane. Stands on the flattened deck end and cross-laps the
 *  side walls: a post over each, full tier height whatever the lip, slotted from the
 *  bottom up to the lap line so it sits over the side wall standing on the deck below.
 *  It drops in from the top; the side walls' slots hold it in X both ways, and its body
 *  between them stops them closing in (the deck ears hold them out). */
export function buildEndWall(g: Geo, o: Options, d: Derived, ln: Lane): M {
  const { IW } = d;
  const { xe, te, ewh, H } = ln;
  const b = K.border;
  const lap = crossLap(g, { wall: o.wall, lapZ: ln.lapZ, H, clearance: clearanceOf(o) });
  const adds = [g.box(o.wall, IW, ewh - te, xe + o.wall / 2, 0, (ewh + te) / 2)];
  for (const sy of [1, -1]) adds.push(lap.male.translate([xe, sy * d.py, 0]));
  // Square upper faces meet the next tier or cover without a rounded seam groove.
  const cuts: M[] = [];
  const snap = endWallSnap(g, { height: te, wall: o.wall, clearance: clearanceOf(o) });
  for (const position of endWallTabPositions(IW)) {
    adds.push(snap.tab.translate([xe, position, 0]));
    cuts.push(snap.relief.translate([xe, position, 0]));
  }
  if (!o.solid) {
    const gy0 = -IW / 2 + b, gy1 = IW / 2 - b;
    const ecells = cellsOf(g, o.pattern, d.hexR, d.lig, g.rect(gy0, te + b, gy1, ewh - b), []);
    if (ecells) cuts.push(g.prismX(ecells, o.wall + 2, xe - 1));
  }
  return g.assemble(adds, cuts);
}

export { platePose, lipPose, riserPose, stand, type Pose } from "./features/pose";

/** Lay a side wall flat, outer face up. The viewer stands it back up with the same pose. */
const layWall = (m: M, sy: number, IW: number): M => lay(m, platePose(sy > 0 ? "wall-left" : "wall-right", IW, 0));
const layEndWall = (m: M, xe: number): M => lay(m, platePose("end-wall", 0, xe));

/** Deck: the tongue is the wedge itself inside the T, so it carries the slope.
 *  `zb` is the deck's underside: a grid deck's floor and feet hang below the pan, and
 *  the tongue takes them too, so it stands on the bed instead of over the socket. */
export function splitDeck(g: Geo, o: Options, d: Derived, ln: Lane, deck: M, zb = 0): M[] {
  const w = d.plateY; // wider than any tongue; the floor of a grid deck is this wide
  const wedge = g.prismY(deckProfile(g, d, ln, zb), w, -w / 2);
  const t = tSlotJoint(g, { neck: K.spliceBase, head: K.spliceTip, clearance: clearanceOf(o), zb, H: ln.H });
  const sections: M[] = [];
  let remaining = deck;
  for (const seam of d.seams) {
    const [rear, front] = remaining.splitByPlane([1, 0, 0], seam);
    const tongue = g.isect(deck, g.isect(wedge, t.male.translate([seam, 0, 0])));
    sections.push(g.diff(front, [t.female.translate([seam, 0, 0])]));
    remaining = g.union([rear, tongue]);
  }
  return [...sections, remaining];
}


/** Wall sections butt at each seam around their hidden splines before the continuous wall
 *  snaps onto the assembled deck. The keyed walls bridge the deck seam in Z; the
 *  cover sections have their own hidden keys. Each wall section keeps its own deck ears. */
export function splitWall(g: Geo, d: Derived, wall: M): M[] {
  const sections: M[] = [];
  let remaining = wall;
  for (const seam of d.split ? d.seams : []) {
    const [rear, front] = remaining.splitByPlane([1, 0, 0], seam);
    sections.push(front);
    remaining = rear;
  }
  return [...sections, remaining];
}

/** Keep existing whole/front/rear sources; additional sections have explicit indices. */
function sectionedPlate(name: PlateName, sections: M[]): Plate {
  if (sections.length === 1) return { name, whole: sections[0] };
  if (sections.length === 2) return { name, front: sections[0], rear: sections[1] };
  return { name, sections };
}

/** Concealed dispense lip, can-side face down for printing. The front facade hides
 * the snap reliefs and meets the deck guards across the fixed cosmetic reveal. */
export function buildLip(g: Geo, o: Options, d: Derived): M {
  const clearance = clearanceOf(o);
  const seatHeight = lipSeatHeight(d.tan);
  const joint = lipJoint(g, { seatHeight, insideWidth: d.IW, clearance, concealed: true });
  const outline = g.roundedRect(K.lipH, d.IW - 2 * clearance, 2.4).translate([-K.lipH / 2, 0]);
  let blade = g.prismZ(outline, K.lipTabT);
  if (d.tan > 0) {
    const slopeRelief = g.poly([[0, K.lipTabT / 2], [0, K.lipTabT], [-K.lipTabT / 2 * d.tan, K.lipTabT]]);
    blade = g.diff(blade, [g.prismY(slopeRelief, d.IW + 2, -d.IW / 2 - 1)]);
    const straightWidth = d.IW - 2 * clearance - 4.8;
    blade = g.union([blade, g.prismY(g.poly([[0, 0], [K.lipTabT / 2 * d.tan, 0], [0, K.lipTabT / 2]]), straightWidth, -straightWidth / 2)]);
  }
  const core = g.assemble([blade, ...[-1, 1].map(sign => joint.tab.translate([0, sign * d.lipy, 0]))],
    [g.cyl(22, K.lipTabT + 2, -K.lipH - 12, 0, -1, 64), ...[-1, 1].map(sign => joint.relief.translate([0, sign * d.lipy, 0]))]);
  const originalPose = { rotate: [0, 90, 0] as [number, number, number], translate: [-K.lipTabT / 2, 0, seatHeight] as [number, number, number] };
  const seatedCore = stand(core, originalPose);
  const upper = seatedCore.trimByPlane([0, 0, 1], K.lipGuardHeight + K.lipFacadeGap);
  const facade = upper.translate([-clearance - K.ligMin, 0, 0]);
  const standing = g.union([seatedCore, facade]);
  const rearFace = K.lipTabT / 2;
  return standing.translate([-rearFace, 0, -seatHeight]).rotate([0, 90, 0]);
}

/** A foot under a wall at ±px: as thick as the wall, since the deck starts at the wall's
 *  inner face and the next gang 3 mm past its outer one. The boss is the wall-top pin's
 *  snap and goes into the wall's bottom notch. Built standing, laid on its side to print:
 *  stood up, the prongs would flex across their layers. */
function buildRiser(g: Geo, o: Options, h: number): M {
  const pinJ = pinJoint(g, { wall: o.wall, clearance: clearanceOf(o) });
  // the boss stays flush with the face the riser prints on (-y), so it rises off the bed
  // with it; centred, its underside hung in the air
  const boss = pinJ.pin.translate([0, 0, h]);
  const riser = g.assemble([g.box(K.riserL, o.wall, h, 0, 0, h / 2), boss], [pinJ.relief.translate([0, 0, h])]);
  return lay(riser, riserPose);
}

/** The bottom-tier deck as a Gridfinity bin: the ordinary deck on a 7 mm unit that
 *  hangs below it, z −7 to 0 - a floor of whole cells round the lane (`d.floor`, where
 *  the alignment put it), a foot under every cell, and the riser's boss at ±px for the
 *  walls, which stand on the floor. The
 *  deck's underside is one plane with the wall bottoms, so every cut it has stops at
 *  z = 0. The concealed lip keeps its blind 0.8 mm receiver floor above the unit;
 *  no extra through-pocket is cut into that floor. Prints feet down, like every bin. */
function buildGridDeck(g: Geo, o: Options, d: Derived, ln: Lane, deck: M): M {
  const unit = gridUnit(g, d, o.magnets, clearanceOf(o));
  const adds = [deck, unit.floor];
  if (unit.skirt) adds.push(unit.skirt);
  // plain bosses, not snaps: the grid deck prints feet down, so a prong here would flex
  // across its layers, and the walls' tabs already snap them to the deck
  const boss = tabBox(g, K.pinH, o.wall, 0);
  for (const position of d.pinPositions) for (const sy of [1, -1]) adds.push(placeSide(boss, sy, position, sy * d.py, 0));
  const cuts = [...unit.pockets];
  const out = g.assemble(adds, cuts);
  return out;
}

/** A shared pin can require extra tent-roof headroom; ordinary covers use the
 * original finished thickness. Socket ownership remains explicit in the caller. */
export function buildCover(g: Geo, o: Options, d: Derived, finishedThickness = coverThicknessOf(o)): M[] {
  const { L, OW } = d, t = finishedThickness;
  const outline = g.rect(-L / 2, -OW / 2, L / 2, OW / 2);
  const plate = roundTop(g, g.prismZ(outline, t), outline, t, K.coverT / 2);
  const cuts: M[] = [];
  const clearance = clearanceOf(o), snap = pinSnap(clearance);
  const halfWidth = K.tabW / 2 + clearance, halfDepth = K.tabT / 2 + clearance;
  // The 45° return chamber contains the pin's shallower return face, including at
  // the tightest fit. Its mouth catches the hooks without an unsupported ledge.
  const flareStart = snap.peak + clearance - snap.hook;
  const roofStart = snap.tip + clearance, roofTop = roofStart + halfDepth;
  const chamber = g.prismY(g.poly([
    [-halfWidth, -1], [halfWidth, -1], [halfWidth, flareStart],
    [halfWidth + snap.hook, flareStart + snap.hook], [halfWidth + snap.hook, roofTop + 1],
    [-halfWidth - snap.hook, roofTop + 1], [-halfWidth - snap.hook, flareStart + snap.hook],
    [-halfWidth, flareStart],
  ]), 2 * halfDepth, -halfDepth);
  // Closing across the narrow dimension makes a blind socket printable from its
  // open bed face. The outer cover surface stays solid above the 45° tent roof.
  const roof = g.prismX(g.poly([
    [-halfDepth, -1], [halfDepth, -1], [halfDepth, roofStart], [0, roofTop], [-halfDepth, roofStart],
  ]), 2 * (halfWidth + snap.hook + 1), -halfWidth - snap.hook - 1);
  const socket = g.isect(chamber, roof).translate([0, (K.tabT - o.wall) / 2, 0]);
  for (const position of d.pinPositions) for (const sy of [1, -1]) cuts.push(placeSide(socket, sy, position, sy * d.py, 0));
  // cascade loading window: the top tier loads from above at its high end, so the cover
  // opens there, one can wide and the full inner width (only the wall strips remain).
  // A flat top tier loads from the front over its lip and keeps a whole cover.
  const keep: CS[] = [];
  if (o.cascade) {
    // The corner must stay outside the full cylinder's rectangular loading
    // projection, including all axial play. Its radius cannot exceed the end margin.
    const windowEndClearance = 4;
    const windowLength = o.canD + 2 * windowEndClearance;
    const window = g.roundedRect(windowLength, d.IW, windowEndClearance).translate([laneXe(o, d) - windowLength / 2, 0]);
    cuts.push(g.prismZ(window, t + 2, -1));
    keep.push(window.offset(4, "Miter"));
  }
  if (!o.solid) {
    // The field stays inside the wall strips containing the blind pin sockets.
    // bigger cells and fat bars than the walls: a grille, not a lattice
    const inset = K.coverInset;
    const field = g.rect(-L / 2 + inset, -OW / 2 + inset, L / 2 - inset, OW / 2 - inset);
    // the grille has its own radius, sized like the walls' so three whole rows fill the
    // field, but with bars coverBar of the radius instead of the wall's ligament rule
    const coverR = rowsRadius(OW - 2 * inset, ROWS[o.pattern], K.coverBar);
    let cells: CS | null;
    if (o.design === "minimal" && o.pattern !== "slat") {
      // a perforated sheet: bigger cells on the ligament rule, running to the frame and
      // clipped there. Whole cells leave the open area to luck - how many fit between the
      // pins and the window swings with the can - where clipping makes it the cell's
      // own 83 % of the field whatever the size. A slat clipped to the grown field is a
      // square-ended slot that ignores the rail count, so slats take the whole-row path.
      const R = 1.5 * coverR;
      const grid = cellsOf(g, o.pattern, R, ligFor(R), field.offset(2 * R, "Miter"), []);
      cells = grid && grid.intersect(field).subtract(g.cs2d(...keep));
    } else {
      cells = cellsOf(g, o.pattern, coverR, coverR / 2, field, keep);
    }
    if (cells) {
      // the seam crosses the field; clip cells at its solid band rather than dropping
      // them, so the pattern carries over the joint instead of leaving a blank
      if (d.split) for (const seam of d.seams) {
        const halfWidth = Math.max(K.coverSeam, seamKeyFrameHalfWidth(o));
        cells = cells.subtract(g.rect(seam - halfWidth, -OW, seam + halfWidth, OW));
      }
      const pieces = cells.decompose().filter((piece) => piece.area() > 40);
      cells = pieces.length ? g.cs2d(...pieces) : null;
    }
    if (cells) cuts.push(g.prismZ(cells, t + 2, -1));
  }
  if (d.split) {
    const socket = seamKeySocket(g, o);
    for (const seam of d.seams) for (const position of coverSeamPositions(OW)) cuts.push(socket.translate([seam, position, t / 2]));
  }
  const m = g.diff(plate, cuts);
  return splitWall(g, d, m);
}

/** Every deck a row prints, once each, with its sides and how many lanes use it. */
export function deckKinds(o: Options): { name: PlateName; sides: [Side, Side]; count: number }[] {
  const kinds = new Map<PlateName, { name: PlateName; sides: [Side, Side]; count: number }>();
  for (let lane = 0; lane < o.lanesWide; lane++) {
    const name = deckVariant(o, lane);
    const kind = kinds.get(name) ?? { name, sides: deckSides(o, lane), count: 0 };
    kind.count++;
    kinds.set(name, kind);
  }
  return [...kinds.values()];
}

/** The four plates of one lane, laid flat, split at the seam when the lane is long. A row
 *  whose ends join differently from its inner lanes has a deck for each end too. */
export function buildLanePlates(g: Geo, o: Options, d: Derived, role: LaneRole, requested?: ReadonlySet<PlateName>, connections?: { left?: MixedWallConnection; right?: MixedWallConnection }, wallPins?: WallPinFeatures): Plate[] {
  const ln = laneOf(o, d, role);
  const wanted = (name: PlateName) => !requested || requested.has(name);
  const plates: Plate[] = [];
  const mirroredTier = o.cascade && gangs(o) && Array.from({ length: o.tiers }, (_, tier) => tier).some((tier) => tier % 2 === 1 && tierRole(o, tier) === role);
  for (const { name, sides } of deckKinds(o)) {
    for (const mirrored of mirroredTier ? [false, true] : [false]) {
      const variant: PlateName = mirrored ? `${name}-mirrored` as PlateName : name;
      if (!wanted(variant)) continue;
      const built = buildDeck(g, o, d, ln, sides);
      const deck = mirrored ? built.mirror([0, 1, 0]) : built;
      if (d.split) {
        plates.push(sectionedPlate(variant, splitDeck(g, o, d, ln, deck)));
      } else plates.push({ name: variant, whole: deck });
    }
  }
  const wallNames = requested ? [...requested].filter((name) => name.startsWith("wall-"))
    : [...new Set(partManifest(o, d).filter((part) => part.source.kind === "lane" && part.source.laneRole === role && part.source.plate?.startsWith("wall-")).map((part) => part.source.plate!))];
  for (const name of wallNames) {
    const side = name.startsWith("wall-left") ? 1 : -1;
    const connection = role === (o.cascade ? "bottom" : "top") ? side > 0 ? connections?.left : connections?.right : undefined;
    const wall = buildWallFeatures(g, o, d, ln, side, { gangNotches: !name.includes("-closed"), topPins: !name.includes("-terminal"), endLap: !name.includes("-open") }, connection, wallPins);
    if (d.split) {
      plates.push(sectionedPlate(name, splitWall(g, d, wall).map(section => layWall(section, side, d.IW))));
    } else plates.push({ name, whole: layWall(wall, side, d.IW) });
  }
  if (wanted("end-wall")) plates.push({ name: "end-wall", whole: layEndWall(buildEndWall(g, o, d, ln), ln.xe) });
  return plates;
}

export function buildAll(g: Geo, o: Options, d: Derived): PartSet {
  const requested = new Map<LaneRole, Set<PlateName>>();
  for (const descriptor of partManifest(o, d)) {
    if (descriptor.source.kind !== "lane") continue;
    const { laneRole, plate } = descriptor.source;
    const plates = requested.get(laneRole!) ?? new Set<PlateName>();
    plates.add(plate!);
    requested.set(laneRole!, plates);
  }
  return {
    lanes: [...requested].map(([role, plates]) => ({ role, plates: buildLanePlates(g, o, d, role, plates) })),
    lip: buildLip(g, o, d),
    riser: o.base === "feet" ? buildRiser(g, o, 24) : undefined,
    cover: o.cover ? buildCover(g, o, d) : [],
    key: d.split ? buildSeamKey(g, o) : undefined,
    gridDeck: o.base === "gridfinity" ? buildGridDeckPlate(g, o, d, tierRole(o, 0)) : undefined,
  };
}

/** The shelf lane's deck on its Gridfinity unit, split like any deck when the lane is long. */
function buildGridDeckPlate(g: Geo, o: Options, d: Derived, role: LaneRole): Plate {
  const ln = laneOf(o, d, role);
  const deck = buildGridDeck(g, o, d, ln, buildDeck(g, o, d, ln));
  if (!d.split) return { name: "deck", whole: deck };
  return sectionedPlate("deck", splitDeck(g, o, d, ln, deck, -K.unitH));
}

// ---------------------------------------------------------------- the print list
export type PartRole = "lane" | "lip" | "riser" | "cover";
interface Part { name: string; mesh: M; qty: number; role: PartRole }

/** Every part to print, named and counted, in the order they are packed. A split plate
 *  has front/rear or numbered section sources. On a Gridfinity base the shelf lane's deck is
 *  grid-deck and its plain deck is not printed; risers only come with feet. */
export function partList(set: PartSet, o: Options): Part[] {
  const split = set.lanes.some((lane) => lane.plates.some((plate) => !!plate.front || !!plate.sections)) || !!set.gridDeck?.front || !!set.gridDeck?.sections || set.cover.length > 1;
  const derived = solve(o);
  const indexed = set.lanes.some(lane => lane.plates.some(plate => !!plate.sections)) || !!set.gridDeck?.sections || set.cover.length > 2;
  const manifest = partManifest(o, { ...derived, split, seams: split ? indexed ? derived.seams : [0] : [] });
  return manifest.map(({ name, source, qty, role }) => {
    let mesh: M | undefined;
    if (source.kind === "lane") {
      const plate = set.lanes.find((lane) => lane.role === source.laneRole)?.plates.find((plate) => plate.name === source.plate);
      mesh = source.section !== undefined ? plate?.sections?.[source.section] : source.half ? plate?.[source.half] : plate?.whole;
    } else if (source.kind === "grid") mesh = source.section !== undefined ? set.gridDeck?.sections?.[source.section] : source.half ? set.gridDeck?.[source.half] : set.gridDeck?.whole;
    else if (source.kind === "cover") mesh = set.cover[source.section ?? (source.half === "rear" ? 1 : 0)];
    else if (source.kind === "key") mesh = set.key;
    else mesh = source.kind === "lip" ? set.lip : set.riser;
    if (!mesh) throw new Error(`Missing requested part ${name}`);
    return { name, mesh, qty, role };
  });
}


/** Filament estimate: layer-sum of (shell + infill * core), like cansys.py, with skins:
 *  the core is what sits inside the perimeters with `skin` of material above and below.
 *  A slicer prints the rest solid, so a plate thinner than two skins has no core at all
 *  and a sloped deck top is solid along the whole slope, not only at its edge.
 *  The part's height is cut into whole steps of at most `dz`, sampled at their middles,
 *  and never fewer than eight: stepping by `dz` from the bottom weighed the last sample
 *  a whole `dz` however little of the part was left, and a 2.4 mm cover sampled twice
 *  had its skin probes off both faces and counted solid - +43 % on the cover. At 0.5 no
 *  default part is more than 7.3 % off a 0.1 mm sampling and the set is within 3 %; 1.5
 *  was 15 % on the lip and the decks, for 20 ms a build saved. */
export function filamentGrams(m: M, dz = 0.5, shell = 1.26, infill = 0.06, density = DENSITY, skin = 1): number {
  return estimateVolume(m, { shell, infill, density, topSkin: skin, bottomSkin: skin, assumptions: [] }, dz) / 1000 * density;
}
