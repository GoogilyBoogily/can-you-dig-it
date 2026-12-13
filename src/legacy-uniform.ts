// FROZEN COMPATIBILITY MODULE. Do not update ranking or import live helpers. Baseline 053d00122ce247254bd734e9d979b3660a7e6592. Never imports the live solver/geometry.
// Frozen from src/model.ts: Design
type Design = "standard" | "minimal";

// Frozen from src/model.ts: DESIGNS
const DESIGNS: readonly Design[] = ["standard", "minimal"];

// Frozen from src/model.ts: Pattern
type Pattern = "hex" | "circle" | "kumiko" | "slat" | "breeze";

// Frozen from src/model.ts: PATTERNS
const PATTERNS: readonly Pattern[] = ["hex", "circle", "kumiko", "slat", "breeze"];

// Frozen from src/model.ts: Base
type Base = "flat" | "feet" | "gridfinity";

// Frozen from src/model.ts: BASES
const BASES: readonly Base[] = ["flat", "feet", "gridfinity"];

// Frozen from src/model.ts: Across
type Across = "left" | "centre" | "right";

// Frozen from src/model.ts: Along
type Along = "front" | "centre" | "back";

// Frozen from src/model.ts: ACROSS
const ACROSS: readonly Across[] = ["left", "centre", "right"];

// Frozen from src/model.ts: ALONG
const ALONG: readonly Along[] = ["front", "centre", "back"];

// Frozen from src/model.ts: Side
type Side = "tongue" | "socket" | "none";

// Frozen from src/model.ts: SIDES
const SIDES: readonly Side[] = ["tongue", "socket", "none"];

// Frozen from src/model.ts: Options
interface Options {
  canD: number;
  canL: number;
  length: number; // assembled lane length; printable sections fit the selected bed
  tiers: number;
  lanesWide: number;
  cascade: boolean; // true: drop chute at the low end, tiers alternate 180°. false: flat decks
  slope: number; // degrees
  lipGap: number; // headroom over the lip crest for the can leaving over it; the tier grows to give it
  wall: number;
  clearance: number;
  fit: number;
  hexR: number; // cell radius when hexAuto is off
  hexAuto: boolean; // size cells so three whole rows fill the wall
  solid: boolean; // no lattice at all; overrides design and pattern
  design: Design;
  pattern: Pattern;
  cover: boolean;
  rearLoad: boolean; // the tier cans slide into from the shelf's back prints without its end wall
  stackable: boolean; // a cascade's top tier gets the full end wall, so another tier can go on it later
  left: Side; right: Side; // what the row's outer sides join a neighbouring unit by; left is +Y
  base: Base; // what the bottom tier stands on
  magnets: boolean; // pockets for 6 × 2 mm magnets (cut 6.5 × 2.4) in every Gridfinity foot
  across: Across; along: Along; // the lane on its Gridfinity floor
  shelfCells: [number, number]; // Gridfinity cells the shelf has room for, along and across the lane
  bed: [number, number, number];
  bedMargin: number;
  bedKeepOut?: [number, number, number, number][]; // profile exclusion rectangles in bed coordinates
}

// Frozen from src/model.ts: DEFAULTS
const DEFAULTS: Options = {
  canD: 66, canL: 122.5, length: 480, tiers: 2, lanesWide: 2,
  cascade: true, slope: 3, lipGap: 5, wall: 6, clearance: 3.5, fit: 0, hexR: 13, hexAuto: true,
  solid: false, design: "standard", pattern: "hex", cover: true, rearLoad: false, stackable: false, left: "tongue", right: "socket", base: "flat", magnets: false, across: "centre", along: "centre", shelfCells: [10, 7], bed: [256, 256, 256], bedMargin: 3,
};

// Frozen from src/model.ts: K
const K = {
  deckLo: 4, topgap: 2, slack: 8, lipH: 20, edgeR: 3,
  lipInset: 8, // the lip pockets, and the first can, this far in from the deck start
  minimalT: 2.5, // the minimal design's fins, ties and end ties
  padRise: 4, // the recess frame, and every field but hex, starts this far above the ear notch
  hexMin: 8, hexMax: 16, ligMin: 1.7, ligRatio: 0.17,
  border: 5, web: 3.5,
  cl: 0.25, // every joint's clearance a side, before `fit`
  // one tab for every joint: 16 wide, 3 thick, flush with the plate's inner face. A pin
  // is a tab as tall as the cover is thick, so it sits flush through the cover's hole.
  // The ear a wall notches over is earW long; the wall's front ear starts 1 mm inside
  // the deck end (laneOf's tabIn), and the two rules that keep an ear clear of a pin
  // (laneOf's clear, check) derive from these, so they move together
  tabW: 16, tabT: 3, pinH: 2.4, coverT: 2.4, earW: 24,
  earRoot: 1, // an ear runs this far into the deck past the wall's inner face, so it is rooted and not a coplanar butt
  // the lip's tab is its own shape, 5 thick by 12 wide, and its pocket is turned 90° from
  // it: the lip lies on its back to print and stands on the deck
  lipTabT: 5, lipTabW: 12,
  // the cover's grille: the field stops coverInset in from every edge (the pin holes at
  // IW/2 + 1.5 are 6.5 mm outside it), its bars are coverBar of the cell radius, and a
  // split cover keeps a coverSeam-wide solid band each side of every seam
  coverInset: 14, coverBar: 0.5, coverSeam: 6,
  riserL: 20, // a riser foot along the lane; the boss and the wall notch it goes in set nothing wider
  // the corner is a cross-lap: the end wall stands `post` in from the lane end so the
  // side wall keeps a post behind it that closes its slot, and each plate is slotted -
  // the end wall from its bottom edge up `lap`, the side wall from its top edge down to
  // that line. The 3 mm post keeps the slot closed while preserving the can run;
  // queueGeometry accounts for this space together with the stops and can clearance
  post: 3, lap: 12,
  // ganged lanes sit gangGap apart, keyed by the deck: every +Y ear runs on under both
  // walls as a tongue that ends in a T (an ear-wide neck, a gangHead-wide head, the
  // splice's depths) in a socket in the neighbour's rail. The neck is the ear's width
  // because the neighbour wall's tab hole crosses it: a tab-wide neck was all hole
  gangGap: 3, gangHead: 30,
  // the T at every splice and gang joint: a neck spliceNeck deep, a head the rest of
  // spliceDepth; each deck splice is spliceBase / spliceTip wide
  spliceBase: 30, spliceTip: 40, spliceNeck: 3, spliceDepth: 8,
  // Gridfinity: 42 mm cells, a 7 mm unit; a bin is n·42 − 0.5 across. A foot, bottom
  // up: a 35.6 flat, 0.8 chamfer, 1.8 wall, 2.15 chamfer, 41.5 at the top, corners
  // concentric with r 3.75 at the top. Magnets 6 × 2 on a 26 mm square in every cell
  gridPitch: 42, gridGap: 0.25, unitH: 7, footFlat: 35.6, footChamferLo: 0.8, footWall: 1.8,
  footChamferHi: 2.15, footR: 3.75, magnetR: 3.25, magnetDepth: 2.4, magnetPitch: 26,
  // the snap: every tab is two snapT prongs at its edges with a hook snapCatch past the
  // mouth it springs through, freed by relief slots so the hook sits snapLen from the
  // prong's root - 2.5 % strain in PETG at that catch. A tab's catch is a snapFlare-deep
  // 45° flare at the far side of the slot it drops through
  snapT: 1.6, snapCatch: 0.5, snapLen: 7, snapFlare: 2,
};

// Frozen from src/model.ts: baseHeight
const baseHeight = (o: Options) => (o.base === "feet" ? 24 : o.base === "gridfinity" ? K.unitH : 0);

// Frozen from src/model.ts: gridCells
const gridCells = (span: number) => Math.ceil((span + 2 * K.gridGap) / K.gridPitch);

// Frozen from src/model.ts: gridSpan
const gridSpan = (cells: number) => cells * K.gridPitch - 2 * K.gridGap;

// Frozen from src/model.ts: Derived
interface Derived {
  n: number; nBottom: number; split: boolean;
  seams: number[]; // ordered X coordinates, symmetric for reversed cascade tiers
  pinPositions: number[]; // shared wall pins, receiving catches and base supports
  sectionError?: string; // a protected feature cannot fit in a printable section
  L: number; IW: number; OW: number; H: number; Hb: number;
  dhi: number; dhiB: number; tan: number; inset: number;
  hexR: number; lig: number;
  xd: number; px: number; py: number; lipy: number; railHy: number;
  gangPitch: number; plateX: number; plateY: number; plateZ: number; usableX: number; usableY: number; usableZ: number;
  floorCells: [number, number]; // the lane's cells along and across: what covers it, or what the shelf has
  floor: [number, number, number, number]; // the floor of feet, x0 y0 x1 y1 in the lane frame
  foot: [number, number, number, number]; // lane and floor together: what stands on the shelf and fits the bed
}

// Frozen from src/model.ts: LaneRole
type LaneRole = "top" | "mid" | "bottom";

// Frozen from src/solver.ts: Space
interface Space { w: number; d: number; h: number; front: number }

// Frozen from src/solver.ts: Layout
interface Layout {
  options: Options;  // lanesWide, tiers and the rest live here - never copied out
  derived: Derived;  // L, and every other dimension solve() produced
  cans: number;
  footprint: [number, number, number]; // w, d, h of the assembly incl. the base
  gramsEst: number; // rough, from the lane count (refined after geometry)
  warnings: string[];
  style: Style;
}

// Frozen from src/solver.ts: Style
type Style = "cascade" | "flat";

// Frozen from src/solver.ts: SIDE_GAP
const SIDE_GAP = 4;

// Frozen from src/solver.ts: topAllowance
const topAllowance = (options: Options): number => options.cover
  ? Math.max(coverThicknessOf(options), snapTop(options))
  : options.stackable ? snapTop(options) : 0;

// Frozen from src/solver.ts: fitSpace
function fitSpace(space: Space, base: Options, opts: { cascade: boolean }): Layout[] {
  const styles: Style[] = opts.cascade ? ["cascade", "flat"] : ["flat"];
  const out: Layout[] = [];
  for (const style of styles) {
    const usableD = space.d - space.front;
    // each lane's feet take the cells that cover it, or all the shelf has room for when
    // that is fewer, and lanes go a floor apart on the baseplate
    const shelfCells: [number, number] = [Math.floor(usableD / K.gridPitch), Math.floor(space.w / K.gridPitch)];
    const seed: Options = { ...base, cascade: style === "cascade", length: 480, shelfCells };
    const lanesMax = lanesAcross(space, seed);
    if (lanesMax < 1) continue; // not even one lane fits across; say so by offering nothing
    const seen = new Set<number>();
    for (const length of candidateLengths(usableD, seed)) {
      const layout = layoutFor({ ...seed, length, lanesWide: lanesMax, tiers: 1 }, space, style);
      if (!layout || seen.has(layout.derived.L)) continue;
      seen.add(layout.derived.L);
      out.push(layout);
    }
  }
  return rank(out, styles);
}

// Frozen from src/solver.ts: rowWidth
function rowWidth(lanes: number, o: Options, d: Derived): number {
  return lanes * d.gangPitch + outerTongues(o) * (gangReach(o) - K.gangGap);
}

// Frozen from src/solver.ts: lanesAcross
function lanesAcross(space: Space, seed: Options): number {
  const seedD = solve(seed);
  if (seed.base !== "gridfinity") {
    let lanes = Math.floor((space.w - 2 * SIDE_GAP) / seedD.gangPitch);
    while (lanes > 0 && rowWidth(lanes, seed, seedD) > space.w - SIDE_GAP) lanes--; // a lone lane's stub has to fit too
    return lanes;
  }
  if (seedD.floorCells[1] < 1) return 0; // the shelf has no whole cell across: floor(0/0) is NaN, and NaN < 1 is false
  let lanes = Math.floor(seed.shelfCells[1] / seedD.floorCells[1]);
  while (lanes > 0 && lanes * seedD.gangPitch - 2 * K.gridGap > space.w) lanes--; // a lane wider than its cells
  return lanes;
}

// Frozen from src/solver.ts: candidateLengths
function candidateLengths(usableD: number, seed: Options): number[] {
  const lengths = new Set<number>();
  const bedLengths = seed.bed.slice(0, 2).map((length) => length - 2 * seed.bedMargin);
  const maxLen = usableD;
  lengths.add(Math.floor(maxLen));
  // The single-plate size is only a candidate while it still fits the shelf.
  for (const length of bedLengths) {
    lengths.add(Math.floor(Math.min(maxLen, length)));
    lengths.add(Math.floor(Math.min(maxLen, 2 * (length - 10))));
  }
  for (const bottom of seed.cascade ? [false, true] : [false]) {
    for (let cans = 1; laneLengthFor(seed, cans, bottom) <= maxLen; cans++) lengths.add(Math.ceil(laneLengthFor(seed, cans, bottom)));
  }
  return [...lengths].filter((length) => length >= 120);
}

// Frozen from src/solver.ts: layoutFor
function layoutFor(o: Options, space: Space, style: Style): Layout | null {
  const d = solve(o);
  const cascade = o.cascade;
  const riser = baseHeight(o);
  const tierH = space.h - riser - topAllowance(o);
  const tiers = cascade
    ? (tierH >= d.Hb ? 1 + Math.floor((tierH - d.Hb) / d.H) : 0)
    : Math.floor(tierH / d.H);
  if (tiers < 1) return null;
  if (cascade && tiers < 2) return null; // a one-tier cascade is just a flat lane with a chute
  o.tiers = tiers;
  const w = check(o, d);
  if (w.some((x) => x.startsWith("FAIL"))) return null;
  const grid = o.base === "gridfinity";
  const lanesMax = o.lanesWide;
  const perLane = cascade ? d.nBottom + (tiers - 1) * d.n : d.n * tiers;
  const height = riser + (cascade ? d.Hb + (tiers - 1) * d.H : tiers * d.H) + topAllowance(o);
  const lanes = lanesMax * tiers;
  // per 480 mm lane (the mean of the default top and bottom lanes) and per cover, from
  // filamentGrams on the default parts, remeasured 2026-10-15. Top/bottom means plus
  // four wall seam keys are 345.76 g standard / 295.42 g minimal; covers plus their
  // two keys are 131.96 / 112.48 g. The separate lip remains ~8 g (measured 7.46).
  // These coarse reference values are independent of the selected print profile;
  // built-part estimates use the real meshes and resolved profile instead.
  const laneGrams = o.design === "minimal" ? 295 : 346;
  const coverGrams = o.cover ? (o.design === "minimal" ? 112 : 132) : 0;
  return {
    options: o, derived: d, cans: perLane * lanesMax,
    footprint: [grid ? (lanesMax - 1) * d.gangPitch + d.foot[3] - d.foot[1] : rowWidth(lanesMax, o, d), grid ? d.foot[2] - d.foot[0] : d.L, height],
    gramsEst: (lanes * laneGrams + lanesMax * coverGrams) * (d.L / 480) + lanesMax * 8,
    warnings: w, style,
  };
}

// Frozen from src/solver.ts: rank
function rank(layouts: Layout[], styles: Style[]): Layout[] {
  const ranked = layouts.sort((a, b) => b.cans - a.cans || a.footprint[2] - b.footprint[2] || a.derived.L - b.derived.L);
  return styles.flatMap((style) => ranked.filter((l) => l.style === style).slice(0, 2));
}

// Frozen from src/geometry.ts: tabIn
const tabIn = K.earW / 2 + 1;

// Frozen from src/geometry.ts: tabClear
const tabClear = K.earW / 2 + K.tabW / 2 + K.snapCatch + 2 * K.cl + 2;

// Frozen from src/geometry.ts: pinIn
const pinIn = (o: Options) => o.wall + K.post + tabIn + tabClear;

// Frozen from src/geometry.ts: pinKeepOut
const pinKeepOut = (options: Options) => K.tabW / 2
  + Math.max(K.snapT, K.snapCatch + 2 * clearanceOf(options)) + K.ligMin;

// Frozen from src/geometry.ts: fieldBottom
const fieldBottom = (o: Options) => (o.pattern === "hex" ? K.border : earNotchH(clearanceOf(o)) + K.padRise);

// Frozen from src/geometry.ts: insetFor
const insetFor = chuteInset;

// Frozen from src/geometry.ts: alignSpan
function alignSpan(size: number, cells: number, at: "lo" | "centre" | "hi"): [number, number] {
  const span = gridSpan(cells);
  const lo = at === "lo" ? -size / 2 : at === "hi" ? size / 2 - span : -span / 2;
  return [lo, lo + span];
}

// Frozen from src/geometry.ts: solve
function solve(o: Options, minimumWallHeight = 0, requestedSeams?: readonly number[]): Derived {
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
  const sectionPlan = planSections(o, L, foot, plateY, usableX, usableY, requestedSeams);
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
  if (requestedSeams !== undefined) {
    const original = solve(o, minimumWallHeight);
    const seam = requestedSeams[0];
    if (original.seams.length !== 1)
      throw new Error("Explicit print seams require an original two-section lane");
    if (!derived.sectionError && !sharedPrintSeamRanges(o, original, original.plateY)
      .some(([minimum, maximum]) => seam >= minimum - 1e-8 && seam <= maximum + 1e-8))
      throw new Error("Requested print seam must preserve the original outer-wall bearings and pin roots of a two-section lane");
  }
  return derived;
}

// Frozen from src/geometry.ts: sectionCapacity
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

// Frozen from src/geometry.ts: sectionSpan
function sectionSpan(foot: Derived["foot"], seams: number[]): number {
  return Math.max(...[foot[0], ...seams].map((start, index) => {
    const end = seams[index] ?? foot[2], tongueStart = start - (index ? K.spliceDepth : 0);
    return Math.max(end - tongueStart, Math.fround(end) - Math.fround(tongueStart));
  }));
}

// Frozen from src/geometry.ts: planSections
function planSections(options: Options, length: number, foot: Derived["foot"], transverseSpan: number,
  usableBedX: number, usableBedY: number, requestedSeams?: readonly number[]): { seams: number[]; sectionError?: string } {
  const capacity = sectionCapacity(options, transverseSpan, usableBedX, usableBedY);
  if (requestedSeams !== undefined) {
    if (requestedSeams.some((position, index) => !Number.isFinite(position) || position <= -length / 2
      || position >= length / 2 || index > 0 && position <= requestedSeams[index - 1]))
      throw new Error("Requested print seams must be finite, ordered and inside the lane");
    if (options.cascade && requestedSeams.some((position, index) => Math.abs(position + requestedSeams[requestedSeams.length - 1 - index]) > 1e-8))
      throw new Error("Cascade print seams must be symmetric for reversed tiers");
    if (options.cascade || options.base !== "flat" || requestedSeams.length !== 1)
      throw new Error("Explicit print seams support only flat, non-cascading lanes with one cut");
    const seams = [...requestedSeams];
    return sectionSpan(foot, seams) <= capacity ? { seams }
      : { seams, sectionError: "Requested print sections do not fit the selected printer" };
  }
  if (sectionSpan(foot, []) <= capacity) return { seams: [] };
  if (Math.max(-foot[0], foot[2]) + K.spliceDepth <= capacity && sectionSpan(foot, [0]) <= capacity) return { seams: [0] };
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
    if (Math.max(endSectionLength, interiorSectionLength) + K.spliceDepth > capacity) continue;
    const seams = Array.from({ length: sectionCount - 1 }, (_, index) => -halfSpan + endSectionLength + index * interiorSectionLength);
    if (sectionSpan(foot, seams) <= capacity) return { seams };
  }
  return { seams: [], sectionError: "Cannot fit printable sections while preserving the chute, loading window and joint supports; use a larger printer or smaller can" };
}

// Frozen from src/geometry.ts: sharedPrintSeamRanges
function sharedPrintSeamRanges(options: Options, derived: Derived, transverseSpan: number): [number, number][] {
  if (options.cascade || options.base !== "flat" || derived.seams.length !== 1) return [];
  const capacity = sectionCapacity(options, transverseSpan, derived.usableX, derived.usableY);
  let ranges: [number, number][] = [[Math.max(-derived.L / 2, derived.foot[2] + K.spliceDepth - capacity),
    Math.min(derived.L / 2, derived.foot[0] + capacity)]];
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

// Frozen from src/geometry.ts: laneLengthFor
function laneLengthFor(o: Options, cans: number, bottom = false): number {
  return minimumQueueLength(o, cans, bottom);
}

// Frozen from src/geometry.ts: check
function check(o: Options, d: Derived): string[] {
  const w: string[] = [];
  if (d.sectionError) w.push(`FAIL ${d.sectionError}`);
  const big = Math.max(d.usableX, d.usableY);
  if (d.plateX > big) w.push(`FAIL lane section ${d.plateX.toFixed(0)} mm is longer than the bed`);
  if (d.plateY > big) w.push(`FAIL lane width ${d.plateY.toFixed(0)} mm is wider than the bed - can is too long for this printer`);
  // Each side can clear the long bed axis while the pair still fits no orientation.
  const fitsSquare = d.plateX <= d.usableX && d.plateY <= d.usableY;
  const fitsTurned = d.plateY <= d.usableX && d.plateX <= d.usableY;
  if (!fitsSquare && !fitsTurned) w.push(`FAIL lane ${d.plateX.toFixed(0)} × ${d.plateY.toFixed(0)} mm fits the ${d.usableX.toFixed(0)} × ${d.usableY.toFixed(0)} mm bed in neither orientation`);
  if (d.plateZ > d.usableZ) w.push(`FAIL plate ${d.plateZ.toFixed(0)} mm is taller than the ${d.usableZ.toFixed(0)} mm of Z this printer leaves clear`);
  // The end wall lies flat as OW by H: its snap tips reach the deck underside at
  // z = 0 and its corner posts reach full tier height. Only printed end walls count.
  for (let tier = 0; tier < o.tiers; tier++) {
    if (tier === rearTier(o)) continue;
    const ln = laneOf(o, d, tierRole(o, tier));
    const [along, across] = [ln.H, d.OW];
    const fits = (along <= d.usableX && across <= d.usableY) || (across <= d.usableX && along <= d.usableY);
    if (!fits) {
      w.push(`FAIL end wall ${along.toFixed(0)} × ${across.toFixed(0)} mm fits the ${d.usableX.toFixed(0)} × ${d.usableY.toFixed(0)} mm bed in neither orientation - use a smaller can or a bigger printer`);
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

// Frozen from src/geometry.ts: Lane
interface Lane {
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

// Frozen from src/geometry.ts: round1
const round1 = (v: number) => Math.round(v * 10) / 10;

// Frozen from src/geometry.ts: tonguesOf
function tonguesOf(d: Derived, tabs: number[], lipx: number): number[] {
  const blocked: [number, number][] = [
    ...tabs.map((t): [number, number] => [t - K.earW - 4, t + K.earW + 4]),
    [d.px - tabClear, d.px + tabClear], [-d.px - tabClear, -d.px + tabClear],
    [lipx - 20, lipx + 20],
  ];
  if (d.split) for (const seam of d.seams) blocked.push([seam - tabClear, seam + tabClear]);
  for (const position of d.pinPositions) blocked.push([position - tabClear, position + tabClear]);
  blocked.sort((a, b) => a[0] - b[0]);
  const tongues: number[] = [];
  let from = Math.min(...tabs);
  const to = Math.max(...tabs);
  for (const [lo, hi] of blocked) {
    if (lo > from && from < to) tongues.push(round1((from + Math.min(lo, to)) / 2));
    from = Math.max(from, hi);
  }
  if (from < to) tongues.push(round1((from + to) / 2));
  return tongues;
}

// Frozen from src/geometry.ts: laneOf
function laneOf(o: Options, d: Derived, role: LaneRole): Lane {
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
  const tongues = gangs(o) ? tonguesOf(d, tabs, lipx) : [];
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

// Frozen from src/geometry.ts: widestTongues
const widestTongues = (o: Options) =>
  Math.max(...Array.from({ length: o.lanesWide }, (_, lane) => deckSides(o, lane).filter((side) => side === "tongue").length));

// Frozen from src/geometry.ts: outerTongues
const outerTongues = (o: Options) => (gangs(o) ? [o.left, o.right].filter((side) => side === "tongue").length : 0);

// Frozen from src/geometry.ts: gangReach
const gangReach = (o: Options) => K.gangGap + o.wall + K.spliceDepth;

// Frozen from src/layout.ts: tierRole
const tierRole = (o: Options, t: number): LaneRole =>
  !o.cascade ? "top" : t === 0 ? "bottom" : t === o.tiers - 1 ? "top" : "mid";

// Frozen from src/layout.ts: rearTier
const rearTier = (o: Options) =>
  o.rearLoad && !stacksOnTop(o) && (o.tiers === 1 || !o.cascade || o.tiers % 2 === 1) ? o.tiers - 1 : -1;

// Frozen from src/layout.ts: stacksOnTop
const stacksOnTop = (o: Options) => o.cascade && o.stackable;

// Frozen from src/layout.ts: laneXe
const laneXe = (o: Options, d: Derived) => d.L / 2 - o.wall - K.post;

// Frozen from src/layout.ts: gangs
const gangs = (o: Options) => o.base !== "gridfinity" && (o.lanesWide > 1 || o.left !== "none" || o.right !== "none");

// Frozen from src/layout.ts: deckSides
function deckSides(o: Options, lane: number): [Side, Side] {
  if (!gangs(o)) return ["none", "none"];
  return [lane === o.lanesWide - 1 ? o.left : "tongue", lane === 0 ? o.right : "socket"];
}

// Frozen from src/queue.ts: CAN_CLEARANCE
const CAN_CLEARANCE = 0.5;

// Frozen from src/queue.ts: chuteInset
function chuteInset(options: Options): number {
  return options.cascade ? options.canD + 6 + options.wall : 0;
}

// Frozen from src/queue.ts: queueFrontAllowance
function queueFrontAllowance(options: Options, bottom: boolean): number {
  return !options.cascade || bottom ? K.lipInset + K.lipTabT / 2 + CAN_CLEARANCE : CAN_CLEARANCE;
}

// Frozen from src/queue.ts: queueGeometry
function queueGeometry(options: Options, length: number, bottom = false) {
  const radius = options.canD / 2;
  const tangent = Math.tan(options.slope * Math.PI / 180);
  const deckStart = -length / 2 + (bottom ? 0 : chuteInset(options));
  const pitch = options.canD + CAN_CLEARANCE;
  const first = deckStart + queueFrontAllowance(options, bottom) + radius;
  const last = length / 2 - options.wall - K.post - radius - CAN_CLEARANCE;
  const count = Math.max(0, Math.floor((last - first + 1e-8) / pitch) + 1);
  return {
    count, pitch, first, last, deckStart,
    position(index: number): [number, number, number] {
      if (!Number.isInteger(index) || index < 0 || index >= count) throw new Error(`Can index ${index} is outside queue of ${count}`);
      const x = first + index * pitch;
      return [x, 0, K.deckLo + (x - deckStart) * tangent + radius * Math.hypot(1, tangent)];
    },
  };
}

// Frozen from src/queue.ts: minimumQueueLength
function minimumQueueLength(options: Options, cans: number, bottom = false): number {
  if (!Number.isInteger(cans) || cans < 1) throw new Error("A queue needs a positive integer number of cans");
  return (bottom ? 0 : chuteInset(options)) + queueFrontAllowance(options, bottom)
    + cans * options.canD + (cans - 1) * CAN_CLEARANCE + CAN_CLEARANCE + options.wall + K.post;
}

// Frozen from src/features/joints.ts: clearanceOf
const clearanceOf = (o: Options) => K.cl + o.fit;

// Frozen from src/features/joints.ts: earNotchH
const earNotchH = (clearance: number) => K.deckLo + clearance;

// Frozen from src/features/joints.ts: SnapSpec
interface SnapSpec { width: number; tip: number; peak: number; hook: number; returnSlope: number; leadSlope: number }

// Frozen from src/features/joints.ts: pinSnap
function pinSnap(clearance: number): SnapSpec {
  const hook = clearance + K.snapCatch;
  const returnSlope = Math.tan(Math.PI / 6);
  const peak = K.coverT + clearance + hook * returnSlope;
  return { width: K.tabW, tip: peak + hook, peak, hook, returnSlope, leadSlope: 1 };
}

// Frozen from src/features/joints.ts: snapTop
const snapTop = (o: Options) => pinSnap(clearanceOf(o)).tip;

// Frozen from src/features/joints.ts: coverThicknessOf
const coverThicknessOf = (o: Options): number => {
  const clearance = clearanceOf(o);
  return snapTop(o) + clearance + K.tabT / 2 + clearance + 0.8;
};

// Frozen from src/features/joints.ts: seamKeyHalfLength
const seamKeyHalfLength = 6;

// Frozen from src/features/joints.ts: seamKeyFrameHalfWidth
const seamKeyFrameHalfWidth = (o: Options) => seamKeyHalfLength + clearanceOf(o) + K.ligMin;

// Frozen from src/features/lattice.ts: ROWS
const ROWS: Record<Pattern, readonly [number, number]> = {
  hex: [5, Math.sqrt(3)], // 2R + 2 * 1.5P, P = R + lig / sqrt(3)
  circle: [2 + 2 * Math.sqrt(3), Math.sqrt(3)], // 2R + 2 * (sqrt(3) / 2)(2R + lig)
  kumiko: [6, 2], breeze: [6, 2], // three 2R squares, two bars
  slat: [6, 4], // three 2R openings, two 2·lig rails
};

// Frozen from src/features/lattice.ts: ligFor
const ligFor = (R: number) => Math.max(K.ligMin, K.ligRatio * R);

// Frozen from src/features/lattice.ts: rowsRadius
const rowsRadius = (panelH: number, [a, b]: readonly [number, number], k: number) => (panelH - 1) / (a + b * k);

// Frozen from src/features/lattice.ts: autoR
function autoR(panelH: number, rows: readonly [number, number]): number {
  const [a, b] = rows;
  let R = rowsRadius(panelH, rows, K.ligRatio);
  if (K.ligRatio * R < K.ligMin) R = (panelH - 1 - b * K.ligMin) / a;
  return Math.min(K.hexMax, Math.max(K.hexMin, R));
}

// Frozen from src/validate.ts: Limit
interface Limit { min: number; max: number; label: string }

// Frozen from src/validate.ts: LIMITS
const LIMITS: Record<string, Limit> = {
  w: { min: 50, max: 2000, label: "shelf width" },
  d: { min: 50, max: 2000, label: "shelf depth" },
  h: { min: 50, max: 2000, label: "shelf height" },
  front: { min: 0, max: 500, label: "front gap" },
  canD: { min: 20, max: 200, label: "can diameter" },
  canL: { min: 40, max: 400, label: "can length" },
  bedX: { min: 50, max: 1000, label: "bed X" },
  bedY: { min: 50, max: 1000, label: "bed Y" },
  bedZ: { min: 50, max: 1000, label: "bed Z" },
  hexR: { min: 6, max: 20, label: "cell size" },
  slope: { min: 0, max: 10, label: "deck slope" },
  lipGap: { min: 0, max: 20, label: "lip headroom" },
  // fit is a tolerance offset, not a dimension: 0 is the default and negative is valid.
  // These are the range input's own bounds, and they have to stay that way. The geometry
  // does not survive the old -2: K.tabT + 2*(cl + fit) goes negative below -1.75, which
  // makes g.box() return an InvalidConstruction with no vertices, and nothing throws.
  fit: { min: -0.2, max: 0.3, label: "fit" },
};

// Frozen from src/validate.ts: readNumbers
function readNumbers(values: Record<string, number>): Record<string, number> {
  for (const [key, value] of Object.entries(values)) {
    // hasOwn, not a plain lookup: LIMITS is an object literal, so LIMITS["toString"] and
    // LIMITS["constructor"] are truthy inherited values whose min and max are undefined,
    // and every comparison against undefined is false. A key like that walked straight
    // through the one gate the app has.
    if (!Object.hasOwn(LIMITS, key)) continue; // not a dimension we police
    const limit = LIMITS[key]!;
    if (!Number.isFinite(value)) throw new Error(`${limit.label} needs a number`);
    if (value < limit.min || value > limit.max)
      throw new Error(`${limit.label} must be between ${limit.min} and ${limit.max} ${key === "slope" ? "degrees" : "mm"}`);
  }
  return values;
}

// Frozen from src/validate.ts: FormValues
interface FormValues { space: Space; base: Options; cascade: boolean }

// Frozen from src/validate.ts: optionsFrom
function optionsFrom(field: (name: string) => string | null): FormValues {
  const { space, base, cascade, numbers } = sharedFormFrom(field, false);
  return { space, base: { ...base, canD: numbers.canD, canL: numbers.canL }, cascade };
}

// Frozen from src/validate.ts: sharedFormFrom
function sharedFormFrom(field: (name: string) => string | null, mixed: boolean) {
  const raw: Record<string, number> = {};
  for (const k of Object.keys(LIMITS)) {
    if (mixed && (k === "canD" || k === "canL")) continue;
    raw[k] = parseFloat(String(field(k)));
  }
  if (mixed) {
    const { slope, lipGap, ...sharedNumbers } = raw;
    readNumbers(sharedNumbers);
  } else readNumbers(raw);
  const num = (k: string) => raw[k];
  const on = (k: string) => field(k) === "on";
  const design = field("design") as Design;
  if (!DESIGNS.includes(design)) throw new Error("design: pick Standard or Minimal");
  const pattern = field("pattern") as Pattern;
  if (!PATTERNS.includes(pattern)) throw new Error("pattern: pick Hex, Circles, Kumiko, Slats or Breeze block");
  const standsOn = field("base") as Base;
  if (!BASES.includes(standsOn)) throw new Error("base: pick Flat, Feet or Gridfinity");
  const across = field("across") as Across, along = field("along") as Along;
  if (!ACROSS.includes(across) || !ALONG.includes(along)) throw new Error("grid position: pick left, centre or right, and front, centre or back");
  // the side selects are disabled on a grid, where the baseplate joins the lanes, and a
  // disabled field is absent from the form
  const side = (k: "left" | "right"): Side => {
    const value = field(k) ?? "none";
    if (!SIDES.includes(value as Side)) throw new Error(`${k} side: pick Tongue, Socket or Nothing`);
    return value as Side;
  };
  const { canD, canL, ...sharedDefaults } = DEFAULTS;
  const base: Omit<Options, "canD" | "canL"> = {
    ...sharedDefaults,
    bed: [num("bedX"), num("bedY"), num("bedZ")],
    cover: on("cover"), rearLoad: on("rearLoad"), stackable: on("stackable"), left: side("left"), right: side("right"), solid: on("solid"), design, pattern, base: standsOn, magnets: on("magnets"), across, along, fit: num("fit"),
    hexR: num("hexR"), hexAuto: on("hexAuto"), slope: num("slope"), lipGap: num("lipGap"),
  };
  return { space: { w: num("w"), d: num("d"), h: num("h"), front: num("front") }, base, cascade: on("cascade"), numbers: raw };
}

export { fitSpace as legacyRank, optionsFrom as legacyOptionsFrom, DEFAULTS as LEGACY_DEFAULTS };

// The baseline owns its input types and validation as well as its ranking.
Object.freeze(DEFAULTS.bed);
Object.freeze(DEFAULTS.shelfCells);
Object.freeze(DEFAULTS);
export interface LegacyReplayInput {
  fields: Record<string, string | null>;
  bed: Options["bed"];
  bedKeepOut: Options["bedKeepOut"];
}
export type LegacyRecovery =
  | { kind: "recovered"; arrangement: { style: "flat" | "cascade"; tiers: number; lanesWide: number; length: number }; effectiveIndex: number; usedBaselineFallback: boolean }
  | { kind: "invalid"; reason: string }
  | { kind: "unrecoverable"; reason: string };

export function recoverUniform(input: LegacyReplayInput): LegacyRecovery {
  const fields: Record<string, string | null> = { ...input.fields, bedX: String(input.bed[0]), bedY: String(input.bed[1]), bedZ: String(input.bed[2]) };
  let parsed: ReturnType<typeof optionsFrom>;
  try { parsed = optionsFrom(name => fields[name] ?? null); }
  catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn("Rejected legacy uniform link inputs:", reason);
    return { kind: "invalid", reason: `This link or its resolved printer context has invalid inputs: ${reason}. Correct the fields, then choose an alternative or use automatic recommendations.` };
  }
  const { space, base, cascade } = parsed;
  base.bed = input.bed;
  base.bedKeepOut = input.bedKeepOut;
  const candidates = fitSpace(space, base, { cascade });
  if (!candidates.length) return { kind: "unrecoverable", reason: "The deployed app's ranking has no arrangement for this link and printer context. Choose a current alternative explicitly." };
  const requestedIndex = Number(input.fields.layout ?? 0);
  const effectiveIndex = candidates[requestedIndex] ? requestedIndex : 0;
  const layout = candidates[effectiveIndex];
  return { kind: "recovered", arrangement: { style: layout.style, tiers: layout.options.tiers, lanesWide: layout.options.lanesWide, length: layout.derived.L }, effectiveIndex, usedBaselineFallback: effectiveIndex !== requestedIndex };
}
