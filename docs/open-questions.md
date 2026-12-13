# Open questions

As of 2026-12-03, the owner's primary printer is the Bambu Lab P3C. The
November shared-divider and outer-corner trials were sliced and digitally
verified on the P2S. Their time, material and pedestal checks apply to those slices.

### P3C and tier lock review, 2026-12-12

The owner approved primary P3C development, continued support for the existing
printers, and comparison of simpler hand-released locks. A discreet seam or
recessed access point is acceptable. Keep the 6 mm envelope and current capacity.
See [the P3C trials and joint comparison](p3c-trials.md) before printing.

**Resolved, 2026-12-12.** Local refresh restores the exact saved print profile.
Share adds recognized preset names to the clipboard copy. Explicit incoming
presets still apply for that link until a local profile change. The P3C outer
trial retained all 2,132 settings bytes after Share and reload. A fresh browser
opening the copy received the 545-byte stock profile with textured PEI.

Inspect now compares complete archived assembly spans with the shelf and front gap
entered at import, and individual plate spans with the form bed. The automatic report also screens audited plate placement, spacing,
bed contact, downward faces and seated solid intersections. New measured assignments
carry per-tier loading and rolling segments. See [the inspection limits](../README.md).
Open work includes joint engagement and release through the full service cycle,
slicer layer support, gravity feed and physical qualification. The experimental
tier lock remains outside production until the release and motion limits hold.

## Inspection and saved-model audits (added 2026-11-11)

The owner selected optional in-app Inspect tools and a future concealed tier lock
removable by hand from inside an empty lane. The first viewer increment provides
orthographic views, preview-only section cuts, per-shown-copy selection/visibility
and direct mesh-point measurements. It does not change joint geometry or establish
physical fit. The profile upload imports print settings. The separate Inspect dialog
now reads model geometry without applying those settings. The version-1 audit writer and worker download integration now record
complete source identities, assembly poses, print-copy mappings and member hashes.
Resolved 2026-12-12. Browser exports use the validated shelf at selection and a
build-time SHA-256 generator fingerprint. Older files retain nulls. Actual-can
profiles are empty until the user assigns them to physical targets.
For an assigned 3MF the worker carries the selected measurements with the export request. Web Crypto failures stop the 3MF
export explicitly while preserving STL export and cached estimates.

The read-only Inspect import now validates bounded package data and reads geometry.
Audited v1 files use their recorded poses after hash/count/source-copy checks; legacy
files show print-layout coordinates, not inferred assemblies. The owner's archived
68-object project reads as 29 plate groups. The owner explicitly chose a print-layout-
only retry after stale assembly metadata: that retry is a separate action, never an
automatic downgrade, and still enforces ZIP/XML/geometry checks. Renderer precision,
file caps and complete inventory are exposed in the dialog and README.

The 2026-11-13 Inspect increment adds a temporary, manually positioned measured-can
reference envelope, independent of model sizing, plus a conservative axial body band
over all shoulder splits and axial travel. It does not infer can poses, measure lane
width, perform mesh collision/contact tests or save those inputs in downloads.
Inspect now offers the two measured reference cans and can store named dimensions
in this browser. Placement is manual. The design viewer can explicitly assign
multiple profiles to a resolved uniform lane, mixed stack or expanded row-level lane
in the current build. Audited 3MF downloads carry those measurements, and read-only
file inspection displays the recorded targets and dimensions. The final Linux
browser run passed all 12 can-envelope cases, including persistence and the real
3MF download/import round trip. Real contact and
clearance checks, joint insertion/removal, and reconstruction of older assemblies
remain open.
Slicer re-saving may remove metadata or change its bound members. No Bambu or Orca
preservation/acceptance or physical qualification is claimed by this increment.

Measured cans are overall length/maximum diameter/straight body length
122.5/66/100 mm and 155.8/57.5/142.5 mm. The owner separately confirmed
straight-body diameters of 66 mm and 57.5 mm respectively. Individual shoulder
lengths were not measured. The reported corner defect is at the front
tier connections, not the rear end panel. Accept the owner's reported sideways
disengagement; no video is required as proof. Preserve the earlier evidence and
failed slicer/material checks while developing and qualifying the replacement.

The 2026-11-17 base-mark implementation assigns job-local pairing/section codes
on protected deck undersides, with tier/level uses in the parts list, STL legend
and optional audited-3MF metadata. Interchangeable section sets share codes. Missing
engraving stock is reported explicitly. Printed legibility remains unqualified;
wall/end-panel marking and cross-job compatibility are not implied.

The owner chose to retain 6 mm walls and current shelf capacity on 2026-11-17.
The concealed tier keeper and alignment features must be redesigned for that
thickness; the private 7.6 mm prototype must not widen production layouts.
Retain the under-deck paddle, a rigid released-position stop, hand removal from
inside an empty lane, and new matching interfaces. The default-fit limit is
0.5 mm total lateral movement at the joint seam, including rigid-body rotations;
report tilt separately and give the detent no locating credit. The production
tier connections remain unchanged until that redesign is qualified. The adopted
lip, wall faces, centre support and pairing marks do not resolve tier retention.

The 6 mm integration review also identified two source-level constraints. A shared
divider needs coordinated, face-specific keeper pockets and ear notches; opposing
pockets cannot simply occupy the same longitudinal position. Full-width alignment
ramps must clear features belonging to both neighboring lanes. Cascade deck
mirroring must not reverse the integral spring and stop relative to its separate
keeper: host features need a consistent final assembly orientation. The owner's
mixed, shared-wall arrangement requires its own qualification; a successful
single-lane prototype does not establish that coverage. Evidence and the proposed
integration map are in `.slice/six-millimetre-joint-20261117/opus-integration-map-v2.md`.

The 2026-11-18 private C1 inspection uses configuration-scoped source identities.
Earlier prototype names aliased different widths and patterns. The correction
preserves exact native and printable mesh buffers, indices, poses and quantities
across two widths, three fits and five patterns. This is private-fixture evidence,
not a change to production exports. The current page is
`.slice/tier-locator-visual-20261117/inspection-v3.html`; its reviewed payload transfer
preserves all 192 displayed occurrences. Historical 864-view and 72 CPU-buffer
checks carry forward at their original scope. A fresh browser replay failed during
Chromium startup before loading the page, so no fresh browser pass is claimed.

The installed narrow C1 fixture at default fit admits **0.44792025 mm of
relative horizontal front-seam travel** with the four followers in their
prescribed positions. The 0.5 mm maximum over all seated motions remains
open. The rear deck extends 63.1 mm beyond the last support tab. Loaded
behavior, passive spring response and shared-divider operation still need
qualification before production adoption. The continuous movement and the
limits of the rigid-material model are documented in
`.slice/service-historical-rigid-sweep-review-20261119/report.md`.

A separate front-corner prototype uses a captive sliding fork with two rails,
one above and one below the seam. With the wide-mouth rails and a separately
keyed collar, the default-fit upper bound between any two indexed front-corner
positions is 0.440158 mm across both fixture widths and hands. The calculation
includes motion of the bearing in its wall sockets. The final collar-owned
index limits seated rotation to 22.135°. A prescribed 1.2 mm spring withdrawal
clears its tooth at zero paddle turn. Loaded retention needs a physical check.
All 12 rigid assembly and repair sweeps cleared. The six-part experimental
coupon sliced at 38.29 g on the P2S and passed 446 index deposition checks.
In the November 19 revision, moving the fork termination within the lower wall
still left a 3.47 mm perimeter starting in midair.
In the owner's 68-part shared layout, adding one keeper, fork and collar per
physical divider gives 74 placed components. The tapered primary deck ear and
relieved follower ear clear all 2,701 nominal component pairs at default fit.
Both shuttle strokes clear the rack. The production lip clears the shuttle in
its current assembly orientation. See
`.slice/front-seam-direct-locator-20261119/shared-trial/full-rack.json`.
See `.slice/service-keyed-axle-feasibility-20261119/printed/report.md` for the proof and
`.slice/front-seam-direct-locator-20261119/` for the private fixture.

On November 20 the owner approved moving the fork stop and cam backing onto
the existing top-loaded collar. Its outer face sits flush with the 6 mm wall.
P2S toolpaths for both complete collars and both changed lower-wall regions
passed the previous-layer support check using each move's reported extrusion
width. All 1,008 targeted deposition checks passed. The 0.440158 mm rigid
indexed upper bound transfers to the four exterior test seams and the two
shared dividers in the reconstructed rack. See
`.slice/captive-collar-20261120/report.md` and
`.slice/collar-motion-transfer-20261120/report.md`.

The revised shared ears support the deck and clear the retracted fork during
service. Moving the three upper lanes together produces the same eight snap
contact pairs as the original rack. The remaining print blocker is the
paddle's upper V-shaped lug. Its 10.68 mm perimeter starts 2.565 mm from
the preceding layer and over 47 mm from any earlier deposition on that layer.
The lug also provides secondary hold-down and engages the 100° rigid stop.
A permanent rib and clearance roof reduce the receiver's required bearing
stock. The owner approved removable print-only support under the original lug.
See
`.slice/captive-collar-20261120/shared-qualification.md` and
`.slice/captive-collar-20261120/coupon/loop-contact.json`.

The November 20 physical-test projects place a separate slide-away pedestal
beside the paddle. Both native P2S toolpaths back the full 10.68 mm first lug
perimeter and its bead footprint across a measured 0.20 mm air gap. The
pedestal clears the loose paddle over 25 mm of outward travel in the model.
The six working meshes in the outer coupon and seven in the shared coupon
retain their qualified geometry. The project files are
`.slice/captive-collar-20261120/shared-fit-trial/shared-divider-fit-trial.3mf`
and `.slice/captive-collar-20261120/support-pedestal-v4/outer-corner-fit-trial.3mf`.
Open the selected file as a project and retain its plate layout. Physical
confirmation still needs a clean pedestal release, a free turn from the
closed index to the released stop, and measured total travel at the front seam.

Further private checks on 2026-11-18 found that all 24 proposed poses in the
narrow, default-fit full-assembly trial exceeded the native rigid-intersection
threshold; they established no maximum seam play. The loose-front passive audit
covers 190 of 200 angle ranges under its existing numerical assumptions,
leaving 480 unresolved piece roots and no whole-row bound. Its rear counterpart
has not received that refinement. The local service model exposed an artificial
0.006 mm gap where the native wall faces meet. The reviewed
records are in `.slice/full-assembly-falsification-review-20261118/`,
`.slice/passive-delta-front-review-20261118/` and
`.slice/service-pose-continuation-review-20261118/`.

A subsequent angle subdivision resolved the first failed loose-front terminal
cell (38.75°–38.78125°) with its complete inherited constraints. This local result
does not update the full-row count or establish a seam-play bound. A separate
2,233-intersection scan found no free-to-blocked re-entry at six sampled actual
angles and reproduced the defective control's re-entry. Behavior between samples
remains unresolved. Independent reviews are in
`.slice/passive-angle-cell-review-20261118/` and
`.slice/passive-loose-falsification-review-20261118/`.

The finite wall-butt coverage was subsequently corrected and independently
reviewed for the narrow, default-fit front walls. All 28 native horizontal cap
triangles have certified 0.17 mm backing to their actual mating plane. Their
skins touch at nominal alignment and overlap by 2.56860300968 mm³ at the archived
downward shift. This closes the proof-only gap at that interface; integration
into the movement solver remains pending. Other contact surfaces, all 36 pose
boundary faces and the total seam-play requirement remain open. See
`.slice/service-boundary-coverage-review-20261118/`.

The full loose-front angle refinement subsequently certified 191 of 200 base
ranges. The newly covered range is 43°–43.5°. The nine remaining ranges contain
4,214 unresolved subintervals. In 4,184 of those, even the raw clipped bound is
at or below the required threshold. Removing numerical allowances would not
resolve those intervals. The full-row bound remains open. The calculation and
source data are in `.slice/passive-angle-front-20261118/REPORT.md`.

At default fit the two front wall sections retain their vertical order over two
separated bearing regions on collision-free paths from nominal up to first exit
from the tested pose bounds. Two implementations agreed on all 1,260 fixed-pose
cell-pair checks. The horizontal mating surfaces permit lateral sliding. See
`.slice/service-butt-pose-integration-20261118/report.md`.

At default fit, four ramp faces and two keeper contacts limit total sideways
travel to 0.383195 mm when all parts keep their nominal orientation. Allowing
yaw introduces a 0.5400 mm sideways chord in those constraints alone. The
actual deck blocks both endpoints, so this chord cannot establish excessive
play in the assembly. The remaining check includes the deck material near both
ends of the wall and the lower wall's connection to the deck. See
`.slice/service-transverse-capture-20261118/report.md`.

Two deck stations constrain inward wall movement. Both walls can still move
outward together in the local model. In a check of all 32 parts, keeping the
neighbors at their nominal poses blocked both ends of the proposed 0.5400 mm
sideways swing. The upper wall hit the cover and the lower wall hit the bottom
deck at both endpoints. Bounding total seam travel requires accounting for how
the neighbors can move, including configurations with the cover removed. See
`.slice/service-deck-yaw-20261119/report.md`.

Four snap prongs on the lower wall account for its collision with the grounded
deck. Their slots stop pure outward translation at 0.25 mm. Rolling the wall
within those slots lets its front seam point move 0.555 mm relative to the
grounded deck. The front ramp blocks that roll if the upper wall stays fixed.
The remaining seam measurement is the relative movement between both walls
when the upper deck and opposite wall can also move. See
`.slice/service-ground-ear-20261119/report.md`.

For the narrow default-fit fixture with the covers removed, a rear end-wall
tilt of about 0.013° clears the previously intersecting rear parts at one
placement. All 378 rigid part pairs clear the native collision screen and all
four modeled latch teeth engage at zero spring deflection. The upper and lower
front seam points move roughly 0.56 mm together, leaving 0.00508 mm of relative
sideways movement there. See `.slice/service-rear-tilt-20261119/`.

The continuous motion from nominal to this placement adds no rigid overlap
above the seated baseline across all 378 cover-free pairs. All four latch teeth
retain central engagement along this path at zero deflection. Of the rigid
pairs, 360 have zero overlap and 18 preserve their seated overlap: 16 key/wall
pairs and two lip/deck pairs. The largest is below 3.64 × 10⁻⁸ mm³, within the
existing 10⁻⁷ mm³ threshold. Maximum travel over other placements remains open. See
`.slice/service-coverfree-path-20261119/`.

With all parts at their nominal orientations, the front ramp cheeks limit
longitudinal travel to 0.10 mm. Combined with the 0.383195 mm transverse
limit, the horizontal diameter is below 0.39603 mm for translation alone.
To include rotation, measure the upper seam point relative to the lower seam
point across two placements. The local four-part group alone permits a
0.54326 mm chord whose endpoints collide in the full assembly. The source
contacts and the directional test are recorded in
`.slice/service-relative-seam-diameter-20261119/report.md`.

The four wall-section keys can lose sideways contact if a rear socket is
first pulled 1.5 mm off its key. With all motions purely lengthwise, the
assembled deck splice, two wall seats and the blind end of the key socket
together limit this opening to less than 1.00390625 mm. All four collars
retain material that resists sideways motion throughout that range. The
remaining question is whether a section can tilt or lift clear of those
surfaces. See `.slice/service-section-key-flanks-20261119/`.

In one tilted placement, two key collars lost contact with their load-bearing
faces on the rear wall. The lengthwise openings were 1.710 mm and 1.724 mm.
That placement also produced 11 collisions in the cover-free assembly,
including both rear deck seats and the joint between rear wall sections.
Other paths and the total horizontal seam travel remain open. See
`.slice/service-key-chain-capture-20261119/`.

At that pitch, two contacts between the lower rear wall and its deck block
every compensating vertical shift from −8.89 to +4.32 mm. One ear supports the
wall from below while a second slot catches a prong from above. At the upper
tier, clearing the inspected contacts requires the high key to rise more than
0.23 mm and the front wall more than 0.14 mm relative to the rear deck within
the tested range. These are necessary movements for that placement. See
`.slice/service-key-chain-capture-review-20261119/report.md`.

The two upper deck sections, two wall sections and two keys admit a continuous
local release. Raising the walls and keys 4 mm and drawing the rear wall back
3 mm before turning it clears the deck ears. The parts can then slide back
together and lower to a 1.5 mm rise. The direct turn catches both keys. With
the full cover-free assembly and the other parts nominal, the final placement
intersects six rigid pairs, including both positive-side keepers. This local
release therefore cannot establish the assembled seam travel. See
`.slice/service-upper-key-rise-20261119/`.

Including the rear end wall blocks that upper-tier straight draw while its
side post and both deck stems stay engaged. Rear-wall opening relative to the
keys stays below 0.914880 mm and both collars retain more than 0.3351 mm of
axial overlap. This bounds withdrawal along the tested route. Bounding total
horizontal seam play also requires checking whether another motion can unseat
the post or stems first. See `.slice/service-paired-socket-pivot-20261119/report.md`.

The prescribed 4 mm lift is blocked before either collar starts to withdraw.
On continuous motions from the seated position, the two end-wall snap tabs and
deck seats limit the positive-side post to less than 0.292235 mm of rise
relative to the rear deck. The side wall meets that post before 0.293212 mm
of lift. Both stems and the post still overlap their bearing surfaces there.
This uses the rigid model of the end tabs. A different motion that first
moves the side wall off the post, and flex of printed tabs, require separate
checks. See `.slice/service-endwall-first-exit-20261119/report.md`.

An outward pull of 0.25 mm with neighboring parts fixed makes the upper
wall intersect both the keeper and the lower wall. Allowing the parts to
move together still retains the post for a restricted family of small
rotations while ten contact regions stay engaged. A bound on the
difference in roll of the two lower walls, and evidence that those contact
regions stay engaged or hand off to another surface, are still needed for
the unrestricted motion. See `.slice/service-rear-wall-side-chain-20261119/report.md`.

The complete 12-piece lower tier can exceed that sufficient differential-roll
bound while all 66 pairs stay within the rigid-intersection limit. At the
endpoint a point on the upper rear wall must move more than 0.1097 mm to
clear the lower ramp. The outstanding constraint is whether the keeper,
upper deck and opposite wall allow this motion together. This lower-tier
test leaves the global 0.5 mm seam-play question open.
See `.slice/service-lower-roll-attachments-20261119/report.md`.

In the cover-free fixture the upper walls, keepers and decks can follow that
lower-tier motion. All 378 rigid pairs stayed within the overlap threshold.
The relative horizontal movement at the front seam was only 0.00201222 mm on
this path. The covers collide if held at their tested poses. This route rules
out the proposed differential-roll bound for the uncovered fixture and leaves
0.44792025 mm as the largest demonstrated front-seam chord.
See `.slice/service-upper-roll-follow-20261119/report.md`.

Extending the original two motions in their existing directions hits material
before the front seam chord reaches 0.451447 mm. Separate endpoint contact
solves also produced collisions when applied to the complete models. Those
checks constrain the tested paths. The maximum for independent motions of
the installed parts remains open. See `.slice/service-seam-extension-20261119/report.md`.

On the proposed 0.44792025 mm front-seam movement, the rear deck and its
adjacent wall pass the final eighth of the negative leg. Their overlap is at
most 2.648 × 10⁻⁸ mm³ throughout that interval, below the 10⁻⁷ mm³ limit.
See `.slice/service-historical-23-27-20261119/report.md`.

The subsequent full sweep covered the remaining 1,055 pair intervals on both
legs. The narrow default-fit assembly can move continuously between positions
whose corresponding front seam points differ by 0.44792025 mm relative to one
another under the existing overlap threshold and prescribed spring positions.
This reachable displacement lies 0.05207975 mm below the 0.5 mm limit and
provides a lower bound on maximum play. Other motions may travel
farther. See `.slice/service-historical-rigid-sweep-20261119/`.

Concerns and decisions we've parked for later. Each one says what's open, what the code
does today, and where it lives, so whoever picks it up doesn't have to rebuild the context.

When one gets decided, mark it resolved with the date and put the decision where it
belongs: a design-rules bullet in `CLAUDE.md`, a spec in `docs/superpowers/specs/`, or a
code comment. Resolved entries retain the original evidence for comparison.

## CLI preset templates and native diagnostics (added 2026-10-26)

On November 20 this checkout began using the qualified Bambu Studio 2.9.1.70
CLI through its local `BAMBU_APP` setting. The original 29-plate project and
the 20-plate default job both passed strict slicing through their normal
commands. Other checkouts use the installed app unless configured separately.

- The arbitrary-project slicing helper now resolves named `include` templates as
  well as inheritance. P2S machine start/end macros live in those templates;
  inheritance alone emitted generic macros despite matching temperatures.
  Three additive fixture tests and a real original-profile comparison cover the
  correction. The embedded project profile remains byte-for-byte unchanged.
- Correct native P2S 2.8.2.61 end code contains `T65535`. That same consumer logs
  it as an invalid T command, including when slicing the untouched owner project.
  The helper retains its strict failing diagnostic gate. A separate rotated lip
  coupon also reproduces ZFiller diagnostics. Do not suppress either diagnostic,
  substitute generic macros, or claim toolpath qualification from exit0 alone.
  Evidence: `.slice/print-feedback-20261026/coupons/` and its retained slice paths.
- The 2026-11-17 concealed-lip coupon reproduced the native `T65535` diagnostic
  on Bambu Studio 2.9.1.70: both requested plates produced G-code and the process
  and result codes were zero, but two internal errors kept the strict gate failed.
  The original profile and native macros were retained. Evidence:
  `.slice/coupon-concealed-lip-v3-MFrOGN/`.
- On 2026-11-19, Bambu Studio 2.9.1.70 reproduced the error once per plate on
  both concealed-lip coupon plates and on plate 1 of the untouched owner project.
  Both jobs returned zero from Bambu and one from the strict helper. The same
  diagnostic on the original project confirms that reproducing it requires no
  redesigned geometry. Logs and per-plate verification are in
  `.slice/service-bambu-coupon-gate-20261119/`.
- **Resolved for the local 2.9.1.70 CLI.** A source-built arm64 consumer
  recognizes the P2S AMS pull-back sequence during analysis. The original
  project (plate 1), both coupon plates and all 20 default plates passed the
  strict checks. All three original-project/coupon programs match retained
  stock outputs command-for-command, with identical configuration blocks.
  Bambu's installed desktop application still has the released parser.
  See the [versioned source patch](../.claude/skills/slicing-with-bambu-cli/references/bambu-studio-2.9.1.70-t65535.patch)
  and `.slice/native-t65535-20261119/`. Functional deposition and printed fit
  require checks for the exact joint version being considered.
- As of 2026-11-19 the default-job slicer, arbitrary-project helper and catalogue
  generator share the same resolver for inheritance and ordered named templates.
  The default P2S job now emits the manufacturer's end macro on every plate and
  fails the strict CLI gate on the same diagnostic. On the installed 2.9.1.70
  catalogue, nested filament folders add 136 compatible selections (1,971 to
  2,107). Every earlier picker entry retains its settings. The checked-in
  2.8.2.61 catalogue remains at its separately selected version.
- Ordinary two-filament projects now preserve each material’s own modified
  temperatures. A real two-material A1 slice retained the selected temperatures
  in its tool-change commands. Expanded extruder-variant overrides with
  ambiguous slot mappings stop before slicing.
  See `.slice/inspect-assignment-independent-review-20261119/report.md`.

## Mixed depth controls (added 2026-10-22)

- **Fractional slider endpoints resolved.** Pointer and keyboard controls reach
  the exact shelf limit, including a short final interval after the last 0.1 mm
  step. For a 190.73–520 mm range the final two stops are 519.93 and 520 mm.
  An outward arrow at an endpoint preserves a finer request typed in the number
  field. Home and End explicitly select the respective bound.
- **Adjustment label resolved.** The accessible button name identifies both
  the stack and its fitting depth. Shelf-limit hints suppress floating-point
  subtraction tails while the numeric comparison keeps its original precision.

## Snap joins (added 2026-10-11)

- **The snap numbers are first guesses.** `K.snapCatch` 0.5, `snapLen` 7, `snapFlare` 2,
  the pin's 30°-off-square return and 45° lead-in, the tab's 45° return: sized by the
  cantilever strain formula for PETG at 2.5 %, not printed. The coupon (`bun run
  coupon.ts`) carries every snap; print it on the P2S in translucent PETG and check that
  each one goes in by hand and remains seated. Permanent assembly is acceptable
  (owner, 2026-10-15); repeated disassembly is not a requirement. Then qualify a complete
  lane with its intended load, supporting the bottom whenever it is moved.
- **Resolved in geometry 2026-10-15: uncovered end-wall retention.** Printed tabs now
  snap the end wall onto the deck, independently of the cover. Before this change,
  only the cover or next tier prevented upward removal. The new catches still need
  the coupon and a complete lane printed; there is no validated load rating.
- **Resolved design target 2026-10-15: clean shell and supported handling.** Use printed
  joints and hidden printed seam keys. The November print-feedback amendment replaces
  recessed fields with flush through-patterns on both faces of shared dividers,
  and expose expansion features only on selected sides/top. Wall halves join along X
  on their keys before snapping down; the cover halves also key together before they
  lower onto blind pin catches. The owner moves the loaded dispenser from underneath,
  not by its cover. Stringing/clumps have interfered with earlier connectors; those
  prints predate the current snaps. Clean mating surfaces before judging clearance.
- **Digital qualification 2026-10-15; physical fit remains open.** Both final coupon
  plates and all 20 default-job plates slice with the faithful P2S 0.4 mm / 0.2 mm
  Translucent profile, without internal error diagnostics or supports. Exact unchanged
  plate inputs were reused after selective cover/key reslicing. Key probes at fit
  −0.2, 0 and +0.3 in both bed axes retain continuous first-layer rails/end bridges and
  all four collar bearing regions around their midplane. Some upper tips narrower
  than one line terminate early in the slicer. The approximate bead model cannot
  establish zero play or preload at +0.3, where elephant-foot compensation reduces
  the lower bearing area. At fit 0 and every nonzero fit actually chosen, print the
  wall/key and cover/key pairs, seat them by hand, check flush faces/no visible step,
  then try normal and vertical wiggle/pull in both directions without release. This
  does not establish a loaded handling strength rating; bottom support remains the
  design requirement. Local evidence: `.slice/joint-bambu-qqxgHm/qualification-combined.json`.
- **Concealed lip, digital implementation 2026-11-17.** The facade hides the
  paired snap above a blind 0.8 mm receiver floor. A fixed 0.2 mm cosmetic seam
  separates it from the guards; mating fit remains adjustable. Use a new matching
  lip and deck, including Gridfinity and shared-deck receivers. Geometry checks
  cover slopes 0–10°, fits −0.2/0/+0.3, both designs and minimum-size cans. The
  revised parts still require new toolpath and physical fit qualification; the
  2026-10-15 sliced evidence above applies only to its original inputs.
- **Units mate only when printed from the same settings.** The tongue positions come from
  `laneOf`, so two jobs at different lengths or cans do not line up. The UI says so; the
  app cannot compare two print jobs.

## Shared stack walls (added 2026-10-17)

- **Compatible whole boundaries are implemented as an opt-in.** Matching stacks can
  share one neutral divider with independent deck ears, end-wall half-posts and
  caught cover fingers; different lane widths remain supported. Incompatible or
  unplannable boundaries retain both original walls and their spline with a visible
  reason. Version-4 links carry the request; older mixed links keep sharing off.
  Arbitrary unequal-depth/height or partial-boundary sharing still needs a separate
  mechanism; do not force common tier spacing or resize a stack to obtain savings.
- **Review defects corrected (2026-10-18).** Shared covers and primary-ear/follower-
  rail interfaces now have the selected fit clearance. The follower rail is relieved
  without shortening the primary bearing or slot frame. Thick split covered
  boundaries retain both walls if the original cover-key socket would lose its
  minimum support ligament; unsplit/uncovered variants remain eligible. Primary
  print envelopes no longer include a follower collar. Regression cases cover
  fit endpoints, reversed cascade hands, actual key/cover collisions, and the
  389.5 mm shelf requirement for a printable 234/122.5 mm unequal-width pair.
- **Digital evidence is separate from physical qualification.** The 0.6 mm shared
  pin crest preserves the qualified return/root geometry and requires additional
  top headroom. The mechanical prototype passed its recorded geometry/toolpath
  gate; production generation and final evidence are tracked in the
  [shared-wall qualification record](superpowers/specs/2026-10-17-shared-stack-walls-qualification.md).
  No shared-joint hand fit, creep, load rating or cover-lifting claim is established.
  After printing the fresh coupon, qualify a complete paired/triple assembly with
  both-full and one-sided loading, including a multi-section example. Keep loaded
  handling supported underneath and agree the actual load/dwell before testing.
- **Joint/cut planning expanded (2026-10-20).** Flat two-section sharing failures
  now search cut and support/clip positions together, preserving original outer
  bearings and frozen support-span limits. The reported 292.1 mm, 5° two-tier
  triple passes actual assembly, stored-can extremes, retention and packing at
  fits −0.2, 0 and +0.3. Fresh toolpath qualification is recorded separately from
  physical fit/load testing. The bounded fallback does not yet expand failing
  cascade/multiple-cut plans or reconcile different section counts. Report an
  exhausted search accurately; do not present it as proof of physical impossibility.
- **Resolved digitally 2026-10-24: centred cascade loading at full axial play.**
  The window's 4 mm corner radius matches its 4 mm longitudinal end margin, keeping
  the full cylinder's vertical swept projection clear at every permitted sideways
  position. Ordinary, shared and split covers use the same opening. Current tests
  enclose the true cylinder and cover the continuous axial/vertical interval,
  both cascade hands and actual serialized cover facets. Actual wall-to-wall play
  uses the resolved inner width, including its existing 0.1 mm rounding for
  fractional can lengths. Catch and seam support material stays unchanged in the
  supported checked configurations. Small cascades already rejected by the layout
  rules remain unsupported. This does not establish angled insertion, fresh
  toolpath qualification, printed loading friction or fit/load performance; retain
  the earlier qualification records at their original source/evidence scope.

## Independent can rows (added 2026-10-19)

- **Custom rows now have real support parts.** Independent lane counts, can sizes,
  row height/span/alignment and explicit repeats use a carrier and retained shoes,
  adding 14.1 mm per transition. The editor, v5 links, preview and printable export
  share the same physical manifest. Common-depth whole/two-section transitions
  have a bounded support envelope; unqualified seams, overhangs and key/slot host
  conflicts fail explicitly. Multiple rows currently retain separate walls with
  a visible reason; a single physical row can share compatible dividers.
- **Digital coverage is distinct from physical trials.** Fresh three-fit, both-axis
  shoe and carrier/receiver probes pass, and the complete 112-piece example slices
  on 24 P2S plates. Hand fit, loaded dwell/creep and one-sided loading remain open.
  The compact-repeat key allocator now reserves the final slot/flare envelope;
  depths 180/200/240/250 mm pass all three fits and 1,296 new both-axis toolpath
  probes. A corrected 240 mm complete export also slices on 11 plates.
  See the [qualification and assembly protocol](superpowers/specs/2026-10-19-independent-can-rows-qualification.md)
  for exact evidence, process settings and trial order. Agree actual loads/dwell
  before trials and support loaded handling underneath.

## Load from the back (`o.rearLoad`, added 2026-09-29)

- **Nothing braces the side walls at the open end.** The end wall's body is what stops the
  side walls closing in, and the open tier doesn't have one. The deck ears still hold the
  bottoms apart, and the cover's pin holes hold the tops. Without a cover, I think the
  rear end of the top tier's walls is free to lean in. Unprinted, so we don't actually know
  yet. Options: print one and see, add a tie across the top (it can't go at the bottom,
  that's a stop), or warn when `rearLoad` is on and `cover` is off.
- **Resolved in layout eligibility 2026-10-29: rear loading is a requirement.**
  Automatic uniform cascades use the largest fitting odd tier count, at least
  three, and exclude a cascade top reserved for another tier. Separate tiers
  remain eligible. Exact or recovered incompatible requests retain their identity
  and block downloads with an explanation. Raw builders and `check()` still
  describe invalid combinations for diagnosis. Full enclosing-cylinder horizontal
  sweeps cover actual axial play in ordinary and mixed retained/shared assemblies;
  these digital checks do not establish printed clearance or rear-wall stiffness.
- **~3 mm of headroom.** A can passes over the deck at the open end with about 3 mm to
  spare on the default job (`H = dhi + canD + topgap`). A can a hair over its nominal
  diameter, or a deck printed a bit proud, and it jams at the door. `K.topgap` is the knob
  if a print says so. Don't add a per-feature one.
- **The layout estimate still counts the missing end walls.** `solver.ts` charges a flat
  `laneGrams` per lane. The totals after a build come from the real parts and are right.
  Only the number on the layout card reads high. Fix it if anyone notices.
## Clear PETG settings (proposed 2026-09-30)

Full comparison, plan and test steps in
`docs/superpowers/specs/2026-09-30-clear-petg-design.md`. The MakerWorld "Clear as glass
PETG" 3MF is Bambu's 0.4 demo process plus a cooler filament. What's still open:

- **Layer height, 0.1 or 0.2?** Theirs is 0.1. Ours is 0.2 because 0.1 doubles every
  translucent hour. A tile test on the P2S decides it. I'm leaning 0.2.
- **Nozzle 265 or 270?** Theirs is 265, Bambu's wiki says 270. The same tile test picks.
- **Bed 60 °C on PETG: built 2026-09-30.** It moves the elephant foot, so any `fit` number
  found on translucent at 70 °C won't carry over.
- **Test assertions will move.** `test/profiles.test.ts` pins 270 and, if layer height
  flips, 0.2. They change because the spec does. Review them with the spec.

## Project-wide

- **The lane prints in translucent PETG on the smooth PEI plate (owner, 2026-09-30).** So
  the coupon does too. The app still writes the printer's default plate (textured) and has
  no plate picker; switch it in Bambu Studio, or add a picker if that gets old. The coupon
  prints at today's translucent values (0.2 mm layers, 270 °C): if the tile test flips D1
  or D2 above, the coupon's fit reading may not carry over.

- **Current joints remain unqualified.** The owner has successfully assembled earlier
  printed connectors, aside from stringing/clumps (2026-10-15). Those prints predate
  the current snaps, blind cover catches, seam keys and end-wall retention. The target
  setup is Bambu Lab P2S, Bambu PETG Translucent, 0.4 mm nozzle, 0.2 mm layers; no fit
  measurements have been taken. Print the updated coupon and then one complete lane
  before the full assembly. Geometry tests cannot establish the strength of those prints.
- **The three 2026-09-21 specs are partly built.** Read the "Amended 2026-09-22" block at
  the top of each before anything else; they carry the review verdicts and the second
  interview's decisions, and they win over the body text.
  - `2026-09-21-sleek-outside-design.md`: built (`e58c03d`), `deck-end` dropped. Nothing
    left open.
  - `2026-09-21-print-cost-design.md`: the `filamentGrams` fix and the hours line are
    built at that date. The hours line was removed on 2026-10-15 (see resolved entry
    below). Loop term, slabs on layers, `reduce_crossing_wall` and baked keys were dropped.
    Arachne only ever with `wall_distribution_count = 1` pinned beside it.
  - `2026-09-21-fit-calibration-design.md`: nothing built, on purpose. It waits on the
    first print (see Next steps).
- **`pack()` turns parts 90° on their own.** A deck and the wall that notches over it can
  print on different bed axes. A printer 0.1 % off between X and Y is about 0.24 mm of
  ear-to-notch pitch over a 240 mm half, which is the whole clearance, and `fit` can't
  fix pitch because it opens every joint equally. Only a print shows whether it matters.
  If it does: never turn a deck or a side wall.
- **Resolved 2026-10-15: fixed reference assumptions in material estimates.** The UI
  now uses `src/estimate.ts`, resolving the selected process/filament and project overrides
  for perimeters, infill, distinct skins and density; missing values are shown explicitly.
  Profile changes recalculate from cached meshes. Supports, adhesion and purge remain
  excluded, and accuracy against real sliced jobs still needs calibration. Historical
  reference-model evidence: against Bambu Studio on the default job `filamentGrams` was
  +4.6 % (at our PETG density 1.27 against Bambu PETG Basic's 1.25, +6 % raw). Decks land
  within ±3 %, walls and covers +8 to +10 %. Good enough for a "~" number. The model
  assumed 6 % infill while the stock 0.20 Standard process used 15 % grid, so the hint
  and the selected process disagreed. The UI no longer applies that fixed model to every profile.
- **Resolved 2026-10-15: removed the universal print-hours number.** The UI delegates
  time to the slicer rather than predicting every printer and filament from one flow.
  Historical evidence: `JOB_FLOW` was 7.95 mm³/s, measured on the P2S (0.20mm Standard, Bambu PETG Basic): 40.4 h for the
  default job, plates spread ±10 % around it. An X1C came out 7.77. PLA and the H2D's high
  flow entries were not calibrated. `bun run slice.ts` remains available for real slicer
  measurements; a future time model would need validation beyond volumetric speed scaling.
- **Outer-wall acceleration was the "biggest lever" and isn't.** Raising it to 10000 saved
  0.8 % on the P2S (stock 6000) and 1.1 % on the X1C (stock 5000); PETG time is flow-capped,
  not acceleration-capped. Not baked. Don't re-open it without a slice that says otherwise.
- **Resolved 2026-10-21: deliberate custom build-volume overrides remain available.**
  Setup and Print show the current custom dimensions beside the active profile's
  dimensions when they differ. Generation and packing use the custom volume;
  3MF preserves the loaded profile bytes. The warning asks the user to confirm
  the build volume in the slicer and does not block downloads. Picker/import and
  shared-link printer precedence remain unchanged; pending targets use their
  existing notice until resolved. An unknown profile volume is not a measured
  mismatch.
- **Resolved 2026-10-23: consumer plate origins with custom packing volumes.**
  Multi-plate 3MF uses the supported origin-zero rectangular bed from loaded
  settings for the consumer grid while retaining custom local packing bounds and
  exact profile bytes. Unknown metadata logs a configured-grid fallback. Larger
  custom volumes still need reconciliation in the consumer; this does not establish
  GUI import acceptance or make oversized parts fit the loaded profile.
- **Resolved 2026-10-23: stale shared-wall qualification aggregation.** New strict
  records require matching checker/generation/project/input identities, complete
  artifact manifests, unchanged retained inputs/G-code and current plus archived
  source hashes for every job. The supplement now archives its source additions.
  Retained files and final records are created exclusively. Prior source versions
  and incomplete manifests remain historical evidence; there is no new legacy-pass
  mode. Regenerate, slice and check fresh artifacts to qualify changed sources.
  Interrupted exclusive writes can leave incomplete retained files; preserve the
  failed run and use a fresh generation directory rather than overwriting it.
- **The bed keep-out is one rectangle.** `keepOutFromConfig` in `src/profiles.ts`
  takes the bounding box of `bed_exclude_area`, exact for every printer that has one
  today (X1, X1C, X1E, P1S, P1P: 18 × 28 mm front-left). An L-shaped area would need
  the polygon split. A 240 mm part cannot pass beside that corner on a 256 mm bed,
  but the current default fixture in `test/pack.test.ts` uses 20 plates both with and
  without it. Any packing optimization must preserve the actual exclusion.
- **Lanes below 265 mm can stand loose in a gang.** With the current reference
  joints, shorter lanes can lack a clear stretch of rail for a tongue; lanes from
  265 mm key to their neighbor (`test/gang.test.ts`). `check()` warns when no tongue
  fits; it does not refuse the layout.

## Reconciled maintenance follow-ups (2026-10-20)

The September [cleanup](superpowers/plans/2026-09-30-cleanup-plan.md) and
[hardening](superpowers/plans/2026-09-30-hardening-plan.md) plans retain their original
decisions and recipes as history. Their progress lists are not a current work queue.
Broad structural/naming changes and blanket documentation-path flattening remain
deferred; every existing option axis stays. Current module/test ownership lives in
the [architecture](../.claude/skills/maintaining-can-you-dig-it/references/architecture.md)
and [verification](../.claude/skills/maintaining-can-you-dig-it/references/verification.md)
guides. These maintenance follow-ups retain their individual status:

- **September hardening C2 / audit A05 resolved (2026-10-25).**
  The exact offered 442 mm narrow-can cascade reproduced detached front deck chips
  through production solids and the real browser worker. `tonguesOf` now preserves
  safe coordinates and moves or omits only unsafe centres within their original
  gaps. On narrow decks, grown gang and front splice sockets retain `K.ligMin` of
  material; wide decks and rear guards retain their schedules. The historical
  blanket 27 mm proposal is superseded by this width- and clearance-aware rule.
  Existing wide-can both-half ganging from 292 mm remains intact. As the approved
  A05 plan allows, omit a direct gang key when its original gap cannot fit one:
  an unkeyed section remains located through its longitudinal T splice and another
  keyed section of the same lane. Direct keys on every section are not required;
  the existing warning still applies when an entire role has no keys. Production
  poses verify both links in that retention chain without a physical-load claim.
  Independent shoulder, full-bearing/root ownership, connectedness and assembly
  checks cover the actual generated parts. After the user approved the exact new
  retention-assertion correction, the actual checkout passed 2,113 native
  tests and 244 browser tests, with zero snapshot drift and successful
  typecheck, build, subpath and maintenance checks. Existing tests remain unchanged.
- **September hardening C3 digitally checked (2026-10-25).** After the A05 change,
  `test/gang-seam-support-matrix.test.ts` checks canD 53 / canL 100 / wall 4 at fits
  −0.2, 0 and +0.3: a covered 480 mm three-tier cascade, its uncovered rear-loading
  terminal variant, and a 410 mm minimal Gridfinity variant with magnets. All nine
  cases pass actual source validity, connectedness, flat-pack overhang and packing
  checks (216 unique-source checks). The existing magnet-ceiling exception remains
  specific to those pockets. This bounded matrix does not establish every option
  combination, toolpath deposition or printed fit/load behavior.
- **Separate joint-material follow-up from the A05 review.** At canL 40 / clearance
  3.5, the longitudinal splice's outer edge strip is 1.5 mm at fit 0 and 1.2 mm at
  +0.3; its need for a larger material minimum still requires investigation. The
  near-pin wall web at fit +0.3 also predates this correction. A05 protects the
  interaction between gang and splice sockets; it does not resize these existing
  interfaces or establish their physical qualification.
- **Rear-load eligibility corrected 2026-10-29.** Uniform automatic and exact
  resolution now enforce compatible rear openings before ranking or building.
  The rank order remains style, capacity, height and length; frozen legacy replay
  retains the original tuple before current validation explains a conflict.
- **Historical estimate-queue timing failure remains unexplained.** Earlier browser
  runs recorded failures, including isolated reproductions; later full suites pass.
  The UX implementation corrected measured drag-scrolling problems, but did not
  establish the estimate-queue failure's cause. Preserve the original
  [audit verification](archive/DESIGN-IS-2026-10-17/05-verification.md) and
  [implementation result](archive/DESIGN-IS-2026-10-17/07-implementation-result.md).
  **Test ordering corrected 2026-10-21:** controlled native-worker traces reproduce
  three requests when a reply arrives between edits, while retaining one in-flight
  request and the correct final estimate. The old 1,500 ms hold did not guarantee
  all edits occurred before release. The test now explicitly holds the real reply
  until the last edit, preserving every assertion and timeout. Both catalogue/build
  startup orders preserve the queue contract. These traces establish the mechanism;
  absent historical event timings, they do not prove the old incident's exact cause.

## Next steps

**Current gate, 2026-10-29:** start with the retained tier deposition misses and
native P2S diagnostics in the [post-audit next-steps plan](superpowers/plans/2026-10-29-post-audit-next-steps.md).
The newer `.slice/print-feedback-20261026/coupons/owner-decision.md` supersedes the
historical print recipe below: strict qualification remains failed, and no manual
trial or printer operation is approved. The original comparison profile records
245°C nozzle / 70°C bed; do not replace it with the older generic temperatures.
Source changes also make the retained all-`src/` provenance historical; preserve
those artifacts and generate fresh exclusive evidence before any new strict pass.

Multi-section lanes (2026-10-17) reuse the current T joints and hidden seam keys,
with additional ears, interior retaining pins/catches and base supports. Digital
conservation, fit and manufacturing checks do not establish loaded strength or
long-term creep. Print one complete lane with at least three sections after the
coupon passes; check all seams under the actual can load, record dwell and residual
set after unloading, and keep handling supported from underneath. No numeric load
rating or cover-lifting capability is established.

In order. The first one decides most of what comes after it.

1. **Print the coupon.** `bun run coupon.ts`, open the output path it reports in Bambu Studio (P2S 0.4,
   PETG Translucent, smooth PEI, fit 0; check the plate shows Smooth PEI at 60 °C) and
   print every generated plate. An existing `coupon.3mf` is preserved; a fresh output
   goes under `.slice/` instead. Photograph each plate before taking pieces off. Judge in this order,
   destructive check last:
   - **Flat and clean:** every piece lies flat on a table; no strings across cells or notches.
   - **Elephant foot:** run a finger along each bed-face edge; note any flare, and on which
     joints it is the part that binds.
   - **Fit, per pair (the header of `coupon.ts` lists them):** the target is a snug push by
     thumb with no wiggle once seated (owner, 2026-09-30: the shelf is built once, rarely
     taken apart). Grade each pair: *drops in* (too loose), *thumb push* (right), *needs a
     tool or won't go* (too tight).
   - **Pitch:** both same-axis pitch pairs seat all three ears at once; then the crossed
     pair (`pitch-deck-x` + `pitch-wall-y`).
   - **Seams and blind catches:** wall/cover halves slide onto their printed keys by
     hand and seat with flush outer faces and no visible step. The cover catches engage
     inside the solid outer skin. The end-wall tab remains seated in the deck without
     relying on a cover. Wiggle/pull the keyed pairs both normal to the face and
     vertically, in both directions, at fit 0 and any chosen nonzero fit. Check the
     negative-fit minimal wall sample retains its tab root.
   - **Clarity:** how clear the solid pieces come out at 0.2 mm and 270 °C.
   - **Tab strength, last:** on a spare piece (`wall-pin-bottom`), push a tab sideways
     until it gives: bends back, snaps at the root, or splits along a layer.
2. **Act on it.**
   - Every pair right: print every part of one complete lane at fit 0, including its
     seam keys. Use the current manifest rather than historical plate numbers.
   - Every pair off the same way: a ladder coupon - the joint pieces at three or four fit
     values on one plate - picks the value, then the lane. (Not built; `coupon.ts` builds
     one fit today.)
   - One pair off: that joint's geometry, not `fit`.
   - Same-axis pitch pairs fit and the crossed pair does not: stop `pack()` turning decks
     and side walls.
   - Tabs snap at the root or split on a layer: a strength problem for geometry or
     settings, before any lane is printed.
3. **Then the lane**, checked as the coupon was, plus: plates flat with no warp on the
   240 mm halves, and two decks set side by side keying at the tongues.
4. **Then the rear-load print questions above** (bracing without a cover, the 3 mm
   headroom), which a print of a rear-load top tier answers the same way.
5. **Small things, whenever:** the layout card's rough gram estimate for rear-load.
   Calibrate the profile-aware built-part estimate against sliced jobs; the universal
   `JOB_FLOW` UI estimate was retired on 2026-10-15.

## How to re-measure print time

`bun run slice.ts` builds the default job, packs it for the machine given (P2S 0.4 by
default), slices every plate with the installed Bambu Studio's CLI, and prints Bambu's
time and grams per plate beside the legacy reference estimate, with the implied
flow labelled `JOB_FLOW` for historical comparison. The UI no longer uses that constant. The second argument
is a JSON of process overrides, for trying a key before baking it. Output lands in
`.slice/run-*`, git-ignored; every run retains its model, presets, G-code and logs.
Internal slicer errors fail validation even when Bambu returns exit code 0.
The file's header says why the presets are flattened by hand. See
[the ZFiller investigation](zfiller-diagnostics.md) for the reduced convex-wedge
reproducer and the remaining upstream floating-infill defect.


## Exact shared-wall stock-profile slicing (2026-10-20)

The 292.1 mm, two-tier reported link now generates and exports 24 cans with both
shared boundaries. The exact browser download uses manual pattern radius 13 mm
and stock P2S Standard/PETG Translucent/Textured PEI settings. A fresh 23-plate
Bambu 02.08.02.61 run emitted 20 ZFiller internal errors despite exit/result zero;
strict qualification fails. All 736 nominal functional centerline screens pass,
but this does not establish clean toolpaths or physical assembly. The earlier
all-fit/both-axis tuned-profile radius-16 qualification covers its own recorded
configuration. Preserve both scopes; do not present it as exact-link qualification.
See the updated [shared-wall qualification](superpowers/specs/2026-10-17-shared-stack-walls-qualification.md)
and [existing slicer investigation](zfiller-diagnostics.md). No profile disabling,
geometry distortion or installed-app patch has been adopted.
