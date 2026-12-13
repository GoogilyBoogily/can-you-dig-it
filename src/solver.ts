// Turns "the space I have" into ranked layouts. Pure arithmetic - runs live
// in the UI before any geometry is built.
import { K, solve, check, laneOf, laneLengthFor, minimumLaneLength, baseHeight, gangReach, type Options, type Derived } from "./geometry";
import { coverThicknessOf, snapTop } from "./features/joints";
import { DEFAULTS, type UniformArrangement, type MixedBuildRequest, type ResolvedMixedStack, type MixedBoundaryConnection, type MixedBoundaryPlan } from "./model";
import { mixedConnections, rearTier, tierRole } from "./layout";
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
    const maximumStackTiers = maximumTiers(options, derived, space);
    let tiers = stack.tiers === "auto" ? maximumStackTiers : stack.tiers;
    if (options.rearLoad && options.cascade) {
      if (options.stackable) throw new Error(`${label}: rear loading cannot be combined with a stackable cascade top`);
      if (stack.tiers === "auto" && tiers % 2 === 0) tiers--;
      if (stack.tiers === "auto" && maximumStackTiers >= 2 && tiers < 3)
        throw new Error(`${label}: rear loading requires at least three odd cascade tiers; increase shelf height, turn rear loading off, or choose separate tiers`);
    }
    if (options.cascade && stack.tiers === 1)
      throw new Error(`${label}: auto-feed between tiers requires at least two cascade tiers; choose separate tiers for a single-tier stack`);
    if (tiers < (options.cascade ? 2 : 1))
      throw new Error(`${label}: the shelf has no room for ${options.cascade ? "two cascade tiers" : "one tier"} with these settings`);
    if (tiers > maximumStackTiers)
      throw new Error(`${label}: the requested ${tiers} tiers exceed the shelf height; at most ${maximumStackTiers} fit`);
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

/** Independent minimum dimensions for one flat tier on its base. Alternatives give
 *  attainable width/height pairs when the minima come from different lengths. Both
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
export function laneNeeds(base: Options, space: Space): { w: number; h: number; alternatives?: { w: number; h: number }[] } {
  const seed: Options = { ...base, cascade: false, length: 200, lanesWide: 1, tiers: 1,
    shelfCells: [Math.floor((space.d - space.front) / K.gridPitch), Math.floor(space.w / K.gridPitch)] };
  const lengths = candidateLengths(space.d - space.front, seed);
  // An exact fallback can require less height than its rounded preference. At
  // that lower shelf height the preference fails, so the fallback is eligible.
  const candidates = lengths.flatMap(({ preferred, exact }) => [preferred, ...(exact === undefined ? [] : [exact])])
    .filter(length => length <= space.d - space.front).flatMap(length => {
      const options = { ...seed, length, lanesWide: 1, tiers: 1 };
      const derived = solve(options);
      const depth = options.base === "gridfinity" ? derived.foot[2] - derived.foot[0] : derived.L;
      return depth <= space.d - space.front && !check(options, derived).some(message => message.startsWith("FAIL"))
        ? [{ w: rowWidth(1, options, derived) + rowClearance(1), h: derived.H }] : [];
    });
  const fallback = solve(seed);
  const w = base.base === "gridfinity" ? Math.max(fallback.OW, K.gridPitch)
    : candidates.length ? Math.min(...candidates.map(candidate => candidate.w)) : rowWidth(1, seed, fallback) + rowClearance(1);
  const minimumHeight = candidates.length ? Math.min(...candidates.map(candidate => candidate.h)) : fallback.H;
  const allowance = baseHeight(base) + topAllowance(base);
  const h = minimumHeight + allowance;
  if (base.base === "gridfinity" || !candidates.length) return { w, h };
  const narrowestHeight = Math.min(...candidates.filter(candidate => candidate.w === w).map(candidate => candidate.h));
  if (narrowestHeight === minimumHeight) return { w, h };
  const lowestWidth = Math.min(...candidates.filter(candidate => candidate.h === minimumHeight).map(candidate => candidate.w));
  return { w, h, alternatives: [{ w, h: narrowestHeight + allowance }, { w: lowestWidth, h }] };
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
    const seen = new Set<string>();
    for (const { preferred, exact } of candidateLengths(usableD, seed)) {
      const preferredLayouts = preferred <= usableD
        ? layoutFor({ ...seed, length: preferred, lanesWide: 1, tiers: 1 }, space, style) : [];
      const families = new Map(preferredLayouts.map(layout => [layout.options.lanesWide, layout]));
      if (exact !== undefined) {
        for (const layout of layoutFor({ ...seed, length: exact, lanesWide: 1, tiers: 1 }, space, style)) {
          const rounded = families.get(layout.options.lanesWide);
          // Keep whole millimetres on capacity ties; rounding must not cost a tier.
          if (!rounded || layout.cans > rounded.cans) families.set(layout.options.lanesWide, layout);
        }
      }
      for (const layout of families.values()) {
        const identity = JSON.stringify([style, layout.options.tiers, layout.options.lanesWide, layout.derived.L]);
        if (seen.has(identity)) continue;
        seen.add(identity);
        out.push(layout);
      }
    }
  }
  return rank(out, styles);
}

/** Validate a requested construction independently of recommendation ranking. */
export function resolveUniformArrangement(space: Space, base: Options, arrangement: UniformArrangement, preferences: { cascade: boolean }): Layout {
  readNumbers({ w: space.w, d: space.d, h: space.h, front: space.front, canD: base.canD, canL: base.canL,
    bedX: base.bed[0], bedY: base.bed[1], bedZ: base.bed[2], slope: base.slope, lipGap: base.lipGap, fit: base.fit, hexR: base.hexR });
  if (arrangement.style !== "flat" && arrangement.style !== "cascade") throw new Error("Choose flat or cascade for the requested arrangement");
  if (!Number.isSafeInteger(arrangement.tiers) || arrangement.tiers < 1 || !Number.isSafeInteger(arrangement.lanesWide) || arrangement.lanesWide < 1)
    throw new Error("Requested tiers and lane count must be positive whole numbers");
  if (!Number.isFinite(arrangement.length) || arrangement.length <= 0) throw new Error("Requested length must be a positive finite number");
  if (arrangement.length > space.d - space.front) throw new Error("The requested lane length exceeds usable shelf depth; adjust the shelf or choose another arrangement");
  if (arrangement.style === "cascade" && !preferences.cascade) throw new Error("This arrangement needs auto-feed enabled, or choose separate tiers explicitly");
  if (arrangement.style === "cascade" && arrangement.tiers < 2) throw new Error("Auto-feed needs at least two cascade tiers");
  // solve/check contain count-dependent manufacturing work. Bound hostile URL
  // counts before handing them to those owners, then enforce exact dimensions.
  if (arrangement.tiers > space.h / base.canD + 1 || arrangement.lanesWide > space.w / base.canL + 1)
    throw new Error("The requested tier or lane count exceeds the shelf dimensions");
  const options: Options = { ...base, cascade: arrangement.style === "cascade", tiers: arrangement.tiers,
    lanesWide: arrangement.lanesWide, length: arrangement.length,
    shelfCells: [Math.floor((space.d - space.front) / K.gridPitch), Math.floor(space.w / K.gridPitch)] };
  if (options.rearLoad && rearTier(options) < 0)
    throw new Error(options.stackable
      ? "Rear loading cannot be combined with a stackable cascade top; set Join on top to Nothing or choose separate tiers"
      : "Rear loading requires an odd cascade tier count; choose an odd arrangement or separate tiers");
  if (options.length < minimumLaneLength(options)) throw new Error("The requested lane is shorter than the minimum usable lane length");
  const derived = solve(options);
  if (options.base === "gridfinity" ? options.lanesWide > lanesAcross(space, options)
    : !rowFits(space, options.lanesWide, options, derived))
    throw new Error("The requested lanes exceed the shelf width including side clearance");
  if (options.tiers > maximumTiers(options, derived, space)) throw new Error("The requested tiers exceed the shelf height");
  const depth = options.base === "gridfinity" ? derived.foot[2] - derived.foot[0] : derived.L;
  if (depth > space.d - space.front) throw new Error("The requested base exceeds usable shelf depth");
  const warnings = check(options, derived);
  const failures = warnings.filter(warning => warning.startsWith("FAIL"));
  if (failures.length) throw new Error(failures.join("; "));
  return uniformLayout(options, derived, space, arrangement.style, warnings);
}

/** Actual ordinary row extent: walls and the gaps between them, then only outer
 *  tongues present in an emitted role's schedule. At supported wall thicknesses
 *  (at least 4 mm), pins, feet, covers and seam keys stay inside the outer walls. */
function rowWidth(lanes: number, o: Options, d: Derived): number {
  const roles = new Set([tierRole(o, 0), tierRole(o, o.tiers - 1)]);
  if (o.cascade && o.tiers > 2) roles.add("mid");
  const hasTongues = (o.left === "tongue" || o.right === "tongue")
    && [...roles].some(role => laneOf(o, d, role).tongues.length > 0);
  const tongues = hasTongues ? Number(o.left === "tongue") + Number(o.right === "tongue") : 0;
  return d.OW + (lanes - 1) * d.gangPitch + tongues * gangReach(o);
}

/** Uniform rows reserve 4 mm per side alone, or 2 mm per side when joined. */
export const rowClearance = (lanes: number): number => lanes === 1 ? 2 * SIDE_GAP : SIDE_GAP;

function rowFits(space: Space, lanes: number, options: Options, derived: Derived): boolean {
  const width = rowWidth(lanes, options, derived) + rowClearance(lanes);
  // Decimal dimensions can accumulate a few binary rounding bits across a row.
  // Admit that arithmetic noise at an exact boundary, never a physical allowance.
  return width <= space.w || width - space.w <= 4 * Number.EPSILON * Math.max(1, width, space.w);
}

/** Maximum width-eligible lane count at this candidate's actual length and tier count.
 *  All joined counts share one manufacturing schedule; a lone lane can differ.
 *  Gridfinity retains its whole-cell policy without ordinary shelf clearance. */
function lanesAcross(space: Space, seed: Options): number {
  if (seed.base !== "gridfinity") {
    const joined = { ...seed, lanesWide: 2 }, joinedDerived = solve(joined);
    // Start one above the wall-only bound so rounding cannot drop an exact fit.
    let lanes = Math.floor((space.w - SIDE_GAP - joinedDerived.OW) / joinedDerived.gangPitch) + 2;
    while (lanes >= 2 && !rowFits(space, lanes, joined, joinedDerived)) lanes--;
    if (lanes >= 2) return lanes;
    const lone = { ...seed, lanesWide: 1 }, loneDerived = solve(lone);
    return rowFits(space, 1, lone, loneDerived) ? 1 : 0;
  }
  const seedD = solve(seed);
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

/** Every width-eligible lane family at this length, using the highest compatible
 *  tier count. Wider families can fail manufacturing while smaller ones still fit. */
function layoutFor(o: Options, space: Space, style: Style): Layout[] {
  const d = solve(o);
  const depth = o.base === "gridfinity" ? d.foot[2] - d.foot[0] : d.L;
  if (depth > space.d - space.front) return [];
  const cascade = o.cascade;
  let tiers = maximumTiers(o, d, space);
  if (cascade && o.rearLoad) {
    if (o.stackable) return [];
    if (tiers % 2 === 0) tiers--;
  }
  if (tiers < 1 || cascade && tiers < 2) return [];
  o.tiers = tiers;
  const layouts: Layout[] = [];
  let joinedDerived: Derived | undefined;
  let joinedWarnings: string[] | undefined;
  for (let lanes = lanesAcross(space, o); lanes >= 1; lanes--) {
    const options = { ...o, lanesWide: lanes };
    // Every joined count has the same source envelopes and checks: only the
    // number of copies and assembled width differ. A lone lane is independent.
    const derived = lanes > 1 && joinedDerived ? joinedDerived : solve(options);
    if (options.base !== "gridfinity" && !rowFits(space, lanes, options, derived)) continue;
    const warnings = lanes > 1 && joinedWarnings ? joinedWarnings : check(options, derived);
    if (lanes > 1) { joinedDerived = derived; joinedWarnings = warnings; }
    if (warnings.some(message => message.startsWith("FAIL"))) continue;
    layouts.push(uniformLayout(options, derived, space, style, warnings));
  }
  return layouts;
}

function maximumTiers(options: Options, derived: Derived, space: Space): number {
  // Subtracting base/cover allowances can lose a few binary bits at an exact boundary.
  const availableHeight = space.h - baseHeight(options) - topAllowance(options)
    + 4 * Number.EPSILON * Math.max(1, space.h);
  return options.cascade ? (availableHeight >= derived.Hb ? 1 + Math.floor((availableHeight - derived.Hb) / derived.H) : 0)
    : Math.floor(availableHeight / derived.H);
}

function uniformLayout(o: Options, d: Derived, space: Space, style: Style, warnings: string[]): Layout {
  const cascade = o.cascade, tiers = o.tiers;
  const riser = baseHeight(o);
  const depth = o.base === "gridfinity" ? d.foot[2] - d.foot[0] : d.L;
  const grid = o.base === "gridfinity";
  const lanesMax = o.lanesWide;
  const perLane = cascade ? d.nBottom + (tiers - 1) * d.n : d.n * tiers;
  const height = riser + (cascade ? d.Hb + (tiers - 1) * d.H : tiers * d.H) + topAllowance(o);
  const lanes = lanesMax * tiers;
  // Per 480 mm lane, remeasured from manifest quantities on 2026-11-17 after
  // full-thickness walls, centre supports and concealed lip receivers. The mean
  // of the default top/bottom lanes including four seam keys is 391.28 g standard
  // and 374.24 g minimal. Covers including two keys remain 131.93 / 112.46 g;
  // the separate lip is 8.40 g. These are profile-independent reference estimates;
  // built-part estimates use the actual meshes and resolved print profile.
  const laneGrams = o.design === "minimal" ? 374 : 391;
  const coverGrams = o.cover ? (o.design === "minimal" ? 112 : 132) : 0;
  return {
    options: o, derived: d, cans: perLane * lanesMax,
    footprint: [grid ? (lanesMax - 1) * d.gangPitch + d.foot[3] - d.foot[1] : rowWidth(lanesMax, o, d), depth, height],
    gramsEst: (lanes * laneGrams + lanesMax * coverGrams) * (d.L / 480) + lanesMax * 8,
    warnings, style,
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
