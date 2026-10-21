# Consolidated design evidence

Audit date: 2026-10-20. Scope and constraints: [00-scope.md](00-scope.md). These are source/browser facts, not user-testing results. The orchestrator alone assigns Rams scores. Code findings and adjudication are collected in [05-engineering-review.md](05-engineering-review.md).

## Evidence owners

- Structure and Copy & Honesty: [native UI report](evidence/native-ui-structure-copy.md), including full static HTML string inventory and conservative dynamic-literal inventory. Static structure: 63 interactive elements, 30 not hidden by markup/closed-details ancestry; six descendant edges under main. Runtime inventories are different measures.
- Visual Evidence: [native visual report](evidence/native-visual.md), independently reviewing nine screenshots and source.
- Weight & Friction and Accessibility: [native measurements](evidence/native-weight-accessibility.md), including actual keyboard traversal and browser-context network events.
- Generation: [native generation review](evidence/native-generation.md), production-mesh probes and arithmetic checks.
- Export/runtime: [native export review](evidence/native-export-runtime-tooling.md), downloaded archive inspection.
- Independent adjudication: [native findings check](evidence/native-adjudication.md). Actual Claude review finals/provenance are indexed in the engineering report. All independent reviewers supplied evidence; none supplied the Rams scores below.

## 1. Innovative

Three composition modes resolve uniform stacks, independently sized neighboring stacks and independent rows with real carrier/shoe supports. The app combines shelf fit, exact dimensions, shared walls, rendered assembly and manufacturing export locally. Sources: `README.md:1–85`, `src/rows.ts`, `src/assembly.ts`, `src/shared-walls.ts`. No peer-product comparison or novelty study was performed; no unique-in-market claim is justified.

## 2. Useful

The ordinary path builds automatically and exposes arranged 3MF and individual STL models. The native source/manifest/queue separation preserves exact physical identities and complete 3MF quantities. The first default build became downloadable after 949 ms in an independent local readiness measurement, and 1,558 ms in the root run; neither is a standardized benchmark.

Boundary failures force unnecessary detours: 287 mm is offered for a 286.5 mm shelf; a valid 113 mm lane is hidden by the automatic solver's 120 mm cutoff; a conservative combined envelope rejects independently printable parts. A Gridfinity front/back-aligned253mm lane on180bed also places a seam ear2.833mm from a pin; the notch removes96.5% of one snap prong even though all26parts pack and serialize. Center alignment is a safe control in this fixture. Sources: `src/solver.ts:190–219`, `src/geometry.ts:99–206,369–375,527–534`; native generation findings G1/G3/G4 and independently checked Opus Gridfinity finding. The latter proves missing material, not printed holding strength. Root `fractional-browser.json` independently confirms the offered oversized footprint. Production meshes substantiate the short-lane and rectangular-printer witnesses; they do not establish physical qualification.

## 3. Aesthetic

There is a consistent light/dark palette and three-column desktop structure, with 330 px Setup and 300 px Print columns. Source CSS has 11 semantic color properties and 21 distinct hex spellings, including a translucent shadow. Typography has many nearby note/control sizes: declared 9–30 px, including 12.5 and 13.5. Camera help is 10 px on phones and wraps across the model's lower edge. The dark grid is visually prominent. Sources: `styles.css:1–52,168–223`; [desktop](evidence/desktop-uniform-light.png), [phone](evidence/phone-uniform-preview.png), [dark phone](evidence/phone-mixed-preview-dark.png). These are hierarchy observations, not a proposed brand replacement.

## 4. Understandable

Setup / Preview / Print and explicit download verbs are clear task destinations. The mode label “Can sizes” actually chooses composition; “flat” can refer to a feeding layout while base and slope have different meanings; corrupt-link recovery says “Build mode,” a label absent from the screen. Stacks, editor rows and physical levels carry distinct meanings requiring explanation. Sources: `index.html:48–52,140–148,180–216`; `src/main.ts:740,1569,1592`; native UI report. No first-time-user comprehension study was conducted.

## 5. Unobtrusive

Four optional setting groups begin closed. Estimates and assembly guidance use disclosure. Downloads already precede plate and row/stack details. The model occupies the main desktop area and full-width downloads remain visible after the phone Print jump. Custom-row results remain expanded and part tabs are dense. Sources: `index.html:140–232`; `src/main.ts:1065–1094,1192–1247`; [phone rows](evidence/phone-rows-print.png). The long page is navigable using sticky task buttons; measured page heights are 4,273 px uniform, 5,774 px mixed and 6,641 px repeated rows for the stated samples, not universal sizes.

## 6. Honest

Positive: estimates show “~”, assumptions/exclusions are available, sampled previews retain full exports, retained-wall reasons are reported, and printed fit/load remains explicitly unqualified. No commercial dark pattern was found.

Broken correspondences: a fresh visit restores A1 mini profile/picker at 180 mm while packing on 256 mm; root-reviewed downloaded XML has 86/88 placements outside that profile bed. Selecting the empty printer option leaves the prior settings active. Sharing an imported profile's recognized preset names silently drops custom overrides; an additional fixture with `different_settings_to_system` confirms the omitted override encoding too. No actual slicer effect is claimed from archive inspection. Sources: `src/main.ts:1267–1457,1507–1515`, native export E1/E2, root browser probes. Keep imported bytes out of links, but explain that boundary.

## 7. Long-lasting

Native form controls, restrained typography/color, conventional disclosure and clear task destinations have no visible short-lived trend dependency. Browser-only modules and versioned links preserve existing modes. Sources: `index.html`, `styles.css`, `src/main.ts:1462–1616`; all screenshots. This is design judgment about the current surface, not a durability forecast for dependencies.

## 8. Thorough

Empty, loading, error, success, focus and disabled states are implemented. Actual keyboard traversal found 71 stops in the default ready design; roving part tabs and keyboard download actions work. There are seven accessibility landmarks. “Skip to preview” is a working focus-transfer button, not an anchor skip link. No full screen-reader/WCAG conformance claim is made.

Rough edges: light warning text is 3.951:1 at 13 px, and selected plate numbers are 4.35:1 at 13.5 px, below normal-text AA contrast. The warning that rear loading is unavailable appears far below the primary download. Async imports lack intent arbitration, unlike the careful geometry build lifecycle. Sources: `styles.css:13,132–133`, `src/main.ts:1436–1457`, [warning capture](evidence/desktop-rear-warning.png), native accessibility/visual reports.

## 9. Environmentally friendly

Initial external JavaScript is 871,678 decoded bytes; inline bootstrap adds 501, totaling 872,179 JS bytes. WASM is a separate 541,470 bytes and catalogue JSON 436,551. Eight startup requests include worker/WASM and successful external font requests. No autoplay media; theme preference and reduced-motion spinner behavior are implemented.

There are zero idle CSS/WAAPI animations, yet the viewer schedules renders continuously, including when offscreen on a phone and under reduced motion. Root counted 35 callbacks in 1,514 ms offscreen; the independent desktop run counted 12 in 1,040 ms under machine load. No battery/GPU-power claim is made. Root browser planning probes also measured 1,177–1,215 ms synchronously inside one input dispatch for eight slightly different mixed stacks, versus 54–57 ms for identical stacks. This is local measured editing work, not a cross-device performance guarantee. Sources: `src/viewer.ts:70`, `src/main.ts:671–705`, `src/shared-walls.ts:295–355`; raw `planning-browser.json` and native weight report.

## 10. As little design as possible

The primary structure already exposes capability through native disclosure rather than a framework of dialogs. Existing controls represent real capabilities and should stay available. Two clear reductions to default chrome are the duplicate desktop “Skip to preview” next to “2 · Preview,” and the persistent long camera instruction paragraph, which can become compact accessible help. Exact custom bed/profile/row/part details need clearer disclosure, not feature removal. Sources: `index.html:38–41,115–138,233–247`; `styles.css:168–219`; screenshots and native UI/visual reports.

## Measurement limits

The root's computed “visibleInteractiveCount” (116 uniform, 161 mixed, 125 rows) uses box/style tests. It does not establish controls simultaneously inside the viewport or the true keyboard sequence; collapsed native-details descendants can also complicate that count. Use the independent 71-stop keyboard traversal for the stated default state. Root's page resource-timing count of five excludes the worker's WASM; use the independently measured eight whole-app requests. Camera aspect clipping, real touch gestures, all browsers, physical assembly, sliced-process equivalence and energy savings remain unproven.
