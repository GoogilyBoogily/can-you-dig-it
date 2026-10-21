# Independent generation and assembly audit

Reviewed 2026-10-20. Scope: read-only audit of the arithmetic, geometry builders, feature library, manufacturing manifests and assembly poses. Reviewer: native Codex subagent; this is not a Claude review. Product code, tests and reference snapshots were not changed. Other new review reports were not read.

## Outcome

The existing separation is useful and should remain: a common queue owns capacity/placement, typed manifests own quantities and poses, and builders resolve only demanded physical sources. The strongest simplification is to make the fit decision more faithful to those real sources. Three different approximations currently disagree at boundaries: candidate length rounding, one aggregate rectangle for unlike printed parts, and raw-bed checks for end walls.

Five confirmed findings follow. Findings G1–G4 are deterministic correctness/rejection probes. G5 is a measured performance issue; the browser impact is an inference from the synchronous call path, not a claimed browser measurement. The known rear-load and restricted shared/row envelopes are separated below.

## G1 — P2: whole-can rounding can offer a layout deeper than the shelf

**Location:** `src/solver.ts:190–203`, especially line 201; `layoutFor` at lines 208–219 does not subsequently verify depth.

**Trigger:** Uniform mode, separate tiers, can Ø66.1 × 122.5 mm, shelf 150 × 286.5 × 210 mm, front gap 0, flat base, cover on, outer sides none; other defaults.

**Expected:** Every offered footprint fits 286.5 mm. The inverse queue calculation gives 286.4 mm for four cans, which fits.

**Actual:** The first layout holds eight cans on two tiers and reports `derived.L = footprint[1] = 287`, without warnings. It exceeds the supplied shelf depth by 0.5 mm.

**Root cause:** The loop tests the unrounded inverse length against `maxLen`, then inserts `Math.ceil(...)`. The rounded result is never bounded again. Integer examples hide the problem.

**Evidence:** `.slice/ux-generation-audit-20261020/native-generation/fractional-depth-probe.ts` and its `.jsonl` output. It calls the production `fitSpace`, `laneLengthFor`, `solve` and `check`. An exact 286.4 mm lane has no failing checks.

**Minimal remedy:** Preserve feasible decimal queue thresholds and the exact available depth as candidates, or bound rounded candidates and retain an exact candidate when rounding would discard capacity. Enforce actual depth fit at the final layout boundary. Simply dropping 287 without preserving 286.4 would turn this into an avoidable capacity loss.

**Missing verification case:** Decimal can diameter plus a shelf depth between a threshold and its ceiling, including a nonzero front gap.

## G2 — P2: a layout can pass planning while its end wall fits no excluded bed

**Location:** `src/geometry.ts:257–267`, especially line 263. Compare the exclusion-aware section capacity at lines 135–160.

**Trigger:** Flat lane, can Ø200 × 230 mm, length 440 mm, slope 0°, lip gap 11 mm, one tier/one lane, cover off, sides none, 256³ mm printer, 3 mm margin, keep-out `[0,0,18,28]`. Shelf 260 × 440 × 250 mm accepts two offered layouts (421 and 440 mm).

**Expected:** Reject the unprintable end wall during arithmetic resolution and explain the printer restriction before offering a build.

**Actual:** `solve` chooses a center split and `check` returns `[]`. The real end wall is 235 × 245.5 mm, and production `packPlan` throws: `lane-end-wall is 235 × 246 mm and fits no plate on a 256 × 256 mm bed`. Every other individual source in the probe packs. The 18 mm exclusion plus its clearance leaves at most 232 mm beside the corner; neither orientation can accommodate the end wall.

**Root cause:** The section planner considers keep-outs for split longitudinal pieces. The end wall is deliberately unsplit and checked only against usable bed dimensions, so the final manufacturing boundary discovers an error the live layout advertised as valid.

**Evidence:** `.slice/ux-generation-audit-20261020/native-generation/keepout-probe.ts` and `.jsonl`. Actual meshes are generated with `buildAll`/`partList`, converted with `meshDataOf`, and passed to `packPlan` with the same exclusion. The caught exceptions are written explicitly to the evidence output.

**Minimal remedy:** Apply the existing rectangular placement/exclusion rules to every emitted unsplit end-wall envelope during `check`, retaining the rear-load omission rule. Audit other unsplit sources at the same boundary rather than loosening packing.

**Missing verification case:** A center-split lane whose individual sections fit around a profile corner, while its unsplit end wall fits only the raw rectangle.

## G3 — P2: combining unlike part envelopes rejects feasible rectangular-bed layouts and adds unnecessary joints

**Location:** `src/geometry.ts:99–102`, `176–206` and `253–255`.

**Trigger:** Printer 150 × 250 × 256 mm, margin 3 mm, can Ø100 × 122.5 mm, lane depth 280 mm, slope 10°, cover on, sides none. Compare a two-tier cascade and one flat tier.

**Expected:** The ordinary center-split parts can print using separate allowed orientations. The rear deck is 148 × 138 mm and fits with its width across the 144 mm usable short axis. The bottom walls are 140 × 159.833 mm and fit with their length across that short axis. End walls and other sources fit too.

**Actual:** The cascade gets `sectionError` and fails, even though its unchanged ordinary center-split geometry packs. The flat equivalent generates three sections and 26 physical copies instead of the feasible two sections and 16 copies.

**Root cause:** `plateY` takes the maximum of wall height and deck width. `sectionSpan` then adds the deck tongue to the longitudinal span and the planner demands that the resulting 148 × 159.833 aggregate rectangle fit one orientation. No emitted part has that rectangle. The final `check` repeats the same aggregate rejection.

**Evidence:** `.slice/ux-generation-audit-20261020/native-generation/rectangular-probe.ts` and `.jsonl`. For the counterexample only, the probe takes the normal center-split solution from the same options on a 256 mm bed and replaces its usable-bed values with the actual printer values. This is a diagnostic in-memory construction, not a product edit or supported seam override. It then uses the production builders, manifest, mesh conversion, packer and assembly placements:

- Cascade: all 27 physical copies pack on the actual 150 × 250 mm bed. All unique part solids return `NoError` and one component. All assembled part intersections are below the 0.00001 mm³ reporting threshold; the collision list is empty.
- Flat: all 16 physical copies pack and have the same status/connectivity and collision results. The current planner chooses 26 copies.
- Both counterexamples preserve the original can dimensions, length, slope, deck supports, two outer pin positions and center seam. No geometry/settings are distorted to obtain packing.

These probes establish a manufacturing-envelope counterexample, not physical assembly qualification or slicer validity.

**Minimal remedy:** Evaluate deck, wall and cover section envelopes independently for each proposed common cut, allowing each actual part its own permitted print orientation. Keep shared cuts and all existing support/chute checks. Do not expand the requested seam API merely to expose this workaround.

**Missing verification case:** A rectangular printer where different source types fit different orientations and the deck tongue alone crosses the short-axis limit. Existing rectangular tests assert that a padded wall causes extra sections, but do not independently prove those extra sections are necessary.

## G4 — P2: the automatic solver discards valid lanes shorter than 120 mm

**Location:** `src/solver.ts:203`; compare `src/geometry.ts:239–241` (`minimumLaneLength`).

**Trigger:** Flat separate-tier lane, can Ø66 × 122.5 mm, shelf 150 × 115 × 105 mm, front gap 0, sides none, cover on.

**Expected:** Offer the valid one-can lane. `minimumLaneLength` is 112.6 mm, and a 113 mm lane has one can, 96 mm walls and a finished height of about 102.633 mm.

**Actual:** `fitSpace` returns `[]` because every available candidate is less than 120 mm. `laneNeeds` nevertheless says 149 mm width and 102.633 mm height are enough, reinforcing the misleading empty state.

**Evidence:** `.slice/ux-generation-audit-20261020/native-generation/probes.ts`, `short-depth` record in `.jsonl`. The actual 113 mm source meshes all return `NoError`, one component, and all six physical copies pack with the normal printer. `check` returns no warnings or failures.

**Root cause:** A historical blanket candidate cutoff remains after a configuration-derived one-can/joint minimum was introduced elsewhere.

**Minimal remedy:** Use the existing `minimumLaneLength` rather than 120 mm and include that physically meaningful minimum as a candidate. Continue using `check` for actual combinations. This avoids a second hidden minimum.

**Missing verification case:** Shelf depth between the configured minimum and 120 mm; exact threshold and just below it.

## G5 — P2: tiny lane-width differences defeat exhausted-search reuse and block synchronous editing

**Location:** `src/shared-walls.ts:295–355`, especially the full options/derived identity at lines 335–337; `src/main.ts:473–477`, `671–705` invokes resolution synchronously.

**Trigger:** Eight mixed flat stacks, sharing on, diameter 150 mm, depth 350 mm, two tiers, slope 0°, fit +0.3, cover on, normal 256 mm bed. Can heights 122.5, 123, 123.5, 124, 124.5, 125, 125.5 and 126 mm. Shelf 2000 × 350 × 1000 mm.

**Expected:** Exhausted supported-search cases should not stall ordinary editing, especially when an inconsequential small width variation leaves the joint problem unchanged.

**Actual native timings:** Three repeated runs were 1076, 1086 and 1119 ms for eight varying widths. Eight identical widths took 50, 48 and 50 ms. Two-stack controls took 45–81 ms. All cases retained their walls and original center cuts. A separate cold process observed 1811 ms for the varying case. These are local native Bun timings and should not be reported as browser measurements.

**Root cause:** Memoization avoids repeating the same contiguous group, and identical-group pruning is effective. The latter compares whole options/derived objects, however, so a small width difference prevents equivalent exhausted joint/cut problems from reusing that proof. The partition recursion explores them again. The full-site search itself is bounded but substantial.

**UX consequence:** The production `editDesign → refit → resolveMixedBuild` call path is synchronous. Therefore the same search is capable of blocking main-thread input and painting; the 250 ms worker build debounce is later and does not protect this calculation. Actual browser latency still needs recording before setting a quantitative browser budget.

**Evidence:** `.slice/ux-generation-audit-20261020/native-generation/timing-probe.ts`, `timing-repeat.ts` and their `.jsonl` outputs. The existing performance test in `test/shared-joint-audit-fixes.test.ts:167–179` uses eight exactly identical stacks, so it exercises the fast pruning case.

**Minimal remedy:** First reuse exhausted results on a carefully verified identity of the actual joint/cut/print constraints rather than incidental options, preserving the maximum-sharing result. If representative browser measurements still exceed the UX budget, move this arithmetic resolution into the existing worker/latest-intent lifecycle. That second step changes workflow contracts and merits a reviewed plan; do not add a second queue casually or silently truncate search.

## Intentional restrictions and design choices, not new defects

- Rear-loaded uniform cascades retain the even maximum tier count and warn, while mixed automatic stacks reduce to an odd count. This is documented in `docs/open-questions.md` and pinned by `test/rear.test.ts`. A 450 mm shelf currently offers four-tier cascades that do not open at the back, even though a three-tier rear-opening arrangement is conceivable. Resolve the product choice explicitly: requested rear loading should either drive the selected alternative or be visibly unavailable. This audit does not relabel the documented rule as an undiscovered code error.
- Shared walls require whole-boundary compatibility. The fallback searches a bounded flat/two-section family; failure is not proof that all physical layouts are impossible. Current diagnostics explicitly preserve that distinction. Failed cascade/multi-cut search expansion is a future capability, not a regression.
- Independent multi-row layouts retain both walls and need common-depth whole/center-split supports, bounded support spans, retained shoe hosts and 14.1 mm transfer height. The resolver rejects unsupported requests rather than inventing viewer offsets. Removing these checks would weaken the product.
- Explicit singleton row span reserves space rather than making a new support surface. The tests intentionally ensure a nominally wide lower span cannot support a wider upper row.
- The coarse layout-card mass estimate intentionally differs from the built-mesh/profile estimate. It is a disclosed model limitation and can be simplified in the UX without pretending it is a manufacturing estimate.
- Existing ZFiller, physical fit/load, inherited loading-window corner and historical hardening concerns remain in their current records; none is presented here as a new finding.

## What should stay simple

1. Keep queue geometry and its inverse together. Avoid separate capacity, minimum-length and preview formulas.
2. Keep manifests as the manufacturing and assembly inventory. Existing repeated-role and row-owner reuse is materially simpler than building every instance independently.
3. Preserve demand-driven builders, the synchronous shape arena and fail-loud source resolution. No evidence here justifies a new geometry engine or generic scene/constraint framework.
4. Prefer one accurate arithmetic envelope decision reused at the known manufacturing boundaries. The real problem is divergent simplifications, not too few configuration knobs.
5. Expose recovery in product terms: different printer, less lip headroom, a feasible layout or retained-wall reason. Do not expose internal site distributions/cut searches as new user controls.

## Coverage and verification limits

All assigned product source files were read, including these full ranges:

- `src/model.ts:1–245`, `queue.ts:1–40`, `layout.ts:1–92`, `assembly.ts:1–368`, `solver.ts:1–249`.
- `src/geometry.ts:1–928`, `kernel.ts:1–128`, `shared-walls.ts:1–373`, `shared-joint-planner.ts:1–128`.
- `src/shared-wall-geometry.ts:1–202`, `mixed-geometry.ts:1–67`, `rows.ts:1–229`, `row-transitions.ts:1–277`, `row-transition-geometry.ts:1–77`, `rows-geometry.ts:1–51`.
- `src/features/joints.ts:1–286`, `lattice.ts:1–150`, `pocket.ts:1–41`, `gridfinity.ts:1–77`, `pose.ts:1–42`, `mixed-connection.ts:1–110`, `shared-wall.ts:1–67`.

Guidance/current context consulted: `CLAUDE.md`, geometry and layout/assembly skill files and their kernel/contracts references, architecture map, `docs/open-questions.md`, package scripts and selected validation limits. `src/main.ts:443–479,660–713` and viewer preview allocation sites were read only to establish timing/preview consumers, not as a substitute for the separate interface audit.

Tests read in detail: `test/solver.test.ts`, `generation-boundaries.test.ts`, `minimum-lane-length.test.ts`, `rear.test.ts`, `section-printer-constraints.test.ts`, `rows-layout.test.ts`, `assembly-contracts.test.ts`, `shared-joint-audit-fixes.test.ts`, and the shared `geo.ts` helper. Test-case inventories were also inspected for assembly parity, all source quantities, feature pairs, rectangular print constraints, shared/mixed geometry, row-source deduplication and independent row support contracts. The implementation has substantial existing coverage for source/placement parity, mirrored cascade roles, real mating probes, connectedness and manufacturing boundaries; this review found no new manifest quantity mismatch.

Only the small isolated probes cited above were executed. No full suite, build, snapshot regeneration, slicing or installation was run by this reviewer; the parent agent owns complete verification. Passing broad suites would not invalidate these targeted counterexamples, and the probes do not establish universal geometry correctness or physical performance.
