# UX simplification follow-through

User authorization: commit the verified audit batch, then rename the composition control, collapse long row details and explain deliberate custom build-volume/profile differences while preserving overrides. Audit commit `268fd51` contains 53 verified paths; pre-existing `docs/zfiller-diagnostics.md` remains uncommitted and byte-identical. No push, deployment or second commit is implied by this implementation pass.

## Intended result and scope

Use the existing plain DOM, native details, profile owner and warning styles. Keep every composition option, physical part, raw profile byte, URL format and export capability. No dependency, public signature, geometry, reference or worker protocol changes. Preserve current picker/import `followBed` and shared-link precedence; this pass explains a mismatch when the current form volume and active profile actually differ, rather than changing how incoming printer picks are applied.

Product owners: `index.html` and `src/main.ts`. Reuse `styles.css` unchanged unless visual evidence requires a surgical fix. Add one new browser regression file. Update README and the resolved policy record in `docs/open-questions.md` concisely. User-approved naming/disclosure behavior requires exactly two old recovery-copy substitutions and one row-details opening interaction; preserve all their existing assertions, screenshot cases and deadlines.

## 1. Organizer layout

Change the visible `Can sizes` label to `Organizer layout`. Keep `buildMode`, its three values, options, mode transitions and URL schemas. Both malformed-link recovery strings must say `Open a valid link or change Organizer layout to start a new design.` Update the two paired exact-copy assertions in `test-ui/row-recovery-and-guidance.ui.test.ts`, currently lines 113 and 153. Search all old/new UI tests for any other matching contract before editing; do not broaden changes to unrelated tests.

## 2. Details for each row

Use one native `details#rowDetails.result-details` with summary `Details for each row`, closed initially. In `renderResults`, move existing `.custom-row-result` sections into it as `.stack-summary` sections are already handled. Keep exact physical Level / editor Row / repeat copy labels, lane details and sharing reasons. Keep primary capacity/footprint/filament/plates, transition/support notice and actual warnings outside the collapsed detail; downloads remain before technical detail.

Preserve open state on passive result refreshes. Reuse the existing stable-ID summary focus and Print/document scroll restoration. Do not add per-row state or a new disclosure abstraction. Update only the existing independent-row visual test interaction (currently line 304) to open the disclosure before scrolling its retained-boundary list; preserve all screenshots and assertions.

## 3. Custom volume warning, with overrides retained

Add a hidden `.warn` paragraph after the custom bed inputs in Setup and a generic `.warn` block before download buttons inside persistent `printActions`. Keep the Setup polite status wrapper always present, with only its warning paragraph hidden, so live-region registration precedes a new message. Do not announce the identical Print copy a second time. Only assign textContent when the text changes. A single private presentation helper updates both nodes with textContent and hidden state, without touching geometry, profiles, hash, build/export IDs or download gating.

Example copy: `Custom build volume: 300 × 256 × 256 mm. Loaded print settings specify 256 × 256 × 256 mm. Parts are arranged for the custom volume; the 3MF keeps the loaded print settings. Confirm the build volume in your slicer before printing.` Show exact current XYZ dimensions. Warn for valid smaller, larger, height-only and ordered-axis differences; equality clears both warnings. Keep intentional overrides available.

Use the actual active raw `profile.config`, not select names. Derive a positive finite loaded volume with existing `bedFromConfig` in the profile owner, alongside the established derived keep-out metadata. A small nullable derived volume field is acceptable if needed to avoid repeatedly parsing/logging a known unreadable profile on every keystroke; it must be refreshed/reset synchronously by `showProfile` and must never become a geometry/config authority. Do not introduce a cache abstraction or a new settings model. Unknown/missing/invalid profile volume means no measured mismatch; log context through the existing profile flow, preserving its explicit unknown-bed note. Do not silently swallow parser errors.

Read current bed fields with numeric/LIMITS semantics independently of the rest of the form. Empty, nonfinite or out-of-range axes hide stale comparison text; unrelated invalid can/row fields do not erase a true bed warning. Fractional bed dimensions remain supported: HTML `step=1` mismatch must not make a valid fractional volume disappear. Compare ordered numeric XYZ values without rounding the request.

Refresh on direct bed input before any invalid-design early return, `showProfile`, and `followBed` after it assigns dimensions. Also refresh explicitly at startup after both `loadHash` and `restoreProfileBed`, even when restoration returns false: `loadProfile` initially renders before these direct field/hashPicks assignments. Navigation/fallback reconcile through their existing owners after fields and profile are current. Clear hides warnings while retaining the typed bed. A successful import/picker follows its normal target bed and clears mismatch; failed/superseded import retains the current profile and warning. Explicit no-picks links with a saved profile derive mismatch from current fields. Pending incoming catalogue picks use the existing target notice and gating; suppress a misleading comparison against the provisional saved profile until resolution. Keep catalogue failure/fallback behavior.

Do not modify profile bytes in storage or 3MF. The custom volume still drives generation/packing. A warning must not cancel exports, mark a build stale, overwrite status or change Share. Record this selected policy in the relevant docs/code comment.

## Review and verification

Independent native and actual-model-verified Claude Opus review this concrete plan before implementation and the final source/test diff before acceptance. Use a single implementation owner and separate verifier. No shared runtime while dependencies are edited. Preserve the ZFiller hash and all unrelated source/tests/reference/audit files; capture old-test expected deltas before editing.

New browser regressions should cover:

- Accessible Organizer layout naming; existing recovery tests retain behavior and get paired copy only.
- Row details initially closed, keyboard-open content with exact Level/Row/copy identities, and open/focus/Print+document scroll retention across a real passive estimate result.
- Actual imported custom profile bytes and requested custom bed retained with warning visible in Setup and Print; real 3MF download remains enabled and contains exact original config bytes. Include a truly differing packed volume, using existing worker/archive observation patterns.
- All-axis/fractional/equal/invalid bed transitions and unrelated invalid design behavior; Clear, profile replacement, missing-bed import, failed import and no-picks hash override. A held catalogue must prove startup explicit no-picks mismatch before release, and pending-picks suppression before release in its separate case. Pending catalogue behavior must retain prior target notice/gating. Keep this a small meaningful set rather than a duplicate exhaustive state machine suite.

Run `bun run check`, `bun test test/`, `bun run build`, `bun run test:ui` and `git diff --check` on frozen bytes, serially. Keep original deadlines, assertions and thresholds. No lint script exists. Inspect actual desktop/phone screenshots in both themes with row detail closed/open, Setup/Print warning, keyboard focus and overflow. Reuse current contrast/viewport checks; visual metrics alone do not replace manual image inspection. Pause/resume the identity-checked dev watcher around shared build/browser output with a finally guard. Preserve failures and diagnose their causes; no test weakening or automatic repeated full-suite retries.

The final new UX working tree stays reviewable and uncommitted unless the user separately requests its commit. Other deferred STL/reason-only APIs, rejected-reason collection and row-warning grouping are outside this pass.

## Verification corrections

The first focused run found a new-test locator error: Chromium names the combobox exactly `Organizer layout`, while Playwright exact label text includes the descendant options. Actual AX diagnostics justified the exact role/name oracle; the same mode, packing and byte assertions remain. The corrected eight-case suite passed.

The first full browser run passed 180 of 181 cases. The existing action-markup contract rejects `.actions p:empty`; Print's dynamic warning placeholder therefore uses a generic block instead of an empty semantic paragraph. The original structural test is retained. The full native gate had passed 1,808 cases; after this HTML-only correction, rerun its directly dependent `test/validation.test.ts`, strict check, build and the complete browser suite. Preserve the full native result with an exact delta proof that every native/runtime source and test remains unchanged. Visual acceptance follows only a green complete browser run.
