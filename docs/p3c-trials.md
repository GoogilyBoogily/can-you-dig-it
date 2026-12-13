# P3C trial record · 12 December 2026

**Hold the full organizer print.** The two test projects are experimental.
The default production coupon tests the existing joints. It does not contain
the experimental tier lock. No printer has been operated for this check.

## Printer setup

The picker catalogue comes from Studio 02.09.02.65. It includes the 14 previous
printer families plus P3C and H3C, with four nozzles each. The old X2D 0.2 mm
PLA Glow filament name is absent. A link to an unavailable preset needs an
explicit replacement. The catalogue is generated with `bun run profiles`.

The development scripts default to P3C 0.4 mm. The browser still honors the
user's selection. `slice.ts` uses PETG Basic. `coupon.ts` uses the optional
translucent overrides, including 270 °C and zero part fan. Earlier P2S prints
had stringing and melted edges at those settings. Avoid that combination for
the first P3C fit trial.

## What the two experimental projects contain

Local evidence directory `.slice/p3c-CNXl0P/`. Each `*-stock-filament.3mf`
retains the November 20 project members byte for byte except
`Metadata/project_settings.config`. The pedestal must stay beneath the paddle.
The owner confirmed a 0.4 mm nozzle, smooth PEI and PETG Translucent.
The digital trial uses the Bambu PETG Translucent preset.

The test keeps the modified process (0.20 mm layers, 0.50 mm lines,
20 mm/s outer wall, one wall and solid infill) and uses the stock P3C filament
preset (250 °C first layer, 245 °C thereafter and 10–30% fan limits).
Choosing the web app’s Translucent checkbox would also change filament settings.

| Project | Patched CLI estimate | First loop covered | Pedestal |
|---|---:|---:|---:|
| outer-stock-filament.3mf | 39.19 g · 5 h 21 min | 10.6822 mm of 10.6822 mm | 95 layers |
| shared-stock-filament.3mf | 45.44 g · 6 h 12 min | 10.6822 mm of 10.6822 mm | 95 layers |

The patched 2.9.1.70 CLI passed strict slicing with the installed 2.9.2.65
BBL presets. The installed 2.9.2.65 CLI returned zero but logged an invalid
T65535 in the AMS end sequence on both projects. This fails strict validation.
The two consumers agree on the measured first loop, projected bead footprint
and pedestal layer connectivity. Neither check validates GUI import or release
force. The pedestal ends at 19.0 mm and the first bead underside is at 19.2 mm.

The stock process covered both centerlines but left about 0.00030 mm² of each
first bead footprint outside the projected support. Changing only line widths
also produced a ZFiller error on the shared trial. Neither is the candidate above.

For repeat checks use the saved project slicer with the exact binary and
preset paths recorded in each run's input.json. The local logs ending in
-std.log point to the patched runs and those ending in -native.log to stock
Studio. The November support-gcode.py and pedestal-stack.py checks use the
saved poses, with support IDs 32 (outer) and 36 (shared) for these slices.
Re-identify those IDs after any repack. Preserve each trial's evidence separately.

## Joint comparison

Compare total relative travel at the front seam over all seated motions,
including rotation. Target at most 0.5 mm at nominal fit. Report tilt separately.
Give the detent no locating credit.

| Candidate | Evidence or constraint | Next decision |
|---|---|---|
| Plain removable key through two loose slots | Each slot permits ±0.25 mm relative to the key at nominal fit. Without another locating surface the two members can move from −0.50 to +0.50 mm relative to each other. | Reject as the sole locator. Test a tapered seat with hard stops before making a coupon. |
| Whole-tier slide | The current deck ears and vertical catches constrain the slide. The three upper lanes share walls. | A slide needs new matching interfaces and a demonstrated release path for the whole connected row. |
| Local captive fork and under-deck paddle | The 0.440158 mm bound applies to indexed poses. The shared fixture lifts 40 upper parts together and still flexes eight legacy snap pairs. | Retain as the control. Verify unindexed motions and hand access before any production change. |

The key calculation is a clearance screen. It does not predict loaded motion.
Check both wall hands, the shared divider, both measured cans over all axial
play, and insertion and removal before choosing a replacement. Test the
physical pedestal release, full 100° service turn, sideways retention and
wear before printing an entire rack.

## Repeating the local checks

Run from the repository root. The evidence directory is local and ignored by Git.
The assembly replay archive contains the 51 source inputs reported by Bun,
the WASM kernel, runtime assembly data, reference outputs and project metadata.
Use the parent insert.ts referenced by the scripts, not the snapshot copy in v2.

```sh
evidence=.slice/p3c-CNXl0P
shasum -a 256 -c "$evidence/evidence.sha256"
shasum -a 256 -c "$evidence/replay.sha256"
for width in narrow wide; do
  for task in integration continuous; do
    WIDTH="$width" bun ".slice/captive-collar-20261120/$task.ts" |
      cmp - ".slice/captive-collar-20261120/v2/$task-$width.jsonl" || exit 1
  done
done
```

All four output comparisons matched on Bun 1.4.5. Restoring replay.tar.gz
into a separate directory also reproduced the narrow integration output.
These comparisons verify repeatability. The cylinder check in integration.ts
intersects the collar and relieved wall at both levels. It does not prove
clearance through every component of the assembled rack.

## Full rack and service checks · 12 December

The three-stack, two-tier example uses 122.5 × 66 mm cans in stacks 1 and 2
and 155.8 × 57.5 mm cans in stack 3. Both straight bodies have the measured
maximum diameter. The full cylinder cleared front loading and rolling across
the inside width at all six positions. The archived production job has 68
parts on 29 plates. Inspect flagged zero-area faces on 26 parts. It found
no seated overlap above the report threshold, bed conflict, spacing warning
or part without bed contact. Retain those mesh warnings for slicer review.

Both 74-part experimental assemblies cleared the same paths. The alternative
key tapers over 3.25 mm to a single bearing. Its nominal volume is 747 mm³
versus 1,116 mm³ for the twin-rail fork. It uses the same stop and paddle.
The comparison retains the unused groove in the host. Both keys meet the
blind stop and can travel 22.75 mm with the paddle released. At nominal fit
the first free 2° sample was 98°. Use the full 100° service position.

The single bearing alone admits opposing 1.6° upper-wall rotations giving
0.503 mm total lateral motion. The walls collide at these poses, so this
does not measure assembled play. Keep the twin bearing for trials. Its indexed
bound assumes the key remains engaged. A 10 mm access probe cleared both
hands and both shared locations when shifted 1.25 mm into the lane at the
spindle crossbar. A centered approach struck the wall. The probe cannot
measure finger grip or torque.

Release both locks before lifting the entire upper group. The 45 mm sweep
checked 40 moving parts against 34 fixed parts. Eight existing snap pairs
must flex. The upper decks block spindle removal until the group is off.
Check fit and release by hand on the outer coupon before printing the shared
one. Keep the full rack on hold until physical testing covers wear, seam
travel and accidental release.

## P3C parser and slice evidence · 12 December

The isolated arm64 build uses Studio 2.9.2.65 source at
`7aff212e8ab491fb29065973e65de5e5fe0918b8` with the
[paired AMS parser change](../.claude/skills/slicing-with-bambu-cli/references/bambu-studio-2.9.2.65-t65535.patch).
The installed application is unchanged. The patch recognizes the unload sequence
only for a configured Bambu Marlin job. Seventeen native control cases passed,
including rejection of an isolated T65535, extra arguments, wrong commands and
generic printers. The emitted G-code retains both commands. No diagnostic
filter was added.

The local record is `.slice/qualification-s9lShl/`. The isolated build uses the
matching installed resources. The recorded CMake build uses the vendor arm64
libraries and the newer official OpenMeshCraft libraries. See `rebuild.sh`,
`compile.sh` and `verify-slices.sh` for the artifact digests and commands. The
linker used local Imath built for macOS 26. This binary is for local testing.

| Saved project | Time | Filament | Paddle support |
|---|---:|---:|---|
| P3C-01-outer.3mf | 5 h 21 min 8 s | 39.19 g | 10.6822 mm covered · 95 layers |
| P3C-02-shared.3mf | 6 h 12 min 10 s | 45.44 g | 10.6822 mm covered · 95 layers |
| P3C-00-production.3mf | 56 h 56 min 2 s | 440.88 g | Existing production joints only |

All three use smooth PEI, a 70 °C bed and stock P3C PETG Translucent
filament temperatures and fan limits. The production coupon retains every
non-profile member from the new coupon export. Keep it separate from
the two experimental projects. Start with the outer trial and the illustrated
guide in `trials/START-HERE.md`. No physical result is recorded.

The two shared-divider service checks each evaluated 14,746 paddle-to-part
pairs in 1° steps. Only the intended flexible detents engaged. The rigid
translation sweeps cleared retraction, spindle removal, bearing removal and
side extraction after the upper group was removed. Insertion reverses that
order. No motion bound is claimed through the unlocked range. The service
position deliberately releases the key.

The updated mixed Playwright export also passed the strict isolated CLI on all
29 plates, including the parts with zero-area facets. The slicer estimates
2,847.26 g and 370 h 3 min 4 s. These figures apply to the stock-filament,
slow, solid-infill process in this file. Each output retained the P3C printer,
filament, plate, nozzle temperature and paired AMS unload commands. This
exercise checks the production design only. Keep the test locks separate.
