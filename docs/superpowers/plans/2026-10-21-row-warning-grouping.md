# Group repeated row warnings

User authorization: commit the verified UX pass separately, then group repeated row warnings into concise messages that identify every affected Level/Row. The signed UX commit is `ad0a24f`. Preserve the pre-existing ZFiller modification. No push, deployment or second commit is implied.

## Intended behavior

Only independent-row Print warnings change presentation. Group retained-boundary warnings by exact structured reason, showing that reason once with every physical Level, source Row, repeat copy and lane pair. Coalesce multiple lane pairs beneath one physical-level label rather than repeating the same label for every pair. Group ordinary row warnings by their complete exact existing message, including its Lane identifier, with every affected Level/Row/copy. Different reasons/messages and categories stay distinct. Groups follow first source appearance order.

Keep warnings visible outside the initially closed row details and before downloads. Keep every detailed per-boundary list and physical heading unchanged. Warning-free and fully shared rows must not gain warnings. Re-rendering after edits or passive estimates must not retain stale locations. Generation, validation, requests, source warning arrays, URLs, quantities, raw profile bytes and export gating remain owned by their current code.

## Small implementation boundary

Use local Maps and existing textContent/paragraph rendering inside `renderIndependentRowsSummary` in `src/main.ts`. No new module, exported helper, warnings schema, parser, dependency, geometry/reference or profile change. Reuse existing DOM/styles and disclosure/focus/scroll owners.

Structured row boundaries already carry their exact reason and lane indexes. Associate them with existing row warning items by equality with the producer's canonical full string; do not parse English with regular expressions, strip prefixes heuristically, call check/planners again or invent a second validation owner. Reconstruct each row's existing physical Level/Row/copy prefix once for the exact lookup.

Iterate authoritative outer `layout.warnings` when emitting groups: each known group appears at its first occurrence; unmatched/global messages remain verbatim in their original sequence. Do not replace the source warning array with a flattened reconstruction from rows. Distinguish ordinary-message keys from boundary-reason keys. Preserve all targets, while avoiding repeated location text within a reason. Use generic current patterns rather than a reusable grouping framework.

Pin the local shape to a group message plus a Map from physical-level label to lane pairs (empty pairs for ordinary messages). Build source associations per row, then collect group locations from the authoritative outer warnings, placing each group reference into an ordered entries list on first occurrence. Render that list only after all scopes are collected. Locations follow ascending source Level order. Add a short code comment naming the duplicated `rows.ts` rowLevelLabel and retained-boundary formats.

Example: `Both walls retained: REASON · Level 1 (Row 1, copy 1 of 2): lanes 1 and 2, 2 and 3; Level 2 (Row 1, copy 2 of 2): lanes 1 and 2, 2 and 3; Level 3 (Row 2): lanes 2 and 3`. Ordinary example: `Lane 1: ORIGINAL MESSAGE · Level 1 (Row 1, copy 1 of 2); Level 2 (Row 1, copy 2 of 2)`. Each physical label appears once per group. The final nonrepeated row has no copy suffix. A singleton message uses this same message-then-location format.

Update README with one concise description. Existing tests must remain byte-identical; discovery found no required expectation or interaction changes. Add `test-ui/row-warning-grouping.ui.test.ts` using real builds and independent fixture-known assertions. No public test hooks, synthetic successful workers, arbitrary sleeps, altered timeouts or weakened assertions.

## Meaningful regression cases

1. Real three-level fixture: Row 1 has three equal lanes, repeat 2, rear loading on; Row 2 has three lanes at slopes 0/3/3. Common diameter 66, can height 122.5, depth 240, lip gap 5; auto height/span, flat base, sharing/top cover on; shelf 600/400/500, front gap 0. Assert the six exact original warnings from the real outbound build-rows request, in their original order: five carrier reasons and one different-deck-slopes reason. Then assert exactly two grouped messages: carrier with all five targets and slope with only Level 3 (Row 2), lanes 1 and 2. Each reason and affected physical label appears once per group; no copy suffix on the nonrepeated final row. This independently checks preserved source data and shortened display, rather than deriving expected groups from implementation output.
2. Real edit transitions: sharing off produces no retained warnings (raw source and displayed arrays both empty). Sharing on restores both groups; a slope edit merges all six original boundaries into one reason group, and restoring the slope splits it back into the complete original two-group array. Reducing repeat 2 to 1 leaves four raw boundary warnings and two groups, removes old Level 3 and all copy suffixes, and changes `(Row 1, copy 1 of 2)` to `(Row 1)`. Detailed row lists remain complete and downloads remain available. Reuse the old passive-estimate focus/scroll suite rather than duplicating its state machine.
3. Warning-free/shared/single-row regression: no retained reason when boundaries actually share; navigating from repeated warnings to a clean design leaves raw source and displayed warnings empty. Uniform and mixed owners remain covered by their existing suites.

### Corrected fixture assumption

The first focused run passed all 28 existing cases and failed the three new cases because the plan incorrectly predicted three ordinary rear-loading warning groups. Independent source review and a pure diagnostic using the unchanged resolver proved that independent rows force cascade=false, so stacksOnTop is false and rearTier is 0 for enabled rear loading. Gang sides are also off. These are the only nonfatal lane-check paths; all other check failures reject the request. Thus valid independent rows currently produce retained-boundary warnings only. The exact source fixture has six warnings, not twelve, and they correctly become two displayed groups, not five. No production change is needed. Preserve all failure logs and correct only the new fixture oracle, strengthening it by observing actual original worker request warnings. Generic ordinary/unknown handling remains independently source-reviewed rather than falsely claimed as covered by an unreachable real fixture. Do not inject invented warnings or weaken existing tests.

## Review and verification

Independent native and actual-model-verified Claude Opus review this concrete plan before implementation, then final source/test diff. One implementation owner; all runtime waits for a completed frozen source snapshot. Allowed paths are main, README, this plan and the new browser test; all other existing files/tests remain protected. Preserve current signed commit, index and ZFiller bytes.

Run strict typecheck and the focused new browser file with independent-rows, row-recovery-and-guidance and ux-simplification on frozen bytes first. Once these pass, run canonical full native units, production build and full browser suite, serially, plus git diff --check. Keep original deadlines and all old assertions. Do not run/import production slice.ts or Bambu CLI. Check current watcher identity/CWD before any pause and resume in finally if one exists; an absent watcher needs no restart.

Inspect actual desktop and phone captures in both themes, with grouped warnings visible, row details closed/open, exact labels/keyboard focus, retained boundary lists, downloads and usable canvas. Measure no horizontal overflow and unchanged source/dist hashes; root manually views representative screenshots. Preserve and diagnose failures before any justified rerun. New warning-grouping changes remain reviewable and uncommitted.
