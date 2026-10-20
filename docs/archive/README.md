# Documentation archive

This index separates completed work and dated proposals from current guidance.
Current behavior and module ownership live in [README](../../README.md),
[CLAUDE.md](../../CLAUDE.md) and the
[architecture map](../../.claude/skills/maintaining-can-you-dig-it/references/architecture.md).
[Open questions](../open-questions.md) owns unresolved work. Historical records
remain evidence for their recorded revision, settings and scope only.

## Archived work

| Record | Status and retained scope |
|---|---|
| [Feature-library execution plan](plans/2026-09-20-feature-library.md) | Shipped 2026-09-20; old circular-import/manual-free recipes are historical. The [as-built design](../superpowers/specs/2026-09-20-feature-library-design.md) remains available. |
| [Snap execution plan](plans/2026-10-11-snap-joins.md) | Implemented; the original top-lifting goal was superseded by bottom-supported loaded handling. Current physical fit, creep and strength remain unqualified; read the [amended design](../superpowers/specs/2026-10-11-snap-joins-design.md). |
| [2026-10-17 UX audit](DESIGN-IS-2026-10-17/00-scope.md) and [implementation result](DESIGN-IS-2026-10-17/07-implementation-result.md) | Completed audit/redesign package, moved intact. Its earlier observations, old test counts and statements about then-uncommitted work are dated evidence, not the current checkout's status. The unexplained estimate-queue failure remains in open questions. |
| [Retired prototype sources](retired-prototypes/2026-10-20/README.md) | Superseded lower-frame and one-span experiments retained with original paths and SHA-256 restoration records. Active production/qualification tools are indexed in [prototypes](../../prototypes/README.md). |

The UX package's screenshots, measurements and scripts retain their original
bytes and internal references. Its measurement scripts contain the original
machine's absolute import/output paths and port; they are historical capture
recipes, not portable current verification tools. Adapt a separate scratch copy
and fresh output location before rerunning; preserve the archived captures.

Original `/tmp` log citations in that package are preserved as provenance. Copies
of the cited logs and reviews now live under
`.slice/preserved-temporary-evidence-20261020/`; its
manifest (`.slice/preserved-temporary-evidence-20261020/manifest.json`) maps
original names to byte-verified local copies. These ignored local artifacts are
not distributed with a source-only clone. The local `.slice/README.md` evidence index
records other retention/restoration locations and missing or empty old evidence.

## Historical plans and proposals still kept at their cited paths

The September [cleanup](../superpowers/plans/2026-09-30-cleanup-plan.md) and
[hardening](../superpowers/plans/2026-09-30-hardening-plan.md) plans now carry current
status amendments. They retain owner decisions and unperformed physical gates;
not every proposed test, refactor or naming change was executed. Current open
items are reconciled into open questions. No blanket `docs/superpowers` path move
or deletion of feature axes is part of this cleanup.

Supersession banners identify the old
[mixed-width approach](../superpowers/specs/2026-09-20-mixed-width-gang-design.md),
[assembly-guide proposal](../superpowers/specs/2026-09-20-assembly-guide-design.md),
[app shell](../superpowers/specs/2026-09-20-app-shell-design.md),
[input presets](../superpowers/specs/2026-09-20-input-presets-design.md),
[time/cost estimate](../superpowers/specs/2026-09-20-print-estimate-design.md),
[print-cost measurements](../superpowers/specs/2026-09-21-print-cost-design.md) and
[exterior design](../superpowers/specs/2026-09-21-sleek-outside-design.md).
Partly implemented proposals are labelled by feature; historical measurements
and rejected alternatives are retained. Unbuilt ideas do not become approved work
merely because their design document exists.

Keep the current shared-wall, multiple-seam and independent-row qualification
records at their cited paths. Preserve the unresolved exact-stock ZFiller failure,
physical fit/load/creep trials, clear-PETG tile decisions and profile-aware estimate
calibration. Prototype mechanics notes remain unchanged where source hashes depend
on them. `docs/gridfinity-spec.md` remains a live, test-read dimension contract.

## Verify or restore documentation moves

[documentation-moves.json](documentation-moves.json) records each original path,
archived path, original SHA-256 and archived SHA-256 from revision `053d001`.
The UX files are byte-identical. Each archived execution plan adds only the exact
`addedStatusBanner` recorded in its manifest entry after the first heading.
Removing that banner from a copy reproduces the original hash.

To restore a historical layout, first ensure its original targets are absent and
preserve any current work. Copy archived UX files back using the recorded original
paths; copy the plans with their status banner removed if exact original bytes
are required. Verify each result against `originalSha256`. Alternatively,
`git show 053d001:<originalPath>` retrieves the original bytes. Restore dependent
files together and update backlinks deliberately; historical recipes do not
supersede current source contracts or establish qualification of later changes.
