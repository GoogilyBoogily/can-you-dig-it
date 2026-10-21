# Adjudication of the final Opus generation review

2026-10-20. Native Codex follow-up; final Opus source review was read only after the earlier independent generation/visual reports were complete. This adjudication executed isolated production-API probes. No product code, tests, snapshots, builds, full suites or slicing changed or ran.

## Confirmed P2: overlapping Gridfinity joint schedules remove a snap prong

The final Opus P2 is confirmed with actual production geometry, with two material corrections: **the seated assembly does not collide in this probe**, and **back alignment also reproduces the defect**. The proven defect is loss of intended joint material/retention geometry, not a proven inability to seat or a quantified physical-strength failure.

### Exact reachable input and resolved output

Uniform mode, shelf 170 × 300 × 150 mm, front gap 0, can Ø77 × 122.5 mm, separate tiers, Gridfinity base, lane aligned to the front of its floor, 180³ mm bed, 3 mm margin, fit 0; remaining `DEFAULTS`, including cover on. `fitSpace` returns the first layout at L=253 mm, one lane, one tier, three cans. This is the first-ranked production solution, not a manually modified seam plan.

Local reproduction link (normal uniform hash): `http://localhost:3000/#w=170&d=300&h=150&front=0&canD=77&canL=122.5&cascade=off&base=gridfinity&along=front&bedX=180&bedY=180&bedZ=180&fit=0`.

Actual production resolution:

- Grid floor/foot X: `[-126.5, 167]` mm; Y: `[-83.75, 83.75]` mm.
- Seams: `[-55.66666666666667, 55.66666666666667]` mm.
- Pins/bosses: `[-81.5, 0, 81.5]` mm.
- Wall/deck ears: `[-113.5, 104.5, -78.66666666666667, -32.66666666666667, 32.66666666666667]` mm.
- The seam ear at −78.6667 is **2.8333 mm** from the −81.5 pin; the existing same-feature separation contract is **23 mm**.
- `check` returns `[]`; every requested unique solid is `NoError` and connected. `packPlan` accepts all **26** physical copies, and the actual `threeMf` serializer returns **144,663 bytes**. This demonstrates generation/packing/serialization acceptance; a new browser download was not needed or claimed.

### Actual material and joint probes

The production `buildAll → partList → assemblyPlacements/stand` chain was used, together with the same `earJoint`, `pinJoint` and `tabBox` specifications as the builders. On **each** side:

| Probe | Measured volume |
|---|---:|
| Plain Gridfinity boss inside the intended ear slot | 102.6000 mm³ |
| Expected two-prong ear tab within the wall bottom | 45.40617 mm³ |
| Expected ear-tab material removed by the pin-receiving notch | 21.90155 mm³ |
| Expected ear-tab material remaining in the actual wall | 23.50462 mm³ |
| Actual seated grid-deck/wall intersection | approximately 0 mm³ (under 1e−12) |

Decomposing the ideal tab identifies two prongs of 22.70309 mm³ each. The pin notch removes **21.90155 mm³, about 96.5% of one prong**, and none of the other. This explains why topology and collision tests can pass: the competing receiver cavity removes the material that would otherwise collide with the boss. It also establishes the functional-feature loss independently of a center-distance calculation.

The raw slot extends below the deck and intersects ordinary Gridfinity floor material even in controls, so total `gridInSlot` volume is **not** used as a standalone failure oracle. The isolated plain-boss/slot overlap and intended-prong material differences are the relevant evidence.

### Root cause and support role

`planSections` uses a symmetric expanded half-footprint to locate cuts (`src/geometry.ts:193–206`). With an asymmetrically aligned floor this can make the actual lane's end section much shorter than the symmetrized footprint section. `laneOf` then adds seam ears at `seam ± 23`, checks them against end ears, and excludes them from the normal pin-distance filter (`geometry.ts:369–375`). `check` has no corresponding all-ear/all-pin separation gate.

These are not decorative ears. They are physical deck supports carrying the wall's downward snap through a deck slot; the Gridfinity deck also deliberately has plain receiving bosses because it prints feet down (`geometry.ts:727–734`). The affected ear is in the front wall/deck section beside the −55.6667 seam. Dropping it might remove the immediate overlap, but would also remove a planned supporting/retaining site. **Do not adopt that deletion without preserving each section's intended support and retention contract.** Prefer a compatible cut/site plan or an explicit failure when no supported plan exists, plus a pre-build invariant that covers fixed/end/seam ears, not just ordinary interior ones. Any deliberate support change needs its normal geometry/retention review.

### Controls and corrections to Opus reach

- `along: "centre"`: first layout remains L253, but its centered floor selects one cut `[0]`. Minimum ear/pin separation is 23 mm.
- `along: "back"`: floor X becomes `[-167,126.5]`, **the same two symmetric cuts and same ear/pin schedule recur**, minimum separation 2.8333 mm. Opus's claim that back alignment is safe for this example is false.
- The second offered `along: "front"` layout at L300 uses one center cut and minimum 23 mm separation. Its expected ear prongs remain intact in the same production probe.
- No claim is made that every non-centered floor or every printer below a particular threshold fails. That reach requires a sweep, not extrapolation from this one case.

Existing tests demonstrate the right separation contract in `test/multiple-seams.test.ts:20–40`, but those arithmetic cases use flat bases. The geometry variant at lines 109–124 covers centered Gridfinity geometry, so it does not cover this asymmetric floor/cut interaction. A regression should verify actual intended snap-prong material as well as distances, connectedness, seating and export.

**Evidence:** `.slice/ux-generation-audit-20261020/native-generation/gridfinity-ear-probe.ts` / `.jsonl` and `gridfinity-ear-controls.ts` / `.jsonl`. Commands: `bun <probe-path>`; both exited 0.

## Confirmed P3: automatic mixed rear loading explains the wrong limiting condition

`src/solver.ts:65–76` first finds two height-fitting cascade tiers, reduces the automatic even count to one for rear loading, then emits the generic “shelf has no room for two cascade tiers” message.

Production probe: two default-size mixed stacks, each exact depth 300 mm and tiers Auto, shelf 400 × 300 × 210 mm. With rear loading off, both stacks resolve to two tiers. Turning only rear loading on throws:

`Stack 1: the shelf has no room for two cascade tiers with these settings`.

The rejection is correct for the requested combination; the reason obscures the odd-tier requirement. The minimal change is specific recovery copy when parity reduction caused the failure: three cascade tiers are needed for this rear-loading arrangement; increase height or choose another feeding/loading configuration. Do not silently keep two closed tiers. The probe is appended to `gridfinity-ear-probe.jsonl`.

## Confirmed P3 opportunity: multi-row sharing allocation is discarded

The claim is correct at `src/rows.ts:134–141`: multi-row requests do not run the full cut fallback, but do run `planSharedWalls` (compatibility, envelopes and support/catch allocation), then replace every successful shared result with the carrier restriction. Calling this the full **cut search** would overstate the code path.

A supported production resolver probe used four lanes per row, Ø20 × 122.5 mm cans, common 240 mm depth, zero slope/lip gap, flat base, 600 × 240 × 2000 mm shelf. All tested repeated arrangements resolve with the same footprint whether sharing is on or off:

| Expanded rows | Sharing off | Sharing on | Repeated warnings with sharing on |
|---:|---:|---:|---:|
| 2 | 4.35 ms | 9.02 ms | 6 |
| 16 | 15.93 ms | 30.35 ms | 48 |
| 32 | 15.91 ms | 66.36 ms | 96 |

These single local native timings demonstrate measurable wasted work, **not a browser freeze or a general worst-case bound**. Preserve cheap useful incompatibility explanations, avoid allocating sites for interfaces that the carrier rule unconditionally retains, and consolidate the repeated carrier explanation in the UX. Keep the sharing option for a single physical row; removing the whole feature axis would be the wrong simplification.

Evidence: `.slice/ux-generation-audit-20261020/native-generation/rows-discarded-sharing-probe.ts` / `.jsonl`.

## Correct the Opus timing/test statement

The final Opus assertions “No test times the cut search” and “the only exhausted-search test uses cascade stacks” are false. `test/shared-joint-audit-fixes.test.ts:167–179` explicitly times eight **flat** identical exhausted-search stacks with a 1000 ms budget. Its coverage is narrow: exact identical stacks exercise the fast equivalence pruning, rather than the varying-width case.

The earlier independent native probe measured eight varying widths at 1076–1119 ms versus eight identical widths at 48–50 ms, and the parent supplied browser reproduction at 1177–1215 ms. The substantive performance concern is therefore confirmed elsewhere in this audit; the claim that no timing test exists must not survive into the final report. Preserve both existing test coverage and the demonstrated gap.

## Remaining Opus statements

The common-depth/simple-seam carrier restrictions and bounded shared-wall search are documented supported envelopes. They are not newly found correctness defects. “Repeated separated rows always fail” and a universal length threshold are broader claims than the source-only reviewer proved; this follow-up does not promote them to new findings. The harmless-cut hypothesis remains unverified and should remain a hypothesis.
