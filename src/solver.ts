// Turns "the space I have" into ranked layouts. Pure arithmetic - runs live
// in the UI before any geometry is built.
import { K, solve, check, laneLengthFor, minimumLaneLength, baseHeight, gangReach, outerTongues, type Options, type Derived } from "./geometry";
import { coverThicknessOf, snapTop } from "./features/joints";
import { DEFAULTS, type MixedBuildRequest, type ResolvedMixedStack, type MixedBoundaryConnection, type MixedBoundaryPlan } from "./model";
import { mixedConnections, rearTier } from "./layout";
import { MIXED_CONNECTION } from "./features/mixed-connection";
import { mixedStacksFrom, readNumbers } from "./validate";
import { planSharedAssembly, SHARED_JOINT_SEARCH_FAILURE } from "./shared-walls";
import { SHARED_WALL_PIN_CREST } from "./features/shared-wall";

export interface Space { w: number; d: number; h: number; front: number } // front: mm kept free for a hand

export interface Layout {
  options: Options;  // lanesWide, tiers and the rest live here - never copied out
  derived: Derived;  // L, and every other dimension solve() produced
  cans: number;
  footprint: [number, number, number]; // w, d, h of the assembly incl. the base
  gramsEst: number; // rough, from the lane count (refined after geometry)
  warnings: string[];
  style: Style;
}
export interface MixedLayout {
  mode: "mixed";
  request: MixedBuildRequest;
  stacks: ResolvedMixedStack[];
  connections: MixedBoundaryConnection[];
  boundaries?: MixedBoundaryPlan[];
  cans: number;
  footprint: [number, number, number];
  warnings: string[];
}
type Style = "cascade" | "flat";

const SIDE_GAP = 4;    // per side, so a lane does not scrape the shelf's sides

/** The finished top is the cover, or the exposed pins reserved for future tiers. */
const topAllowance = (options: Options): number => options.cover
  ? Math.max(coverThicknessOf(options), snapTop(options))
  : options.stackable ? snapTop(options) : 0;

/** Resolve the complete requested mix without shortening or dropping any stack. */
export function resolveMixedBuild(space: Space, request: MixedBuildRequest): MixedLayout {
  readNumbers({ w: space.w, d: space.d, h: space.h, front: space.front });
  if (request.shareCompatibleWalls !== undefined && typeof request.shareCompatibleWalls !== "boolean")
    throw new Error("Share compatible walls must be true or false");
  if (request.shared.base !== "flat") throw new Error("Mixed stacks currently require a flat base");
  if (request.shared.wall < MIXED_CONNECTION.radius + MIXED_CONNECTION.inset + K.ligMin)
    throw new Error("Mixed connections require walls at least 5.75 mm thick");
  const requests = mixedStacksFrom(request.stacks);
  const warnings: string[] = [];
  let stacks: ResolvedMixedStack[] = requests.map((stack, index) => {
    const label = `Stack ${index + 1}`;
    const options: Options = { ...DEFAULTS, ...request.shared, base: "flat", left: "none", right: "none",
      cascade: stack.cascade ?? request.shared.cascade, slope: stack.slope ?? request.shared.slope,
      lipGap: stack.lipGap ?? request.shared.lipGap, cover: stack.cover ?? request.shared.cover,
      rearLoad: stack.rearLoad ?? request.shared.rearLoad, stackable: stack.stackable ?? request.shared.stackable,
      canD: stack.canDiameter, canL: stack.canHeight, length: stack.depth, lanesWide: 1, tiers: 1 };
    try { readNumbers({ slope: options.slope, lipGap: options.lipGap }); }
    catch (error) { throw new Error(`${label}: ${error instanceof Error ? error.message : String(error)}`); }
    const derived = solve(options);
    if (derived.L > space.d - space.front)
      throw new Error(`${label}: exact depth ${stack.depth} mm exceeds the shelf depth after the front gap`);
    const availableHeight = space.h - topAllowance(options);
    const maximumTiers = options.cascade
      ? availableHeight >= derived.Hb ? 1 + Math.floor((availableHeight - derived.Hb) / derived.H) : 0
      : Math.floor(availableHeight / derived.H);
    let tiers = stack.tiers === "auto" ? maximumTiers : stack.tiers;
    if (options.rearLoad && options.cascade) {
      if (options.stackable) throw new Error(`${label}: rear loading cannot be combined with a stackable cascade top`);
      if (stack.tiers === "auto" && tiers % 2 === 0) tiers--;
      if (stack.tiers === "auto" && maximumTiers >= 2 && tiers < 3)
        throw new Error(`${label}: rear loading requires at least three odd cascade tiers; increase shelf height, turn rear loading off, or choose separate tiers`);
    }
    if (options.cascade && stack.tiers === 1)
      throw new Error(`${label}: auto-feed between tiers requires at least two cascade tiers; choose separate tiers for a single-tier stack`);
    if (tiers < (options.cascade ? 2 : 1))
      throw new Error(`${label}: the shelf has no room for ${options.cascade ? "two cascade tiers" : "one tier"} with these settings`);
    if (tiers > maximumTiers)
      throw new Error(`${label}: the requested ${tiers} tiers exceed the shelf height; at most ${maximumTiers} fit`);
    options.tiers = tiers;
    if (options.rearLoad && rearTier(options) < 0)
      throw new Error(`${label}: rear loading requires an odd cascade tier count`);
    const checks = check(options, derived);
    const failures = checks.filter((warning) => warning.startsWith("FAIL"));
    if (failures.length) throw new Error(`${label}: ${failures.join("; ")}`);
    warnings.push(...checks.map((warning) => `${label}: ${warning}`));
    const height = (options.cascade ? derived.Hb + (tiers - 1) * derived.H : tiers * derived.H) + topAllowance(options);
    const cans = options.cascade ? derived.nBottom + (tiers - 1) * derived.n : tiers * derived.n;
    return { index, options, derived, origin: [derived.L / 2, 0, 0], cans, height };
  });
  const manufacturing = request.shareCompatibleWalls ? planSharedAssembly(stacks, space.h) : undefined;
  if (manufacturing) stacks = manufacturing.stacks;
  const boundaries = manufacturing?.boundaries;
  for (const stack of stacks) if (boundaries?.some(boundary => boundary.kind === "shared"
    && (boundary.firstStackIndex === stack.index || boundary.secondStackIndex === stack.index))
    && (stack.options.cover || stack.options.stackable)) stack.height += SHARED_WALL_PIN_CREST;
  for (let index = 1; index < stacks.length; index++) {
    const previous = stacks[index - 1], current = stacks[index];
    current.origin[1] = previous.origin[1] + (previous.derived.OW + current.derived.OW) / 2
      + (boundaries?.[index - 1].kind === "shared" ? -current.options.wall : K.gangGap);
  }
  const sharedCount = boundaries?.filter(boundary => boundary.kind === "shared").length ?? 0;
  const width = stacks.reduce((total, stack) => total + stack.derived.OW, 0) + (stacks.length - 1) * K.gangGap
    - sharedCount * (request.shared.wall + K.gangGap);
  if (width + 2 * SIDE_GAP > space.w) {
    const searchFailures = boundaries?.filter(boundary => boundary.kind === "retained" && boundary.reason === SHARED_JOINT_SEARCH_FAILURE).length ?? 0;
    const couldFitWithSharing = searchFailures > 0 && width + 2 * SIDE_GAP - searchFailures * (request.shared.wall + K.gangGap) <= space.w;
    const planningExplanation = couldFitWithSharing
      ? "These stacks fit your shelf with shared walls, but the planner could not find a printable arrangement of supports, cover clips and part splits for the selected printer. With the retained walls: " : "";
    const retainedReasons = boundaries?.filter(boundary => boundary.kind === "retained")
      .map(boundary => `Stacks ${boundary.firstStackIndex + 1} and ${boundary.secondStackIndex + 1} retain both walls: ${boundary.reason}`) ?? [];
    throw new Error(`${planningExplanation}All ${stacks.length} stacks need ${(width + 2 * SIDE_GAP).toFixed(1)} mm of shelf width including side clearance${retainedReasons.length ? `. Wall sharing: ${retainedReasons.join("; ")}` : ""}`);
  }
  const connections = mixedConnections(stacks, boundaries);
  return { mode: "mixed", request: { shared: request.shared, stacks: requests, ...(request.shareCompatibleWalls !== undefined ? { shareCompatibleWalls: request.shareCompatibleWalls } : {}) }, stacks, connections, ...(boundaries ? { boundaries } : {}),
    cans: stacks.reduce((total, stack) => total + stack.cans, 0),
    footprint: [width, Math.max(...stacks.map((stack) => stack.derived.L)), Math.max(...stacks.map((stack) => stack.height))], warnings };
}

/** The least shelf one lane needs, for the empty state: one flat tier on its base. Both
 *  numbers have to be the rule fitSpace applies, or the message turns away a shelf the
 *  solver would have accepted.
 *
 *  Width: a grid lane stands on its own floor with no side gap, and its pitch bottoms out
 *  at OW + 2 * gridGap however few cells the floor ends up with, so the narrowest grid
 *  shelf is the lane's own width (or one cell, whichever is larger). Candidate checks
 *  use shelfCells derived from the actual shelf rather than the caller's defaults.
 *
 *  Height: H grows with the lane's length at any slope, and the depth is what sets the
 *  length, so this needs the space. Take the shallowest tier the depth allows - the
 *  shortest candidate fitSpace would rank. Pinning a length instead put the number out by
 *  10 mm at slope 10, in both directions: it turned away shelves that fit, and told a
 *  user a height was enough when the same message came back at it. */
export function laneNeeds(base: Options, space: Space): { w: number; h: number } {
  const seed: Options = { ...base, cascade: false, length: 200,
    shelfCells: [Math.floor((space.d - space.front) / K.gridPitch), Math.floor(space.w / K.gridPitch)] };
  // a lone lane keeps SIDE_GAP a side, and its outer tongues have to fit inside one of them
  const w = base.base === "gridfinity" ? Math.max(solve(seed).OW, K.gridPitch) : Math.max(solve(seed).gangPitch + 2 * SIDE_GAP, rowWidth(1, seed, solve(seed)) + SIDE_GAP);
  const lengths = candidateLengths(space.d - space.front, seed);
  // An exact fallback can require less height than its rounded preference. At
  // that lower shelf height the preference fails, so the fallback is eligible.
  const heights = lengths.flatMap(({ preferred, exact }) => [preferred, ...(exact === undefined ? [] : [exact])])
    .filter(length => length <= space.d - space.front).flatMap(length => {
      const options = { ...seed, length, lanesWide: 1, tiers: 1 };
      const derived = solve(options);
      const depth = options.base === "gridfinity" ? derived.foot[2] - derived.foot[0] : derived.L;
      return depth <= space.d - space.front && !check(options, derived).some(message => message.startsWith("FAIL"))
        ? [derived.H] : [];
    });
  return { w, h: baseHeight(base) + (heights.length ? Math.min(...heights) : solve(seed).H) + topAllowance(base) };
}

export function fitSpace(space: Space, base: Options, opts: { cascade: boolean }): Layout[] {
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
    for (const { preferred, exact } of candidateLengths(usableD, seed)) {
      const preferredLayout = preferred <= usableD
        ? layoutFor({ ...seed, length: preferred, lanesWide: lanesMax, tiers: 1 }, space, style) : null;
      const layout = preferredLayout ?? (exact === undefined ? null
        : layoutFor({ ...seed, length: exact, lanesWide: lanesMax, tiers: 1 }, space, style));
      if (!layout || seen.has(layout.derived.L)) continue;
      seen.add(layout.derived.L);
      out.push(layout);
    }
  }
  return rank(out, styles);
}

/** How wide a row of `lanes` shelf lanes stands: a gang pitch each, and a stub for every
 *  outer side that joins by tongue, gangReach past its wall less the gap one pitch holds. */
function rowWidth(lanes: number, o: Options, d: Derived): number {
  return lanes * d.gangPitch + outerTongues(o) * (gangReach(o) - K.gangGap);
}

/** How many lanes fit side by side: by gang pitch on a shelf, by whole floors on a grid.
 *  A lone lane keeps SIDE_GAP a side; a ganged row's stub may use half of it (owner,
 *  2026-09-30: trimming the stub costs a fifth plate name, and a lane lost to it on the
 *  default 300 mm shelf cost half the job). */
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

/** Lane lengths worth trying: as long as fits, the single-plate size, and the shortest
 *  lane for every whole-can count under that - deck that holds no can is filament and
 *  shelf spent on nothing, and what it frees at the front is where a hand goes. */
function candidateLengths(usableD: number, seed: Options): { preferred: number; exact?: number }[] {
  const minimum = minimumLaneLength(seed);
  const lengths = new Map<number, { preferred: number; exact?: number }>();
  const addWhole = (length: number) => {
    if (length >= minimum && length <= usableD) lengths.set(length, { preferred: length });
  };
  const addThreshold = (exact: number) => {
    if (exact < minimum || exact > usableD) return;
    const preferred = Math.ceil(exact);
    // Distinct physical thresholds may share a ceiling. Keep each fallback so
    // a failed rounded candidate cannot hide the higher-capacity exact length.
    lengths.set(exact, { preferred, ...(exact === preferred ? {} : { exact }) });
  };
  addWhole(Math.floor(usableD));
  for (const bedLength of seed.bed.slice(0, 2)) {
    const length = bedLength - 2 * seed.bedMargin;
    addWhole(Math.floor(Math.min(usableD, length)));
    addWhole(Math.floor(Math.min(usableD, 2 * (length - 10))));
  }
  for (const bottom of seed.cascade ? [false, true] : [false]) {
    for (let cans = 1; laneLengthFor(seed, cans, bottom) <= usableD; cans++) addThreshold(laneLengthFor(seed, cans, bottom));
  }
  addThreshold(minimum);
  return [...lengths.values()];
}

/** The layout of `o` with as many tiers as the shelf's height takes, or null when it
 *  cannot be built: no tier fits, a cascade of one, or check() fails it. */
function layoutFor(o: Options, space: Space, style: Style): Layout | null {
  const d = solve(o);
  const depth = o.base === "gridfinity" ? d.foot[2] - d.foot[0] : d.L;
  if (depth > space.d - space.front) return null;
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
    footprint: [grid ? (lanesMax - 1) * d.gangPitch + d.foot[3] - d.foot[1] : rowWidth(lanesMax, o, d), depth, height],
    gramsEst: (lanes * laneGrams + lanesMax * coverGrams) * (d.L / 480) + lanesMax * 8,
    warnings: w, style,
  };
}

/** Most cans, then the lowest stack, then the shortest lane; the two best of each style
 *  so the flat/cascade trade-off is always visible. The style the user asked for comes
 *  first - a flat stack holds more cans, and ranking on that alone put it ahead of the
 *  cascade the ticked box was asking to see. */
function rank(layouts: Layout[], styles: Style[]): Layout[] {
  const ranked = layouts.sort((a, b) => b.cans - a.cans || a.footprint[2] - b.footprint[2] || a.derived.L - b.derived.L);
  return styles.flatMap((style) => ranked.filter((l) => l.style === style).slice(0, 2));
}
