# Audit scope — 2026-10-20

User request: “Fan out subagents and Claude Open agents to audit the design of the web interface and generation logic and code review everything. I want to keep things as simple and powerful as possible with really strong UX.”

Interpretation: independent native reviewers and actual Claude Opus reviewers; review and recommendations, without product implementation, deletion, dependency changes, commits or publication. Native model identity will not be represented as Claude. Actual Claude model identity will be recorded from session metadata.

Target: current repository at `/Users/googboog/apps/mine/can-you-dig-it`, HEAD `8a9e7e6`, including pre-existing uncommitted `docs/zfiller-diagnostics.md`. Current built interface on a local server; desktop and narrow mobile, Setup/Preview/Print, all three configuration modes, profile settings, sharing, validation, asynchronous generation and downloads.

Primary user: someone with measured shelf space and cans who wants a printable organizer, without needing CAD or slicer-internal knowledge. Primary task: specify shelf/cans/printer, choose or edit a viable layout, understand its capacity and assembly, inspect the design, download accurate printable parts.

Constraints: browser-only Bun/TypeScript, plain HTML/CSS, Three.js and Manifold worker; preserve exact dimensions, manufacturing validity, all current option axes and documented qualification limits. Simplification should improve defaults, hierarchy and progressive disclosure. No competitor study or brand replacement requested. No user-testing claim will be inferred from developer inspection.

Coverage: every runtime module under `src/`, features, HTML/CSS, build/server/profile scripts, export/estimation, test and CI contracts, current documentation and known limits. Generated catalogue/reference data are inspected by consumer contracts, rather than manually reviewed record by record. Existing archived work is context, not current product evidence.

Deliverables: source-cited independent reports; browser evidence; reproduced and adjudicated code findings; prioritized combined audit; Rams scorecard and one mechanical verdict; self-contained implementation handoff. Verification results and review gaps will be explicit. Raw sessions, model provenance and reproducible probes will be retained under `.slice/ux-generation-audit-20261020/`.
