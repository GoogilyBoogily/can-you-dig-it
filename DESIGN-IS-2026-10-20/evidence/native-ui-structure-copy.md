# Independent web-interface structure, copy and state audit

Reviewer: native Codex subagent (inherited host model; not Claude Opus). Read-only product review on 2026-10-20. This report does not use other reviewers' findings. Browser reproduction and full validation belong to the root reviewer. No source, tests, existing evidence or dependencies were changed.

## Main judgment

The app already has a useful simple spine: Setup → Preview → Print, immediately generated fit candidates, optional settings in disclosures, exact mixed/row requests, and downloads before supporting details. Preserve every option axis. The strongest improvements are clearer state ownership for profile interactions, more explicit meaning for arrangement/loading vocabulary, and progressively disclosed results for large custom-row designs. A framework rewrite or fewer capabilities is not supported by this review.

## Ranked code findings

### UI-S1 — P2: a delayed file read can overwrite a newer print-setting intent

- Source: `src/main.ts:1436-1457`; conflicting later intents are `:1293` (Clear), `:1361-1374` (catalogue picks), `:1600-1614` (incoming navigation), or another invocation of the upload handler.
- Trigger: start upload A while its `file.arrayBuffer()` is pending, then select printer B, clear the previous profile, navigate to another shared design, or finish upload B before A. Resolve A last.
- Expected: whichever profile/navigation intent was most recent stays active. An older asynchronous file operation should not replace it or persist itself afterward.
- Actual by source control flow: every successful upload resumes directly into `adoptProfile(loaded)` and `followBed(...)`, without comparing a generation token or the current file/intent. Therefore A can replace the profile, save it to localStorage and change bed/layout after B.
- Verification: complete handler and all four competing paths inspected. Root independently corroborated the P2S-selection case in `.slice/ux-generation-audit-20261020/browser-evidence.json` (`probes.delayedImport`, harness `browser-audit.ts`): while the older file read was held, P2S was selected; releasing the older file replaced the active and persisted profile with `delayed-audit.3mf` and changed bed width to 180 mm. This reviewer did not run the browser probe. Existing sequential upload test `test-ui/profile.ui.test.ts:117-125` waits for first adoption before beginning second upload and does not cover out-of-order completion.
- Surgical direction: one profile-intent identity shared by import, selection, Clear and navigation; only commit the imported profile after checking it still owns the intent. Preserve existing byte-for-byte imported profile behavior.

### UI-S2 — P3: selecting the printer placeholder leaves a contradictory active profile

- Source: `src/main.ts:1347-1358`, `:1391-1394`; `src/profiles.ts:34-35`.
- Trigger: choose a real printer, then select the available empty `Pick a printer…` option.
- Expected: either the placeholder is unavailable once selected, the previous printer selection is restored, or the action explicitly clears the active selection/profile.
- Actual by source: `machinesFor(index, "")` returns an empty list and the handler returns, leaving the active profile and downstream nozzle/process/filament unchanged while the top printer select is now blank. Export still uses the previous `profile.config` at `src/main.ts:1256`.
- Verification: source proves the no-op handler. Root independently corroborated in `.slice/ux-generation-audit-20261020/browser-evidence.json` (`probes.emptyPrinter`): blank top printer select, P2S nozzle still shown, active profile unchanged. This reviewer did not run the browser probe. This is a visible state mismatch, not a claim that the downloaded bytes are corrupted.

### UI-S3 — P3: error recovery names a control that does not exist in the interface

- Source: `src/main.ts:1569`, `:1592`; actual label is `Can sizes` at `index.html:48-49`.
- Trigger: open corrupt/unsupported custom-row or mixed JSON/version link.
- Expected: recovery names the visible control the user must operate.
- Actual: message says `change Build mode to start a new design`; no visible control is labelled Build mode. Its technical ID is `buildMode`, but the interface says Can sizes.
- Verification: direct string-to-label comparison. Recovery itself is implemented (`src/main.ts:654-656`); the defect is instruction discoverability. Replace the message with the actual visible label, or rename the arrangement control consistently.

No P1 bug was established by this assigned source review. UI-S1 and UI-S2 now have root-provided independent browser corroboration; the other untested paths of UI-S1 remain source-proven concurrency exposures rather than separately reproduced outcomes.

## UX and copy recommendations, separate from defects

1. **Name arrangement separately from can measurements.** `Can sizes` selects automatic uniform layouts, neighboring stacks and independent rows (`index.html:48-52`). Suggested label: **Organizer layout**. Keep all three modes; add one concise sentence explaining stacks are vertical columns and rows feed independently. The current option label `Different stacks side by side` describes physical composition, while `Custom rows` describes customization; parallel wording makes mode choice easier.
2. **Give a low-effort path from a selected print plate to its preview.** A plate click only calls `showTab` (`src/main.ts:1100-1103`); footer Inspect also scrolls/focuses Preview (`:977-979`). On narrow screens Print is below Preview, so a plate selection can update an offscreen canvas. Root should inspect the phone flow before deciding between scrolling to Preview or a nearby `View selected plate` action. Preserve selection and keyboard focus behavior.
3. **Keep custom-row results as compact as mixed-stack results.** Downloads already precede row details because `primary.after(printActions)` applies across modes (`:1065-1073`). However, only `.stack-summary` sections move into a disclosure (`:1090-1094`); every `.custom-row-result` level/lane table remains expanded (`:1211-1239`). Introduce equivalent disclosure using the existing details pattern, retaining physical Level/editor Row/copy context and visible errors.
4. **Explain the import/share boundary next to Share when it matters.** Imported bytes are omitted intentionally (`:1260`, `:1507-1515`). A custom imported profile can carry settings not reconstructable from catalogue names. State what the recipient gets, close to the Share action; do not imply the entire imported project is sent. Another reviewer owns the detailed configuration/share correctness check.
5. **Make the translucent recipe's scope match its label.** `Translucent PETG settings` (`index.html:123`) is enabled by machine/nozzle alone (`src/main.ts:1351`). Default picks choose PLA Basic (`src/profiles.ts:58`); the recipe changes infill, skins, speed and fans for all filaments, while only temperature/bed overrides are PETG-gated (`:101-116`). Show the affected material and explicit recipe scope; deciding whether to limit it to PETG requires an owner decision. Preserve the option, rather than silently deleting it.
6. **Prefer familiar, actionable nouns while retaining exact technical terms where needed.** See replacements below. Keep technical part IDs in their existing disclosure; they are valuable for printing/assembly, not primary navigation.
7. **Keep qualification visible at the moment of commitment.** Current physical fit/strength limitations are accurately stated in assembly guidance (`index.html:269`, `:274`, `:279`, `:284`) but inside a closed footer details. A concise note beside downloads could communicate the actual qualification status without forcing a long checklist. Do not claim printing is validated merely because digital tests pass.

### Jargon and proposed replacements

| Existing text | Source | Clearer primary wording / context |
|---|---|---|
| Can sizes | `index.html:48` | Organizer layout |
| Process | `index.html:121` | Print profile (layer height and speed) |
| Lip headroom | `index.html:148`, `src/main.ts:136,355` | Clearance above the can at the front lip |
| Manual cell size | `index.html:175` | Pattern size; retain mm and automatic explanation |
| Automatic: three rows per wall | `index.html:176` | Fit three pattern rows to each wall |
| Tongue / Socket | `index.html:209-216` | Male connector / Receiving connector, with small visual examples; preserve exact joint names in detail |
| Lane on its cells, across / Along | `index.html:190-195` | Position on Gridfinity base: left–right / front–back |
| Flat (layout-card feeding style) | `src/main.ts:740` | Separate tiers (flat can currently be confused with a flat base or zero slope) |
| Tiers / Rows / Levels | `index.html:103`, `src/main.ts:350,1214` | Keep explicit distinction: tiers within a stack; editor row; physical Level after repeats |
| Carrier / docking shoe | `src/main.ts:1208`, `index.html:282-284` | Row support / docking shoe, with existing generated-part preview |
| Retained boundaries / closures / staggered ears | `index.html:92,277-278` | Neighboring stacks keep both walls / matching tops and ends / offset deck supports; retain assembly terms beside pictures |
| no shells, solid | `index.html:124` | No top/bottom skins; 100% infill (more precise than implying all wall material is a single solid shell) |

## Measured structure and duplication

Method: Python standard-library `HTMLParser` of current `index.html`, no browser/build execution. Probe evidence: `.slice/ux-generation-audit-20261020/native-ui/html-inventory.json`. Interactive baseline counts `input`, `select`, `button`, `summary` and links; option choices are not separately counted, and headings with `tabindex=-1` are focus destinations rather than controls.

| Metric | Measured result | Interpretation |
|---|---:|---|
| Static interactive elements | **63** | 29 inputs, 15 selects, 11 buttons, 7 disclosure summaries, 1 link |
| Not hidden by markup or closed-details ancestry | **30** | 12 inputs, 4 selects, 6 buttons, 7 summaries, 1 link; this is not the fully initialized app's visible count |
| Static hidden/undisclosed controls | **33** | Includes other-mode editors, optional fields and result controls |
| Maximum element nesting in main, relative to main | **6** | Main → form → fieldset → div → label → select → option: six descendant edges |
| Same deepest node, document element depth | **9** | Includes html/body/main; deepest example `index.html:73` |
| Dynamic stack-card affordances | **18 per card** | 12 inputs/selects, 5 buttons, 1 summary, before closed-details/disabled filtering |
| Dynamic custom-row affordances | **13 per row + 10 per lane** | Row: 8 fields + 5 action buttons; lane: 6 fields + 4 actions; exact-height/span fields hidden in automatic mode |
| Static imports reviewed | **77 named imports** | 56 in main + 21 in validate; profile has no imports |
| Syntactically unreferenced named imports | **0 detected** | Identifier occurrence cross-check against the source after each import, followed by inspection; this is not whole-program dead-code proof |
| Dead props / unreachable exported contracts | **Unknown** | No component prop framework here; structural type fields and cross-module export reachability need whole-program analysis; do not infer 0 from typecheck passing |

The runtime visible-interactive count and runtime maximum DOM nesting are **not measured in this report**. `main.ts` prepopulates both hidden editor trees, generates layout/part/plate buttons, and Viewer adds camera controls. Responsive CSS also hides the duplicate skip action offscreen until focus (`styles.css:217-219`). Root's browser inventory must distinguish DOM total, actually visible elements and keyboard-reachable elements for a stated mode/state/viewport.

Repeated affordances and whether they are purposeful:

- Four workflow buttons represent three destinations: Preview and Skip to preview duplicate the same destination (`index.html:38-41`). The skip action is an accessibility shortcut on phones, not automatically waste.
- Mixed stacks expose three reorder routes per card: Reorder handle, Up button, Down button (`src/main.ts:346,364-365`); focused handle arrow keys and pointer drag intentionally share the same ordering. Preserve keyboard alternatives.
- Rows/lanes expose two directional buttons each plus keyboard arrows on action buttons (`:156-158`, `:139`, `:264-272`). Lane count and Add/Remove manipulate the same collection through different useful mechanisms (`:284-289`, `:258-260`).
- Can presets are repeated uniformly in the uniform editor and every stack/lane by cloning the single preset select (`:142-144`, `:368-373`), avoiding drift. Each dynamic card repeats exact diameter/height so presets remain editable.
- Joint-fit/strength handling appears in four mode-specific guidance blocks (`index.html:269,274,279,284`). Only the relevant mode is displayed; it is not four simultaneous warnings.
- Show grid / Show printer bed and assembly/part/plate views vary with applicability (`src/main.ts:995-1004`). These retain distinct semantics.

## Honesty and interaction evidence

Positive evidence:

- Geometry/export remain browser-side by construction: imports are local file reads, worker messages and generated download bytes (`src/main.ts:821-837,1251-1257,1442`); the page does fetch fonts and its catalogue. `Everything runs in your browser` (`index.html:27`) describes computation, not a claim of zero network requests (`index.html:20-21`, `src/main.ts:1416`).
- Material amounts are prefixed `~`, assumptions and exclusions are disclosed, and no universal print time is fabricated (`src/main.ts:1060,1080-1084`; `docs/open-questions.md:168-183`).
- Shared-wall savings show actual resolved count, retained reasons and millimetres saved (`src/main.ts:1131-1145,1225-1235`), rather than claiming an opt-in always succeeds.
- Sampled previews explicitly preserve complete capacity/export quantities (`:1062,1165-1167,1240-1243`).
- Exact invalid row designs preserve editable request state and remove exports, instead of silently choosing another arrangement (`:748-805`; recovery tests described below).
- File names enter DOM through textContent (`:1283-1284`), and imported bytes are preserved in storage/export (`src/profile.ts:8-9,71-72`; `src/main.ts:1256`).
- No purchase, account, urgency, scarcity, price anchoring, hidden subscription, consent gating or contact submission exists in the inspected interface. No manipulative commercial pattern was established.

Limitations / honesty gaps worth improving:

- Layout-card kilograms are rough reference estimates (`src/main.ts:741`) while the final summary uses active print settings (`:1033-1061`). `docs/open-questions.md:121-123` already notes the layout estimate can include removed end walls. The UI does not label the two estimate models separately. Treat this as known estimate inconsistency, not a new geometry/export bug.
- Physical qualification is explicitly open (`docs/open-questions.md:146-151`); copy such as `without supports` is an engineering intent/digital result, not evidence that the current real assembly fit/load behavior is qualified.
- The 0.8 mm fastest claim (`index.html:124`) lacks comparative runtime evidence in the reviewed source/docs. It is a recommendation, not something this static review verified. Use softer, measurable wording unless current slicing evidence establishes it.

## State/lifecycle review: existing strengths and unresolved gaps

- Layout intent increments build/export identities before debounce (`src/main.ts:754-777`), keeps one active build plus one replaceable pending request (`:831-837`), drops rejected designs (`:782-805`), and rejects old worker responses (`:885-917`). This directly protects downloads from stale geometry.
- Estimate identities include build ownership; profiles update estimates from cached meshes (`:877-883,1007-1031`). There remains a historically unexplained estimate queue timing failure (`docs/open-questions.md:230-237`), so passing current tests does not prove its cause was fixed.
- Fatal kernel errors restart once for the current build (`:853-868`); worker startup failures persist (`:928-935`). Browser serialization errors only set an error status (`:845`) and do not explicitly release build ownership; practical failure/recovery is unverified here.
- Hash navigation resets form/profile session state, detects overdue hash writes, carries unchecked boxes, and preserves strict row flag errors (`:1474-1616`). This is substantially stronger than simply reading the hash at startup.
- Persistent profile access is guarded and errors are logged or surfaced (`src/profile.ts:29-85`). `hasStoredProfile` intentionally returns false on storage-denied access (`:51-56`); it is not used as proof of successful storage.
- The two profile interaction findings above sit outside those otherwise careful build/hash identities. They can be fixed locally without changing the generation model.

## Per-principle factual evidence (no scores)

| Principle | Facts established in this review |
|---|---|
| Innovative | Three composition modes resolve real printable supports and share existing settings; independent rows have explicit repeat/span/height (`README.md:16-43`; `src/main.ts:149-179`). No novelty comparison was performed. |
| Useful | Shelf/can/printer inputs produce exact fit candidates and 3MF/STL exports; invalid input disables stale exports (`src/main.ts:671-805,1256-1257`). |
| Aesthetic | Design tokens, two themes and pattern choices exist (`index.html:28-33,154-178`; `styles.css:1-25`). Visual balance/contrast is not determined from source alone. |
| Understandable | Setup/Preview/Print and verbs on downloads establish a readable spine (`index.html:37-45,255-256`); mode/recovery terminology is inconsistent (UI-S3). |
| Unobtrusive | Optional groups begin closed (`index.html:140,154,180,221`); imported/custom row settings remain accessible rather than forcing a wizard. |
| Honest | Estimates, exclusions, sample limits, retained-wall reasons and unqualified printed fit are disclosed; imported-profile share boundary needs clearer local copy. |
| Long-lasting | Browser-native form controls, local modules and versioned links preserve existing modes (`src/main.ts:1547-1595`); no framework replacement is warranted by this review. |
| Thorough | Strict v5 parsing retains valid row JSON around bad flags; profile bytes are preserved; stale build/export guards exist (`:1550-1565`, `src/profile.ts:69-76`). Async upload arbitration is missing. |
| Environmentally friendly | Minimal geometry mode and filament estimate expose material tradeoffs (`index.html:159`, `src/main.ts:1060`). No lifecycle/energy/material waste study was performed; lower grams is not proof of full environmental benefit. |
| As little design as possible | Four optional settings groups preserve power without showing every field initially; repeated-row results remain expanded. There are 63 static interactive elements, but only 30 unhidden by markup/disclosure and dynamic visibility needs browser measurement. |

## Consulted sources and verification boundaries

Fully inspected: `CLAUDE.md:1-495`; `.agents/skills/changing-browser-ui/SKILL.md:1-43`; `.agents/skills/changing-browser-ui/references/state.md:1-66`; `README.md:1-200`; `index.html:1-292`; `src/main.ts:1-1638`; `src/validate.ts:1-206`; `src/profile.ts:1-85`; `src/profiles.ts:25-209`. Line endpoints may move after independent work; source snapshot was current at review time.

Targeted consulted: `docs/open-questions.md:1-120,121-144,146-196,198-247,307-317`; `styles.css:1-91,116-151,156-220,238-256`; `test-ui/ux-workflow.ui.test.ts:1-306`; `test-ui/hash-navigation.ui.test.ts:1-126`; `test-ui/estimates.ui.test.ts:1-98`; `test-ui/profile.ui.test.ts:85-160`; `test-ui/independent-rows.ui.test.ts:145-195`; test title index across `test-ui/{share,generation,row-recovery-and-guidance,mixed}.ui.test.ts`. Tests were read for contract/coverage; none was run by this reviewer.

Known gaps: no live browser, assistive technology, WebGL appearance/contrast/touch measurements, full generator geometry, mesh/export correctness or printer qualification; those are separate review assignments. No lint/typecheck/build/unit/UI suite was run here to avoid concurrent builds and duplicate root verification. The attempted TS compiler-API inventory probe failed because the installed TypeScript 7 package's default export is version metadata, not the legacy parser API; it did not mutate product files. The successful import inventory is a direct identifier cross-check; dead-code reachability remains unknown.

## Static user-facing string inventory

The next inventory records **every nonempty HTML text node** (including option labels and repeated unit text), and every `aria-label`, `title`, `placeholder` and `alt` attribute in `index.html`. Text is whitespace-normalized, with its original source start line. Script/style/comment bodies are excluded. Hidden/disclosed strings remain included because they are still product copy. This is a complete static baseline, not a count of simultaneously visible messages.

| Source | Kind | Exact text (whitespace normalized) |
|---|---|---|
| `index.html:17` | Text | can you dig it — printable can storage, sized to your shelf |
| `index.html:26` | Text | can you dig it |
| `index.html:27` | Text | Measure the shelf, pick the can, download the plates. Everything runs in your browser. |
| `index.html:28` | Text | Theme |
| `index.html:30` | Text | System |
| `index.html:31` | Text | Light |
| `index.html:32` | Text | Dark |
| `index.html:38` | Text | 1 · Setup |
| `index.html:39` | Text | 2 · Preview |
| `index.html:40` | Text | 3 · Print |
| `index.html:41` | Text | Skip to preview |
| `index.html:45` | Text | Setup |
| `index.html:47` | Text | Organizer |
| `index.html:48` | Text | Can sizes |
| `index.html:50` | Text | One size, automatically arranged |
| `index.html:51` | Text | Different stacks side by side |
| `index.html:52` | Text | Custom rows |
| `index.html:58` | Text | Shelf space |
| `index.html:60` | Text | Width |
| `index.html:60` | Text | mm |
| `index.html:61` | Text | Depth |
| `index.html:61` | Text | mm |
| `index.html:62` | Text | Height |
| `index.html:62` | Text | mm |
| `index.html:63` | Text | Front gap |
| `index.html:63` | Text | mm |
| `index.html:65` | Text | Inside clearances. Depth is front to back and the lane may use all of it; the front gap is what stays free for your hand. |
| `index.html:69` | Text | Can |
| `index.html:71` | Text | Preset |
| `index.html:73` | Text | 12 oz / 355 ml standard |
| `index.html:74` | Text | 330 ml Euro |
| `index.html:75` | Text | 16 oz tallboy |
| `index.html:76` | Text | Slim 250–355 ml |
| `index.html:77` | Text | 7.5–8 oz mini |
| `index.html:78` | Text | Custom |
| `index.html:83` | Text | Diameter |
| `index.html:83` | Text | mm |
| `index.html:84` | Text | Can height |
| `index.html:84` | Text | mm |
| `index.html:89` | Text | Your stacks |
| `index.html:90` | Text | In order from right to left when viewed from the front. Each stack keeps one can size and depth. All dispensing fronts line up. |
| `index.html:91` | Text | Share compatible walls |
| `index.html:92` | Text | Adjacent stacks share a divider only when their supports, tiers and closures match. Different can heights can share; incompatible neighbors keep both walls and their joining keys. |
| `index.html:94` | Text | Drag a Reorder handle, use the ↑ / ↓ buttons, or focus a handle and press the Up / Down arrow keys. |
| `index.html:97` | Text | Add a stack |
| `index.html:98` | Text | Choose 2–8 connected stacks. Depth stays exactly as entered. Automatic tiers use the shelf height; fixed tiers stay exact. Mixed stacks currently need flat bases. |
| `index.html:102` | Text | Your rows |
| `index.html:103` | Text | Rows appear top to bottom, with Row 1 at the bottom. Lane 1 is on the right. Each lane keeps its own can size, depth and dispensing slope; every row feeds separately. |
| `index.html:104` | Text | Share compatible walls within each row |
| `index.html:105` | Text | Compatible neighboring lanes can share a divider. Spread lanes keep separate walls; supported carrier parts connect the rows. |
| `index.html:106` | Text | Cover the top row |
| `index.html:108` | Text | Use Higher / Lower for rows and Left / Right for lanes. Arrow keys also reorder when an action button has focus. Numeric-input arrow keys edit their values. |
| `index.html:111` | Text | Add a row above |
| `index.html:112` | Text | Repetition is explicit; extra shelf height never adds another row. Custom rows use flat bases. Unsupported settings stay editable and need correction before downloading. |
| `index.html:116` | Text | Printer and print settings |
| `index.html:118` | Text | Print settings |
| `index.html:119` | Text | Pick a printer… |
| `index.html:120` | Text | Nozzle |
| `index.html:121` | Text | Process |
| `index.html:122` | Text | Filament |
| `index.html:123` | Text | Translucent PETG settings |
| `index.html:124` | Text | What translucent settings change |
| `index.html:124` | Text | 1 wall, no shells, solid, fan off, 20 mm/s. Slow; a 0.8 mm nozzle is fastest. |
| `index.html:126` | Text | Or load them from a 3MF |
| `index.html:128` | Text | Clear |
| `index.html:130` | Text | Choose a printer above, or enter a custom build volume below. |
| `index.html:132` | Text | Bed width |
| `index.html:132` | Text | mm |
| `index.html:133` | Text | Bed depth |
| `index.html:133` | Text | mm |
| `index.html:134` | Text | Build height |
| `index.html:134` | Text | mm |
| `index.html:139` | Text | Customize |
| `index.html:140` | Text | Feeding and loading |
| `index.html:141` | Text | Include auto-feed layouts |
| `index.html:142` | Text | Cover plate on the top tier |
| `index.html:143` | Text | Load from the back |
| `index.html:145` | Text | Deck slope |
| `index.html:145` | Text | ° |
| `index.html:146` | Text | 3° is intended to help cans roll forward. Lower slopes make shorter tiers; printed friction still needs testing. |
| `index.html:148` | Text | Lip headroom |
| `index.html:150` | Text | 5 |
| `index.html:151` | Text | mm over a can as it comes out over the lip. The tier grows when the slope alone does not give it. |
| `index.html:154` | Text | Appearance |
| `index.html:156` | Text | Design |
| `index.html:158` | Text | Standard |
| `index.html:159` | Text | Minimal filament |
| `index.html:162` | Text | Pattern |
| `index.html:164` | Text | Hex |
| `index.html:165` | Text | Circles |
| `index.html:166` | Text | Kumiko |
| `index.html:167` | Text | Slats |
| `index.html:168` | Text | Breeze block |
| `index.html:173` | Text | Solid walls, no pattern |
| `index.html:175` | Text | Manual cell size |
| `index.html:175` | Text | mm |
| `index.html:176` | Text | Automatic: three rows per wall |
| `index.html:178` | Text | The manual value is used only when Automatic is off. |
| `index.html:180` | Text | Base and connections |
| `index.html:182` | Text | Base |
| `index.html:183` | Text | Flat on the shelf |
| `index.html:184` | Text | 24 mm feet (wire shelves, a lip to clear) |
| `index.html:185` | Text | Gridfinity baseplate |
| `index.html:187` | Text | Magnet pockets (6 × 2 mm) in the feet |
| `index.html:190` | Text | Lane on its cells, across |
| `index.html:191` | Text | Left |
| `index.html:192` | Text | Centred |
| `index.html:193` | Text | Right |
| `index.html:195` | Text | Along |
| `index.html:196` | Text | Front |
| `index.html:197` | Text | Centred |
| `index.html:198` | Text | Back |
| `index.html:202` | Text | Join on top |
| `index.html:203` | Text | Another tier |
| `index.html:204` | Text | Nothing |
| `index.html:208` | Text | Left |
| `index.html:209` | Text | Tongue |
| `index.html:210` | Text | Socket |
| `index.html:211` | Text | Nothing |
| `index.html:213` | Text | Right |
| `index.html:214` | Text | Tongue |
| `index.html:215` | Text | Socket |
| `index.html:216` | Text | Nothing |
| `index.html:219` | Text | Printed snaps and hidden keys hold the assembly together. Choose side connectors for future expansion; units join only when printed from the same settings. A Gridfinity baseplate joins those units instead. |
| `index.html:221` | Text | Advanced fit |
| `index.html:222` | Text | Joint clearance |
| `index.html:227` | Text | 0.00 |
| `index.html:228` | Text | Added to every clearance. Nudge + if joints bind, − if they rattle. |
| `index.html:234` | Text | Preview |
| `index.html:237` | Text | Find a part |
| `index.html:239` | Text | Selected part ID |
| `index.html:239` | Text | Assembly |
| `index.html:240` | Text | Show cans |
| `index.html:241` | Text | Show grid |
| `index.html:242` | Text | Show printer bed |
| `index.html:243` | Text | Pull apart |
| `index.html:244` | Text | Enter your shelf size to begin. |
| `index.html:245` | Text | Share |
| `index.html:250` | Text | Print |
| `index.html:251` | Text | Finish setup to create printable plates. Your printer and all settings stay in Setup. |
| `index.html:251` | Text | Review setup |
| `index.html:255` | Text | Download 3MF project |
| `index.html:256` | Text | Download STL zip |
| `index.html:257` | Text | 3MF opens arranged plates in Bambu Studio or Orca and includes selected or imported print settings when loaded. STL ZIP provides individual part models for other slicers; arrange plates and choose settings there. PETG with 0.20 mm layers is recommended: pins, tabs and ears use whole layers at 0.20 mm, not 0.28 mm. |
| `index.html:265` | Text | Assembly and printed-fit guidance |
| `index.html:266` | Text | Assembly steps |
| `index.html:267` | Text | Decks, walls and covers print flat, face up, without supports. Printed joints and keys need no glue or hardware. |
| `index.html:268` | Text | For split lanes, join the deck sections in order at each T joint. Slide the wall sections onto their hidden keys along the lane, working from one end. |
| `index.html:268` | Text | Snap the joined walls onto the deck ears. Drop the end wall into the side-wall slots and snap it onto the deck. |
| `index.html:268` | Text | Build each tier before adding the next. Join all cover sections on their keys before lowering the joined cover onto the wall pins. Support the loaded organizer underneath. |
| `index.html:269` | Text | Support the bottom when moving a loaded dispenser; print the joint test pieces and qualify a complete lane before loading the full assembly. |
| `index.html:271` | Text | Assembly steps for connected stacks |
| `index.html:272` | Text | Decks, walls and covers print flat, face up, without supports. The joining keys between stacks print standing on their ends, up to 40 mm high. |
| `index.html:273` | Text | Assemble outside the shelf, without cans. For split parts, join the deck sections at every T joint and slide the wall sections onto their hidden keys before snapping the walls onto the decks. |
| `index.html:273` | Text | Join the bottom decks and walls. Feed each boundary’s key segments in from the dispensing front toward the closed rear stop. |
| `index.html:273` | Text | Check both retaining gates have returned behind the last segment, then add the upper tiers and joined covers. Support the loaded organizer underneath. |
| `index.html:274` | Text | Support the bottom when moving a loaded organizer. Printed fit and loaded strength still need qualification; test the printed joints and a complete stack before loading the full organizer. |
| `index.html:276` | Text | Assembly steps for shared walls |
| `index.html:277` | Text | Assemble outside the shelf, without cans, with room above to lower each part. Each shared divider supports both neighboring stacks; keep the parts in their labelled stack and boundary order. |
| `index.html:278` | Text | For long parts, join every deck section at its T joint. Slide the wall sections onto all their hidden keys, and join the cover sections on their keys, before lowering the joined parts. |
| `index.html:278` | Text | Lower and interleave the neighboring decks so their staggered ears line up with the common divider. Lower the neutral shared dividers and outer walls onto the ears, then lower the end walls into the shared slots and snap each onto its deck. |
| `index.html:278` | Text | At boundaries that retain both walls, feed the joining-key segments from the dispensing front toward the closed rear stop. Check both retaining gates have returned behind the last segment. |
| `index.html:278` | Text | Repeat for each tier. Lower each joined cover onto its own catches; adjacent cover fingers interleave over the common wall. Support the loaded organizer underneath. |
| `index.html:279` | Text | Printed fit and loaded strength still need qualification. Test the printed joints and a complete connected assembly before loading the full organizer. |
| `index.html:281` | Text | Assembly steps for custom rows |
| `index.html:282` | Text | Assemble outside the shelf, without cans, starting with Level 1 at the bottom. Keep the labelled level, lane, carrier and docking-shoe parts in their generated order. |
| `index.html:283` | Text | Join each split lane before seating its walls. |
| `index.html:283` | Text | Lower and interleave neighboring decks so their staggered ears line up with the common shared divider. Lower shared dividers and outer walls onto the ears, then lower the end walls into the shared slots and snap each onto its deck. When adding top covers, lower each joined cover onto its own catches; adjacent cover fingers interleave over the common wall. |
| `index.html:283` | Text | At boundaries that retain both walls and have joining keys, feed the key segments from the dispensing front toward the closed rear stop. Check both retaining gates have returned behind the last segment. |
| `index.html:283` | Text | Join each front/rear carrier assembly sideways using its concealed keys before lowering it onto the lower walls. Side insertion is blocked once the carrier is caught. |
| `index.html:283` | Text | Fit every indicated docking shoe, then lower the next row’s decks and walls onto their supports. Leave room above for insertion. Every upper row needs all of its carrier and shoe parts. |
| `index.html:283` | Text | When top covers are requested, join split covers on their hidden keys before lowering them last. Support the organizer underneath whenever moving it. |
| `index.html:284` | Text | Printed fit and loaded behavior still need qualification. Test the printed joints and a complete connected assembly before filling the organizer. |
| `index.html:288` | Text | Source: |
| `index.html:288` | Text | can-you-dig-it |
| `index.html:288` | Text | . |
| `index.html:37` | aria-label | Organizer workflow |
| `index.html:93` | aria-label | Stack order viewed from the front |
| `index.html:107` | aria-label | Row and lane order viewed from the front |
| `index.html:119` | aria-label | Printer |
| `index.html:120` | aria-label | Nozzle |
| `index.html:121` | aria-label | Process |
| `index.html:122` | aria-label | Filament |
| `index.html:235` | aria-label | Organizer preview |
| `index.html:237` | placeholder | Name or part ID |
| `index.html:238` | aria-label | Assembly and parts |
| `index.html:245` | title | Copy a link to this design |

## Generated copy and dynamic-string categories

| Category | Sources | Variable content / wording contract |
|---|---|---|
| Editable row/lane/stack card templates | `src/main.ts:131-142,156-170,346-366` | Static card labels and actions; can preset options clone index.html. IDs and limits are interpolated. |
| Order and layout summaries | `src/main.ts:189-218,319-324,417-424,451-470,686-741` | Canonical row/lane/stack indices; can heights, depth bounds, counts, footprint, slope and appearance selections. |
| Status / recovery | `src/main.ts:38-58,244,482,550,714-728,748-749,820,845,860-865,902,909,922,934,1303-1304,1408,1446,1564-1592,1619-1624` | Error reasons, build/export progress, stale worker outcomes, clipboard result; errors from validator/solver/profile/worker flow into visible text. |
| Part/plate identification | `src/main.ts:939-991,1100-1103` | Manifest part identities become title-cased labels; Level/Lane/Stack prefixes, plate number, part summary, grams, Inspect labels. |
| Results and assumptions | `src/main.ts:1052-1063,1075-1088,1113-1169,1187-1246` | Cans, tiers, dimensions, alignment, loading paths, settings, preview sample, every retained-wall reason, support transition and qualification warning. |
| Print catalogue values | `src/main.ts:1349-1358`; `src/profiles.ts:62-65` | Printer/model/nozzle/process/filament/vendor labels from profiles/index.json; per-profile custom names remain textContent. The generated catalogue is data, not manually authored interface copy. |
| Imported/stored profile messages | `src/main.ts:1275-1287,1303-1304,1369,1408,1433,1456`; `src/profile.ts:33-86` | File name, storage failure, unreadable/missing profile field and fallback context. Profile storage diagnostic strings normally go to console, included below for completeness. |
| Validation messages | `src/validate.ts:10-26,30-42,57-95,99-132,136-183,187-206` | Field labels, bounds, whole-number limits, row/lane context, unsupported schemas/settings. |

### Complete source literal ledger for assigned UI/state modules

To avoid silently omitting words embedded in generated markup, ternaries or error helpers, the following conservative ledger includes **all quoted and template literals** in the four assigned UI/profile modules, including selectors, technical values, module paths and console-only diagnostics. Thus it is a superset of user-facing strings; it is not a claim that every selector/value is visible. A whole template retains its interpolation expressions, including nested literals, so generated static wording is recorded with its originating path/line rather than invented example output. Worker/solver/viewer-provided error and catalogue-data strings are dynamic categories delegated to their owning reviewers.


### src/main.ts

| Source | Literal / whole template |
|---|---|
| `src/main.ts:1` | "./assembly" |
| `src/main.ts:2` | "./estimate" |
| `src/main.ts:3` | "./geometry" |
| `src/main.ts:4` | "./solver" |
| `src/main.ts:5` | "./model" |
| `src/main.ts:6` | "./rows" |
| `src/main.ts:7` | "./viewer" |
| `src/main.ts:8` | "./worker" |
| `src/main.ts:9` | "./export" |
| `src/main.ts:10` | "./profile" |
| `src/main.ts:11` | "./validate" |
| `src/main.ts:12` | "./profiles" |
| `src/main.ts:17` | "form" |
| `src/main.ts:18` | "[data-navigate]" |
| `src/main.ts:19` | "click" |
| `src/main.ts:20` | `${button.dataset.navigate}Heading` |
| `src/main.ts:21` | "start" |
| `src/main.ts:26` | "theme" |
| `src/main.ts:27` | "system" |
| `src/main.ts:28` | "change" |
| `src/main.ts:29` | "system" |
| `src/main.ts:32` | "can-you-dig-it.theme" |
| `src/main.ts:34` | "Could not save the theme; using it for this visit." |
| `src/main.ts:39` | "status" |
| `src/main.ts:39` | "busy" |
| `src/main.ts:40` | "viewerMessage" |
| `src/main.ts:40` | "viewerMessage" |
| `src/main.ts:41` | "printRecovery" |
| `src/main.ts:41` | "p" |
| `src/main.ts:41` | `${text} Review shelf, cans and printer in Setup.` |
| `src/main.ts:49` | "viewer" |
| `src/main.ts:53` | `The 3D view needs WebGL, which this browser does not offer: ${reason(err)}` |
| `src/main.ts:58` | "error" |
| `src/main.ts:58` | `Something went wrong: ${e.message}` |
| `src/main.ts:59` | "unhandledrejection" |
| `src/main.ts:59` | `Something went wrong: ${reason(e.reason)}` |
| `src/main.ts:60` | "showCans" |
| `src/main.ts:60` | "input" |
| `src/main.ts:60` | "change" |
| `src/main.ts:61` | "showGrid" |
| `src/main.ts:61` | "input" |
| `src/main.ts:61` | "change" |
| `src/main.ts:62` | "showBed" |
| `src/main.ts:62` | "input" |
| `src/main.ts:62` | "change" |
| `src/main.ts:63` | "explode" |
| `src/main.ts:63` | "input" |
| `src/main.ts:63` | "input" |
| `src/main.ts:73` | "build" |
| `src/main.ts:73` | "build-mixed" |
| `src/main.ts:73` | "build-rows" |
| `src/main.ts:78` | "buildMode" |
| `src/main.ts:79` | "shareWalls" |
| `src/main.ts:80` | "mixedStacks" |
| `src/main.ts:81` | "preset" |
| `src/main.ts:87` | "rows" |
| `src/main.ts:87` | "rowsShareWalls" |
| `src/main.ts:87` | "rowsTopCover" |
| `src/main.ts:88` | "mixed" |
| `src/main.ts:88` | "shareWalls" |
| `src/main.ts:90` | "; " |
| `src/main.ts:93` | "mode" |
| `src/main.ts:93` | "mixed" |
| `src/main.ts:94` | "mode" |
| `src/main.ts:94` | "rows" |
| `src/main.ts:96` | "customRows" |
| `src/main.ts:97` | "rowsShareWalls" |
| `src/main.ts:98` | "rowsTopCover" |
| `src/main.ts:100` | ":scope > .custom-row-card" |
| `src/main.ts:101` | "[data-row-lanes]" |
| `src/main.ts:103` | "d" |
| `src/main.ts:103` | "front" |
| `src/main.ts:107` | "auto" |
| `src/main.ts:107` | "auto" |
| `src/main.ts:107` | "centre" |
| `src/main.ts:111` | `[data-row-field="${name}"]` |
| `src/main.ts:113` | "laneCount" |
| `src/main.ts:115` | `Row ${rowIndex + 1}: lane count must be a whole number from 1 to ${INDEPENDENT_ROWS_LIMITS.lanesPerRow}` |
| `src/main.ts:116` | `Row ${rowIndex + 1}: lane count does not match its editable lanes` |
| `src/main.ts:117` | `${name}Mode` |
| `src/main.ts:117` | "auto" |
| `src/main.ts:117` | "auto" |
| `src/main.ts:119` | `[data-lane-field="${name}"]` |
| `src/main.ts:120` | "canDiameter" |
| `src/main.ts:120` | "canHeight" |
| `src/main.ts:120` | "depth" |
| `src/main.ts:120` | "slope" |
| `src/main.ts:120` | "lipGap" |
| `src/main.ts:121` | "repeat" |
| `src/main.ts:121` | "rowHeight" |
| `src/main.ts:121` | "rowSpan" |
| `src/main.ts:122` | "alignment" |
| `src/main.ts:122` | "rearLoad" |
| `src/main.ts:127` | '[data-lane-field="depth"]' |
| `src/main.ts:130` | "section" |
| `src/main.ts:130` | "custom-lane-card" |
| `src/main.ts:131` | `<h4></h4><label>Can preset<select data-lane-field="preset"></select></label><div class="dims"> ↵     <label>Can diameter<input data-lane-field="canDiameter" type="number" min="20" max="200" step="0.1"><span>mm</span></label> ↵     <label>Can height<input data-lane-field="canHeight" type="number" min="40" max="400" step="0.1"><span>mm</span></label> ↵     <label>Exact depth<input data-lane-field="depth" type="number" min="50" max="2000" step="0.1"><span>mm</span></label> ↵     <label>Deck slope<input data-lane-field="slope" type="number" min="0" max="10" step="0.5"><span>°</span></label> ↵     <label>Lip headroom<input data-lane-field="lipGap" type="number" min="0" max="20" step="0.1"><span>mm</span></label></div> ↵     <p class="hint" data-lane-resolution></p><div class="custom-lane-actions"> ↵     <button type="button" class="stack-action" data-lane-action="left">← Left</button><button type="button" class="stack-action" data-lane-action="right">Right →</button> ↵     <button type="button" class="stack-action" data-lane-action="duplicate">Duplicate</button><button type="button" class="stack-action" data-lane-action="remove">Remove</button></div>` |
| `src/main.ts:140` | '[data-lane-field="preset"]' |
| `src/main.ts:142` | `${request.canDiameter},${request.canHeight}` |
| `src/main.ts:142` | "custom" |
| `src/main.ts:143` | "canDiameter" |
| `src/main.ts:143` | "canHeight" |
| `src/main.ts:143` | "depth" |
| `src/main.ts:143` | "slope" |
| `src/main.ts:143` | "lipGap" |
| `src/main.ts:144` | `[data-lane-field="${field}"]` |
| `src/main.ts:145` | "[data-row-lanes]" |
| `src/main.ts:146` | '[data-row-field="laneCount"]' |
| `src/main.ts:152` | '[data-lane-field="depth"]' |
| `src/main.ts:155` | "section" |
| `src/main.ts:155` | "custom-row-card" |
| `src/main.ts:156` | `<h3 tabindex="-1"></h3><div class="custom-row-actions"> ↵     <button type="button" class="stack-action" data-row-action="higher">↑ Higher</button><button type="button" class="stack-action" data-row-action="lower">↓ Lower</button> ↵     <button type="button" class="stack-action" data-row-action="duplicate">Duplicate row</button><button type="button" class="stack-action" data-row-action="remove">Remove row</button></div> ↵     <div class="dims"> ↵     <label>Lane count<input data-row-field="laneCount" type="number" min="1" max="${INDEPENDENT_ROWS_LIMITS.lanesPerRow}" step="1"></label> ↵     <label>Repeat this row<input data-row-field="repeat" type="number" min="1" max="${INDEPENDENT_ROWS_LIMITS.repetitions}" step="1"></label> ↵     <label>Row height<select data-row-field="rowHeightMode"><option value="auto">Automatic</option><option value="fixed">Exact</option></select></label> ↵     <label data-row-height-fixed>Exact row height<input data-row-field="rowHeight" type="number" min="0.1" max="2000" step="0.1"><span>mm</span></label> ↵     <label>Row span<select data-row-field="rowSpanMode"><option value="auto">Compact</option><option value="fixed">Exact</option></select></label> ↵     <label data-row-span-fixed>Exact row span<input data-row-field="rowSpan" type="number" min="0.1" max="2000" step="0.1"><span>mm</span></label> ↵     <label>Alignment<select data-row-field="alignment"><option value="left">Left</option><option value="centre">Centred</option><option value="right">Right</option></select></label></div> ↵     <label class="check"><input data-row-field="rearLoad" type="checkbox"> Load this row from the back</label> ↵     <p class="hint">Automatic height uses this row’s tallest lane. A larger span creates empty gaps between complete lanes.</p> ↵     <p class="hint" data-row-resolution></p><div class="custom-row-lanes" data-row-lanes></div> ↵     <button type="button" class="stack-action" data-row-action="add-lane">Add a lane on the left</button>` |
| `src/main.ts:171` | "repeat" |
| `src/main.ts:171` | "alignment" |
| `src/main.ts:172` | `[data-row-field="${name}"]` |
| `src/main.ts:173` | "rowHeight" |
| `src/main.ts:173` | "rowSpan" |
| `src/main.ts:174` | `[data-row-field="${name}Mode"]` |
| `src/main.ts:174` | "auto" |
| `src/main.ts:174` | "auto" |
| `src/main.ts:174` | "fixed" |
| `src/main.ts:175` | `[data-row-field="${name}"]` |
| `src/main.ts:175` | "auto" |
| `src/main.ts:175` | "rowHeight" |
| `src/main.ts:175` | "100" |
| `src/main.ts:175` | "420" |
| `src/main.ts:177` | '[data-row-field="rearLoad"]' |
| `src/main.ts:189` | "h3" |
| `src/main.ts:189` | `Row ${rowIndex + 1}${rowIndex === 0 ? " · bottom" : rowIndex === rows.length - 1 ? " · top" : ""}` |
| `src/main.ts:190` | "higher" |
| `src/main.ts:190` | "lower" |
| `src/main.ts:190` | "duplicate" |
| `src/main.ts:190` | "remove" |
| `src/main.ts:190` | "add-lane" |
| `src/main.ts:191` | `[data-row-action="${action}"]` |
| `src/main.ts:192` | "higher" |
| `src/main.ts:192` | "lower" |
| `src/main.ts:193` | "remove" |
| `src/main.ts:193` | "duplicate" |
| `src/main.ts:195` | "aria-label" |
| `src/main.ts:195` | `${action === "higher" ? "Move higher" : action === "lower" ? "Move lower" : action === "duplicate" ? "Duplicate" : action === "remove" ? "Remove" : "Add a lane to"} row ${rowIndex + 1}` |
| `src/main.ts:199` | "h4" |
| `src/main.ts:199` | `Lane ${laneIndex + 1}${laneIndex === 0 ? " · right" : laneIndex === lanes.length - 1 ? " · left" : ""}` |
| `src/main.ts:200` | "left" |
| `src/main.ts:200` | "right" |
| `src/main.ts:200` | "duplicate" |
| `src/main.ts:200` | "remove" |
| `src/main.ts:201` | `[data-lane-action="${action}"]` |
| `src/main.ts:202` | "left" |
| `src/main.ts:202` | "right" |
| `src/main.ts:203` | "duplicate" |
| `src/main.ts:204` | "aria-label" |
| `src/main.ts:204` | `${action === "left" \|\| action === "right" ? `Move ${action}` : action === "duplicate" ? "Duplicate" : "Remove"} lane ${laneIndex + 1} in row ${rowIndex + 1}` |
| `src/main.ts:208` | "addIndependentRow" |
| `src/main.ts:212` | "independentRowOrder" |
| `src/main.ts:215` | "div" |
| `src/main.ts:215` | "custom-row-band" |
| `src/main.ts:216` | "strong" |
| `src/main.ts:216` | `Row ${rowIndex + 1}` |
| `src/main.ts:218` | "span" |
| `src/main.ts:219` | `${lane.querySelector<HTMLInputElement>('[data-lane-field="canHeight"]')!.value} mm` |
| `src/main.ts:223` | "[data-row-height-fixed]" |
| `src/main.ts:223` | '[data-row-field="rowHeightMode"]' |
| `src/main.ts:223` | "auto" |
| `src/main.ts:224` | "[data-row-span-fixed]" |
| `src/main.ts:224` | '[data-row-field="rowSpanMode"]' |
| `src/main.ts:224` | "auto" |
| `src/main.ts:229` | "input,select" |
| `src/main.ts:230` | "input,select" |
| `src/main.ts:232` | "checkbox" |
| `src/main.ts:242` | "button:not([disabled])" |
| `src/main.ts:243` | "nearest" |
| `src/main.ts:244` | "independentRowOrderStatus" |
| `src/main.ts:244` | "Row and lane order updated. Row 1 is at the bottom; Lane 1 is on the right." |
| `src/main.ts:247` | "addIndependentRow" |
| `src/main.ts:247` | "click" |
| `src/main.ts:251` | "click" |
| `src/main.ts:252` | "[data-row-action],[data-lane-action]" |
| `src/main.ts:254` | ".custom-row-card" |
| `src/main.ts:254` | ".custom-lane-card" |
| `src/main.ts:256` | "higher" |
| `src/main.ts:256` | "left" |
| `src/main.ts:257` | "lower" |
| `src/main.ts:257` | "right" |
| `src/main.ts:258` | "duplicate" |
| `src/main.ts:259` | "remove" |
| `src/main.ts:260` | "add-lane" |
| `src/main.ts:261` | '[data-row-field="laneCount"]' |
| `src/main.ts:264` | "keydown" |
| `src/main.ts:266` | "[data-row-action],[data-lane-action]" |
| `src/main.ts:268` | ".custom-lane-card" |
| `src/main.ts:268` | ".custom-row-card" |
| `src/main.ts:269` | "ArrowLeft" |
| `src/main.ts:269` | "ArrowUp" |
| `src/main.ts:270` | "ArrowRight" |
| `src/main.ts:270` | "ArrowDown" |
| `src/main.ts:275` | ".custom-lane-card" |
| `src/main.ts:277` | "preset" |
| `src/main.ts:277` | "custom" |
| `src/main.ts:278` | "," |
| `src/main.ts:279` | '[data-lane-field="canDiameter"]' |
| `src/main.ts:280` | '[data-lane-field="canHeight"]' |
| `src/main.ts:281` | "canDiameter" |
| `src/main.ts:281` | "canHeight" |
| `src/main.ts:282` | '[data-lane-field="preset"]' |
| `src/main.ts:282` | "custom" |
| `src/main.ts:284` | "laneCount" |
| `src/main.ts:285` | ".custom-row-card" |
| `src/main.ts:298` | "cascade" |
| `src/main.ts:298` | "slope" |
| `src/main.ts:298` | "lipGap" |
| `src/main.ts:299` | "cover" |
| `src/main.ts:299` | "rearLoad" |
| `src/main.ts:299` | "stackable" |
| `src/main.ts:299` | "on" |
| `src/main.ts:301` | "auto" |
| `src/main.ts:303` | ".stack-card" |
| `src/main.ts:307` | `[data-stack-field="${field}"]` |
| `src/main.ts:308` | `[data-stack-field="${field}"]` |
| `src/main.ts:309` | "canDiameter" |
| `src/main.ts:309` | "canHeight" |
| `src/main.ts:310` | "depth" |
| `src/main.ts:310` | "tierMode" |
| `src/main.ts:310` | "auto" |
| `src/main.ts:310` | "auto" |
| `src/main.ts:310` | "tiers" |
| `src/main.ts:311` | "cascade" |
| `src/main.ts:311` | "slope" |
| `src/main.ts:311` | "lipGap" |
| `src/main.ts:312` | "cover" |
| `src/main.ts:312` | "rearLoad" |
| `src/main.ts:312` | "stackable" |
| `src/main.ts:319` | "h3" |
| `src/main.ts:319` | `Stack ${index + 1}` |
| `src/main.ts:320` | "[data-stack-handle]" |
| `src/main.ts:320` | "aria-label" |
| `src/main.ts:320` | `Reorder stack ${index + 1}` |
| `src/main.ts:321` | "earlier" |
| `src/main.ts:321` | "later" |
| `src/main.ts:321` | "duplicate" |
| `src/main.ts:321` | "remove" |
| `src/main.ts:322` | `[data-stack-action="${action}"]` |
| `src/main.ts:323` | "earlier" |
| `src/main.ts:323` | "later" |
| `src/main.ts:323` | "duplicate" |
| `src/main.ts:324` | "aria-label" |
| `src/main.ts:324` | "earlier" |
| `src/main.ts:324` | `Move stack ${index + 1} up` |
| `src/main.ts:324` | "later" |
| `src/main.ts:324` | `Move stack ${index + 1} down` |
| `src/main.ts:324` | `${button.textContent} stack ${index + 1}` |
| `src/main.ts:326` | '[data-stack-field="tierMode"]' |
| `src/main.ts:326` | "auto" |
| `src/main.ts:327` | ".fixed-tiers" |
| `src/main.ts:328` | '[data-stack-field="tiers"]' |
| `src/main.ts:329` | '[data-stack-field="cascade"]' |
| `src/main.ts:334` | "true" |
| `src/main.ts:338` | "[data-stack-feeding-note]" |
| `src/main.ts:340` | "addStack" |
| `src/main.ts:345` | "section" |
| `src/main.ts:345` | "stack-card" |
| `src/main.ts:346` | `<div class="stack-heading"><h3></h3><button type="button" class="stack-action stack-handle" data-stack-handle aria-describedby="stackReorderHint">⠿ Reorder</button></div><div class="row"><label class="grow">Can preset<select data-stack-field="preset"></select></label></div><div class="dims"> ↵     <label>Can diameter<input data-stack-field="canDiameter" type="number" min="20" max="200" step="0.1"><span>mm</span></label> ↵     <label>Can height<input data-stack-field="canHeight" type="number" min="40" max="400" step="0.1"><span>mm</span></label> ↵     <label class="stack-depth">Container depth<input data-stack-field="depth" aria-label="Container depth" type="range" min="50" max="2000" step="0.1"><output data-stack-depth-value></output><small class="hint" data-stack-depth-bounds></small></label> ↵     <label>Tiers<select data-stack-field="tierMode"><option value="auto">Automatic</option><option value="fixed">Fixed</option></select></label> ↵     <label class="fixed-tiers">Tier count<input data-stack-field="tiers" type="number" min="1" step="1"></label> ↵     </div><p class="stack-position hint"></p><details class="stack-options"><summary>Stack options<span class="option-state"></span></summary> ↵     <div class="dims"> ↵     <label>Deck slope<input data-stack-field="slope" type="number" min="0" max="10" step="0.5"><span>°</span></label> ↵     <label>Lip headroom<input data-stack-field="lipGap" type="number" min="0" max="20" step="1"><span>mm</span></label> ↵     </div> ↵     <label class="check"><input data-stack-field="cascade" type="checkbox"> Auto-feed between tiers</label> ↵     <small class="hint" data-stack-feeding-note hidden>A single tier loads from the front. Auto-feed between tiers requires at least two tiers.</small> ↵     <label class="check"><input data-stack-field="cover" type="checkbox"> Cover on the top tier</label> ↵     <label class="check"><input data-stack-field="rearLoad" type="checkbox"> Load from the back</label> ↵     <label class="check"><input data-stack-field="stackable" type="checkbox"> Join another tier on top</label> ↵     </details><div class="stack-actions"> ↵     <button type="button" class="stack-action" data-stack-action="duplicate">Duplicate</button> ↵     <button type="button" class="stack-action" data-stack-action="earlier">↑ Move up</button> ↵     <button type="button" class="stack-action" data-stack-action="later">↓ Move down</button> ↵     <button type="button" class="stack-action" data-stack-action="remove">Remove</button></div>` |
| `src/main.ts:367` | "canDiameter" |
| `src/main.ts:367` | "canHeight" |
| `src/main.ts:367` | "depth" |
| `src/main.ts:367` | `[data-stack-field="${field}"]` |
| `src/main.ts:368` | '[data-stack-field="preset"]' |
| `src/main.ts:371` | "," |
| `src/main.ts:373` | "custom" |
| `src/main.ts:374` | '[data-stack-field="tierMode"]' |
| `src/main.ts:374` | "auto" |
| `src/main.ts:374` | "auto" |
| `src/main.ts:374` | "fixed" |
| `src/main.ts:375` | '[data-stack-field="tiers"]' |
| `src/main.ts:375` | "auto" |
| `src/main.ts:375` | "2" |
| `src/main.ts:377` | "slope" |
| `src/main.ts:377` | "lipGap" |
| `src/main.ts:377` | `[data-stack-field="${field}"]` |
| `src/main.ts:378` | "cascade" |
| `src/main.ts:378` | "cover" |
| `src/main.ts:378` | "rearLoad" |
| `src/main.ts:378` | "stackable" |
| `src/main.ts:378` | `[data-stack-field="${field}"]` |
| `src/main.ts:390` | "mixed" |
| `src/main.ts:390` | "rows" |
| `src/main.ts:394` | "uniformCan" |
| `src/main.ts:395` | "mixedEditor" |
| `src/main.ts:396` | "rowsEditor" |
| `src/main.ts:397` | "baseOptions" |
| `src/main.ts:398` | "outerJoins" |
| `src/main.ts:399` | "outerJoinsHint" |
| `src/main.ts:400` | "gridAlignment" |
| `src/main.ts:401` | "uniformAssembly" |
| `src/main.ts:402` | "mixedAssembly" |
| `src/main.ts:403` | "sharedWallAssembly" |
| `src/main.ts:404` | "rowsAssembly" |
| `src/main.ts:405` | "sharedCascade" |
| `src/main.ts:405` | "sharedCover" |
| `src/main.ts:405` | "sharedRearLoad" |
| `src/main.ts:405` | "sharedSlope" |
| `src/main.ts:405` | "sharedLipGap" |
| `src/main.ts:405` | "sharedStackable" |
| `src/main.ts:406` | "optionsLegend" |
| `src/main.ts:406` | "Customize all rows" |
| `src/main.ts:406` | "Customize all stacks" |
| `src/main.ts:406` | "Customize" |
| `src/main.ts:407` | "feedingOptions" |
| `src/main.ts:413` | "mixedOrder" |
| `src/main.ts:415` | "span" |
| `src/main.ts:416` | "strong" |
| `src/main.ts:417` | "small" |
| `src/main.ts:417` | `${row.querySelector<HTMLInputElement>('[data-stack-field="canHeight"]')!.value} mm` |
| `src/main.ts:421` | `[data-stack-field="${field}"]` |
| `src/main.ts:422` | "[data-stack-depth-value]" |
| `src/main.ts:422` | `${value("depth").value} mm` |
| `src/main.ts:423` | ".stack-position" |
| `src/main.ts:423` | "Rightmost stack in the front view" |
| `src/main.ts:423` | "Leftmost stack in the front view" |
| `src/main.ts:423` | `Front view: ${index + 1} from the right` |
| `src/main.ts:424` | ".option-state" |
| `src/main.ts:424` | `${value("slope").value}° slope · ${value("lipGap").value} mm headroom · ${value("cascade").checked ? "auto-feed" : "separate tiers"} · ${value("cover").checked ? "covered" : "uncovered"}${value("rearLoad").checked ? " · rear loading" : ""}${value("stackable").checked ? " · joins on top" : ""}` |
| `src/main.ts:429` | "d" |
| `src/main.ts:430` | "front" |
| `src/main.ts:431` | "fit" |
| `src/main.ts:433` | '[data-stack-field="depth"]' |
| `src/main.ts:434` | '[data-stack-field="canDiameter"]' |
| `src/main.ts:435` | "[data-stack-depth-bounds]" |
| `src/main.ts:437` | "d" |
| `src/main.ts:437` | "front" |
| `src/main.ts:437` | "canD" |
| `src/main.ts:439` | "Enter a valid shelf depth, front gap and can diameter to adjust depth." |
| `src/main.ts:442` | '[data-stack-field="cascade"]' |
| `src/main.ts:450` | "aria-valuetext" |
| `src/main.ts:450` | `${depth.value} millimetres` |
| `src/main.ts:452` | `Needs at least ${minimum} mm; only ${maximum} mm is available after the front gap.` |
| `src/main.ts:453` | `One-can minimum ${minimum} mm · Shelf limit ${maximum} mm` |
| `src/main.ts:461` | "feedingSummary" |
| `src/main.ts:461` | `${checked("cascade") ? "Auto-feed alternatives" : "Separate tiers"} · ${checked("cover") ? "covered" : "uncovered"}${checked("rearLoad") ? " · rear loading" : ""} · ${value("slope")}°` |
| `src/main.ts:462` | "pattern" |
| `src/main.ts:463` | "appearanceSummary" |
| `src/main.ts:463` | `${value("design") === "minimal" ? "Minimal filament" : "Standard"} · ${checked("solid") ? "solid walls" : pattern.selectedOptions[0]?.textContent ?? "Choose a pattern"} · ${checked("hexAuto") ? "automatic cells" : `${value("hexR")} mm cells`}` |
| `src/main.ts:464` | "hexR" |
| `src/main.ts:464` | "hexAuto" |
| `src/main.ts:465` | "patternSample" |
| `src/main.ts:465` | "solid" |
| `src/main.ts:465` | "solid" |
| `src/main.ts:465` | "pattern" |
| `src/main.ts:466` | "base" |
| `src/main.ts:467` | "baseSummary" |
| `src/main.ts:467` | `${standsOn === "flat" ? "Flat on shelf" : standsOn === "feet" ? "24 mm feet" : "Gridfinity"}${checked("magnets") && standsOn !== "flat" ? " · magnet pockets" : ""}` |
| `src/main.ts:468` | "gridAlignment" |
| `src/main.ts:468` | "mixed" |
| `src/main.ts:468` | "rows" |
| `src/main.ts:468` | "gridfinity" |
| `src/main.ts:469` | "magnets" |
| `src/main.ts:469` | "label" |
| `src/main.ts:469` | "flat" |
| `src/main.ts:470` | "fitSummary" |
| `src/main.ts:470` | `${Number(value("fit")).toFixed(2)} mm added clearance` |
| `src/main.ts:482` | "stackOrderStatus" |
| `src/main.ts:482` | `Stack moved to position ${stackRows().indexOf(row) + 1} of ${stackRows().length}.` |
| `src/main.ts:490` | "[data-stack-handle]" |
| `src/main.ts:496` | "earlier" |
| `src/main.ts:496` | "later" |
| `src/main.ts:497` | "earlier" |
| `src/main.ts:499` | "earlier" |
| `src/main.ts:500` | "nearest" |
| `src/main.ts:503` | "keydown" |
| `src/main.ts:504` | "[data-stack-handle]" |
| `src/main.ts:505` | "ArrowUp" |
| `src/main.ts:505` | "ArrowDown" |
| `src/main.ts:508` | ".stack-card" |
| `src/main.ts:508` | "ArrowUp" |
| `src/main.ts:508` | "earlier" |
| `src/main.ts:508` | "later" |
| `src/main.ts:543` | "is-dragging" |
| `src/main.ts:550` | "stackOrderStatus" |
| `src/main.ts:550` | "Stack move cancelled." |
| `src/main.ts:552` | "[data-stack-handle]" |
| `src/main.ts:555` | "pointerdown" |
| `src/main.ts:556` | "[data-stack-handle]" |
| `src/main.ts:560` | ".stack-card" |
| `src/main.ts:565` | "pointermove" |
| `src/main.ts:570` | "is-dragging" |
| `src/main.ts:574` | "pointerup" |
| `src/main.ts:583` | "pointercancel" |
| `src/main.ts:586` | "lostpointercapture" |
| `src/main.ts:587` | "keydown" |
| `src/main.ts:588` | "Escape" |
| `src/main.ts:590` | "blur" |
| `src/main.ts:592` | "addStack" |
| `src/main.ts:592` | "click" |
| `src/main.ts:596` | "click" |
| `src/main.ts:597` | "[data-stack-action]" |
| `src/main.ts:599` | ".stack-card" |
| `src/main.ts:601` | "earlier" |
| `src/main.ts:601` | "later" |
| `src/main.ts:602` | "remove" |
| `src/main.ts:603` | "duplicate" |
| `src/main.ts:605` | "[data-stack-field]" |
| `src/main.ts:606` | "[data-stack-field]" |
| `src/main.ts:608` | "checkbox" |
| `src/main.ts:625` | "input" |
| `src/main.ts:628` | ".profile" |
| `src/main.ts:629` | "#customRows" |
| `src/main.ts:630` | ".stack-card" |
| `src/main.ts:632` | '[data-stack-field="preset"]' |
| `src/main.ts:633` | "preset" |
| `src/main.ts:633` | "custom" |
| `src/main.ts:634` | "," |
| `src/main.ts:635` | '[data-stack-field="canDiameter"]' |
| `src/main.ts:636` | '[data-stack-field="canHeight"]' |
| `src/main.ts:637` | "canDiameter" |
| `src/main.ts:637` | "canHeight" |
| `src/main.ts:638` | "custom" |
| `src/main.ts:641` | "preset" |
| `src/main.ts:642` | "custom" |
| `src/main.ts:643` | "," |
| `src/main.ts:644` | "canD" |
| `src/main.ts:645` | "canL" |
| `src/main.ts:647` | "canD" |
| `src/main.ts:647` | "canL" |
| `src/main.ts:648` | "preset" |
| `src/main.ts:648` | "custom" |
| `src/main.ts:650` | "fit" |
| `src/main.ts:650` | "fitOut" |
| `src/main.ts:651` | "lipGap" |
| `src/main.ts:651` | "lipGapOut" |
| `src/main.ts:652` | "base" |
| `src/main.ts:654` | "buildMode" |
| `src/main.ts:658` | "tierMode" |
| `src/main.ts:658` | "tiers" |
| `src/main.ts:664` | "base" |
| `src/main.ts:664` | "gridfinity" |
| `src/main.ts:665` | "left" |
| `src/main.ts:665` | "right" |
| `src/main.ts:667` | "submit" |
| `src/main.ts:673` | "mixed" |
| `src/main.ts:674` | "rows" |
| `src/main.ts:677` | "rows" |
| `src/main.ts:685` | "layouts" |
| `src/main.ts:686` | "h2" |
| `src/main.ts:686` | "Your custom rows" |
| `src/main.ts:687` | "p" |
| `src/main.ts:687` | "hint" |
| `src/main.ts:688` | `${layout.rows.length} rows · ${layout.cans} cans · ${layout.footprint.map(dimension => dimension.toFixed(1)).join(" × ")} mm` |
| `src/main.ts:693` | "mixed" |
| `src/main.ts:700` | "layouts" |
| `src/main.ts:701` | "h2" |
| `src/main.ts:701` | "Your connected organizer" |
| `src/main.ts:702` | "p" |
| `src/main.ts:702` | "hint" |
| `src/main.ts:703` | `${layout.stacks.length} stacks · ${layout.cans} cans · ${layout.footprint.map((dimension) => dimension.toFixed(1)).join(" × ")} mm` |
| `src/main.ts:714` | "Check your numbers" |
| `src/main.ts:719` | "layouts" |
| `src/main.ts:720` | "" |
| `src/main.ts:725` | `Nothing fits. Usable depth is ${usableDepth.toFixed(0)} mm after the front gap; lanes need at least 120 mm. Increase shelf depth or reduce the front gap.` |
| `src/main.ts:726` | `Nothing fits. A single lane needs ${need.w.toFixed(0)} mm of width and ${need.h.toFixed(0)} mm of height. Check usable shelf depth (${usableDepth.toFixed(0)} mm), front gap and printer build volume too.` |
| `src/main.ts:727` | `<p class="empty">${nothing}</p>` |
| `src/main.ts:732` | "h2" |
| `src/main.ts:732` | "Layouts that fit" |
| `src/main.ts:735` | "button" |
| `src/main.ts:736` | "button" |
| `src/main.ts:736` | "layout" |
| `src/main.ts:736` | "aria-pressed" |
| `src/main.ts:738` | "cascade" |
| `src/main.ts:738` | `${d.nBottom} on the bottom deck, ${d.n} per upper deck` |
| `src/main.ts:738` | `${d.n} per deck` |
| `src/main.ts:739` | `<span class="cans">${l.cans}<small>cans</small></span> ↵       <span class="line">${l.options.lanesWide} lane${l.options.lanesWide > 1 ? "s" : ""} wide × ${l.options.tiers} tier${l.options.tiers > 1 ? "s" : ""}, ${l.style === "cascade" ? "auto-feed" : "flat"}</span> ↵       <span class="line muted">${l.footprint.map((v) => v.toFixed(0)).join(" × ")} mm · ${perDeck} · ~${(l.gramsEst / 1000).toFixed(1)} kg</span>` |
| `src/main.ts:742` | "click" |
| `src/main.ts:742` | ".layout" |
| `src/main.ts:742` | "aria-pressed" |
| `src/main.ts:742` | "false" |
| `src/main.ts:742` | "aria-pressed" |
| `src/main.ts:742` | "true" |
| `src/main.ts:748` | "Check your design" |
| `src/main.ts:749` | `${prefix}: ${message}` |
| `src/main.ts:750` | "layouts" |
| `src/main.ts:755` | "viewerMessage" |
| `src/main.ts:757` | "shared" |
| `src/main.ts:758` | "sharedWallAssembly" |
| `src/main.ts:759` | "mixedAssembly" |
| `src/main.ts:760` | "rowsAssembly" |
| `src/main.ts:762` | "rowsAssembly" |
| `src/main.ts:762` | '[data-row-assembly="connections"]' |
| `src/main.ts:763` | "rowsAssembly" |
| `src/main.ts:763` | '[data-row-assembly="shared"]' |
| `src/main.ts:763` | "shared" |
| `src/main.ts:765` | "rowsAssembly" |
| `src/main.ts:765` | '[data-row-assembly="transitions"]' |
| `src/main.ts:790` | "sharedWallAssembly" |
| `src/main.ts:791` | "mixedAssembly" |
| `src/main.ts:791` | "mixed" |
| `src/main.ts:792` | "rowsAssembly" |
| `src/main.ts:792` | "rows" |
| `src/main.ts:793` | "rowsAssembly" |
| `src/main.ts:793` | "[data-row-assembly]" |
| `src/main.ts:794` | "dl3mf" |
| `src/main.ts:794` | "dlstl" |
| `src/main.ts:795` | "results" |
| `src/main.ts:796` | "printRecovery" |
| `src/main.ts:797` | "tabs" |
| `src/main.ts:797` | "" |
| `src/main.ts:798` | "assemblyParts" |
| `src/main.ts:799` | "partIdentifier" |
| `src/main.ts:799` | "No part selected" |
| `src/main.ts:800` | "viewer" |
| `src/main.ts:800` | "aria-labelledby" |
| `src/main.ts:801` | "viewer" |
| `src/main.ts:801` | "aria-label" |
| `src/main.ts:801` | "Organizer preview" |
| `src/main.ts:802` | "showCans" |
| `src/main.ts:802` | "explode" |
| `src/main.ts:802` | "showGrid" |
| `src/main.ts:802` | "showBed" |
| `src/main.ts:804` | "viewerMessage" |
| `src/main.ts:804` | "status" |
| `src/main.ts:805` | "viewerMessage" |
| `src/main.ts:811` | "dl3mf" |
| `src/main.ts:811` | "dlstl" |
| `src/main.ts:820` | "Building parts…" |
| `src/main.ts:823` | "build-rows" |
| `src/main.ts:825` | "build-mixed" |
| `src/main.ts:826` | "build" |
| `src/main.ts:842` | "worker.js" |
| `src/main.ts:842` | "module" |
| `src/main.ts:845` | "The geometry engine sent something unreadable - reload the page." |
| `src/main.ts:853` | "error" |
| `src/main.ts:860` | `the geometry kernel aborted on ${r.of} #${r.id} (${r.message}); started a fresh worker` |
| `src/main.ts:864` | `The geometry engine crashed twice building this layout: ${r.message}` |
| `src/main.ts:873` | "built" |
| `src/main.ts:873` | "error" |
| `src/main.ts:873` | "build" |
| `src/main.ts:873` | "build-mixed" |
| `src/main.ts:873` | "build-rows" |
| `src/main.ts:875` | "error" |
| `src/main.ts:877` | "estimated" |
| `src/main.ts:885` | "error" |
| `src/main.ts:886` | "export" |
| `src/main.ts:887` | `superseded export #${r.id} failed: ${r.message}` |
| `src/main.ts:889` | "estimate" |
| `src/main.ts:897` | "build" |
| `src/main.ts:897` | "build-mixed" |
| `src/main.ts:897` | "build-rows" |
| `src/main.ts:897` | `superseded build #${r.id} failed: ${r.message}` |
| `src/main.ts:901` | "build" |
| `src/main.ts:901` | "build-mixed" |
| `src/main.ts:901` | "build-rows" |
| `src/main.ts:902` | `Something went wrong: ${r.message}` |
| `src/main.ts:905` | "file" |
| `src/main.ts:909` | "Download ready." |
| `src/main.ts:911` | `dropped a superseded ${r.name} export (#${r.id}, now on #${exportId})` |
| `src/main.ts:921` | "assembly" |
| `src/main.ts:922` | `${built.layout.cans} cans · ${r.nplates} plates · ~${(totalGrams(r.parts) / 1000).toFixed(2)} kg · built in ${(r.ms / 1000).toFixed(1)} s` |
| `src/main.ts:934` | `The geometry engine failed to start (${e.message \|\| "no detail"}) - reload the page.` |
| `src/main.ts:940` | "Level $1 · Lane $2 · " |
| `src/main.ts:940` | "Level $1 · " |
| `src/main.ts:940` | "Transition $1 · " |
| `src/main.ts:940` | "Stack $1 · " |
| `src/main.ts:940` | " " |
| `src/main.ts:944` | "partSearch" |
| `src/main.ts:945` | "tabs" |
| `src/main.ts:945` | "button" |
| `src/main.ts:946` | "assembly" |
| `src/main.ts:946` | `${button.textContent} ${button.dataset.key}` |
| `src/main.ts:947` | "aria-selected" |
| `src/main.ts:947` | "true" |
| `src/main.ts:951` | "partSearch" |
| `src/main.ts:951` | "input" |
| `src/main.ts:952` | "tabs" |
| `src/main.ts:952` | "keydown" |
| `src/main.ts:953` | "ArrowLeft" |
| `src/main.ts:953` | "ArrowRight" |
| `src/main.ts:953` | "Home" |
| `src/main.ts:953` | "End" |
| `src/main.ts:954` | "tabs" |
| `src/main.ts:954` | "button" |
| `src/main.ts:958` | "Home" |
| `src/main.ts:958` | "End" |
| `src/main.ts:958` | "ArrowRight" |
| `src/main.ts:959` | "nearest" |
| `src/main.ts:959` | "nearest" |
| `src/main.ts:963` | "tabs" |
| `src/main.ts:964` | "partSearch" |
| `src/main.ts:964` | "" |
| `src/main.ts:966` | "button" |
| `src/main.ts:966` | "button" |
| `src/main.ts:967` | `previewTab-${tabs.children.length}` |
| `src/main.ts:967` | "role" |
| `src/main.ts:967` | "tab" |
| `src/main.ts:967` | "aria-controls" |
| `src/main.ts:967` | "viewer" |
| `src/main.ts:968` | "click" |
| `src/main.ts:970` | "assembly" |
| `src/main.ts:970` | "Assembly" |
| `src/main.ts:971` | `part:${part.name}` |
| `src/main.ts:972` | "assemblyParts" |
| `src/main.ts:973` | "deck" |
| `src/main.ts:973` | "wall" |
| `src/main.ts:973` | "cover" |
| `src/main.ts:973` | "key" |
| `src/main.ts:973` | "spline" |
| `src/main.ts:976` | "button" |
| `src/main.ts:976` | "button" |
| `src/main.ts:976` | `Inspect ${kind === "spline" ? "stack joining key" : kind}` |
| `src/main.ts:977` | "click" |
| `src/main.ts:978` | "partSearch" |
| `src/main.ts:978` | "" |
| `src/main.ts:978` | `part:${part.name}` |
| `src/main.ts:979` | "previewHeading" |
| `src/main.ts:979` | "start" |
| `src/main.ts:979` | "previewHeading" |
| `src/main.ts:985` | "showTab before a build: dropBuild clears the tabs, so nothing can call it then" |
| `src/main.ts:986` | "tabs" |
| `src/main.ts:986` | `button[data-key="${CSS.escape(key)}"]` |
| `src/main.ts:987` | "tabs" |
| `src/main.ts:987` | "button" |
| `src/main.ts:987` | "aria-selected" |
| `src/main.ts:989` | "viewer" |
| `src/main.ts:989` | "aria-labelledby" |
| `src/main.ts:990` | "viewer" |
| `src/main.ts:990` | "aria-labelledby" |
| `src/main.ts:990` | "viewer" |
| `src/main.ts:990` | "aria-label" |
| `src/main.ts:990` | `Print plate ${Number(key.slice(6)) + 1}` |
| `src/main.ts:991` | "partIdentifier" |
| `src/main.ts:991` | "part:" |
| `src/main.ts:991` | "assembly" |
| `src/main.ts:991` | "Assembly" |
| `src/main.ts:991` | `Plate ${Number(key.slice(6)) + 1}` |
| `src/main.ts:992` | "plates" |
| `src/main.ts:992` | ".plate" |
| `src/main.ts:992` | "aria-pressed" |
| `src/main.ts:992` | "data-key" |
| `src/main.ts:995` | "showCans" |
| `src/main.ts:995` | "explode" |
| `src/main.ts:995` | "assembly" |
| `src/main.ts:997` | "showGrid" |
| `src/main.ts:997` | "showBed" |
| `src/main.ts:997` | "plate:" |
| `src/main.ts:998` | "assembly" |
| `src/main.ts:1003` | "part:" |
| `src/main.ts:1004` | "plate:" |
| `src/main.ts:1010` | "estimate" |
| `src/main.ts:1016` | "reference settings: 3 walls, 6% infill, 1 mm skins, density 1.27 g/cm³" |
| `src/main.ts:1023` | "solid; " |
| `src/main.ts:1023` | "" |
| `src/main.ts:1024` | `approximate; assumed ${settings.assumptions.join(", ")}` |
| `src/main.ts:1025` | "approximate from selected print settings; excludes supports, adhesion and purge" |
| `src/main.ts:1030` | "estimate" |
| `src/main.ts:1038` | "printActions" |
| `src/main.ts:1040` | "estimateDetails" |
| `src/main.ts:1041` | "stackDetails" |
| `src/main.ts:1042` | "dimensionDetails" |
| `src/main.ts:1045` | `${n.toFixed(0)} g` |
| `src/main.ts:1052` | "summary" |
| `src/main.ts:1052` | `<h2>What you get</h2><dl> ↵     <dt>Capacity</dt><dd>${layout.cans} cans</dd> ↵     <dt>Footprint</dt><dd>${layout.footprint.map((v) => v.toFixed(0)).join(" × ")} mm</dd> ↵     <dt>Lane</dt><dd>${d.L.toFixed(0)} × ${d.OW.toFixed(0)} × ${d.H} mm${d.split ? `, ${d.seams.length + 1} keyed sections` : ""}</dd> ↵     ${o.base === "gridfinity" ? `<dt>Base</dt><dd>Gridfinity feet, ${d.floorCells[0]} × ${d.floorCells[1]} cells per lane, lane ${o.along === "centre" && o.across === "centre" ? "centred" : `at the ${[o.along, o.across].filter((p) => p !== "centre").join(" ")}`}${d.foot[3] - d.foot[1] > d.floor[3] - d.floor[1] + 0.01 ? `; ${((d.OW - (d.floor[3] - d.floor[1])) / 2).toFixed(1)} mm skirt a side past the baseplate` : ""}${o.magnets ? "; 6 × 2 mm magnet pockets" : ""}</dd>` : ""} ↵     <dt>Deck slope</dt><dd>${o.slope}° — ${o.slope >= 3 ? "intended to help cans roll forward; test printed friction" : o.slope > 0 ? "shallow, cans may need a nudge" : "flat, cans stay where you put them"}</dd> ↵     <dt>Grab from</dt><dd>the front, over a ${K.lipH} mm lip on ${layout.style === "cascade" ? "the bottom tier" : "every tier"}; ${(d.Hb - K.deckLo - K.lipH - K.lipInset * d.tan - o.canD).toFixed(0)} mm over the can as it clears the lip</dd> ↵     <dt>Load from</dt><dd>${layout.style === "cascade" ? `the top${o.cover ? ", through the cover window" : ""} at the ${o.tiers % 2 === 0 ? "front" : "back (odd tier count)"}` : "the front of each tier"}${rearTier(o) >= 0 ? `, or the back of ${o.tiers > 1 ? "the top tier" : "the lane"}` : ""}</dd> ↵     <dt>Filament</dt><dd>~${(grams / 1000).toFixed(2)} kg (${estimatedGrams ? "estimated" : "recalculating for print settings"})</dd> ↵     <dt>Plates</dt><dd>${nplates} on a ${o.bed[0]} × ${o.bed[1]} bed</dd></dl> ↵     ${preview.sampled ? `<p class="muted">Preview shows ${Math.ceil(preview.cans / preview.stride)} of ${preview.cans} cans; capacity and export quantities include every part.</p>` : ""} ↵     ${layout.warnings.length ? `<p class="warn">${layout.warnings.join("<br>")}</p>` : ""}` |
| `src/main.ts:1065` | "summary" |
| `src/main.ts:1066` | "dl" |
| `src/main.ts:1068` | "Capacity" |
| `src/main.ts:1068` | "Footprint" |
| `src/main.ts:1068` | "Filament" |
| `src/main.ts:1068` | "Plates" |
| `src/main.ts:1069` | "dl" |
| `src/main.ts:1070` | "dt" |
| `src/main.ts:1074` | "p" |
| `src/main.ts:1074` | "hint print-settings-reminder" |
| `src/main.ts:1075` | `Print settings: ${profile.name}` |
| `src/main.ts:1075` | "Using reference material assumptions. Choose print settings in Setup before downloading." |
| `src/main.ts:1078` | ".print-settings-reminder" |
| `src/main.ts:1079` | "details" |
| `src/main.ts:1079` | "estimateDetails" |
| `src/main.ts:1079` | "result-details" |
| `src/main.ts:1080` | "summary" |
| `src/main.ts:1080` | "Material estimate and assumptions" |
| `src/main.ts:1082` | "p" |
| `src/main.ts:1083` | `${Math.round(settings.infill * 100)}% infill · ${settings.shell.toFixed(2)} mm walls · ${settings.topSkin.toFixed(2)} / ${settings.bottomSkin.toFixed(2)} mm top / bottom skins · ${settings.density.toFixed(2)} g/cm³ material density. Approximate; excludes supports, adhesion and purge.` |
| `src/main.ts:1084` | "p" |
| `src/main.ts:1084` | "technical-settings" |
| `src/main.ts:1084` | "Recalculating for print settings" |
| `src/main.ts:1087` | "details" |
| `src/main.ts:1087` | "dimensionDetails" |
| `src/main.ts:1087` | "result-details" |
| `src/main.ts:1088` | "summary" |
| `src/main.ts:1088` | "Dimensions and loading" |
| `src/main.ts:1090` | ".stack-summary" |
| `src/main.ts:1092` | "details" |
| `src/main.ts:1092` | "stackDetails" |
| `src/main.ts:1092` | "result-details" |
| `src/main.ts:1093` | "summary" |
| `src/main.ts:1093` | "Details for each stack" |
| `src/main.ts:1095` | "plates" |
| `src/main.ts:1095` | "<h2>Print plates</h2>" |
| `src/main.ts:1100` | "button" |
| `src/main.ts:1100` | "button" |
| `src/main.ts:1100` | "plate" |
| `src/main.ts:1100` | "data-key" |
| `src/main.ts:1100` | `plate:${n}` |
| `src/main.ts:1102` | `<span class="n">${n + 1}</span><span>${summary}</span><span class="g">${g(items.reduce((a, i) => a + gramsOf(i.part), 0))}</span>` |
| `src/main.ts:1103` | "click" |
| `src/main.ts:1103` | `plate:${n}` |
| `src/main.ts:1106` | "results" |
| `src/main.ts:1107` | "printRecovery" |
| `src/main.ts:1113` | "recalculating for print settings" |
| `src/main.ts:1114` | "approximate; reference assumptions" |
| `src/main.ts:1115` | "approximate from print settings" |
| `src/main.ts:1116` | "summary" |
| `src/main.ts:1117` | "h2" |
| `src/main.ts:1117` | "What you get" |
| `src/main.ts:1119` | "dl" |
| `src/main.ts:1121` | "dt" |
| `src/main.ts:1122` | "dd" |
| `src/main.ts:1127` | "Capacity" |
| `src/main.ts:1127` | `${layout.cans} cans in ${layout.stacks.length} stacks` |
| `src/main.ts:1128` | "Footprint" |
| `src/main.ts:1128` | `${layout.footprint.map((dimension) => dimension.toFixed(1)).join(" × ")} mm` |
| `src/main.ts:1129` | "Filament" |
| `src/main.ts:1129` | `~${(totalGrams(parts) / 1000).toFixed(2)} kg (${estimatedGrams ? "estimated" : materialEstimate})` |
| `src/main.ts:1130` | "Plates" |
| `src/main.ts:1130` | `${plates} on a ${shared.bed[0]} × ${shared.bed[1]} mm bed` |
| `src/main.ts:1133` | "Wall sharing is missing its resolved boundary plan" |
| `src/main.ts:1134` | "shared" |
| `src/main.ts:1135` | "section" |
| `src/main.ts:1135` | "wallSharingResult" |
| `src/main.ts:1135` | "wall-sharing-result" |
| `src/main.ts:1136` | "p" |
| `src/main.ts:1137` | `${sharedCount} of ${boundaries.length} adjacent boundaries share a wall · ${(sharedCount * (shared.wall + K.gangGap)).toFixed(1)} mm width saved.${sharedCount === 0 ? " No compatible boundaries; both walls are retained at every boundary." : ""}` |
| `src/main.ts:1139` | "ul" |
| `src/main.ts:1140` | "retained" |
| `src/main.ts:1141` | "li" |
| `src/main.ts:1142` | `Stacks ${boundary.firstStackIndex + 1} and ${boundary.secondStackIndex + 1} keep both walls: ${boundary.reason}` |
| `src/main.ts:1150` | "section" |
| `src/main.ts:1150` | "stack-summary" |
| `src/main.ts:1151` | "h3" |
| `src/main.ts:1151` | `Stack ${index + 1}` |
| `src/main.ts:1153` | `the top at the ${options.tiers % 2 === 0 ? "front" : "back"}${options.cover ? ", through the cover window" : ""}` |
| `src/main.ts:1154` | "the front of each tier" |
| `src/main.ts:1155` | "Can" |
| `src/main.ts:1155` | `${options.canD} mm diameter × ${options.canL} mm height` |
| `src/main.ts:1156` | "Depth" |
| `src/main.ts:1156` | `${stack.derived.L} mm` |
| `src/main.ts:1156` | "Tiers" |
| `src/main.ts:1156` | `${options.tiers}${layout.request.stacks[index].tiers === "auto" ? " (automatic)" : " (fixed)"}` |
| `src/main.ts:1157` | "Capacity" |
| `src/main.ts:1157` | `${stack.cans} cans` |
| `src/main.ts:1158` | "Deck slope" |
| `src/main.ts:1158` | `${options.slope}°` |
| `src/main.ts:1158` | "Lip headroom" |
| `src/main.ts:1158` | `${options.lipGap} mm` |
| `src/main.ts:1159` | "Auto-feed" |
| `src/main.ts:1159` | "between tiers" |
| `src/main.ts:1159` | "off; load each tier separately" |
| `src/main.ts:1160` | "Cover" |
| `src/main.ts:1160` | "on the top tier" |
| `src/main.ts:1160` | "none" |
| `src/main.ts:1160` | "Join on top" |
| `src/main.ts:1160` | "another tier" |
| `src/main.ts:1160` | "nothing" |
| `src/main.ts:1161` | "Grab from" |
| `src/main.ts:1161` | `the front of ${options.cascade ? "the bottom tier" : "each tier"}` |
| `src/main.ts:1162` | "Load from" |
| `src/main.ts:1162` | `${loading}${rearTier(options) >= 0 ? ", or the back of the top tier" : ""}` |
| `src/main.ts:1166` | "p" |
| `src/main.ts:1166` | "hint" |
| `src/main.ts:1167` | `Preview samples the assembly; capacity and export quantities include every part and all ${preview.cans} cans.` |
| `src/main.ts:1169` | "p" |
| `src/main.ts:1169` | "warn" |
| `src/main.ts:1174` | "[data-row-resolution]" |
| `src/main.ts:1174` | "" |
| `src/main.ts:1175` | "[data-lane-resolution]" |
| `src/main.ts:1175` | "" |
| `src/main.ts:1178` | "rows" |
| `src/main.ts:1179` | "shared" |
| `src/main.ts:1179` | "shared wall" |
| `src/main.ts:1179` | `${gap.toFixed(1)} mm` |
| `src/main.ts:1179` | " / " |
| `src/main.ts:1179` | "one lane; no internal gap" |
| `src/main.ts:1186` | `Resolved Row ${row.requestIndex + 1} has no editor card` |
| `src/main.ts:1187` | "[data-row-resolution]" |
| `src/main.ts:1187` | `Resolved height ${row.height.toFixed(1)} mm · span ${row.span.toFixed(1)} mm · ${independentRowGaps(row)}` |
| `src/main.ts:1189` | "[data-lane-resolution]" |
| `src/main.ts:1189` | `Natural height ${lane.naturalHeight.toFixed(1)} mm · added headroom ${lane.heightPadding.toFixed(1)} mm · ${lane.cans} cans` |
| `src/main.ts:1193` | "summary" |
| `src/main.ts:1194` | "h2" |
| `src/main.ts:1194` | "What you get" |
| `src/main.ts:1196` | "dl" |
| `src/main.ts:1198` | "dt" |
| `src/main.ts:1199` | "dd" |
| `src/main.ts:1203` | "Capacity" |
| `src/main.ts:1203` | `${layout.cans} cans in ${layout.rows.length} row${layout.rows.length === 1 ? "" : "s"}` |
| `src/main.ts:1204` | "Footprint" |
| `src/main.ts:1204` | `${layout.footprint.map(dimension => dimension.toFixed(1)).join(" × ")} mm` |
| `src/main.ts:1205` | "Filament" |
| `src/main.ts:1205` | `~${(totalGrams(parts) / 1000).toFixed(2)} kg (${estimatedGrams ? "estimated" : "recalculating for print settings"})` |
| `src/main.ts:1206` | "Plates" |
| `src/main.ts:1206` | `${plates} on a ${layout.request.shared.bed[0]} × ${layout.request.shared.bed[1]} mm bed` |
| `src/main.ts:1207` | "p" |
| `src/main.ts:1207` | "hint" |
| `src/main.ts:1208` | `Transition ${index + 1}: ${item.carrierThickness.toFixed(1)} mm carrier + ${item.shoeHeight.toFixed(1)} mm shoes` |
| `src/main.ts:1208` | "; " |
| `src/main.ts:1209` | `${layout.transitions.length} carrier transition${layout.transitions.length === 1 ? "" : "s"}${heights ? ` · ${heights}` : ""}. Every support is included in the footprint, filament estimate and downloads. Top cover ${layout.request.topCover ? "on" : "off"}.` |
| `src/main.ts:1212` | "section" |
| `src/main.ts:1212` | "custom-row-result" |
| `src/main.ts:1213` | "h3" |
| `src/main.ts:1214` | `Level ${row.index + 1} · Row ${row.requestIndex + 1}${row.request.repeat > 1 ? `, copy ${row.repeatIndex + 1} of ${row.request.repeat}` : ""}` |
| `src/main.ts:1216` | "Height" |
| `src/main.ts:1216` | `${row.height.toFixed(1)} mm (${row.request.rowHeight === "auto" ? "automatic" : "exact"}; minimum ${row.minimumHeight.toFixed(1)} mm)` |
| `src/main.ts:1217` | "Span" |
| `src/main.ts:1217` | `${row.span.toFixed(1)} mm (${row.request.rowSpan === "auto" ? "compact" : "exact"})` |
| `src/main.ts:1218` | "Gaps between lanes" |
| `src/main.ts:1218` | "Alignment" |
| `src/main.ts:1218` | "Loading" |
| `src/main.ts:1218` | "from the back" |
| `src/main.ts:1218` | "from the front of this row" |
| `src/main.ts:1220` | "h4" |
| `src/main.ts:1220` | `Lane ${lane.index + 1}` |
| `src/main.ts:1221` | "Can" |
| `src/main.ts:1221` | `${lane.options.canD} mm diameter × ${lane.options.canL} mm height` |
| `src/main.ts:1222` | "Depth" |
| `src/main.ts:1222` | `${lane.derived.L} mm` |
| `src/main.ts:1222` | "Capacity" |
| `src/main.ts:1222` | `${lane.cans} cans` |
| `src/main.ts:1223` | "Headroom added to fit row" |
| `src/main.ts:1223` | `${lane.heightPadding.toFixed(1)} mm` |
| `src/main.ts:1223` | "Deck slope" |
| `src/main.ts:1223` | `${lane.options.slope}°` |
| `src/main.ts:1223` | "Lip headroom" |
| `src/main.ts:1223` | `${lane.options.lipGap} mm` |
| `src/main.ts:1227` | `Row ${row.requestIndex + 1} is missing its wall-sharing plan` |
| `src/main.ts:1228` | "p" |
| `src/main.ts:1229` | "shared" |
| `src/main.ts:1230` | `${count} of ${boundaries.length} adjacent boundaries share a wall${count === 0 ? "; no eligible shared boundary in this row" : ""}.` |
| `src/main.ts:1232` | "ul" |
| `src/main.ts:1233` | "retained" |
| `src/main.ts:1234` | "li" |
| `src/main.ts:1234` | `Lanes ${boundary.firstStackIndex + 1} and ${boundary.secondStackIndex + 1} keep both walls: ${boundary.reason}` |
| `src/main.ts:1242` | "p" |
| `src/main.ts:1242` | "hint" |
| `src/main.ts:1243` | `Preview samples the assembly; capacity and export quantities include every row, support and all ${preview.cans} cans.` |
| `src/main.ts:1246` | "p" |
| `src/main.ts:1246` | "warn" |
| `src/main.ts:1252` | "application/octet-stream" |
| `src/main.ts:1253` | "a" |
| `src/main.ts:1256` | "dl3mf" |
| `src/main.ts:1256` | "click" |
| `src/main.ts:1256` | "Packing 3MF…" |
| `src/main.ts:1256` | "export" |
| `src/main.ts:1256` | "3mf" |
| `src/main.ts:1257` | "dlstl" |
| `src/main.ts:1257` | "click" |
| `src/main.ts:1257` | "Packing STL zip…" |
| `src/main.ts:1257` | "export" |
| `src/main.ts:1257` | "stl" |
| `src/main.ts:1262` | "" |
| `src/main.ts:1271` | "" |
| `src/main.ts:1274` | "ignoring the profile's keep-out area" |
| `src/main.ts:1275` | ` Its keep-out area is unreadable (${reason(err)}), so plates are packed as if it had none.` |
| `src/main.ts:1278` | "the profile names no presets we can read" |
| `src/main.ts:1283` | "profileNow" |
| `src/main.ts:1284` | `Using settings from ${profile.name}.${note}${profileNote}` |
| `src/main.ts:1287` | `No print settings loaded. Bambu Studio will warn about an invalid config and fall back to the slicer's own defaults; plates and parts still load.${profileNote}` |
| `src/main.ts:1288` | "profileClear" |
| `src/main.ts:1293` | "profileClear" |
| `src/main.ts:1293` | "click" |
| `src/main.ts:1293` | "" |
| `src/main.ts:1298` | "" |
| `src/main.ts:1303` | `Using ${loaded.name} for this session; couldn't save it for next time: ${failure}` |
| `src/main.ts:1304` | `Print settings loaded from ${loaded.name}.` |
| `src/main.ts:1308` | "profileNow" |
| `src/main.ts:1308` | ` ${message}` |
| `src/main.ts:1326` | "pickPrinter" |
| `src/main.ts:1326` | "pickNozzle" |
| `src/main.ts:1327` | "pickProcess" |
| `src/main.ts:1327` | "pickFilament" |
| `src/main.ts:1328` | "pickTranslucent" |
| `src/main.ts:1337` | "optgroup" |
| `src/main.ts:1342` | ".profile-setting" |
| `src/main.ts:1349` | "" |
| `src/main.ts:1349` | "Pick a printer…" |
| `src/main.ts:1349` | "" |
| `src/main.ts:1351` | "0.2" |
| `src/main.ts:1353` | "" |
| `src/main.ts:1354` | `${m.nozzle} mm nozzle` |
| `src/main.ts:1355` | "" |
| `src/main.ts:1363` | "0.2" |
| `src/main.ts:1369` | " Translucent mode was turned off because it is unavailable for a 0.2 mm nozzle." |
| `src/main.ts:1382` | "bedX" |
| `src/main.ts:1382` | "bedY" |
| `src/main.ts:1382` | "bedZ" |
| `src/main.ts:1391` | "change" |
| `src/main.ts:1394` | "0.4" |
| `src/main.ts:1396` | "change" |
| `src/main.ts:1398` | "change" |
| `src/main.ts:1399` | "change" |
| `src/main.ts:1406` | "rejected the link's print settings" |
| `src/main.ts:1408` | `That link's print settings are unavailable or incompatible, so your own are in use: ${reason(err)}` |
| `src/main.ts:1409` | ` ${rejectedSettingsMessage}` |
| `src/main.ts:1417` | `${response.status} ${response.statusText}` |
| `src/main.ts:1433` | "profileNow" |
| `src/main.ts:1433` | ` Couldn't load the printer list, so only a 3MF can supply print settings: ${reason(err)}` |
| `src/main.ts:1436` | "profileIn" |
| `src/main.ts:1436` | "change" |
| `src/main.ts:1446` | `Couldn't read that 3MF: ${reason(err)}` |
| `src/main.ts:1447` | "" |
| `src/main.ts:1451` | "" |
| `src/main.ts:1455` | "the imported profile gives no bed size" |
| `src/main.ts:1456` | "profileNow" |
| `src/main.ts:1456` | ` It gives no bed size (${reason(err)}), so the bed below stays as typed.` |
| `src/main.ts:1466` | "w" |
| `src/main.ts:1466` | "d" |
| `src/main.ts:1466` | "h" |
| `src/main.ts:1466` | "front" |
| `src/main.ts:1466` | "bedX" |
| `src/main.ts:1466` | "bedY" |
| `src/main.ts:1466` | "bedZ" |
| `src/main.ts:1466` | "solid" |
| `src/main.ts:1466` | "design" |
| `src/main.ts:1466` | "pattern" |
| `src/main.ts:1466` | "hexR" |
| `src/main.ts:1466` | "hexAuto" |
| `src/main.ts:1466` | "fit" |
| `src/main.ts:1467` | "w" |
| `src/main.ts:1467` | "d" |
| `src/main.ts:1467` | "h" |
| `src/main.ts:1467` | "front" |
| `src/main.ts:1467` | "canD" |
| `src/main.ts:1467` | "canL" |
| `src/main.ts:1467` | "bedX" |
| `src/main.ts:1467` | "bedY" |
| `src/main.ts:1467` | "bedZ" |
| `src/main.ts:1467` | "cascade" |
| `src/main.ts:1467` | "cover" |
| `src/main.ts:1467` | "rearLoad" |
| `src/main.ts:1467` | "stackable" |
| `src/main.ts:1467` | "left" |
| `src/main.ts:1467` | "right" |
| `src/main.ts:1467` | "solid" |
| `src/main.ts:1467` | "design" |
| `src/main.ts:1467` | "pattern" |
| `src/main.ts:1467` | "base" |
| `src/main.ts:1467` | "magnets" |
| `src/main.ts:1467` | "across" |
| `src/main.ts:1467` | "along" |
| `src/main.ts:1467` | "hexR" |
| `src/main.ts:1467` | "hexAuto" |
| `src/main.ts:1467` | "slope" |
| `src/main.ts:1467` | "lipGap" |
| `src/main.ts:1467` | "fit" |
| `src/main.ts:1485` | "rows" |
| `src/main.ts:1487` | "checkbox" |
| `src/main.ts:1487` | "on" |
| `src/main.ts:1487` | "off" |
| `src/main.ts:1489` | "rows" |
| `src/main.ts:1493` | "v" |
| `src/main.ts:1493` | "5" |
| `src/main.ts:1493` | "mode" |
| `src/main.ts:1493` | "rows" |
| `src/main.ts:1493` | "rows" |
| `src/main.ts:1494` | "shareWalls" |
| `src/main.ts:1494` | "on" |
| `src/main.ts:1494` | "off" |
| `src/main.ts:1494` | "topCover" |
| `src/main.ts:1494` | "on" |
| `src/main.ts:1494` | "off" |
| `src/main.ts:1495` | `Shared link is waiting for valid row inputs: ${reason(error)}` |
| `src/main.ts:1496` | "mixed" |
| `src/main.ts:1500` | "v" |
| `src/main.ts:1500` | "4" |
| `src/main.ts:1500` | "3" |
| `src/main.ts:1500` | "mode" |
| `src/main.ts:1500` | "mixed" |
| `src/main.ts:1500` | "stacks" |
| `src/main.ts:1501` | "shareWalls" |
| `src/main.ts:1501` | "on" |
| `src/main.ts:1503` | `Shared link is waiting for valid stack inputs: ${reason(error)}` |
| `src/main.ts:1506` | "layout" |
| `src/main.ts:1517` | "machine" |
| `src/main.ts:1518` | "process" |
| `src/main.ts:1519` | "filament" |
| `src/main.ts:1520` | "translucent" |
| `src/main.ts:1520` | "on" |
| `src/main.ts:1522` | "" |
| `src/main.ts:1522` | "#" |
| `src/main.ts:1532` | "uniform" |
| `src/main.ts:1537` | "mode" |
| `src/main.ts:1537` | "rows" |
| `src/main.ts:1539` | "checkbox" |
| `src/main.ts:1539` | "on" |
| `src/main.ts:1541` | "machine" |
| `src/main.ts:1542` | "machine" |
| `src/main.ts:1542` | "process" |
| `src/main.ts:1542` | "" |
| `src/main.ts:1542` | "filament" |
| `src/main.ts:1542` | "" |
| `src/main.ts:1542` | "translucent" |
| `src/main.ts:1542` | "on" |
| `src/main.ts:1544` | "preset" |
| `src/main.ts:1544` | "custom" |
| `src/main.ts:1545` | "fitOut" |
| `src/main.ts:1545` | "fit" |
| `src/main.ts:1546` | "lipGapOut" |
| `src/main.ts:1546` | "lipGap" |
| `src/main.ts:1547` | "mode" |
| `src/main.ts:1547` | "rows" |
| `src/main.ts:1547` | "v" |
| `src/main.ts:1547` | "5" |
| `src/main.ts:1548` | "rows" |
| `src/main.ts:1550` | "mode" |
| `src/main.ts:1550` | "v" |
| `src/main.ts:1550` | "mode" |
| `src/main.ts:1550` | "rows" |
| `src/main.ts:1550` | "v" |
| `src/main.ts:1550` | "5" |
| `src/main.ts:1551` | "This custom-row link has an unsupported version or mode" |
| `src/main.ts:1552` | "rows" |
| `src/main.ts:1552` | "A version-5 link must contain one row request" |
| `src/main.ts:1553` | "rows" |
| `src/main.ts:1555` | "shareWalls" |
| `src/main.ts:1555` | "Share compatible walls" |
| `src/main.ts:1556` | "topCover" |
| `src/main.ts:1556` | "Cover the top row" |
| `src/main.ts:1559` | "on" |
| `src/main.ts:1559` | "off" |
| `src/main.ts:1560` | `${name} in a version-5 link must be explicitly on or off` |
| `src/main.ts:1561` | "on" |
| `src/main.ts:1563` | `Rejected the custom-row link's ${name} flag` |
| `src/main.ts:1564` | `Couldn't read this custom-row link: ${reason(error)}. Change “${label}” to choose its value.` |
| `src/main.ts:1568` | "Rejected the custom-row link" |
| `src/main.ts:1569` | `Couldn't read this custom-row link: ${reason(error)}. Open a valid link or change Build mode to start a new design.` |
| `src/main.ts:1572` | "mode" |
| `src/main.ts:1572` | "v" |
| `src/main.ts:1573` | "mixed" |
| `src/main.ts:1575` | "mode" |
| `src/main.ts:1575` | "mixed" |
| `src/main.ts:1575` | "2" |
| `src/main.ts:1575` | "3" |
| `src/main.ts:1575` | "4" |
| `src/main.ts:1575` | "v" |
| `src/main.ts:1575` | "" |
| `src/main.ts:1575` | "This mixed-organizer link has an unsupported version or mode" |
| `src/main.ts:1577` | "stacks" |
| `src/main.ts:1577` | "null" |
| `src/main.ts:1579` | "v" |
| `src/main.ts:1579` | "4" |
| `src/main.ts:1581` | "shareWalls" |
| `src/main.ts:1582` | "on" |
| `src/main.ts:1582` | "off" |
| `src/main.ts:1583` | "Wall sharing in a version-4 link must be explicitly on or off" |
| `src/main.ts:1584` | "on" |
| `src/main.ts:1586` | "Rejected the mixed-organizer link's wall-sharing flag" |
| `src/main.ts:1587` | `Couldn't read this mixed-organizer link: ${reason(error)}. Change “Share compatible walls” to choose its value.` |
| `src/main.ts:1591` | "Rejected the mixed-organizer link" |
| `src/main.ts:1592` | `Couldn't read this mixed-organizer link: ${reason(error)}. Open a valid link or change Build mode to start a new design.` |
| `src/main.ts:1596` | "layout" |
| `src/main.ts:1608` | "" |
| `src/main.ts:1616` | "hashchange" |
| `src/main.ts:1618` | "share" |
| `src/main.ts:1618` | "click" |
| `src/main.ts:1619` | "Fix the design inputs before sharing this organizer." |
| `src/main.ts:1622` | "Link copied." |
| `src/main.ts:1624` | `Couldn't copy the link: ${reason(err)}` |
| `src/main.ts:1629` | "info" |

### src/validate.ts

| Source | Literal / whole template |
|---|---|
| `src/validate.ts:4` | "./model" |
| `src/validate.ts:5` | "./solver" |
| `src/validate.ts:10` | "shelf width" |
| `src/validate.ts:11` | "shelf depth" |
| `src/validate.ts:12` | "shelf height" |
| `src/validate.ts:13` | "front gap" |
| `src/validate.ts:14` | "can diameter" |
| `src/validate.ts:15` | "can length" |
| `src/validate.ts:16` | "bed X" |
| `src/validate.ts:17` | "bed Y" |
| `src/validate.ts:18` | "bed Z" |
| `src/validate.ts:19` | "cell size" |
| `src/validate.ts:20` | "deck slope" |
| `src/validate.ts:21` | "lip headroom" |
| `src/validate.ts:26` | "fit" |
| `src/validate.ts:38` | `${limit.label} needs a number` |
| `src/validate.ts:40` | `${limit.label} must be between ${limit.min} and ${limit.max} ${key === "slope" ? "degrees" : "mm"}` |
| `src/validate.ts:59` | "flat" |
| `src/validate.ts:59` | "Mixed stacks currently require a flat base" |
| `src/validate.ts:60` | "shareWalls" |
| `src/validate.ts:61` | "on" |
| `src/validate.ts:61` | "off" |
| `src/validate.ts:62` | "Wall sharing must be on or off" |
| `src/validate.ts:64` | "flat" |
| `src/validate.ts:64` | "on" |
| `src/validate.ts:70` | "A connected organizer needs two to eight stacks" |
| `src/validate.ts:72` | `Stack ${index + 1}` |
| `src/validate.ts:73` | "object" |
| `src/validate.ts:73` | `${label}: enter the can size, depth and tiers` |
| `src/validate.ts:78` | "number" |
| `src/validate.ts:78` | `${label}: ${dimensionLabel} needs a number` |
| `src/validate.ts:80` | `${label}: ${dimensionLabel} must be between ${limit.min} and ${limit.max} ${key === "slope" ? "degrees" : "mm"}` |
| `src/validate.ts:84` | "auto" |
| `src/validate.ts:84` | "number" |
| `src/validate.ts:85` | `${label}: tiers must be Auto or a positive whole number` |
| `src/validate.ts:86` | "canDiameter" |
| `src/validate.ts:86` | "canD" |
| `src/validate.ts:86` | "can diameter" |
| `src/validate.ts:86` | "canHeight" |
| `src/validate.ts:86` | "canL" |
| `src/validate.ts:86` | "can height" |
| `src/validate.ts:86` | "depth" |
| `src/validate.ts:86` | "d" |
| `src/validate.ts:86` | "container depth" |
| `src/validate.ts:87` | "slope" |
| `src/validate.ts:87` | "lipGap" |
| `src/validate.ts:89` | "auto-feed" |
| `src/validate.ts:89` | "cover" |
| `src/validate.ts:89` | "rear loading" |
| `src/validate.ts:89` | "stackable top" |
| `src/validate.ts:90` | "cascade" |
| `src/validate.ts:90` | "cover" |
| `src/validate.ts:90` | "rearLoad" |
| `src/validate.ts:90` | "stackable" |
| `src/validate.ts:91` | "boolean" |
| `src/validate.ts:91` | `${label}: ${labels[key]} must be true or false` |
| `src/validate.ts:101` | "canD" |
| `src/validate.ts:101` | "canL" |
| `src/validate.ts:109` | "on" |
| `src/validate.ts:110` | "design" |
| `src/validate.ts:111` | "design: pick Standard or Minimal" |
| `src/validate.ts:112` | "pattern" |
| `src/validate.ts:113` | "pattern: pick Hex, Circles, Kumiko, Slats or Breeze block" |
| `src/validate.ts:114` | "base" |
| `src/validate.ts:115` | "base: pick Flat, Feet or Gridfinity" |
| `src/validate.ts:116` | "across" |
| `src/validate.ts:116` | "along" |
| `src/validate.ts:117` | "grid position: pick left, centre or right, and front, centre or back" |
| `src/validate.ts:120` | "left" |
| `src/validate.ts:120` | "right" |
| `src/validate.ts:121` | "none" |
| `src/validate.ts:122` | `${k} side: pick Tongue, Socket or Nothing` |
| `src/validate.ts:126` | "canD" |
| `src/validate.ts:126` | "canL" |
| `src/validate.ts:128` | "bedX" |
| `src/validate.ts:128` | "bedY" |
| `src/validate.ts:128` | "bedZ" |
| `src/validate.ts:129` | "cover" |
| `src/validate.ts:129` | "rearLoad" |
| `src/validate.ts:129` | "stackable" |
| `src/validate.ts:129` | "left" |
| `src/validate.ts:129` | "right" |
| `src/validate.ts:129` | "solid" |
| `src/validate.ts:129` | "magnets" |
| `src/validate.ts:129` | "fit" |
| `src/validate.ts:130` | "hexR" |
| `src/validate.ts:130` | "hexAuto" |
| `src/validate.ts:130` | "slope" |
| `src/validate.ts:130` | "lipGap" |
| `src/validate.ts:132` | "w" |
| `src/validate.ts:132` | "d" |
| `src/validate.ts:132` | "h" |
| `src/validate.ts:132` | "front" |
| `src/validate.ts:132` | "cascade" |
| `src/validate.ts:138` | `Custom rows need one to ${INDEPENDENT_ROWS_LIMITS.requestedRows} rows` |
| `src/validate.ts:141` | `Row ${rowIndex + 1}` |
| `src/validate.ts:142` | "object" |
| `src/validate.ts:142` | `${label}: enter the row settings and lanes` |
| `src/validate.ts:144` | "lanes" |
| `src/validate.ts:144` | "repeat" |
| `src/validate.ts:144` | "rowHeight" |
| `src/validate.ts:144` | "rowSpan" |
| `src/validate.ts:144` | "alignment" |
| `src/validate.ts:144` | "rearLoad" |
| `src/validate.ts:145` | `${label}: unsupported setting ${key}` |
| `src/validate.ts:147` | "number" |
| `src/validate.ts:148` | `${label}: repeat must be a whole number from 1 to ${INDEPENDENT_ROWS_LIMITS.repetitions}` |
| `src/validate.ts:149` | "rowHeight" |
| `src/validate.ts:149` | "rowSpan" |
| `src/validate.ts:149` | "auto" |
| `src/validate.ts:151` | "auto" |
| `src/validate.ts:152` | "number" |
| `src/validate.ts:153` | `${label}: ${dimensionLabel} must be Auto or a positive number up to ${maximum} mm` |
| `src/validate.ts:157` | "left" |
| `src/validate.ts:157` | "centre" |
| `src/validate.ts:157` | "right" |
| `src/validate.ts:157` | `${label}: alignment must be left, centre or right` |
| `src/validate.ts:158` | "boolean" |
| `src/validate.ts:158` | `${label}: rear loading must be true or false` |
| `src/validate.ts:160` | `${label}: enter one to ${INDEPENDENT_ROWS_LIMITS.lanesPerRow} lanes` |
| `src/validate.ts:162` | `${label}, Lane ${laneIndex + 1}` |
| `src/validate.ts:163` | "object" |
| `src/validate.ts:163` | `${laneLabel}: enter the can size and lane settings` |
| `src/validate.ts:165` | "canDiameter" |
| `src/validate.ts:165` | "canHeight" |
| `src/validate.ts:165` | "depth" |
| `src/validate.ts:165` | "slope" |
| `src/validate.ts:165` | "lipGap" |
| `src/validate.ts:166` | `${laneLabel}: unsupported setting ${key}` |
| `src/validate.ts:169` | "number" |
| `src/validate.ts:169` | `${laneLabel}: ${limit.label} needs a number` |
| `src/validate.ts:171` | `${laneLabel}: ${limit.label} must be between ${limit.min} and ${limit.max} ${key === "slope" ? "degrees" : "mm"}` |
| `src/validate.ts:174` | "canDiameter" |
| `src/validate.ts:174` | "canD" |
| `src/validate.ts:174` | "canHeight" |
| `src/validate.ts:174` | "canL" |
| `src/validate.ts:175` | "depth" |
| `src/validate.ts:175` | "d" |
| `src/validate.ts:175` | "slope" |
| `src/validate.ts:175` | "slope" |
| `src/validate.ts:175` | "lipGap" |
| `src/validate.ts:175` | "lipGap" |
| `src/validate.ts:178` | "rowHeight" |
| `src/validate.ts:178` | "row height" |
| `src/validate.ts:179` | "rowSpan" |
| `src/validate.ts:179` | "row span" |
| `src/validate.ts:181` | `Custom rows expand to more than ${INDEPENDENT_ROWS_LIMITS.expandedRows} rows; reduce repetition` |
| `src/validate.ts:182` | `Custom rows expand to more than ${INDEPENDENT_ROWS_LIMITS.expandedLanes} lanes; reduce rows, lanes or repetition` |
| `src/validate.ts:189` | "w" |
| `src/validate.ts:189` | "d" |
| `src/validate.ts:189` | "h" |
| `src/validate.ts:189` | "front" |
| `src/validate.ts:189` | "bedX" |
| `src/validate.ts:189` | "bedY" |
| `src/validate.ts:189` | "bedZ" |
| `src/validate.ts:189` | "hexR" |
| `src/validate.ts:189` | "fit" |
| `src/validate.ts:192` | "design" |
| `src/validate.ts:192` | "pattern" |
| `src/validate.ts:193` | "design: pick Standard or Minimal" |
| `src/validate.ts:194` | "pattern: pick Hex, Circles, Kumiko, Slats or Breeze block" |
| `src/validate.ts:197` | "on" |
| `src/validate.ts:197` | "off" |
| `src/validate.ts:197` | `${key}: choose on or off` |
| `src/validate.ts:198` | "on" |
| `src/validate.ts:201` | "flat" |
| `src/validate.ts:202` | "hexAuto" |
| `src/validate.ts:202` | "solid" |
| `src/validate.ts:204` | "rowsShareWalls" |
| `src/validate.ts:204` | "rowsTopCover" |

### src/profile.ts

| Source | Literal / whole template |
|---|---|
| `src/profile.ts:12` | "can-you-dig-it.profile" |
| `src/profile.ts:16` | "" |
| `src/profile.ts:34` | `discarding stored profile: format ${parsed?.v} is not ${FORMAT_VERSION}, import the 3MF again` |
| `src/profile.ts:37` | "string" |
| `src/profile.ts:37` | "string" |
| `src/profile.ts:41` | `discarding stored profile: expected {name, configBase64}, got ${raw.slice(0, 80)}` |
| `src/profile.ts:43` | `discarding stored profile: ${err}` |
| `src/profile.ts:63` | `storage unavailable, continuing without a saved profile: ${err}` |
| `src/profile.ts:83` | `could not clear the saved profile: ${err}` |

### src/profiles.ts

| Source | Literal / whole template |
|---|---|
| `src/profiles.ts:32` | "profiles/index.json" |
| `src/profiles.ts:47` | "Bambu Lab" |
| `src/profiles.ts:47` | "Generic" |
| `src/profiles.ts:57` | "0.20mm Standard" |
| `src/profiles.ts:58` | "Bambu PLA Basic" |
| `src/profiles.ts:65` | `${machine.printer} · ${machine.nozzle} nozzle · ${filament.label} · ${picks.process.replace(/ @.*$/, "")}${picks.translucent ? " · translucent" : ""}` |
| `src/profiles.ts:97` | "" |
| `src/profiles.ts:102` | "1" |
| `src/profiles.ts:102` | "0" |
| `src/profiles.ts:102` | "0" |
| `src/profiles.ts:103` | "100%" |
| `src/profiles.ts:103` | "alignedrectilinear" |
| `src/profiles.ts:103` | "45" |
| `src/profiles.ts:104` | "0" |
| `src/profiles.ts:111` | "0" |
| `src/profiles.ts:111` | "0" |
| `src/profiles.ts:111` | "0" |
| `src/profiles.ts:111` | "1.01" |
| `src/profiles.ts:111` | "0.3" |
| `src/profiles.ts:113` | "270" |
| `src/profiles.ts:113` | "270" |
| `src/profiles.ts:114` | "60" |
| `src/profiles.ts:114` | "60" |
| `src/profiles.ts:114` | "60" |
| `src/profiles.ts:115` | "60" |
| `src/profiles.ts:115` | "60" |
| `src/profiles.ts:115` | "60" |
| `src/profiles.ts:121` | ";" |
| `src/profiles.ts:121` | ";" |
| `src/profiles.ts:121` | "" |
| `src/profiles.ts:129` | `unknown preset in ${JSON.stringify(picks)}` |
| `src/profiles.ts:131` | `process ${process.name} is incompatible with ${machine.name}` |
| `src/profiles.ts:133` | `filament ${filament.name} is incompatible with ${machine.name}` |
| `src/profiles.ts:134` | "0.2" |
| `src/profiles.ts:135` | "translucent mode is unavailable for a 0.2 mm nozzle" |
| `src/profiles.ts:138` | "FFF" |
| `src/profiles.ts:161` | `its settings aren't JSON (${err instanceof Error ? err.message : err}) - save a project from Bambu Studio or Orca` |
| `src/profiles.ts:167` | "x" |
| `src/profiles.ts:169` | `profile has an unreadable ${label}: ${JSON.stringify(corners)}` |
| `src/profiles.ts:179` | "alignedrectilinear" |
| `src/profiles.ts:179` | "0" |
| `src/profiles.ts:184` | "0.2" |
| `src/profiles.ts:195` | "bed_exclude_area" |
| `src/profiles.ts:206` | "profile has no printable_area or printable_height" |
| `src/profiles.ts:207` | "printable_area" |
