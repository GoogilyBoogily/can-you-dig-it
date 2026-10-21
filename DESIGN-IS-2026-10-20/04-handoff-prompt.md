```text
/make-plan Redesign can-you-dig-it's user-facing configuration, preview and print workflow. Current design scored 17/30, with gaps in Useful (#2), Understandable (#4), Honest (#6) and Environmentally friendly (#9).

Verdict:
> REDESIGN the user-facing decision and feedback flow: the audit scores 17/30 because fit decisions, printer state and preserved user intent are not dependable enough for a simple configure-to-print experience.

Why redesign: the evidence-based score is below 20; reconstruct the decision/feedback hierarchy from the user's task. This is not authorization to replace the engine or delete features.

Primary user: someone with measured shelf space/cans who wants an accurate printable organizer without CAD or slicer-internal knowledge. Task: configure shelf/cans/printer, choose a viable arrangement, inspect it and download complete printable parts.

Preserve:
- Long-lasting (#7), 3/3: restrained light/dark palette, native controls and conventional disclosure (index.html; styles.css:1–52). Check both themes and keyboard focus after changes.
- Useful existing Setup / Preview / Print destination names and heading-focus navigation (index.html:37–45; src/main.ts:18–24).
- All option axes and all three modes, exact can/depth/tier/row dimensions, loading/cover/base/pattern/fit choices, profile import and sharing. Reduce default surface through hierarchy/disclosure, not feature deletion.
- Existing stack: plain HTML/CSS/TypeScript, Bun, Three.js, Manifold worker, fflate. Shared queue, typed manifests, demand-driven geometry, shape arena, complete quantities, raw profile bytes and latest-intent guards remain authoritative.

Discard:
- Independent printer/profile/bed state that can describe conflicting manufacturing targets (src/main.ts:1267–1457).
- Rounded shelf thresholds and aggregate imaginary part envelopes as final fit truth (src/solver.ts:190–219; src/geometry.ts:99–267).
- Default-selection reset after unrelated edits, scattered loading exceptions and opaque no-fit diagnostics (src/main.ts:473–479,671–745,1063–1094). The reset is intentional current behavior and label changes can affect existing tests; apply the old-test approval rule below before changing any existing assertion.
- Always-expanded row manufacturing tables and persistent long camera instructions as default hierarchy (src/main.ts:1192–1247; styles.css:207–223).

Fix in priority order:
1. #6 — Honest: Make the active printer, build volume, profile and export describe one resolved manufacturing target; arbitrate profile intent and explain omitted imported settings and cancelled downloads. Evidence: src/main.ts:1267–1457,1507–1515; native export E1/E2 and UI-S1; consolidated evidence §6.
2. #2 — Useful: Resolve fit from exact queue thresholds and the separate envelopes of real printed parts, preserve a still-valid selected layout, and show the actual constraint when no layout fits. Evidence: src/solver.ts:190–219, src/geometry.ts:99–267, src/main.ts:473–479,671–745; native G1–G4 and independent Claude interface review; consolidated evidence §2.
3. #4 — Understandable: Name composition as organizer layout, distinguish separate tiers from a flat base, and place the active layout/loading exceptions beside the decision and download they qualify. Evidence: index.html:48–52, src/main.ts:740,1063–1094,1569,1592; warning screenshot and consolidated evidence §4/§8.
4. #8 / #10 — Thorough and minimal: Give mobile plate selection a clear route to its preview, disclose row/part detail deliberately, shorten persistent camera help, and fix warning/selected-plate contrast while preserving keyboard alternatives. Evidence: src/main.ts:977–979,1100–1103,1192–1247, styles.css:132–133,207–223; native visual/accessibility reports; consolidated evidence §5/§8/§10.
5. #9 — Efficient: Render the viewer when its state changes and reduce repeated equivalent joint-planning work; measure editing latency before changing the existing worker protocol. Evidence: src/viewer.ts:70, src/shared-walls.ts:295–355, src/main.ts:671–705; root idle/planning browser measurements; consolidated evidence §9.

Concrete reviewed witnesses:
- Gridfinity joint witness: shelf170×300×150,frontgap0,can77×122.5,180³bed,3mmmargin,fit0,baseGridfinity,front OR back alignment,separate tiers,coveron and remainingDEFAULTS. First253mm layout,3sections: seam ear−78.6667,pin−81.5 (2.8333mm gap vs23mm). Actual pin notch removes21.9015of22.7031mm³,96.5% of one of the paired snap prongs on each wall. All26parts remain connected/NoError,pack/serialize; center alignment control safe. Fix coordinated cut/ear/pin constraints and preserve required supports; do not merely drop an ear. No physical-strength claim.
- Saved A1 mini: bare URL restores profile180 but packs on256; downloaded XML86/88 placements exceed180. Explicit custom-bed mismatches need visible precedence/handling too.
- Uniform shelf150×286.5×210, can66.1×122.5, separate tiers, outer connectorsnone: offers287depth; exact286.4 threshold fits.
- Shelf150×115×105, can66×122.5, separate tiers, outer connectorsnone: valid113lane hidden by120cutoff.
- Rectangular bed150×250×256, can100×122.5, depth280, slope10: real center-split deck148×138 and wall140×159.833 fit in different orientations; combined148×159.833 rectangle does not. Preserve shared cuts and support checks. This is a diagnostic production-mesh witness, not a public alternate-seam API or physical qualification.
- End wall235×245.5 on256bed with [0,0,18,28] keepout: planning passes but actual packing rejects.
- Held profile importA, later P2S selectionB, releaseA: A overwrites active/persisted settings.
- Recognized custom preset overrides5walls/40% infill and explicit different_settings_to_system flags disappear on Share→fresh receiver; disclose omission without putting imported bytes in links.
- Eight mixed stacks, D150, heights122.5..126 by0.5, depth350, 2separate tiers, slope0, fit0.3, sharingon: local browser synchronous input1177–1215ms versus54–57ms identical widths. No silent search truncation or weakened support limits.

Deliverables:
- Separately reviewable stages, in this order: correctness/profile/fit/export state and the Gridfinity joint-feature conflict first; per-source envelope planning with geometry-drift checks next; layout/copy/contrast after correctness; viewer/planning efficiency after measurement; CLI/archive/tool provenance in a separate tooling stage. Each stage must have its own validation and be landable independently. Fix correctness before judging cosmetic changes.
- New information architecture and labeled primary-flow wireframe, reasoned from user decisions and compared with today's three-panel document; preserve destination names without simply restyling existing density.
- Per-fix files, intended behavior, minimal implementation and meaningful regression. Include profile startup/override/navigation precedence and export-cancellation feedback explicitly.
- Token decisions: retain palette/brand, normalize text/spacing roles only where helpful, fix actual light warning3.95:1 and selected plate4.35:1 contrast. No new dependency.
- Empty/loading/error/success/focus/disabled checklist; stale geometry/estimate/download handling; desktop/phone/both-theme review.
- Migration: preserve versioned links, saved imported bytes, all modes/options and manufacturing names; avoid dual interfaces or permanent feature flags.
- Cutover: exact witnesses fixed, existing check/unit/build/UI suites pass, independent actual-model-verified code review, no unexplained geometry drift. No print strength/toolpath claims beyond scoped evidence.
- Address complete STL quantities, root CLI bed consistency and tool metadata where the engineering report establishes concrete gaps; keep separate from visual changes.

Boundaries:
- This prompt requests a plan, not implementation. No deletion, commits, push, publication, dependency, public signature, migration or new architecture without the applicable approval.
- Do not change old tests/fixtures just to pass. If an existing assertion encodes an obsolete contract, present the independent counterexample and obtain approval before editing it. Preserve 0.01%/0.01mm snapshot tolerances.
- Bambu ZFiller is a known unresolved consumer issue; physical joints/creep/load are unqualified. No geometry distortion, settings suppression or load claims to bypass those limits.
- Actual touch/pinch, aspect clipping and universal export scaling are unverified hypotheses; reproduce before treating as defects.
- Audit evidence and source-cited reviews live in DESIGN-IS-2026-10-20/ and .slice/ux-generation-audit-20261020/. Keep the plan readable without assuming the reader saw this conversation.
```
