# Weight, friction and accessibility evidence

- Reviewer: native Codex subagent; independent repository/browser measurements, 2026-10-20. Facts only; no Rams scores.
- Surface: bare `http://localhost:3000/index.html`, fresh Chromium 153.0.8010.12 context, desktop 1440 × 1000, default uniform design, no saved profile, reduced-motion preference enabled. Root's existing server/build used unchanged.
- Sources consulted: `index.html:7`–`index.html:22`, `index.html:25`–`index.html:46`, `index.html:115`–`index.html:138`, `index.html:233`–`index.html:265`; `styles.css:1`–`styles.css:22`, `styles.css:48`, `styles.css:115`–`styles.css:145`, `styles.css:215`–`styles.css:219`; `src/main.ts:18`–`src/main.ts:24`, `src/main.ts:138`–`src/main.ts:170`, `src/main.ts:247`–`src/main.ts:272`, `src/main.ts:344`–`src/main.ts:366`, `src/main.ts:503`–`src/main.ts:510`, `src/main.ts:943`–`src/main.ts:1004`, `src/main.ts:1256`–`src/main.ts:1257`; `src/viewer.ts:30`–`src/viewer.ts:71`, `src/viewer.ts:117`–`src/viewer.ts:132`; root `.slice/ux-generation-audit-20261020/{browser-evidence,idle-evidence,warning-evidence}.json`.
- Independent raw evidence: `.slice/ux-generation-audit-20261020/native-export/weight-accessibility-probe.{ts,json,log}`, `accessibility-snapshot.yml`, `contrast-values.json`.

## Weight & Friction required fields

| Field | Observed value | Method / limits |
|---|---:|---|
| `initialJSbytes` | **872,179 bytes** | 734,929-byte `main.js` + 136,749-byte `worker.js` + 501 bytes of inline bootstrap JavaScript. Uncompressed source/decoded bytes from the audited build. External bundles alone: 871,678 bytes. Source maps, WASM, JSON and CSS excluded from this JavaScript count. |
| Initial WASM bytes, separate | **541,470 bytes** | `dist/manifold.wasm`; this is requested by the dedicated worker and absent from the root page's resource-timing table. |
| Catalogue JSON bytes, separate | **436,551 bytes** | `profiles/index.json`, requested during startup. |
| Whole-app primary-view network request count | **8 requests** | Browser-context `request` events, including dedicated-worker requests. Document, Google Fonts CSS, local CSS, main JS, worker JS, one WOFF2, catalogue JSON, Manifold WASM. No new HTTP requests were observed during subsequent local camera/tab/download probes. |
| Font failures | **0** | Both Google Fonts CSS and `fonts.gstatic.com` WOFF2 requested successfully in this independent run. No failed requests of any kind. Root page resource timing did not include the worker's WASM and is insufficient as a whole-app request count. |
| `timeToInteractiveMilliseconds` | **949 ms custom readiness proxy** | MutationObserver records `performance.now()` when the initial 3MF button is enabled and its result container is unhidden. The first valid build and usable download are the chosen task-readiness boundary. DOMContentLoaded: 167 ms; load event: 266 ms. Root's earlier end-to-end default-ready observation: 1,558 ms. This is one unthrottled local run under concurrent audit/test activity, **not a standardized TTI/Lighthouse benchmark**, mobile estimate, repeated percentile, or guarantee. |
| `idleAnimationCount` | **0 CSS/WAAPI animations** | `document.getAnimations().length` after the initial build, independently confirmed; root's normal-motion idle observation also reported 0. |
| Ongoing idle render work, separate | **12 requestAnimationFrame callbacks / 1,040 ms (~11.5 callbacks/s)** | Wrapped callbacks counted during an otherwise untouched visible desktop page, even with reduced motion requested. `src/viewer.ts:70` schedules rendering continuously. Root's independent mobile/offscreen observation measured 35 callbacks / 1,514 ms (~23.1/s), with the canvas below the viewport. These are callback counts under measured machine load, not GPU power measurements or a fixed application frame rate. |
| Initial notification / badge / modal count | **0 / 0 / 0** | No toast/notification banners, decorative count badges or open dialogs observed after initial readiness. There is **1 visible inline status region**, `#status`, announcing the build result; 0 `role=alert` elements and 0 open `dialog`/`role=dialog` elements. Capacity figures and plate numbers are product data, not notification badges. |

- Loading motion: one CSS busy spinner is defined at `styles.css:120`; `prefers-reduced-motion: reduce` disables its animation at `styles.css:122`. The continuously scheduled WebGL render loop has no corresponding reduced-motion or offscreen gate (`src/viewer.ts:70`). No autoplay media was observed.
- Initial local decoded payload excluding external font assets totals 1,890,604 bytes: document 21,779, CSS 19,126, JS bundles 871,678, catalogue 436,551, WASM 541,470. Inline JS is already inside document bytes, so it must not be added twice. This is not a measured compressed network-transfer total.

## Accessibility required fields: contrast

- Method: Resolve both theme token values in the actual browser, then calculate sRGB relative luminance and `(lighter + 0.05) / (darker + 0.05)`. Normal text AA threshold: 4.5:1. The warning is 13 px / weight 400 and selected plate number 13.5 px / weight 700, so neither uses the large-text threshold. Ratios are rounded for display; pass/fail uses unrounded values.
- Token sources: `styles.css:3`–`styles.css:13`. Usage: ordinary text/input at `styles.css:42`, subdued labels/hints at `styles.css:41`/`styles.css:51`, selected preview tabs at `styles.css:118`, selected plate number at `styles.css:132`, warning at `styles.css:133`, primary/hover buttons at `styles.css:140`–`styles.css:142`.

| Text token / actual pairing | Light ratio | Light AA | Dark ratio | Dark AA |
|---|---:|---|---:|---|
| `--ink` on `--paper` | 12.74 | Pass | 14.37 | Pass |
| `--ink` on `--paper-2` | 14.07 | Pass | 12.13 | Pass |
| `--ink-2` on `--paper` | 4.94 | Pass | 8.32 | Pass |
| `--ink-2` on `--paper-2` | 5.45 | Pass | 7.03 | Pass |
| `--ink-inverse` on `--ink` — selected preview tab | 15.24 | Pass | 14.37 | Pass |
| `--warn` on `--paper` — observed rear-loading warning | **3.95** | **Fail** | 9.81 | Pass |
| `--warn` on `--paper-2` — token pairing for warning in a raised surface | **4.36** | **Fail** | 8.28 | Pass |
| `--can` on `--paper` — selected plate number | **4.35** | **Fail** | 6.49 | Pass |
| `--can` on `--paper-2` — alternate surface token pairing | 4.80 | Pass | 5.48 | Pass |
| White on `--primary` — normal primary download | 5.20 | Pass | 5.79 | Pass |
| White on `--can-dark` — hovered primary download | 7.17 | Pass | 7.40 | Pass |

- Actual root warning sample: “Loading from the back needs an odd tier count here: the top tier's back is its chute, so every end wall stays”; `rgb(154,106,18)` on `rgb(232,235,239)`, 13 px / weight 400 (`warning-evidence.json`). The independent token resolution agrees. The dark warning value was resolved from the live theme; the rear-loading warning itself was not separately retriggered in this probe.
- Disabled primary button, opacity 0.5 composited over `--paper`: **2.30:1 light / 3.28:1 dark**. Disabled ordinary button (`--ink` on `--paper-2`, same compositing): **3.12:1 light / 4.20:1 dark**. **Inactive controls are exempt from WCAG text contrast; these are measured low-contrast disabled states, not conformance failures.** The primary disabled style was temporarily toggled only in the isolated browser for measurement, then restored. Native disabled select/checkbox rendering was not separately measured.
- `--rule` and `--lattice` are border/focus/graphic tokens on these surfaces, not body-text tokens; no SC 1.4.3 text pass/fail is assigned to them. Focus visibility is explicitly styled using a 2 px `--lattice` outline (`styles.css:48`), but a full SC 1.4.11/2.4.11 geometric focus audit was not performed.

## Accessibility required fields: actual focus order

- Actual Tab traversal: **71 element stops** in the default ready uniform state, followed by the browser's document/body transition before wrapping to Theme. This differs from counting all DOM controls, because native closed details, disabled controls and non-selected roving tabs are correctly absent from the Tab sequence. Full ordered records are in `weight-accessibility-probe.json` → `focusOrder`.
- Primary sequence observed:
  1. Theme → Setup navigation → Preview navigation → Print navigation → Skip to preview.
  2. Build mode → shelf width/depth/height/front gap → can preset/diameter/height.
  3. Printer → translucent explanation disclosure → profile file input → custom bed width/depth/height. Nozzle/process/filament are initially hidden; translucent checkbox initially disabled.
  4. Four layout choices → Feeding / Appearance / Base / Advanced fit disclosure summaries.
  5. Canvas → Reset / Front / Side / Zoom in / Zoom out camera buttons.
  6. Find a part → selected Assembly tab → Selected part ID disclosure → Show cans / Show grid / Show printer bed / Pull apart.
  7. Share → Download 3MF → Download STL → Material estimate disclosure → Dimensions/loading disclosure.
  8. All 24 plate buttons → Assembly guidance disclosure → repository link.
- Source order matches the document structure (`index.html:25`–`index.html:265`); preview tabs use roving `tabIndex` and arrow/Home/End navigation (`src/main.ts:943`–`src/main.ts:967`). Focus is programmatically moved to heading targets by workflow buttons (`src/main.ts:18`–`src/main.ts:24`).

## Accessibility required fields: keyboard reachability of primary actions

| Primary action | Reachable? | Evidence / verification boundary |
|---|---|---|
| Setup, Preview, Print navigation | Yes | Native buttons; actual Enter on Print moved focus to `#printHeading`. `src/main.ts:18`. |
| Skip to preview | Yes | Actual Tab stop and Enter moved focus to `#previewHeading`; this is a button, not an anchor. `index.html:41`. |
| Theme, mode, shelf/can/custom-bed values | Yes | Actual Tab traversal of native selects/inputs; native keyboard operation, labels present. `index.html:28`, `index.html:49`, `index.html:132`. |
| Printer / nozzle / process / filament / translucent selection | Yes when applicable | Printer observed in traversal; remaining controls are native labeled selects/checkbox and become enabled when compatible. This probe did not individually activate every catalogue control. `index.html:119`–`index.html:123`. |
| Import profile / Clear profile | Yes when present | Native file input observed in Tab traversal; Clear is a native button conditionally displayed. OS file chooser and Clear activation were source-inspected, not operated by keyboard in this probe. `index.html:126`–`index.html:128`. |
| Select ranked layout | Yes | All four ready layout buttons observed in actual Tab sequence; native button click handler. `src/main.ts:736`–`src/main.ts:742`. |
| Expand optional settings / estimates / guidance | Yes | Native summary elements in actual traversal; Enter actually opened the Feeding group. `index.html:140`; `src/main.ts:1079`. |
| Orbit, pan, zoom, reset 3D canvas | Yes | Canvas is tabbable and named; arrow / Shift+arrow / + / Home commands sent with focus retained. Camera behavior handlers source-confirmed; no camera-matrix assertion was made. `src/viewer.ts:35`, `src/viewer.ts:117`–`src/viewer.ts:132`. |
| Camera buttons | Yes | Five native buttons observed in actual Tab sequence; handlers at `src/viewer.ts:46`–`src/viewer.ts:59`. |
| Part search / all part tabs | Yes | Search is an actual Tab stop; ArrowRight moved focused/selected tab to `previewTab-1`, Home returned to Assembly. All visible tabs participate in wrapping arrow navigation. `src/main.ts:943`–`src/main.ts:967`. |
| Show cans/grid/bed; Pull apart | Yes | Native checkbox/range controls observed in actual Tab sequence; relevant controls are hidden outside applicable views. `index.html:240`–`index.html:243`. |
| Share | Yes | Native button observed in Tab traversal; activation and clipboard flow source-inspected. Clipboard permission outcome was not tested in this pass. `src/main.ts:1618`. |
| Download 3MF / STL | Yes | Actual keyboard Enter on each produced `can-system.3mf` and `can-system-stl.zip` download events. `src/main.ts:1256`–`src/main.ts:1257`. |
| Select print plate | Yes | Actual Tab traversal includes all 24 plate buttons; keyboard Enter selected first plate (`aria-pressed=true`). `src/main.ts:992`. |
| Inspect representative assembly parts | Yes when guidance expanded | Native dynamically created buttons with click handlers; source-established, not in the closed guidance's initial Tab sequence. `src/main.ts:972`–`src/main.ts:981`. |
| Mixed stack add/duplicate/remove/move | Yes when mode active | Native named buttons; explicit Up/Down keyboard reorder alternative on handles. Source-established for this supplementary pass; not re-executed. `src/main.ts:344`–`src/main.ts:366`, `src/main.ts:503`–`src/main.ts:510`. |
| Custom row/lane add/duplicate/remove/move | Yes when mode active | Native named buttons and arrow-key reorder handlers. Source-established; not re-executed. `src/main.ts:138`–`src/main.ts:170`, `src/main.ts:247`–`src/main.ts:272`. |

## Accessibility required fields: landmarks and skip link

- `ariaLandmarkCount`: **7** in the live uniform accessibility tree: banner/header, navigation “Organizer workflow”, main, named form “Setup”, named region “Preview”, complementary “Print”, contentinfo/footer. The “Camera controls” `role=group` is **not** a landmark. `accessibility-snapshot.yml` records the browser accessibility tree; `weight-accessibility-probe.json` records the seven DOM owners.
- The root's earlier generic landmark query returned six elements including the camera group and omitted the named form and preview region; it must not be reported as an ARIA-landmark count.
- `skipLinkPresent`: **No HTML anchor skip link**. `skipButtonPresent`: **Yes**, “Skip to preview” (`index.html:41`) scrolls to and focuses `#previewHeading`; Enter verified that focus transfer. On phone CSS places this button offscreen until focused (`styles.css:218`–`styles.css:219`). It targets Preview, not Main or Print. Workflow navigation offers separate Setup/Preview/Print focus destinations.

## Known gaps

- One Chromium desktop context plus root's existing desktop/phone evidence; no independent Safari, Firefox, physical mobile device, screen-reader announcement, zoom/reflow, OS high-contrast, or full WCAG conformance audit.
- No standardized TTI, long-task quiet-window, connection/CPU throttling, repeated timing distribution, energy/power measurement, or all-mode payload comparison. Other agents/tests were running, so callback rate and readiness timing must retain their method/limits.
- No claim that every source-established native control was individually activated; the table explicitly distinguishes actual focus/activation evidence from source-established reachability. No new code, geometry, build, full test suite, dependency, slicing or printing was performed.
