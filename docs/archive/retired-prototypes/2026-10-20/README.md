# Retired prototype sources — 2026-10-20

These experiments were retired from the active checkout after the cleanup audit.
Their original bytes and paths are recorded in [manifest.json](manifest.json), from
revision `053d00122ce247254bd734e9d979b3660a7e6592`.

- The heavy mixed-stack lower frame was replaced by the production wall spline.
  Its builder, exporter, dedicated test and old directory README are retained here.
  Historical print files remain in `.slice/mixed-stack-prototype-1792196676856/`
  and `.slice/connection-samples-bVzWQE/`. These are ignored local evidence paths,
  absent from a source-only clone; the connection sample's G-code remains unpacked.
- The one-span row-transfer experiment preceded the complete transfer prototype.
  The complete prototype, verification runner and production comparison tests
  remain active. The retired generator is no longer included in new qualification
  source manifests; original recorded manifests remain unchanged.

TypeScript files have a `.txt` suffix so historical imports and tests are not
compiled or discovered as current code. Each `archivedPath` is relative to this
manifest's directory; each `originalPath` is relative to the repository root.
To restore an experiment, first ensure the original targets are absent, copy
the archived files to those original paths and verify their SHA-256 hashes.
Keep the active `prototypes/README.md` index: compare its archived predecessor
in place or copy that historical README under a different name.
Restoring the dedicated test also puts it back into `bun test test/`.
Restore dependent files together, review compatibility with
current geometry, and restore the old one-span hash-list entry if recreating that
original qualification workflow. The original revision remains the reproduction
reference; restoring source does not qualify it against later code.
