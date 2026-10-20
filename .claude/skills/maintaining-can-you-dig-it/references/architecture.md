# Architecture and feature routing

Checked against the three production modes on 2026-10-20. Paths below are relative
to repository root. The source and current user decisions take precedence.

## Data flow

```text
index.html + saved profile + URL fragment → main.ts
  uniform: validate.optionsFrom → solver.fitSpace → Layout → worker build
  mixed: validate.mixedOptionsFrom → solver.resolveMixedBuild → MixedLayout
    → worker build-mixed
  Custom rows: validate.independentRowsOptionsFrom → rows.resolveIndependentRows
    → IndependentRowsLayout → worker build-rows
  → model / queue / layout / assembly manifests
  → geometry / mixed-geometry / rows-geometry + features + kernel arena
  → plain unique meshes + quantities → export.packPlan
  → viewer / results / worker cached export
selected profile change → estimateSettings → cached-mesh estimate
bed or keep-out change → layout/build/packing invalidation
```

## Ownership

| Owner | Responsibility and non-obvious coupling |
|---|---|
| `src/model.ts` | Product types, `DEFAULTS`, `K`, derived dimensions; no kernel dependency. `geometry.ts` re-exports its public contracts for compatibility. |
| `src/kernel.ts` | `Geo`, synchronous non-nesting shape arenas, batched booleans; returns shapes inside the scope and copies plain data out. |
| `src/queue.ts` | Can capacity, minimum length and cylinder centres from one geometry definition. |
| `src/layout.ts` | Tier roles, world-side connector choices, mirrored decks, rear-load, finished wall variants and retained mixed connections. |
| `src/assembly.ts` | Uniform, mixed and independent-row manifests, exact quantities, poses, lazy can iterators and bounded preview sampling. Source identities determine manufacturing behavior; filenames are labels. |
| `src/features/` | Local joint pairs, lattice fields, shared poses, print-face pockets/rounds, Gridfinity units, mixed connections and shared-wall interfaces. Import model/kernel directly, not the composer. |
| `src/geometry.ts` | `solve`, `check`, lane rules, part composition and demand-driven builds from the manifest. `partList` resolves sources to meshes and fails on missing parts. |
| `src/solver.ts` | Uniform shelf-fit candidates/ranking and exact ordered mixed builds; includes finished cover/top-pin headroom, base, outer connector reach and selected shared boundaries. Layout-card grams are coarse reference values. |
| `src/mixed-geometry.ts` | Mixed manifest sources, retained facing bottom-wall channels/splines and coordinated shared-boundary parts. |
| `src/shared-walls.ts` | Kernel-free whole-boundary compatibility, support/catch schedules, print envelopes and headroom before reducing shelf width. |
| `src/shared-joint-planner.ts` | Bounded joint/cut constraint search for eligible flat two-section components. Preserve successful schedules, original outer bearings and frozen span limits; exhausted search is not an impossibility proof. |
| `src/shared-wall-geometry.ts` | Neutral dividers and coordinated deck/end-wall/cover variants consuming both world-side schedules. |
| `src/rows.ts` | Exact independent rows, height padding, span/gaps, alignment and explicit repeats. No implicit shelf-height fill or can resizing. |
| `src/row-transitions.ts` | Kernel-free carrier/shoe/key support plans and bounded supported arrangements. |
| `src/row-transition-geometry.ts` | Printable transition parts from those plans. |
| `src/rows-geometry.ts` | Independent-row manifest sources, including matching upper-wall bottom receivers. |
| `src/export.ts` | Kernel mesh conversion, material-oriented shell checks, shared geometry packing, printable boundary validation, binary STL, 3MF and selective profile extraction. |
| `src/estimate.ts` | Process/filament/override resolution and section-based material estimate. Explicit assumptions and asymmetric skins; no universal time prediction. |
| `src/profile.ts` | Versioned base64 byte storage. Storage can fail before JSON parsing begins. |
| `src/profiles.ts` | Compatible preset selection, config composition, raw-config parsing, bed and keep-outs. |
| `src/worker.ts` | All three build protocols, WASM lifetime, estimates/export and cached `last` meshes/plan; exports transfer output bytes only. A mixed or row build packs atomically. |
| `src/main.ts` | Three editors, strict versioned links, profile/estimate state, stale-response rejection, one in-flight/latest pending build, downloads and results. |
| `src/viewer.ts` | Shared-mesh instances; standing poses, explode vectors, floor/camera and GPU resource ownership. |

Coordinates are millimetres, Z up, lane front −X, high end +X, left +Y viewed from
the front. Printable meshes are laid flat; standing poses belong to the assembly.

## Tools and generated files

- `ref.ts` produces tracked `ref.json`; `refParts` covers roles, patterns, designs,
  whole/split, finished walls and base variants. It is a drift snapshot generated
  by this implementation, not an independent geometric oracle.
- `profiles.ts` produces tracked `profiles/index.json` from a versioned Bambu preset
  catalogue; `bun.lock` fixes installed libraries. Never hand-maintain the catalogue.
- `coupon.ts` cuts joint samples from real parts. Existing output is preserved.
- `check-toolpaths.ts <evidence.json> <sliced-directory> <new-report.json>` checks
  recorded multi-seam first-layer deposition and creates reports exclusively.
- `qualify-shared-walls.ts` exports production shared-wall scenarios and probes;
  `prototypes/grid-row-transfer-complete.ts` and `qualify-grid-row-transfer.ts`
  provide complete row exports and their scoped qualification. See the
  [prototype index](../../../../prototypes/README.md) before retiring an oracle.
- `slice.ts` exports the default PETG Basic job for historical reference
  measurements. The skill helper slices a specified project with its modified keys.
- `zfiller-repro.ts` isolates an upstream slicer diagnostic using a direct convex
  wedge without Manifold or product geometry. Preserve the
  [unresolved investigation](../../../../docs/zfiller-diagnostics.md).
- `build.ts` alone emits `dist/`; `dev.ts` serves it and serializes rebuilds.
  Entry scripts are `main.js`, `worker.js`; WASM and profiles are copied alongside.
- `.github/workflows/pages.yml` gates deploy on check/unit/build, with UI tests in a
  separate job. No framework, API service, database or application server is needed.

## Feature boundaries worth investigating before design

Mixed stacks retain exact dimensions and cumulative origins. Compatible whole
boundaries can share; incompatible boundaries keep their walls/splines and a
reason. Custom rows add real carrier/shoe support height to shelf fit and require
safe printable hosts. Multi-row designs retain separate walls; a single physical
row can use ordinary compatible sharing. Read the current designs and qualification
limits linked from README before expanding either supported envelope.

Packing optimization must preserve rigid orientation, all copies, bed margins and
exclusions. Rear-load behavior depends on tier parity and stackability. A new
pattern affects auto-radius, whole-cell containment, keep-outs, cover behavior and
minimum ligaments. Physical performance remains conditional on printer, material,
orientation and process; geometry/toolpaths do not establish printed fit or strength.
