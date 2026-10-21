# Independent finding adjudication

2026-10-20. Native Codex subagent (inherited host model; not Claude Opus). Root explicitly requested this second-pass cross-review after the independent UI report. Read the two native reports, actual cited production code and probe sources/output. No product/test/report rewrites, builds, suites, slicer runs or installs were performed. The UI report's reviewer model wording was corrected separately at root's request. One small arithmetic-only production rerun was executed as described below.

| Finding | Adjudication | Scope / evidence caveat |
|---|---|---|
| G1 fractional depth | **Valid, P2** | Direct supported input reaches `fitSpace`; no mutated Derived object. Independent rerun returns 8 cans with depth287 for shelf286.5. |
| G2 end-wall keep-out | **Valid, P2** | Planning omits exclusion-aware fit for a real unsplit source. The downstream packer fails loudly; this is an advertised-fit/build-time rejection mismatch, not an unsafe downloaded file. |
| G3 combined source envelopes | **Valid but narrow, P2** | Demonstrates a conservative-envelope false rejection/extra seams. Its counterexample is a diagnostic construction, not a product-supported seam override or proof of physically qualified assembly. Use final `rectangular-probe.ts`, not the cruder forced-split object in `probes.ts`. |
| G4 sub120mm lanes | **Valid, P2** | Direct supported limits allow these dimensions. Independent arithmetic rerun confirms configured minimum112.6, valid113mm checks, automatic zero candidates. |
| E1 restored printer bed | **Valid, P1** | Bare-URL saved-profile startup is a normal supported path; form256 and profile180 demonstrably diverge. Probe normalization is consistent with serializer object IDs and plate origin formula. No slicer import result was measured. |
| E2 imported custom share | **Valid but narrow, P2** | Undisclosed loss of imported overrides/profile identity is proven. Initial synthetic config lacks Bambu's modified-preset key list, so do not claim the exact fixture proves sender-vs-recipient slicer behavior. Source defect also affects genuine modified profiles. |
| E3 CLI machine bed | **Valid source contract defect, P2 tooling** | Both commands honor the requested profile but use DEFAULTS bed for manufacturing. No CLI/slicer outcome measured; avoid claiming a particular slicer failure or coupon invalidity for every machine. |

## G1: a real arithmetic overflow, not fabricated geometry

`src/solver.ts:190-203` adds `ceil(laneLengthFor(...))` after checking the unrounded inverse against max depth. `layoutFor` at `:208-220` validates tiers and `check`, but has no final shelf-depth rejection. The direct fractional probe uses default options plus supported `canD=66.1`, no side connectors and separate tiers. This diameter is allowed by `src/validate.ts:14` and HTML's0.1mm step.

Independent read-only rerun against production imports produced:

```json
{"decimal":[{"cans":8,"depth":287},{"cans":6,"depth":220}],"short":{"minimum":112.6,"checks":[],"automaticCount":0}}
```

The short record is G4 below. The scope of G1 should stay decimal inverse thresholds; it does not establish arbitrary large overrun. Root separately reports browser confirmation. Retain an exact feasible candidate in any later fix so eliminating the overrun does not silently lose the fourth can.

## G2: omissions in arithmetic fit, protected by final packing

`src/geometry.ts:138-161` already implements exclusion-aware single-rectangle capacity for longitudinal sections. End-wall checks at `:257-267` only compare `ln.H × d.OW` against raw usable axes. The probe gives production `Options.bedKeepOut=[[0,0,18,28]]`, calls ordinary `solve/check`, and generates actual `buildAll → partList → meshDataOf` sources. It calls production `packPlan` per source using the same bed/margins/exclusion. The explicit exception is recorded, rather than suppressed.

There is no forced Derived override in `keepout-probe.ts`. The reported end-wall235×245.5mm rectangle cannot clear an exclusion requiring an18mm-plus-margin strip on a256mm bed. Checking sources separately is sufficient to establish that this source is unprintable; it does not claim the whole final plan was generated successfully. The browser's worker packing path will reject this build, so phrase user impact as an offered layout that later fails, with confusing recovery.

## G3: meaningful counterexample with a deliberate diagnostic seam source

The final probe sets actual options bed150×250, computes both actual `solve(options)` and square-bed `solve({...options,bed:[256,256,256]})`, then carries the square-bed ordinary center plan and its unchanged pin/support sites into builders while replacing only `usableX/Y/Z` with actual printer values. This diagnostic bypasses the current planner's conservative decision. It does not bypass physical part packing: all produced sources and quantities are sent to production `packPlan` on the actual150×250 bed.

Why this is legitimate but limited:

- The bed affects solving (`src/geometry.ts:58-62,102`) and arithmetic checks; feature builders do not independently resize can/lane geometry from `options.bed`. The diagnostic holds can dimensions, lane depth, slope, supports and ordinary center seam fixed.
- `plateY=max(deckPlateY,wallPlateY)` (`src/geometry.ts:99-102`) combines transverse extents from different part kinds. `sectionSpan` adds deck tongue span (`:166-170`), and `check` demands that combined rectangle fit a single orientation (`:253-255`). The emitted rear deck148×138 and wall140×159.833 need different orientations; each independently fits144×244 usable space.
- The final output records that the current `check` STILL rejects this combined envelope. It does not falsely report the diagnostic as accepted production configuration.
- Actual unique solids return `NoError`, one component, and real packing places16 flat/27 cascade physical copies. Probe intersection checks add evidence that the unchanged center geometry does not collide at assembled positions. They do not establish joint insertion clearance, deposited toolpath continuity or physical strength.
- The earlier `probes.ts` forced `seams`, `split`, `sectionError` and `plateX` directly. **Do not use that earlier diagnostic as the authoritative G3 evidence.** The final `rectangular-probe.ts` is materially stronger because it derives its unchanged center geometry from an ordinary production solve and preserves its pin positions.

Conclusion: valid evidence that the aggregate rectangle causes avoidable rejection/section count. A later fix must preserve all support/chute/Float32 constraints; this is not authorization to expose unsafe seam overrides, relax packer bounds, or declare arbitrary alternate cuts viable.

## G4: configured minimum contradicts an old global cutoff

`src/geometry.ts:241-244` derives a meaningful one-can/pin minimum. `src/solver.ts:203` instead discards every candidate shorter than120mm. `probes.ts` uses supported DEFAULTS plus length113, separate tiers, one lane and no side connectors. Its actual source generation/packing is ordinary production code, with no Derived overrides in the short-depth record. The second forced-envelope record in the same file is unrelated and must not contaminate this finding.

Independent arithmetic rerun confirmed minimum112.6mm, `check=[]`, and `fitSpace(... shelf depth115 ...)` returns0. Shelf115 is within LIMITS50–2000; can dimensions are defaults. The empty-state UI's fixed120mm explanation (`src/main.ts:724-725`) mirrors the same obsolete assumption. Keep the finding about automatic mode, since explicit geometry/mixed/row modes have different request contracts.

## E1: profile restoration is enough to reproduce the mismatch

`loadProfile` (`src/main.ts:1311-1317`) loads stored bytes and calls `showProfile`; `showProfile` (`:1267-1291`) reconciles keep-outs/picker/estimates but not bed. Startup then calls `refit(loadHash())` (`:1635`), with HTML bed256 (`index.html:132-134`). Catalogue completion with no incoming picks only calls `showProfile` (`src/main.ts:1401-1405`). User-selected and freshly imported profiles do call `followBed` (`:1373`, `:1454`), so this is a lifecycle omission rather than deliberate universal custom-bed preference.

The probe seeds the documented version2 stored structure with a valid `composeProfile(defaultPicks(A1 mini))` config. It uses a clean browser context and bare URL, waits for enabled download, then inspects actual ZIP output. This is a realistic persistent-state fixture, not impossible malformed storage.

The serializer explicitly assigns object ID `i+1` and records plate membership (`src/export.ts:548-562`), matching probe enumeration. `plateOrigin` uses the manufacturing bed at serialization (`:551`), so subtracting actual256mm grid origins is the correct way to inspect local XY positions. The report correctly distinguishes objects whose local placement exceeds180 from sources whose own dimensions exceed180. This reviewer did not independently recompute the86/88 statistic; use the reviewed artifact/root's corroboration for that exact count. The core256/180 mismatch is independently clear from source and output.

Incoming links with explicit bed overrides need an explicit precedence/product decision; the bare-URL failure does not require resolving that ambiguity. Preserve raw imported settings rather than rewriting them to hide the mismatch.

## E2: custom-share disclosure is confirmed; slicer consequence needs precise language

`custom-share-probe.ts` creates supported P2S IDs using production composition, adds five-wall/40% explicit overrides, stores those bytes in the documented v2 structure, and opens sender/receiver in separate `browser.newPage()` contexts. Browser-level new pages have independent contexts, so receiver storage does not accidentally retain sender profile. The sender URL is copied after clicking Share; Share runs `syncHash` before awaiting clipboard, so reading `sender.url()` still exercises the real URL serialization even if clipboard permission is unavailable. It is not proof that clipboard contents were read back.

`picksFromConfig` recognizes IDs (`src/profiles.ts:174-185`) and selectors are serialized (`src/main.ts:1513-1520`), while receiver `applyPicks → composeProfile` writes a stock recipe (`:1361-1374`). Source custom keys are therefore necessarily absent. Labels provide no imported-override warning. Imported bytes on sender remain intact; this is not byte-corruption.

Caveat: the initial fixture does not add `different_settings_to_system`. CLAUDE.md and `src/profiles.ts:118-121` establish that Bambu can reset explicit modified values without that key. Thus do not use this fixture alone to claim the sender would actually slice atfive walls/40% while receiver slices differently. It does prove raw config/estimate/share semantics differ. A realistic modified-preset fixture with process delta key `wall_loops;sparse_infill_density` would strengthen consumer realism; the same source path necessarily drops that key too. No need to embed imported bytes into the link; preserving honest disclosure is the narrow design issue.

## E3: no CLI execution needed for source contract finding

`slice.ts:22,29-38` selects machine from argv but solves/builds from `o=DEFAULTS`, then packs and serializes with `o.bed`; it only reads selected profile after generating geometry. `coupon.ts:36,43,149-168,188` likewise composes the requested machine profile but packs, checks bounds and serializes with DEFAULTS bed. These are advertised machine-selectable paths, not a private unsupported override. Keep-outs come from selected profile already, which makes combining them with the wrong bed especially inconsistent.

Do not describe every coupon as invalid, because a small coupon might fit both beds; the confirmed error is which manufacturing volume the command actually uses. Different machines sharing the same256mm bed will not expose this particular dimension mismatch. Current evidence does not establish slicer rejection, material measurements or true runtime failure for a given invocation. Reconcile profile bed before solving and reject genuinely unsupported coupon windows; never weaken the packing or coupon checks.

## E2 addendum: realistically encoded modified-setting fixture

Root subsequently preserved the original fixture and ran a separate `native-export/custom-share-tagged-probe.ts` against the existing app. I inspected that script and `custom-share-tagged-probe.json`. The source now carries `different_settings_to_system=["wall_loops;sparse_infill_density","",""]` alongside five walls/40% infill. Actual Share → independent receiver → downloaded profile again drops all three keys and shows a stock P2S selection without a substitution notice. This closes the earlier fixture-encoding caveat: the modified process values are explicitly marked using the application's documented Bambu convention. The finding remains undisclosed imported-settings substitution; no actual slicer was run, so consumer import/toolpath/material effects remain unverified. Original and tagged evidence are both retained.
