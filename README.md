# can-you-dig-it

Printable can storage, sized to your shelf. Enter the space, the can, and your
printer bed; get a multi-plate 3MF for Bambu Studio or an STL zip of unique
part models. Runs entirely in the browser: geometry on the
[manifold-3d](https://github.com/elalish/manifold) WASM kernel in a Web Worker,
viewer in three.js, no server.

Deck sections have underside pairing codes such as **3.1** and **3.2**. Read them
with the dot at the bottom: match the number before the dot, then assemble sections
in numerical order from front to back. Identical interchangeable decks share codes;
different tiers are listed in **STL files and print copies**. Codes apply only to the
current job. The STL ZIP includes `base-marks.txt`, and audited 3MF files retain the
same legend for Inspect. If a section has no protected space for engraving, it is
explicitly listed as **Unmarked**; use its filename and the legend. Marks are hidden
under the deck after assembly. Printed legibility still needs a sample print.

Open **Inspect model** below the preview for six orthographic views, neutral
shading, section cuts and selection of a shown part/copy. Frame, hide or isolate
that copy, or measure two surface points or triangle vertices in millimetres.
Closing Inspect restores the normal perspective view and all hidden copies.
These controls change only the preview, including on print plates; downloads and
the design link stay unchanged. Sections are uncapped display cuts, and measured
distances include any **Pull apart** offsets. They are not minimum clearances,
printed tolerances or proof of assembly/retention. Large previews still show a
labelled sample; use the complete export for an inventory audit.

Within Inspect, expand **Can reference envelope** to enter measured overall length,
maximum diameter and optional straight-body length independently of the organizer.
Select a measured profile to fill those dimensions, or enter your own, give it a
name and choose **Save dimensions** to reuse it in either viewer on this device.
Enter a manual cylinder-centre position and world X→Y→Z rotations, then **Apply
envelope**. **Centre on selected part** copies its displayed bounds centre as a
positioning aid; it does not identify a can position. **Frame envelope** brings the
reference into view. This also works in the imported-file dialog, in that view's
coordinates; no legacy assembly or can placement is inferred.

An optional lane inside width enables axial travel: −100% and +100% put opposite
can ends at their lane walls. With body length B and inside width W, the gold axial
line spans `[W/2 − B, B − W/2]` about the lane centre, if that interval is nonempty.
It is the common straight-body band for every shoulder allocation and axial
position, including end-for-end reversal; shoulder symmetry is not assumed. The
band stays at the entered reference centre while the orange cylinder shifts. It
cannot establish contact: body diameter, wall/fin geometry and rolling remain
separate checks. Width and manual axis must refer to the same lane. The entered reference centre
must be the lane’s inside midpoint along that axis; the selected-part positioning
aid generally does not provide that midpoint.

The cylinder is a circumscribed display polygon (radial excess is reported), and
reported full-cylinder bounds are analytic. Sections and mesh measurements ignore
the reference. It hides during isolation or actual Pull apart displacement. Pending
field edits keep the last applied reference until applied or cleared. Changing the
model or file view clears the envelope and its placement. Saved profiles remain
available on this device and can be removed with **Forget selected profile**.
To include measurements in a 3MF, choose the profile, choose the physical lane,
stack or row-level lane, and click **Assign selected profile**. Multiple profiles
can share a target. The assignment list belongs to the current build and clears on
a design rebuild. Inspecting the downloaded file lists its recorded measurements.
Manual placement and the local profile library stay out of the file. Dimensions accept 1–2000 mm, centres ±100000 mm and rotations ±360°.
No collision-clearance, printed fit or strength conclusion is implied.

New 3MF downloads include a versioned audit manifest with complete part identities,
assembly poses, print-copy mappings and hashes of the model, object settings and any imported print settings.
The audit records explicitly assigned can measurements, the original shelf width,
depth, height and front gap, and a SHA-256 fingerprint of the generator sources.
The fingerprint covers the TypeScript files under `src/`, `build.ts`, `bun.lock`
and the installed Manifold WASM binary. Hash each file with SHA-256, then hash
the list sorted by relative path. Each UTF-8 line contains the lowercase hex
digest, two spaces, the slash-separated path and a newline. This identifies
the recorded source set without including local paths or source files.
Audited downloads need Web Crypto on localhost or HTTPS; errors stop that download
and leave the STL zip available. The manifest does not qualify printed fit or loaded
strength, and slicer re-saving may discard it or invalidate its hashes.

Use **Preview → Inspect model → Inspect a 3MF file** for read-only file inspection.
The dialog has its own source filename, view selector, geometry and Inspect tools;
setup, shared links, printer settings and generated downloads stay independent.
New audited files offer their recorded assembly and print layouts. Older files offer
print layouts only, with per-plate groups when the file provides unambiguous mappings.
A stale or unsupported assembly record fails without replacing the previous file;
**Try print layout only** explicitly accepts geometry-only inspection. The separate
print-profile upload still imports settings, not geometry.

File details show the original shelf and source fingerprint when available.
Dimension checks compare the saved geometry with the form values at import.
File details show complete inventory and stored-vertex envelopes, even when the
rendered preview is sampled. Double-precision file coordinates remain available for
analysis; point picking uses rendered mesh precision. Component meshes are displayed
without Boolean repair; repeated-index faces are retained and counted. Expand **Geometry checks and unverified items** for the automatic report.

For new audited downloads, Inspect checks bed edges, exclusions, part spacing,
bed contact and downward faces. It screens the assembled solids for overlap.
Assign measured cans before downloading to include each tier’s entry and roll.
The report sweeps the full cylinder over every sideways position in an empty
lane. A warning identifies the recorded path to investigate. Other approaches
may work. The screen cannot establish gravity feed, joint retention, hand
access, layer support or printed strength.

Files without verified assembly data retain print-layout viewing. Earlier
audited files may lack paths or plate origins. The report states which checks
are unavailable. Detailed checks stop after 60 seconds or above 3,000 occurrences,
100 tier paths, one million stored triangles or two million expanded triangles.
Inspection requires a browser that enforces strict raw-deflate boundaries; a capability probe checks this.
Independent limits apply: 64 MB compressed file, 16 MB per model part, 64 MB referenced
contents, 8 MB audit JSON, 4 MB settings, two million stored vertices, four million
triangles and 50,000 expanded mesh occurrences. The first exceeded limit rejects the
import; the app does not silently truncate geometry. Cancel takes effect between
bounded parsing steps, not during a synchronous XML parse.

When you import print settings, this browser saves the exact settings for reload.
**Share** adds recognized preset names to the copied link. Custom settings such
as a smooth PEI plate stay local. Send the exported 3MF to share those settings.
Links that already name presets use them for that session. If an older bookmark
loads the wrong plate, reimport the original 3MF and update the bookmark.

Use **Setup / Preview / Print** to move directly between settings, the model and
downloads; navigation keeps the current design and shared link intact. Printer,
print-profile and custom build-volume controls stay in Setup, including when a
design does not fit. Optional feeding, appearance, base and joint-fit settings
expand in place. **Organizer layout** selects automatic arrangements, different stacks
or custom rows. Uniform shared links record the requested style, tiers, lane count
and length. If settings make that request invalid, downloads pause and the request
stays visible; choose a fitting alternative or **Use automatic recommendations**.
Older uniform links require review before downloading or upgrading the link because
their printer overrides and creator version may be missing. **Copy original link**
keeps that source link until review; local edits are labelled. Print shows downloads
before plate, stack and row details; the
material estimate expands to show its assumptions. A custom build volume remains
available when it differs from loaded print settings: the warning shows both
volumes, packing uses the custom dimensions, and the 3MF preserves the loaded
settings. Confirm the build volume in your slicer before printing.
Multi-plate 3MF origins use the loaded profile's supported origin-zero rectangular
bed; the custom dimensions still govern packing. Unknown profile regions use the
configured grid with a console diagnostic. A larger custom volume can still exceed the
loaded printer's bed, so corrected plate origins do not make that override fit.
Imported printer regions must start at 0x0. A declared shifted region is rejected
before it can replace working print settings; stored unsupported settings remain
preserved but inactive. Partial settings without a printer bed remain supported.
Profile extraction checks actual decompressed bytes against the 4 MB limit and
preserves the original bytes, including files saved with streaming ZIP entries.

Flat and Feet layouts report the actual organizer width, including outer tongues
that are physically present. A single uniform lane reserves 4 mm per side; uniform
rows with two or more lanes reserve 2 mm per side. Mixed stacks and Custom rows
retain 4 mm per side; Gridfinity keeps its separate cell-fit policy. A 313 mm
uniform row therefore needs 317 mm of shelf width.
Automatic recommendations consider smaller lane counts when wider rows cannot
print. Fractional can-count lengths remain eligible when rounding would cost
capacity; whole-millimetre lengths stay preferred when capacity ties. Rear loading
with auto-feed requires an odd count of at least three tiers and no tier joined
above. Incompatible saved requests stay visible with an explanation until edited.

Choose **Different stacks side by side** to make one connected organizer from
neighboring stacks. Each stack has its own can preset or custom dimensions, exact
container depth, fixed or automatic tier count, auto-feed, deck slope, lip headroom,
cover, rear loading and option to add another tier on top. Fixed 1 tier disables
the inapplicable auto-feed control. Printer, material, fit,
design and pattern stay shared. Reorder stacks by dragging their handles, clicking
the up/down buttons, or focusing a handle and pressing the Up/Down arrow keys.
Their dispensing fronts align; the whole requested
mix must fit the shelf and printer. Mixed builds currently use a flat base and walls
at least 5.75 mm thick. Printed spline segments join retained facing bottom walls;
assemble those connections before adding upper tiers.
See [spline assembly notes](prototypes/mixed-wall-spline.md).

Choose **Custom rows** for independent horizontal rows with different lane counts
and can sizes. Each lane keeps its exact can dimensions, depth, slope and lip
headroom. Set each row’s repeat count explicitly, choose automatic or exact height
and compact or exact span, and align it left, centre or right. Extra height never
adds rows automatically; shorter lanes gain visible headroom rather than larger
cans. Rows feed separately, use flat bases and have one optional top cover.

Every transition adds a real 8.1 mm carrier and 6 mm docking shoes (14.1 mm total),
included in shelf fit, estimates, preview and downloads. Current carriers require
common depths and supported, printable bearing arrangements; unsupported settings
remain editable and block downloads with a reason. Multi-row designs currently
retain separate walls, with the reason shown; a single physical row can share
compatible walls. Custom-row links use strict version 5 (`mode=rows`) with explicit
sharing and top-cover flags; older links keep their existing modes. See the
[approved row and carrier design](docs/superpowers/specs/2026-10-19-independent-can-rows.md)
for assembly and mechanical limits.

Repeated rows are labelled by physical **Level**, with their editor row and copy
shown in results and errors. Print groups identical row warnings and wall-sharing
reasons, showing each message once followed by every affected level, row, copy and
lane pair; detailed boundary lists remain available. A malformed sharing or cover
flag preserves valid lane settings and blocks downloads until that checkbox is explicitly changed.
Switching modes manually preserves the mixed-stack sharing choice.

Enable **Share compatible walls** to replace compatible neighboring walls with one
common divider. Different can heights/lane widths can share when their resolved
attachments match. Each complete boundary either shares every tier or retains its
original walls and spline; different depths, feeding geometry, tier schedules or
closures can prevent sharing. The result reports each retained reason and the actual
width saved: 9 mm per shared boundary with 6 mm walls and the 3 mm gap. Independent
can dimensions, capacities and tier counts stay exact. The shared pin and cover add
0.6 mm of top headroom where present; boundaries retain their original walls if that
headroom or the adapted printable parts do not fit.
Thick split covers also retain both walls when sharing would remove a cover key's
support ligament. Adjacent decks and covers use the selected fit clearance.
For separate tiers needing two print sections, a joint-aware planner can choose
the print cut and support/clip positions together when the original plan fails.
It selects feasible contiguous groups, so a tight neighbor can keep both walls
while a valid pair shares. It preserves existing successful plans, outer-wall
bearings and the original support-span limits. The cut is a manufacturing choice; exact can sizes, depth
and tier counts stay unchanged. The search is bounded, so a failure reports that
the planner could not find an arrangement rather than proving one impossible.

Mixed-stack sharing links use version 4. Version-2 and version-3 mixed links keep sharing off;
ordinary new mixed links still use version 3. Staggered deck ears, closed follower
collars, separate end-wall half-posts and independently caught cover fingers give
both stacks their own support and retention. Join longitudinal keys before lowering
the coordinated decks, divider, end walls and covers. See the
[shared-wall qualification record](docs/superpowers/specs/2026-10-17-shared-stack-walls-qualification.md).
Digital geometry and toolpath checks do not establish printed fit, creep or loaded
strength. Centre the can in a cascade loading window and lower it vertically;
the opening clears the entered full cylinder across its available sideways play,
bounded by the actual inner walls. This does not establish an angled insertion
path or printed loading fit. Print and qualify the joints and a complete
assembly in the intended process; support a loaded organizer underneath.

Each stack has an exact numeric depth and a slider from the space for one can
(including stops, joint space and an auto-feed chute when enabled) to usable shelf
depth after the front gap. Shelf and can edits preserve your requested depth,
including in loaded links. A conflict disables downloads and explains the limit;
edit the number or use that stack's explicit **Adjust to fit** action. New stacks
start at the smaller of 480 mm and the available depth; an impossible shelf still
shows a conflict. Duplicating a stack preserves its requested depth. Use numeric
entry for values between the slider's 0.1 mm steps; Adjust uses the exact limits.

Long organizers automatically gain enough printable sections for the selected
printer. Deck T joints and concealed wall/cover keys repeat at each seam; interior
sections gain supporting ears and retaining pins, with matching feet or Gridfinity
supports. Existing valid one-piece and center-split designs keep their part names.
Section sizing accounts for the printer’s excluded bed areas as well as its build
volume. Each printed piece must still fit in all three dimensions, and seams
must leave the chute, loading window and joint supports intact. Width, height or
protected features that cannot fit produce an explicit error instead of shortening
the requested organizer. See the [multiple-seam design](docs/superpowers/specs/2026-10-17-multiple-seams-design.md).
Geometry checks do not establish printed fit or a load rating; qualify one complete
lane in the intended material/process and support loaded organizers underneath.

    bun install
    bun test test/      # unit + geometry regression against ref.json
    bun run test:ui     # Playwright against a real build (bunx playwright install chromium once)
    bun run check       # tsc: the only type check, the bundler doesn't read types
    bun run ref         # regenerate ref.json after a deliberate geometry change
    bun run build.ts    # → dist/  (static; open dist/index.html or serve it)
    bun run dev         # build + local server

Deploys to GitHub Pages from `main` via `.github/workflows/pages.yml`
(Settings → Pages → Source: GitHub Actions).

## Development guides

See the [architecture map](.claude/skills/maintaining-can-you-dig-it/references/architecture.md)
for uniform, mixed-stack and Custom-row ownership, and the
[verification guide](.claude/skills/maintaining-can-you-dig-it/references/verification.md)
for checks and relevant tests. [Open questions](docs/open-questions.md) tracks
remaining print trials and known limits. Completed plans and the UX audit are
preserved in the [documentation archive](docs/archive/README.md).

`record-shared-wall-qualification.ts` creates a new strict record only when the
checker, project, retained slicer inputs and G-code hashes still agree, and every
job's current and archived source bytes match generation. It preserves existing
reports and retained evidence. Historical records with incomplete provenance or
older sources remain historical; generate, slice and check fresh artifacts before
recording a new pass. No recorder run establishes printed fit or loaded strength.

## The parts

Every lane is four flat plates, each printed outer face up and stood up only when you
assemble it. That's what lets the wall patterns print as straight vertical holes with
no supports.

- **deck**: the sloped floor. An ear under each wall with a slot in it.
- **wall-left / wall-right**: patterned side walls (honeycomb, circles, kumiko, slats or
  breeze block). They notch over the deck's ears and drop a tab through each slot into
  the wall below. Pins on the wall tops locate the tier above.
- **end-wall**: closes the high end. Cross-laps into both side walls and snaps onto the deck.

Names say the tier: `lane-bottom-deck`, `lane-mid-wall-left`, `lane-top-end-wall` and so
on (a uniform flat stack is just `lane-deck` etc., since every tier is the same).
Mixed builds add a `stack-N-` prefix and separate facing bottom walls from upper walls.
Alternate tiers are rotated 180° so cans cascade down when you pull one. Reversed tiers use
`deck-mirrored` variants so the selected left and right connectors stay on the same
outer sides. The bottom deck runs full
length to the **end-lip**. The lip snap sits inside a blind receiver and behind a flush facade; print its matching deck when updating an older design. Upper decks stop a can short to leave the drop chute.

- Plates longer than the bed split into printable sections. Two-section designs keep
  **-front** / **-rear** names; longer designs use numbered sections. Decks join with
  an in-plane T-slot. Hidden printed keys align and retain the wall and cover seams.
- **Same-size ganging**: lanes side by side lock through the decks. Tongues off one
  deck drop into T sockets in the next.
- **Mixed-stack connections**: printed spline segments join blind channels in the
  facing bottom walls. These extra parts print on their ends, up to 40 mm high.
- **riser-24**: feet under the wall pins, with Base = Feet.
- **grid-deck**: with Base = Gridfinity, the bottom deck on a 7 mm unit of Gridfinity feet
  (optional magnet pockets). Drops into any baseplate, with the lane on a skirt where the
  shelf has fewer cells than the lane covers.
- **cover**: grille top in the same pattern so the stack is a shelf, with a can-sized
  window over the top tier's high end. That's where cans go in: drop one through and it
  rolls to the chute. Blind catches conceal the wall pins beneath its outer surface.

For a split lane, join the deck sections at every T first. Slide the wall sections onto
its hidden keys along the lane, then snap the joined wall down onto the deck ears.
Drop the end wall into the side-wall cross-laps and snap it onto the deck. Assemble
each tier before adding the next. Slide the cover sections onto their keys along the
lane before lowering the joined cover onto the wall pins. Use the printed joints and
keys throughout; no glue or hardware is needed.

Wall patterns are through-cuts with flush faces; shared dividers have the same pattern
on both faces. Open decks retain a 2.5 mm centre support at the deck height. Unused side
connectors are closed when Left or Right is Nothing; select a connector only where
future expansion is wanted. Support the bottom whenever moving a loaded assembly.
The joints have no validated load rating: qualify the current coupon and a complete
lane on your printer before loading the full dispenser.

Two designs: Standard, and Minimal (thin webs, open deck, same joints, about 17 %
less filament). One `fit` value is added to every clearance.

## Download formats

The 3MF includes every required copy arranged on print plates and any selected or
imported print settings. The STL zip contains one file per unique part model; it does not include
copy quantities, plate placement or print settings. For an STL workflow, expand
**STL files and print copies** below the downloads. Its **File** and **Print copies**
columns list each exact STL filename and required count, including repeated tier
parts and seam keys. Set those copy counts in your slicer, arrange them on plates,
and select printer, material and process settings there.
Use the 3MF when you want the complete quantities and plate layout included.

## 3MF layout

Plates follow Bambu Studio's own grid (`compute_colum_count` = ceil√n columns,
stride = bed × 1.2, rows toward −Y) and are declared in
`Metadata/model_settings.config`, so the file opens with parts already on plates.
Load a project 3MF saved from your slicer and its `project_settings.config` rides into the export, so the file opens on your printer and filament. Import nothing and the slicer's own defaults apply.

Filament estimates resolve selected process and filament settings, including infill,
perimeters, skins and density. Missing values are shown as explicit assumptions.
They exclude supports, adhesion and purge; use the slicer for print time. Geometry is
shared between repeated parts in memory, with placement transforms applied at export.
Large assembly previews show a labelled sample; capacity and exports retain every part.

An estimate failure leaves the built model downloadable and marks material use as
unavailable; change print settings to retry. If the geometry worker stops or sends
an unreadable reply, downloads remain blocked until the page is reloaded.
Unusable saved print settings stay stored but inactive, with a reimport/Clear
explanation. If persistent Clear fails, the page keeps settings inactive for the
visit, explains that saved removal is unconfirmed, and leaves Clear available to retry.

## Known gaps, in order

1. Print the joint coupon (`bun run coupon.ts`) and then one complete lane before
   printing the full job. Earlier joints have been printed successfully; the current
   concealed catches, seam keys and end-wall snaps still need qualification on the P3C
   with PETG Translucent, a 0.4 mm nozzle and 0.2 mm layers. Remove stringing or clumps
   before judging fit; a larger clearance also allows more seam movement.
   For mixed builds, also generate the wall-connection samples with
   `bun prototypes/export-mixed-wall-spline.ts`; qualify their fit and a complete
   connected organizer before loading it.
2. Mixed builds support flat bases only. Can size and container depth can differ
   between neighboring stacks; each vertical stack keeps one size and depth.
   Mixed builds with feet or Gridfinity bases remain unsupported.
3. Odd cascade tier counts put the cover window at the back. Warn harder, or let the
   shelf depth pick an even count.
4. Packing is a shelf sort (first fit across every plate, each part tried turned 90°).
   A real 2D packer might save a plate or two.

Left undone on purpose: no OpenSCAD port for MakerWorld's Parametric Model Maker.
