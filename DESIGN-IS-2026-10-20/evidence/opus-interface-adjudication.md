# Live-browser adjudication of Opus interface findings

2026-10-20. Independent native Codex subagent (inherited host model; not Claude Opus). Read `.slice/ux-generation-audit-20261020/opus-interface.md`, then tested the three assigned claims against the already-served application at `http://localhost:3000`. No build, full suite, product/test edit, slicer or dependency change. Scripts, JSON and logs are under `.slice/ux-generation-audit-20261020/native-ui/`.

| Opus item | Classification | Confirmed user effect |
|---|---|---|
| P2-1 layout reset | **Valid observed UX defect; narrow attribution** | Changing only Pattern discards an explicitly selected viable layout, changes depth/plates, and can change feeding style and capacity. Current code intentionally reranks to index0; do not call it an asynchronous state corruption or prove intent solely from the profile-path comment. |
| P2-2 uniform no-fit diagnostic | **Valid explanatory UX defect** | Real printer restriction is discarded; roomy shelf is paired with generic minimum shelf dimensions and a broad printer hint. Build rejection itself is correct and safe. |
| P2-4 export/profile race | **Valid confirmed P2 lifecycle defect** | Clear/picker changes cancel an already requested real export with no user-facing cancellation notice; Clear leaves a permanent Packing spinner. STL is unnecessarily cancelled too. |

## P2-1: appearance edit changes a still-viable selected arrangement

Evidence: `opus-interface-probe.ts`, `opus-interface-probe.json`, `opus-interface-probe.log`; stronger feeding/capacity variant in `layout-style-probe.ts` / `.json`.

- Real page input: shelf300×520×450, auto-feed alternatives enabled; no stored profile.
- First run selected card index1:50 cans, two lanes, four auto-feed tiers,296×520×395mm. After changing Pattern from Hex to Circles, selected card became index0:50 cans,296×487×387mm. Plate count changed51→44 and hash `layout=1` disappeared. The520mm candidate remained in the list.
- Second run selected card index2:56 cans, two lanes, four separate tiers,296×486×399mm. Changing only Pattern to Circles selected index0:50 cans, auto-feed,296×487×387mm. No explicit feeding or capacity setting was edited.

Source: `src/main.ts:625-659` routes the appearance edit to `editDesign`; `:473-479` calls `refit()` without a desired index; `:671,733-745` defaults to the top-ranked candidate. `:1506` omits the layout hash when index0. Existing source comment at `:659` explicitly acknowledges resetting selection, so this is established reranking behavior with an undesirable UX consequence, not evidence of an accidental race. `followBed`'s shared-link comment (`:1377-1379`) establishes a narrower profile-path preservation contract and does not alone prove universal product intent.

Confidence: high on observed effect. Preserving semantic arrangement after nonstructural appearance edits is a reasonable UX recommendation; matching only the old numeric index is insufficient if later edits alter candidate ordering/availability. Do not promise to preserve infeasible designs.

## P2-2: correct printer rejection with a vague explanation

Evidence: `opus-interface-probe.json` records both actual180mm and230mm can-height cases. Diameter66mm, roomy600×520×500 shelf, front gap0, separate tiers, outer sides Nothing; select the real A1 mini picker and observe bed180³.

Observed text:

- Can height180: `Nothing fits. A single lane needs 207 mm of width and 103 mm of height. Check usable shelf depth (520 mm), front gap and printer build volume too.`
- Can height230: the same text except minimum width257mm.

The shelf exceeds both stated minima. The viewer repeats this message, no layout cards remain, and downloads stay blocked. The message does mention printer volume; therefore it is **not** accurate to say the user receives no printer hint or is explicitly told to enlarge the shelf. The deficiency is that it discards the actionable printer-specific rejection and asks the user to diagnose the cause.

Production source check: `src/solver.ts:208-220` discards every layout with FAIL, while `laneNeeds` at `:133-139` provides width/height summaries without returning rejected manufacturing reasons. The UI uses these minima at `src/main.ts:721-727`. An independent arithmetic-only probe (`no-fit-source-probe.json`) confirms can-height180 has0 candidates on180bed but2 on256bed; `check` reports `can is too long for this printer` and an end-wall orientation failure for a480mm example. For230mm can height, the256mm control still had0 candidates because the current row/deck-envelope constraints also matter; do not claim256mm is sufficient for that case.

Confidence: high on observed message and discarded reasons. Improve diagnosis using actual rejected constraints, not an unsupported assertion that a particular larger printer will always solve every failed layout. This is not evidence of malformed exported geometry.

## P2-4: real export response is discarded after settings change

Evidence: `opus-interface-probe.ts` / `.json` / `.log`, cases `export_3mf_clear`, `export_3mf_pick`, `export_stl_clear`.

Method: each clean page uses the real production Worker. A test-only wrapper around the page's Worker `onmessage` setter holds **only** an actual completed `type="file"` response and leaves builds/estimates unmodified. Wait until one real response is held; change settings; release that same response. This models asynchronous delivery after a newer settings intent. No fake file, stale build ID, modified worker computation, forced internal state or synthetic failure is injected. Download listeners are installed before the click.

Controlled design:160×305×254 shelf, separate tiers, P2S profile,256mm bed. P2S/no-profile have no differing exclusion, so Clear does not trigger a geometry rebuild; toggling Translucent keeps the same printer/bed. This isolates profile ownership from stale geometry.

Actual outcomes:

| Action while file response held | Status before change | Status after release | Browser download events |
|---|---|---|---:|
| 3MF → Clear | Packing3MF, busy | Still `Packing 3MF…`, busy |0|
| 3MF → toggle Translucent | Packing3MF, busy | `Print settings loaded from ... translucent.`, no cancellation explanation |0|
| STL ZIP → Clear | PackingSTL, busy | Still `Packing STL zip…`, busy |0|

Each result remained unchanged after1200ms following release, with estimates still functioning. Source makes the outcome deterministic: `showProfile` increments `exportId` (`src/main.ts:1268`), even for Clear and format-independent profile changes. The real reply fails the current-ID check and reaches only `console.info` (`:905-912`); no status cleanup occurs. `adoptProfile` can replace the packing status with its own success (`:1303-1307`). STL export carries no profile at all (`:1257`), so its cancellation is unnecessary on these settings-only edits. The browser-state skill explicitly requires superseded outputs to be reported to the user.

Narrowing: preventing download of obsolete3MF settings is the correct safety behavior. The defect is silent cancellation/unfinished progress, plus invalidating profile-independentSTL in the isolated case. The test does not measure real-world frequency or worst-case packing duration. Keeping exports latest-intent-safe remains essential; do not fix the spinner by downloading an obsolete3MF.

## Tagged E2 follow-up

Reviewed the root's separate `native-export/custom-share-tagged-probe.ts` and `.json`: the source has five walls/40% infill plus `different_settings_to_system=["wall_loops;sparse_infill_density","",""]`, and actual Share→fresh receiver→download loses all three keys. This strengthens the earlier imported-settings substitution finding using an explicitly encoded modified-process fixture. Added the same bounded conclusion to `native-adjudication.md`. No actual slicer import/toolpaths were tested, so those effects remain unverified.
