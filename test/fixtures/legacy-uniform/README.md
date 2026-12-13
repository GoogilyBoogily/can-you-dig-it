# Frozen uniform-link compatibility

Baseline: deployed `053d00122ce247254bd734e9d979b3660a7e6592`.
Do not regenerate expectations from the live solver. `legacy-corpus.json` has
2,774 cases, 6,291 layouts and 578 no-fit cases. Its SHA-256 is
`d89f08ba7e87d146532f2ef4520d844a749e8bcdf5159186d0b38f3e614749bf`.
Tests fail when it is missing or modified.

The user approved the cross-engine comparison contract on 2026-10-24. Only four
unrounded `Math.tan`-derived values (`tan`, `dhi`, `dhiB`, `plateZ`) allow
`4 × Number.EPSILON × max(1, abs(reference))`. An independent Node/V8 comparison
observed a maximum of 1.974 scaled epsilon, with identical arrangement identities,
ranking, capacity, warnings, footprints, other derived values and Float32 results.
All those other fields remain exact, as do the corpus checksum and source hashes.
This changes test comparison only; it never rounds runtime geometry or updates
the golden data. A difference outside that narrow budget needs investigation.

Native form metadata and normalization results were captured in Chromium from the
exact historical HTML and control-assignment code, with its app module prevented
from running. `form-recovery.json` adds the clean historical parser and ranking,
including invalid fields, index fallback and settled bed replacement. Validation
errors remain baseline error evidence; the current wrapper presents them as an
explicit invalid result.

`extraction-provenance.json` records each frozen definition. Tests check those
hashes as well as the complete ranking corpus and native metadata. Source-only
changes outside the frozen block must not alter the historical definitions.

To independently reproduce the corpus, export that commit into a fresh directory
outside `test/`, for example under `.slice/`, using `git archive`. Then run:

```sh
bun test/fixtures/legacy-uniform/generate-pinned-corpus.ts /absolute/path/to/clean-baseline /absolute/path/to/fresh-output
```

The generator verifies the source and HTML hashes in
`baseline-source-provenance.json` before importing historical code. It writes only
to the supplied output directory and refuses to overwrite an existing corpus or
provenance file. Compare the resulting checksum with the pinned value; do not copy
new outputs over these fixtures to bless a mismatch. The generator never runs from
tests. Keep exported historical source outside `test/` so the normal compiler and
test runner cannot discover its obsolete tests.
