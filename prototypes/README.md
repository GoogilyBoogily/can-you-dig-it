# Mechanical prototypes and qualification tools

This directory contains independent geometry oracles, qualification tools and
historical mechanical notes. The browser does not import these experiment modules;
current tests and qualification generators consume the tools listed below.

| Files | Current purpose |
|---|---|
| `shared-wall-crest.ts` | Independent qualified crest geometry compared against production solids. |
| `shared-wall-mechanics.ts`, `shared-wall-mechanics-v2.ts` and their notes | Historical mechanical designs and retained comparison/qualification inputs, including failed baselines. |
| `shared-wall-qualification.ts` | Prototype generation plus maintained production/exact-export deposition checks. |
| `toolpath-deposition.ts` | Shared deposited-line/arc parser used by qualification checks and tests. |
| `fixtures/shared-wall-original-hook-failures.json` | Immutable failed-hook measurements used by the qualification recorder. |
| `grid-row-transfer-complete.ts`, `grid-row-transfer-verification.ts` | Complete independent row-transfer geometry and verification oracle. |
| `qualify-grid-row-transfer.ts` | Fresh complete row-transfer geometry evidence and production exports. |
| `export-mixed-wall-spline.ts`, [mixed-wall-spline.md](mixed-wall-spline.md) | Actual production wall-spline samples, assembly sequence and scoped evidence. |

The rejected heavy lower-frame mixed connection and the earlier one-span row
experiment are preserved in the [retired prototype archive](../docs/archive/retired-prototypes/2026-10-20/README.md).
Their original sources, dedicated test and former README remain hash-verified
there; those retired tests no longer gate current production changes.

For current reproduction commands and evidence limits, use the
[shared-wall qualification record](../docs/superpowers/specs/2026-10-17-shared-stack-walls-qualification.md)
and [independent-row qualification record](../docs/superpowers/specs/2026-10-19-independent-can-rows-qualification.md).
Geometry and digital deposition checks do not establish printed fit or loaded strength.
