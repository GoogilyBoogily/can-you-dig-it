# Bambu floating-infill diagnostics

Investigated 2026-10-15 with installed Bambu Studio **02.08.02.61**. These
diagnostics originate in the slicer's floating-concentric infill, after mesh
import and layer generation. They do not identify a physical Z height.

## Reproduction independent of the generator

`zfiller-repro.ts` constructs a convex wedge directly from eight vertices and
twelve outward triangles. It uses neither product geometry nor Manifold. Its
footprint is 70 × 83.5 mm; the top rises from 4 to 16.34288787841797 mm. Each
indexed edge has an opposite partner and its volume is footprint × mean height.

With the flattened P2S Standard/PETG settings from the tall regression job:

| Input | Slicer exit/result | Internal diagnostics |
| --- | --- | --- |
| Wedge, unrotated | 0 / 0 | 0 |
| Same wedge, rotated 90° | 0 / 0 | `ZFiller: encounter idx from clip` |

The count varies with coordinate precision and runs; it is not a stable oracle.
The standalone committed probe reproduced 16 diagnostics in its Float32 run.
Rotation preserves volume, topology, and triangle area. This establishes that
the diagnostic can occur on a valid convex solid without joints or degenerate
triangles, independently of the product's mesh-generation pipeline.

Run a normal slice to obtain flattened presets and an exported profile:

```sh
bun run slice.ts
# Copy the printed artifact directory, even if slicing validation fails:
bun run zfiller-repro.ts /absolute/path/to/.slice/run-...
```

Each probe retains two 3MFs, flattened settings, exact command arguments,
G-code, stdout/stderr, and `report.json` in `.slice/zfiller-*`. Exit 1 means a
slicer failure or internal diagnostic was reproduced; exit 0 means neither
orientation reported errors. No settings are modified by this probe.

## Release comparison, 2026-10-20

The preserved wedge inputs were sliced with installed **02.08.02.61** and the
official macOS **02.08.04.61 beta**. The beta download matched the release's
published SHA-256, passed code-signature verification, and ran from a read-only
mounted disk image without replacing the installed application.

Each orientation ran twice per version, sequentially, with a fresh output and
slicer data directory. Input 3MF and flattened machine/process/filament JSON
hashes matched across versions and repetitions. These are the historical
Standard/PETG Basic reproducer settings, not the later translucent product job.

| Consumer | Unrotated, errors per run | Rotated 90°, errors per run |
| --- | --- | --- |
| 02.08.02.61 | 0, 0 | 6, 6 |
| 02.08.04.61 beta | 0, 0 | 6, 6 |

All eight runs returned process/result codes 0/0, reported no cached objects,
and emitted one nonempty G-code file with a complete header. The four rotated
runs still fail strict slicing validation. The beta therefore does not resolve
this reproducer. The exact 23-plate product job was not retested with the beta.

The emitted configuration blocks agree on every key present in both versions;
the beta adds 13 keys and omits the stable version's `nozzle_type` key. This is
an identical-input comparison, not a claim that consumer configuration schemas
are identical. G-code hashes and motion-command comparisons are retained for
provenance; they do not establish physical print quality or full equivalence.

Local evidence is retained in
`.slice/zfiller-investigation-20261020/release-comparison/`, including commands,
input and executable hashes, logs, result files, G-code, signature checks,
`report.json`, and configuration/motion comparisons. These ignored artifacts
are not included in a source-only clone. No geometry, printing presets, or
diagnostic acceptance rules were changed.

## What the slicer is doing

In [`detect_floating_line`](https://github.com/bambulab/BambuStudio/blob/v02.08.02.61/src/libslic3r/Fill/FillFloatingConcentric.cpp#L389-L494),
each original infill-line vertex receives a nonnegative tag. Floating-area
polygon vertices receive tags beyond the line's range. Intersections normally
receive negative identifiers from the Z-fill callback. The code complains when
a clipping-polygon tag survives in the output, or when the callback sees two
edges from the subject rather than one from each input.

[`Clipper::SetZ`](https://github.com/bambulab/BambuStudio/blob/v02.08.02.61/src/clipper/clipper.cpp#L1625-L1633)
explicitly copies an endpoint tag and bypasses that callback when an
intersection coincides with an endpoint. Thus the tag assumption is too strict
for coincident clipping vertices. This explains a route to the diagnostic; the
installed binary was not instrumented to prove every individual event follows
that route.

The reconstruction code also asserts one merged chain, then uses only the
first chain; Release builds cannot rely on that assertion. A proper upstream
fix needs to preserve line order/segment identity through coincident clipping
and verify continuity and widths, rather than merely suppressing the log.
The floating-concentric source in **2.8.4.57 beta** was byte-identical to this
version when checked. The separate **02.08.04.61** macOS beta binary comparison
above still reproduced the diagnostic.

## Product cases and toolpath checks

- Tall split layout: isolated rotated `lane-deck-front` reproduced 45 messages;
  the other nine unique parts were clean at their isolated placements.
- Removing all features still reproduced the issue. The same deck unrotated
  was clean. Rotating or moving a part is therefore insufficient as a general
  geometry fix: the app must accept arbitrary valid bed placements.
- X1 case: isolated `lane-top-wall-right-front` reproduced the other message,
  `both point in subject: 1, 2, 1, 0`, twice. Both default X1 and P2S full-job
  runs subsequently reproduced four such messages with exit/result 0.
- Repeating the identical isolated tall deck produced counts 45, 47, and 45.
  Normalized extrusion segments/widths differed at several layers. Approximate
  deposited-area comparisons found small changes (up to about 0.24 mm² gained
  and 0.10 mm² lost at the sampled changed layers), not a demonstrated missing
  whole component.
- Independent mesh cross-sections versus G-code centerlines found no entirely
  unprinted component above 0.05 mm² in 81 deck layers / 88 components. The
  reduced wedge had extrusion near its entire boundary in all 81 layers.
  The isolated X1 wall likewise had no wholly unprinted component in 30
  layers / 95 components, after accounting for the printer's 2 mm extruder
  offset; at most 0.037 mm of a component boundary was farther than 0.65 mm
  from an extrusion centerline.
  This is a limited coverage check, not proof of complete skin coverage,
  correct flow, physical strength, or absence of every slicer defect.
- Disabling floating-shell or narrow-solid-infill detection removed the logs.
  Disabling narrow-solid handling changed sampled deposited areas by several
  mm², so these settings have not been adopted as a workaround.

The original investigation cited `/tmp/cyd-zfiller-investigation/` for raw scripts,
per-object jobs, comparisons and logs. The 2026-10-20 retention audit found that
directory empty; those temporary files are not available there. The local
`.slice/preserved-temporary-evidence-20261020/manifest.json` records that gap. The portable minimal reproducer remains in the repository,
and the local `.slice/README.md` identifies retained investigation archives.
These ignored local records are not included in a source-only clone. An upstream fix can be retested without claiming the empty directory
contains the original evidence.

For the retained standalone reproducer, list the local archive before selecting
members. The older archive's paths are relative to `.slice/`; restore only absent
paths, with `-k` refusing to overwrite existing evidence:

```sh
tar -tzf .slice/evidence-20261016.tar.gz
tar -xkzf .slice/evidence-20261016.tar.gz -C .slice zfiller-L0B3dn
```

This retrieves historical evidence, not a new slice or a validated upstream fix.

[Bambu issue #11751](https://github.com/bambulab/BambuStudio/issues/11751)
reports the same diagnostic alongside extrusion loss on different models. It
supports further investigation, but does not establish that our parts have the
same failure or that every instance of this message loses material.

## Local fix and remaining upstream work

`slice.ts` now retains every run in its own directory, preserves both logs,
uses an isolated slicer data directory, checks both process and result codes,
and rejects internal error/fatal messages (including ZFiller) even on exit 0.
It reports the artifact location instead of silently calling the slice valid.
Previously it discarded stdout/stderr and accepted these runs.

The mesh exporter and user profiles have not been distorted to hide the issue.
The upstream infill implementation still needs a verified fix before affected
slices can be called validated. No upstream issue/comment has been submitted
and no installed application has been patched.

Verification of the local changes: **990 unit tests passed**, typecheck,
production build and whitespace checks passed. Real default P2S and X1 runs
now fail validation on their four internal diagnostics despite slicer exit 0.
An explicit floating-detection-off control completed all 18 plates and exited
0; that was a test of the acceptance path, not an adopted printing preset.
