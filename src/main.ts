import { previewCounts, mixedPreviewCounts, independentRowsPreviewCounts } from "./assembly";
import { estimateSettings } from "./estimate";
import { DEFAULTS, K, minimumLaneLength, solve, check, rearTier, type Options } from "./geometry";
import { rowClearance, fitSpace, laneNeeds, resolveMixedBuild, resolveUniformArrangement, type Layout, type Space, type MixedLayout } from "./solver";
import { INDEPENDENT_ROWS_LIMITS, type UniformArrangement, type MixedStackRequest, type IndependentLaneRequest, type IndependentRowRequest } from "./model";
import { UNIFORM_KEYS, ownsUniformLink, isLegacyUniformLink, readUniformLink, writeUniformArrangement, legacyUniformFieldsFrom, legacyUniformControlValuesFrom } from "./uniform-link";
import { resolveIndependentRows, type IndependentRowsLayout } from "./rows";
import { Viewer } from "./viewer";
import type { AuditMeasuredCan } from "./audit";
import { readInspectionArchive, INSPECTION_AUDIT_ERROR, type InspectionArchive } from "./audit-reader";
import type { Req, Res, PartOut } from "./worker";
import { extractProfile, plateSummary, type PackedPlan, type PackedPlacement } from "./export";
import { hasStoredProfile, loadStoredProfile, saveStoredProfile, clearStoredProfile, type StoredProfile } from "./profile";
import { LIMITS, optionsFrom, mixedOptionsFrom, mixedStacksFrom, independentRowsFrom, independentRowsOptionsFrom, type FormValues } from "./validate";
import { INDEX_URL, printersOf, machinesFor, processesFor, filamentsFor, vendorsOf, defaultPicks, describePicks, composeProfile, parseConfig, picksFromConfig, bedFromConfig, keepOutFromConfig, type ProfileIndex, type Picks } from "./profiles";

type BuildLayout = Layout | MixedLayout | IndependentRowsLayout;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const form = $<HTMLFormElement>("form");
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-navigate]")) {
  button.addEventListener("click", () => {
    const heading = $(`${button.dataset.navigate}Heading`);
    heading.scrollIntoView({ block: "start" });
    heading.focus({ preventScroll: true });
  });
}

const themeSelect = $<HTMLSelectElement>("theme");
themeSelect.value = document.documentElement.dataset.theme ?? "system";
themeSelect.addEventListener("change", () => {
  if (themeSelect.value === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = themeSelect.value;
  try {
    localStorage.setItem("can-you-dig-it.theme", themeSelect.value);
  } catch (error) {
    console.warn("Could not save the theme; using it for this visit.", error);
  }
});

let statusRevision = 0;
function setStatus(text: string, busy = false) {
  statusRevision++;
  const s = $("status"); s.textContent = text; s.classList.toggle("busy", busy);
  if (!$("viewerMessage").hidden) $("viewerMessage").textContent = text;
  $("printRecovery").querySelector("p")!.textContent = `${text} Review shelf, cans and printer in Setup.`;
}
/** Every failure goes on the status line and to the console: the line says what, the console keeps the stack. */
function fail(text: string, err?: unknown) { setStatus(text); console.error(err ?? text); }
const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

let viewer: Viewer;
try {
  viewer = new Viewer($("viewer"));
} catch (err) {
  // Without WebGL nothing below can show a part; say so instead of a page that never
  // responds. The rethrow is the browser's own uncaught report, stack and all.
  setStatus(`The 3D view needs WebGL, which this browser does not offer: ${reason(err)}`);
  throw err;
}
// A throw inside a change handler (a bad preset, a broken index.json) otherwise dies unseen.
// Registered after the Viewer so its rethrow above keeps its own message.
window.addEventListener("error", (e) => fail(`Something went wrong: ${e.message}`, e.error));
window.addEventListener("unhandledrejection", (e) => fail(`Something went wrong: ${reason(e.reason)}`, e.reason));
$("showCans").querySelector("input")!.addEventListener("change", (e) => viewer.showCans((e.target as HTMLInputElement).checked));
$("showGrid").querySelector("input")!.addEventListener("change", (e) => viewer.showGrid((e.target as HTMLInputElement).checked));
$("showBed").querySelector("input")!.addEventListener("change", (e) => viewer.showBed((e.target as HTMLInputElement).checked));
$("explode").querySelector("input")!.addEventListener("input", (e) => viewer.explode(Number((e.target as HTMLInputElement).value)));

// File inspection has its own renderer/data and never participates in build/export ownership.
const fileInspection = $<HTMLDialogElement>("fileInspection");
$("viewer-inspect").querySelector(".inspection-body")!.prepend($("inspectFileOpen"));
$("viewer-inspect").querySelector(".can-envelope")!.append($("canAssignments"));
const canTarget = $<HTMLSelectElement>("canAssignmentTarget");
const canAssign = $<HTMLButtonElement>("canAssign");
const assignmentStatus = $("canAssignmentStatus");
let canTargets: AuditMeasuredCan["target"][] = [];
let assignedCans: AuditMeasuredCan[] = [];

function canTargetLabel(target: AuditMeasuredCan["target"]): string {
  if (target.mode === "uniform") return `Lane ${target.laneIndex + 1}`;
  if (target.mode === "mixed") return `Stack ${target.stackIndex + 1}`;
  return `Row level ${target.rowIndex + 1}, lane ${target.laneIndex + 1}`;
}

function renderAssignedCans() {
  const list = $("canAssignmentList");
  list.replaceChildren(...assignedCans.map(can => {
    const item = document.createElement("li"), remove = document.createElement("button");
    const label = `${canTargetLabel(can.target)} · ${can.label} (${can.overallLength} × ${can.maximumDiameter} mm)`;
    item.append(label + " ");
    remove.type = "button"; remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove ${label}`);
    remove.addEventListener("click", () => {
      assignedCans = assignedCans.filter(record => record !== can);
      retireExport("the measured can assignments changed", true);
      renderAssignedCans();
      assignmentStatus.textContent = `Removed ${label} from the 3MF assignments.`;
    });
    item.append(remove); return item;
  }));
  list.hidden = !assignedCans.length;
}

function resetCanTargets(layout?: BuildLayout) {
  if (assignedCans.length) {
    assignedCans = []; renderAssignedCans();
    assignmentStatus.textContent = "The design changed. Assign profiles again to the new physical targets.";
  }
  if (!layout) canTargets = [];
  else if (isMixedLayout(layout)) canTargets = layout.stacks.map((_, stackIndex) => ({ mode: "mixed", stackIndex }));
  else if (isIndependentRowsLayout(layout)) canTargets = layout.rows.flatMap((row, rowIndex) =>
    row.lanes.map((_, laneIndex) => ({ mode: "rows" as const, rowIndex, laneIndex })));
  else canTargets = Array.from({ length: layout.options.lanesWide }, (_, laneIndex) => ({ mode: "uniform", laneIndex }));
  canTarget.replaceChildren(new Option("Choose a target…", ""), ...canTargets.map((target, index) => new Option(canTargetLabel(target), String(index))));
  canAssign.disabled = canTarget.disabled = !canTargets.length;
}

canAssign.addEventListener("click", () => {
  const target = canTarget.value === "" ? undefined : canTargets[Number(canTarget.value)];
  if (!built || buildPending || !target) { assignmentStatus.textContent = "Choose a physical target in the current build."; return; }
  const profile = viewer.selectedCanMeasurements();
  if (!profile) { assignmentStatus.textContent = "Select a current measured can profile, or save these dimensions before assigning them."; return; }
  const record: AuditMeasuredCan = { ...profile, target };
  if (assignedCans.some(existing => existing.label === record.label && existing.target === target
    && existing.overallLength === record.overallLength && existing.maximumDiameter === record.maximumDiameter
    && existing.straightBodyLength === record.straightBodyLength && existing.bodyDiameter === record.bodyDiameter)) {
    assignmentStatus.textContent = "This measurement is already assigned to that target."; return;
  }
  assignedCans.push(record);
  retireExport("the measured can assignments changed", true);
  renderAssignedCans();
  assignmentStatus.textContent = `Assigned ${record.label} to ${canTargetLabel(target)} for the next 3MF download.`;
});
resetCanTargets();
const inspectionFile = $<HTMLInputElement>("inspectionFile");
const inspectionFileView = $<HTMLSelectElement>("inspectionFileView");
const inspectionFileStatus = $("inspectionFileStatus");
const inspectionFileFallback = $<HTMLButtonElement>("inspectionFileFallback");
const inspectionFileExplode = $("inspectionFileExplode").querySelector("input")!;
let importedViewer: Viewer | undefined;
let importedArchive: InspectionArchive | undefined;
let importedFileName = "";
let attemptedInspectionFile: File | undefined;
let importGeneration = 0;
let importAbort: AbortController | undefined;

let stopInspectionReport: (() => void) | undefined;

function inspectGeometry(archive: InspectionArchive, bed: number[]) {
  stopInspectionReport?.();
  const output = $("inspectionFindings");
  const views = archive.views.slice(1);
  const total = views.reduce((sum, view) => sum + view.occurrences.length, 0);
  const triangles = views.reduce((sum, view) => sum + view.occurrences.reduce((n, o) => n + archive.meshes[o.geometry].idx.length / 3, 0), 0);
  const paths = archive.audit?.measuredPaths?.reduce((sum, group) => sum + group.length, 0) ?? 0;
  if (total > 3000 || paths > 100 || triangles > 2_000_000 || archive.storedTriangles > 1_000_000) {
    output.textContent = "Detailed checks unavailable above 3,000 checked occurrences, 100 tier paths, one million stored or two million expanded triangles. Inspect a smaller job.";
    return;
  }
  output.replaceChildren();
  const progress = document.createElement("p");
  progress.textContent = "Checking print geometry…";
  output.append(progress);
  try {
    const worker = new Worker(new URL("inspection-worker.js", document.baseURI), { type: "module" });
    const timer = setTimeout(() => finish("Remaining checks timed out. Inspect a smaller job."), 60_000);
    const stop = () => { clearTimeout(timer); worker.terminate(); };
    stopInspectionReport = stop;
    function finish(message?: string) {
      if (stopInspectionReport !== stop) return;
      stop();
      stopInspectionReport = undefined;
      if (message) progress.textContent = message;
      else progress.remove();
    }
    worker.onmessage = ({ data }: MessageEvent<{ lines: string[]; done: boolean }>) => {
      if (stopInspectionReport !== stop) return;
      for (const line of data.lines) {
        const p = document.createElement("p");
        p.textContent = line;
        output.insertBefore(p, progress);
      }
      if (data.done) finish();
      else progress.textContent = "Checking assembled parts and can paths…";
    };
    worker.onerror = worker.onmessageerror = () => finish("Remaining checks unavailable. Reopen the file to retry.");
    worker.postMessage({ archive, bed, exclusions: keepOut } satisfies import("./inspection-report").ReportInput);
  } catch (error) {
    stopInspectionReport?.();
    stopInspectionReport = undefined;
    console.error("Unable to start file checks", error);
    output.textContent = "Detailed checks unavailable. Reopen the file to retry.";
  }
}

function reportFileDimensions(archive: InspectionArchive) {
  const dimensions = (names: string[]) => names.map(name => {
    const value = (form.elements.namedItem(name) as HTMLInputElement).valueAsNumber;
    const { min, max } = LIMITS[name];
    return value >= min && value <= max ? value : NaN;
  });
  const span = (view: InspectionArchive["views"][number]) =>
    view.bounds.slice(3).map((maximum, axis) => maximum - view.bounds[axis]);
  const assembly = archive.views.find(view => view.kind === "assembly");
  const [width, depth, height, front] = dimensions(["w", "d", "h", "front"]);
  const available = [width, depth - front, height];
  let shelf = "Shelf check unavailable without a recorded assembly.";
  if (assembly) {
    // Lane X runs front to back. Shelf inputs are ordered width, depth, height.
    const [x, y, z] = span(assembly);
    const actual = [y, x, z];
    const exceeds = ["width", "usable depth", "height"].flatMap((name, axis) => {
      const excess = actual[axis] - available[axis];
      return excess > 0 ? [name + (excess < 0.001 ? " by less than 0.001 mm" : "")] : [];
    });
    shelf = !available.every(Number.isFinite) || depth <= front
      ? "Shelf check unavailable. Check shelf dimensions and front gap."
      : `Assembly spans ${actual.map(value => value.toFixed(3)).join(" × ")} mm (W × D × H). Available after front gap is ${available.map(value => value.toFixed(3)).join(" × ")} mm. ${exceeds.length ? "Exceeds " + exceeds.join(", ") : "Within these dimensions"}.`;
  }
  $("inspectionShelfCheck").textContent = shelf;

  // The first print view combines the entire plate grid in file coordinates.
  const plates = archive.views.slice(1).filter(view => view.kind === "print");
  const bed = dimensions(["bedX", "bedY", "bedZ"]);
  const oversized = plates.filter(view => span(view).some((size, axis) => size > bed[axis]));
  $("inspectionBedCheck").textContent = !plates.length ? "Printer check unavailable without separate plate assignments."
    : !bed.every(Number.isFinite) ? "Printer check unavailable. Check printer dimensions."
    : `Checked ${plates.length} plate layouts against ${bed.join(" × ")} mm. ${oversized.length ? "Oversized layouts include " + oversized.slice(0, 5).map(view => view.label).join(", ") : "All spans within these dimensions"}.`;
  const build = (archive.audit?.declaredDocument as { build?: { mode?: string; options?: { base?: string; lanesWide?: number } } })?.build;
  let allowance = "Side clearance unavailable without a recorded shelf layout.";
  if (assembly && build && Number.isFinite(width)) {
    const lanes = build.mode === "uniform" ? build.options?.lanesWide : 1;
    if (build.mode === "uniform" && build.options?.base === "gridfinity") allowance = "Gridfinity cell alignment requires a separate check.";
    else if (typeof lanes === "number" && Number.isSafeInteger(lanes) && lanes > 0) {
      const gap = rowClearance(lanes);
      const required = span(assembly)[1] + gap;
      allowance = `With ${gap/2} mm per side, the assembly needs ${required.toFixed(3)} mm. ${required > width ? "Exceeds shelf width" : "Within shelf width"}.`;
    }
  }
  $("inspectionAllowance").textContent = allowance;
  $("inspectionCanCheck").textContent = `${archive.audit?.measuredCans.length ?? 0} measured can assignments available. ${archive.audit?.measuredPaths?.length ? "See the recorded paths below." : "Loading and rolling clearance remain unchecked."}`;
  inspectGeometry(archive, bed);
}

function updateImportedFileReadouts(archive: InspectionArchive, index: number, coverage: { shown: number; total: number; sampled: boolean }) {
  const view = archive.views[index];
  inspectionFileExplode.value = "0";
  $("inspectionFileExplode").hidden = view.kind !== "assembly";
  const size = view.bounds.slice(3).map((value, axis) => (value - view.bounds[axis]).toFixed(3));
  $("inspectionFileBounds").textContent = `Complete stored-vertex envelope: ${size.join(" × ")} mm. ${view.kind === "assembly" ? "Recorded assembly" : "File print coordinates"}.`;
  $("inspectionFileCoverage").textContent = `${coverage.shown.toLocaleString()} of ${coverage.total.toLocaleString()} mesh occurrences shown${coverage.sampled ? " (sampled preview; inventory and envelope remain complete)" : ""}. Measurements use rendered mesh precision.`;
}
function showImportedFileView() {
  if (!importedViewer || !importedArchive) return;
  const index = Number(inspectionFileView.value);
  if (!importedArchive.views[index]) throw new Error("No imported view selected");
  updateImportedFileReadouts(importedArchive, index, importedViewer.showImported(importedArchive, index));
}
async function loadInspectionFile(file: File, printLayoutOnly = false) {
  const generation = ++importGeneration;
  importAbort?.abort(); const cancellation = new AbortController(); importAbort = cancellation;
  attemptedInspectionFile = file; inspectionFileFallback.hidden = true;
  const recorded = $("inspectionMeasuredCans");
  recorded.hidden = true; recorded.querySelector("ul")!.replaceChildren();
  inspectionFileStatus.textContent = `Reading ${file.name}…`;
  try {
    if (!file.name.toLowerCase().endsWith(".3mf")) throw new Error("Choose a .3mf file");
    if (file.size > 64e6) throw new Error("3MF inspection supports files up to 64 MB");
    // Paint busy feedback before bounded XML parsing. Native DOMParser cannot be interrupted mid-parse.
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    cancellation.signal.throwIfAborted();
    const contents = new Uint8Array(await file.arrayBuffer()); cancellation.signal.throwIfAborted();
    const archive = await readInspectionArchive(contents, { printLayoutOnly, signal: cancellation.signal });
    if (generation !== importGeneration || !fileInspection.open) return;
    $("inspectionFileContent").hidden = false;
    importedViewer ??= new Viewer($("importViewer"));
    $("importViewer").querySelector("canvas")!.setAttribute("aria-label", "Imported 3MF preview");
    const previous = importedArchive, previousView = Number(inspectionFileView.value);
    const selectedView = Math.max(0, archive.views.findIndex(view => view.kind === "assembly"));
    let coverage: { shown: number; total: number; sampled: boolean };
    try { importedViewer.reset(); coverage = importedViewer.showImported(archive, selectedView); }
    catch (error) {
      try {
        importedViewer.reset();
        if (previous) importedViewer.showImported(previous, previousView);
      } catch (restoreError) {
        console.error("Could not restore the previous file inspection", restoreError); importedArchive = undefined;
        throw new AggregateError([error, restoreError], "The imported view failed and could not restore its previous renderer state");
      }
      throw error;
    }
    importedArchive = archive; importedFileName = file.name;
    reportFileDimensions(archive);
    inspectionFileView.replaceChildren(...archive.views.map((view, index) => new Option(view.label, String(index))));
    inspectionFileView.value = String(selectedView);
    $("inspectionFileName").textContent = file.name;
    $("inspectionFileScope").textContent = archive.audit ? "Assembly metadata and member hashes verified. No can models are included."
      : printLayoutOnly ? "Print-layout-only inspection explicitly requested. Recorded assembly data is unavailable."
      : "Print layout only. No verified assembly positions are available.";
    const cans = archive.audit?.measuredCans ?? [];
    recorded.hidden = !cans.length;
    recorded.querySelector("ul")!.replaceChildren(...cans.map(can => {
      const item = document.createElement("li");
      const dimensions = [`overall length ${can.overallLength} mm`, `maximum diameter ${can.maximumDiameter} mm`];
      for (const [label, value] of [["straight body length", can.straightBodyLength], ["body diameter", can.bodyDiameter],
        ["front shoulder", can.frontShoulderLength], ["rear shoulder", can.rearShoulderLength]] as const) {
        if (value !== null) dimensions.push(`${label} ${value} mm`);
      }
      item.textContent = `${canTargetLabel(can.target)} · ${can.label} · ${dimensions.join(", ")}`;
      return item;
    }));
    $("inspectionFileScopeDetails").textContent = archive.notice;
    $("inspectionFileDetailsSummary").textContent = `${archive.buildObjects.toLocaleString()} build objects · File details`;
    const marks = $("inspectionFileMarks"); marks.replaceChildren(); marks.hidden = !archive.audit?.deckMarks?.length;
    if (archive.audit?.deckMarks?.length) {
      const note = document.createElement("p"); note.textContent = "Recorded base marks apply only within this file. Read them with the dot at the bottom."; marks.append(note);
    }
    for (const mark of archive.audit?.deckMarks ?? []) {
      const item = document.createElement("p");
      item.textContent = `Recorded base mark ${mark.code}: ${mark.sourceId} · ${mark.uses.join("; ")}${mark.site ? "" : ` · Unmarked: ${mark.reason}`}`;
      marks.append(item);
    }
    $("inspectionFileInventory").textContent = `${archive.buildObjects.toLocaleString()} build objects · ${archive.storedVertices.toLocaleString()} stored vertices · ${archive.storedTriangles.toLocaleString()} triangles${archive.repeatedIndexTriangles ? ` · ${archive.repeatedIndexTriangles} repeated-index triangles retained` : ""}.`;
    updateImportedFileReadouts(archive, selectedView, coverage);
    $<HTMLDetailsElement>("importViewer-inspect").open = true;
    inspectionFileStatus.textContent = `Loaded ${file.name}. ${archive.audit ? "Recorded assembly available." : "Print-layout inspection only."}`;
  } catch (error) {
    if (cancellation.signal.aborted || generation !== importGeneration || !fileInspection.open) {
      console.info(`Cancelled inspection import: ${file.name}`, error); return;
    }
    console.error(`Could not inspect ${file.name}`, error);
    inspectionFileStatus.textContent = `Could not inspect ${file.name}: ${reason(error)}${importedArchive ? ` Previous file remains ${importedFileName}.` : ""}`;
    inspectionFileFallback.hidden = printLayoutOnly || !(error instanceof Error && error.name === INSPECTION_AUDIT_ERROR);
    if (!importedArchive) $("inspectionFileContent").hidden = true;
  } finally { if (generation === importGeneration) inspectionFile.value = ""; }
}
$("inspectFileOpen").addEventListener("click", () => { fileInspection.showModal(); inspectionFile.focus(); });
$("fileInspectionClose").addEventListener("click", () => fileInspection.close());
fileInspection.addEventListener("close", () => {
  stopInspectionReport?.(); stopInspectionReport = undefined;
  importGeneration++; importAbort?.abort(); importAbort = undefined;
  importedViewer?.reset(); importedArchive = undefined; attemptedInspectionFile = undefined; importedFileName = "";
  inspectionFile.value = ""; inspectionFileView.replaceChildren();
  $("inspectionFileContent").hidden = true; inspectionFileFallback.hidden = true;
  inspectionFileStatus.textContent = "Choose a file to inspect its geometry.";
  $("inspectFileOpen").focus();
});
inspectionFile.addEventListener("change", () => { const file = inspectionFile.files?.[0]; if (file) void loadInspectionFile(file); });
inspectionFileFallback.addEventListener("click", () => { if (attemptedInspectionFile) void loadInspectionFile(attemptedInspectionFile, true); });
inspectionFileView.addEventListener("change", showImportedFileView);
inspectionFileExplode.addEventListener("input", () => importedViewer?.explode(Number(inspectionFileExplode.value)));

let worker = startWorker();

let layouts: BuildLayout[] = [];
let chosen: BuildLayout | null = null;
let chosenShelf: Space | null = null;
let standardArrangement: UniformArrangement | undefined; // requested intent survives failed builds and ranking changes
let automaticArrangement: UniformArrangement | undefined; // a valid selection can outlive a failed geometry build
let chosenIndex = 0; // display position only; never serialized
let recoveryEpoch = 0;
let recoveryTimer = 0;
let legacyRecovery: { epoch: number; originalHash: string; fields: Record<string, string | null>; values: Record<string, string>;
  phase: "waiting" | "recovering" | "review" | "paused" | "unrecoverable" | "invalid" | "failed";
  arrangement?: UniformArrangement; message?: string; edited: boolean;
  context?: { bed: Options["bed"]; exclusions: typeof keepOut }; targetBed?: Options["bed"];
  usedBaselineFallback?: boolean; effectiveIndex?: number } | undefined;
let uniformConflict: string | null = null;

function arrangementOf(layout: Layout): UniformArrangement {
  return { style: layout.style, tiers: layout.options.tiers, lanesWide: layout.options.lanesWide, length: layout.derived.L };
}

function clearUniformIntent() {
  clearTimeout(recoveryTimer);
  recoveryEpoch++;
  legacyRecovery = undefined; standardArrangement = undefined; automaticArrangement = undefined; uniformConflict = null;
}

function renderUniformRequest() {
  const visible = buildMode.value === "uniform" && (!!legacyRecovery || !!standardArrangement || !!incomingDesignError || !automaticArrangement);
  $("uniformRequest").hidden = !visible;
  $<HTMLButtonElement>("share").textContent = legacyRecovery ? "Copy original link" : "Share";
  $<HTMLButtonElement>("share").disabled = !legacyRecovery && buildMode.value === "uniform" && !standardArrangement && !automaticArrangement;
  if (!visible) return;
  const recovery = legacyRecovery;
  const arrangement = standardArrangement ?? recovery?.arrangement;
  const description = arrangement ? `${arrangement.style === "cascade" ? "Auto-feed" : "Separate tiers"} · ${arrangement.tiers} tier${arrangement.tiers === 1 ? "" : "s"} · ${arrangement.lanesWide} lane${arrangement.lanesWide === 1 ? "" : "s"} wide · ${arrangement.length} mm lane length.` : "";
  $("uniformRequestHeading").textContent = recovery ? "Review this older link" : "Your requested arrangement";
  $("uniformRequestDetails").textContent = recovery
    ? recovery.phase === "waiting" ? "Waiting for this link's printer settings before recovering its arrangement."
    : recovery.phase === "recovering" ? "Recovering the arrangement using the published app's ranking…"
    : recovery.phase === "paused" ? "Recovery paused because you edited the design. Restore the original design to retry, or choose a current alternative."
    : recovery.phase === "review" ? `${description} Review it before using or sharing an upgraded link.${recovery.usedBaselineFallback ? ` The old index ${recovery.fields.layout ?? "0"} was unavailable; baseline index ${recovery.effectiveIndex} was used.` : ""}${uniformConflict ? ` Current conflict: ${uniformConflict}` : ""}`
    : recovery.message ?? "This link could not be recovered. Retry or choose a current alternative."
    : !standardArrangement && !incomingDesignError ? "No fitting arrangement is available. This address does not capture the current edits; fix the inputs before sharing."
    : `${description}${uniformConflict ? ` Current conflict: ${uniformConflict}` : incomingDesignError ?? " This request stays selected when you edit its settings."}`;
  $("uniformRequestContext").hidden = !recovery;
  const liveBed = ["bedX", "bedY", "bedZ"].map(name => (form.elements.namedItem(name) as HTMLInputElement).value);
  const context = recovery?.context;
  $("uniformRequestContext").textContent = `Older links omit custom printer settings and do not identify their creator's app version; the original arrangement may differ. ${context
    ? `Recovery request used bed ${context.bed.join(" × ")} mm; exclusions: ${context.exclusions.length}.`
    : "Recovery has not run; it will use the settled printer context."}`;
  const contextChanged = !context || context.bed.some((dimension, axis) => dimension !== Number(liveBed[axis]))
    || JSON.stringify(context.exclusions) !== JSON.stringify(keepOut);
  $("uniformCurrentContext").hidden = !recovery || !contextChanged;
  $("uniformCurrentContext").textContent = `Current configured bed: ${liveBed.join(" × ")} mm; exclusions: ${keepOut.length}.${context ? " Changes revalidate the captured arrangement; they do not re-run the old ranking." : " Printer settings may still be pending."}`;
  $("uniformRequestEdits").hidden = !recovery?.edited;
  $("confirmUniform").hidden = recovery?.phase !== "review";
  $("retryUniform").hidden = !recovery || !["paused", "failed", "unrecoverable"].includes(recovery.phase);
}

function maybeRecoverUniform() {
  if (!legacyRecovery || legacyRecovery.phase !== "waiting" || hashPicks || pendingProfileImportIntent === profileIntent) return;
  const recovery = legacyRecovery;
  recovery.phase = "recovering";
  if (workerDead) { failUniformRecovery(workerDead); return; }
  const bed = ["bedX", "bedY", "bedZ"].map(name => Number((form.elements.namedItem(name) as HTMLInputElement).value)) as [number, number, number];
  recovery.context = { bed: [...bed], exclusions: structuredClone(keepOut) };
  renderUniformRequest();
  recoveryTimer = window.setTimeout(() => {
    if (legacyRecovery?.epoch === recovery.epoch && legacyRecovery.phase === "recovering")
      failUniformRecovery("Link recovery did not reply within 45 seconds. The app may be cached or the engine busy; retry with a fresh worker.");
  }, 45_000);
  try { worker.postMessage({ type: "recover-uniform", id: recovery.epoch, input: { fields: structuredClone(recovery.fields), bed, bedKeepOut: structuredClone(keepOut) } } satisfies Req); }
  catch (error) { failUniformRecovery(`Couldn't send link recovery to the worker: ${reason(error)}`); }
}

function failUniformRecovery(message: string) {
  if (!legacyRecovery || legacyRecovery.phase !== "recovering") return;
  clearTimeout(recoveryTimer);
  legacyRecovery.phase = "failed"; legacyRecovery.message = `${message} Restore the original design and retry.`;
  console.error("Uniform link recovery failed", message);
  renderUniformRequest();
  $("uniformRequestHeading").focus();
}

$("confirmUniform").addEventListener("click", () => {
  if (legacyRecovery?.phase !== "review" || !legacyRecovery.arrangement) return;
  standardArrangement = { ...legacyRecovery.arrangement };
  clearTimeout(recoveryTimer);
  legacyRecovery = undefined; recoveryEpoch++;
  refit(); syncHash();
  $("uniformRequestHeading").focus();
});
$("automaticUniform").addEventListener("click", () => {
  clearUniformIntent(); incomingDesignError = null;
  refit(); syncHash();
  ($("layouts").querySelector<HTMLButtonElement>("button") ?? form.querySelector<HTMLInputElement>('[name="w"]'))?.focus();
});
$("retryUniform").addEventListener("click", () => {
  if (!legacyRecovery) return;
  const replaceWorker = !!workerDead || legacyRecovery.phase === "failed";
  for (const key of UNIFORM_KEYS) {
    const control = form.elements.namedItem(key) as HTMLInputElement;
    const value = legacyRecovery.values[key];
    if (control.type === "checkbox") control.checked = value === "on";
    else control.value = value ?? "none";
  }
  legacyRecovery.epoch = ++recoveryEpoch; legacyRecovery.phase = "waiting";
  legacyRecovery.edited = false; legacyRecovery.arrangement = undefined; legacyRecovery.message = undefined;
  legacyRecovery.context = undefined; legacyRecovery.usedBaselineFallback = undefined; legacyRecovery.effectiveIndex = undefined;
  if (replaceWorker) {
    worker.terminate(); workerDead = null;
    inFlightBuildIdentifier = null; pendingBuild = null;
    inFlightEstimate = null; pendingEstimate = null;
    worker = startWorker(true);
  }
  restoreProfileBed();
  if (legacyRecovery.targetBed) followBed(legacyRecovery.targetBed);
  (form.elements.namedItem("preset") as HTMLSelectElement).value = "custom";
  (form.elements.namedItem("fitOut") as HTMLOutputElement).value = Number((form.elements.namedItem("fit") as HTMLInputElement).value).toFixed(2);
  (form.elements.namedItem("lipGapOut") as HTMLOutputElement).value = (form.elements.namedItem("lipGap") as HTMLInputElement).value;
  syncJoins(); updateControlSummaries(); refit(); maybeRecoverUniform();
});
let built: { parts: PartOut[]; plan: PackedPlan; nplates: number; layout: BuildLayout } | null = null;
let buildId = 0, exportId = 0, buildTimer = 0;
let buildStatusRevision = 0;
let activeExport: { id: number; buildId: number; format: "3mf" | "stl"; statusRevision: number } | null = null;
let buildPending = false; // a build is queued or in flight; exporting now would save stale geometry
let inFlightBuildIdentifier: number | null = null;
let pendingBuild: Extract<Req, { type: "build" | "build-mixed" | "build-rows" }> | null = null;
let workerDead: string | null = null; // terminal transport failure: every build() requests reload
let restartedFor = -1; // the build a kernel abort last restarted the worker on

// ------------------------------------------------------------- inputs
const buildMode = $<HTMLSelectElement>("buildMode");
const shareWalls = form.elements.namedItem("shareWalls") as HTMLInputElement;
const stackEditor = $("mixedStacks");
const canPresets = form.elements.namedItem("preset") as HTMLSelectElement;
let incomingDesignError: string | null = null;
// A malformed link flag needs an explicit choice on its own checkbox; unrelated
// edits must not replace its otherwise valid request with a fallback design.
const incomingFlagErrors = new Map<string, string>();
function incomingLinkError(): string | null {
  const flagNames = buildMode.value === "rows" ? ["rowsShareWalls", "rowsTopCover"]
    : buildMode.value === "mixed" ? ["shareWalls"] : [];
  const flagErrors = flagNames.map(name => incomingFlagErrors.get(name)).filter(error => error !== undefined);
  return incomingDesignError ?? (flagErrors.join("; ") || null);
}
let stacksInitialized = false;
const isMixedLayout = (layout: BuildLayout): layout is MixedLayout => "mode" in layout && layout.mode === "mixed";
const isIndependentRowsLayout = (layout: BuildLayout): layout is IndependentRowsLayout => "mode" in layout && layout.mode === "rows";
// Independent row cards display top-down and left-to-right; requests use the opposite order.
const customRows = $("customRows");
const rowsShareWalls = form.elements.namedItem("rowsShareWalls") as HTMLInputElement;
const rowsTopCover = form.elements.namedItem("rowsTopCover") as HTMLInputElement;
let independentRowsInitialized = false;
function customRowCards() { return [...customRows.querySelectorAll<HTMLElement>(":scope > .custom-row-card")].reverse(); }
function customLaneCards(row: HTMLElement) { return [...row.querySelector<HTMLElement>("[data-row-lanes]")!.children] as HTMLElement[]; }
function defaultIndependentLane(): IndependentLaneRequest {
  const usableDepth = Number((form.elements.namedItem("d") as HTMLInputElement).value) - Number((form.elements.namedItem("front") as HTMLInputElement).value);
  return { canDiameter: DEFAULTS.canD, canHeight: DEFAULTS.canL, depth: Math.min(480, usableDepth), slope: DEFAULTS.slope, lipGap: DEFAULTS.lipGap };
}
function defaultIndependentRow(): IndependentRowRequest {
  return { lanes: [defaultIndependentLane(), defaultIndependentLane()], repeat: 1, rowHeight: "auto", rowSpan: "auto", alignment: "centre", rearLoad: false };
}
function independentRowValues() {
  return customRowCards().map((row, rowIndex) => {
    const field = (name: string) => row.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-row-field="${name}"]`)!;
    const lanes = customLaneCards(row).reverse();
    const requestedCount = Number(field("laneCount").value || NaN);
    if (!Number.isSafeInteger(requestedCount) || requestedCount < 1 || requestedCount > INDEPENDENT_ROWS_LIMITS.lanesPerRow)
      throw new Error(`Row ${rowIndex + 1}: lane count must be a whole number from 1 to ${INDEPENDENT_ROWS_LIMITS.lanesPerRow}`);
    if (requestedCount !== lanes.length) throw new Error(`Row ${rowIndex + 1}: lane count does not match its editable lanes`);
    const dimension = (name: string) => field(`${name}Mode`).value === "auto" ? "auto" : Number(field(name).value || NaN);
    return { lanes: lanes.map(lane => {
      const number = (name: string) => Number(lane.querySelector<HTMLInputElement>(`[data-lane-field="${name}"]`)!.value || NaN);
      return { canDiameter: number("canDiameter"), canHeight: number("canHeight"), depth: number("depth"), slope: number("slope"), lipGap: number("lipGap") };
    }), repeat: Number(field("repeat").value || NaN), rowHeight: dimension("rowHeight"), rowSpan: dimension("rowSpan"),
      alignment: field("alignment").value, rearLoad: (field("rearLoad") as HTMLInputElement).checked };
  });
}
function addIndependentLane(row: HTMLElement, request?: IndependentLaneRequest) {
  if (!request) {
    const existingDepth = row.querySelector<HTMLInputElement>('[data-lane-field="depth"]');
    request = { ...defaultIndependentLane(), ...(existingDepth ? { depth: existingDepth.valueAsNumber } : {}) };
  }
  const lane = document.createElement("section"); lane.className = "custom-lane-card";
  lane.innerHTML = `<h4></h4><label>Can preset<select data-lane-field="preset"></select></label><div class="dims">
    <label>Can diameter<input data-lane-field="canDiameter" type="number" min="20" max="200" step="0.1"><span>mm</span></label>
    <label>Can height<input data-lane-field="canHeight" type="number" min="40" max="400" step="0.1"><span>mm</span></label>
    <label>Exact depth<input data-lane-field="depth" type="number" min="50" max="2000" step="0.1"><span>mm</span></label>
    <label>Deck slope<input data-lane-field="slope" type="number" min="0" max="10" step="0.5"><span>°</span></label>
    <label>Lip headroom<input data-lane-field="lipGap" type="number" min="0" max="20" step="0.1"><span>mm</span></label></div>
    <p class="hint" data-lane-resolution></p><div class="custom-lane-actions">
    <button type="button" class="stack-action" data-lane-action="left">← Left</button><button type="button" class="stack-action" data-lane-action="right">Right →</button>
    <button type="button" class="stack-action" data-lane-action="duplicate">Duplicate</button><button type="button" class="stack-action" data-lane-action="remove">Remove</button></div>`;
  const preset = lane.querySelector<HTMLSelectElement>('[data-lane-field="preset"]')!;
  preset.replaceChildren(...[...canPresets.options].map(option => option.cloneNode(true)));
  preset.value = [...canPresets.options].find(option => option.value === `${request.canDiameter},${request.canHeight}`)?.value ?? "custom";
  for (const field of ["canDiameter", "canHeight", "depth", "slope", "lipGap"] as const)
    lane.querySelector<HTMLInputElement>(`[data-lane-field="${field}"]`)!.value = String(request[field]);
  row.querySelector("[data-row-lanes]")!.prepend(lane);
  row.querySelector<HTMLInputElement>('[data-row-field="laneCount"]')!.value = String(customLaneCards(row).length);
  return lane;
}
function addIndependentRow(request?: IndependentRowRequest) {
  if (!request) {
    request = defaultIndependentRow();
    const adjacentDepth = customRows.firstElementChild?.querySelector<HTMLInputElement>('[data-lane-field="depth"]');
    if (adjacentDepth) for (const lane of request.lanes) lane.depth = adjacentDepth.valueAsNumber;
  }
  const row = document.createElement("section"); row.className = "custom-row-card";
  row.innerHTML = `<h3 tabindex="-1"></h3><div class="custom-row-actions">
    <button type="button" class="stack-action" data-row-action="higher">↑ Higher</button><button type="button" class="stack-action" data-row-action="lower">↓ Lower</button>
    <button type="button" class="stack-action" data-row-action="duplicate">Duplicate row</button><button type="button" class="stack-action" data-row-action="remove">Remove row</button></div>
    <div class="dims">
    <label>Lane count<input data-row-field="laneCount" type="number" min="1" max="${INDEPENDENT_ROWS_LIMITS.lanesPerRow}" step="1"></label>
    <label>Repeat this row<input data-row-field="repeat" type="number" min="1" max="${INDEPENDENT_ROWS_LIMITS.repetitions}" step="1"></label>
    <label>Row height<select data-row-field="rowHeightMode"><option value="auto">Automatic</option><option value="fixed">Exact</option></select></label>
    <label data-row-height-fixed>Exact row height<input data-row-field="rowHeight" type="number" min="0.1" max="2000" step="0.1"><span>mm</span></label>
    <label>Row span<select data-row-field="rowSpanMode"><option value="auto">Compact</option><option value="fixed">Exact</option></select></label>
    <label data-row-span-fixed>Exact row span<input data-row-field="rowSpan" type="number" min="0.1" max="2000" step="0.1"><span>mm</span></label>
    <label>Alignment<select data-row-field="alignment"><option value="left">Left</option><option value="centre">Centred</option><option value="right">Right</option></select></label></div>
    <label class="check"><input data-row-field="rearLoad" type="checkbox"> Load this row from the back</label>
    <p class="hint">Automatic height uses this row’s tallest lane. A larger span creates empty gaps between complete lanes.</p>
    <p class="hint" data-row-resolution></p><div class="custom-row-lanes" data-row-lanes></div>
    <button type="button" class="stack-action" data-row-action="add-lane">Add a lane on the left</button>`;
  for (const [name, value] of [["repeat", request.repeat], ["alignment", request.alignment]] as const)
    row.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-row-field="${name}"]`)!.value = String(value);
  for (const name of ["rowHeight", "rowSpan"] as const) {
    row.querySelector<HTMLSelectElement>(`[data-row-field="${name}Mode"]`)!.value = request[name] === "auto" ? "auto" : "fixed";
    row.querySelector<HTMLInputElement>(`[data-row-field="${name}"]`)!.value = request[name] === "auto" ? (name === "rowHeight" ? "100" : "420") : String(request[name]);
  }
  row.querySelector<HTMLInputElement>('[data-row-field="rearLoad"]')!.checked = request.rearLoad;
  for (const lane of request.lanes) addIndependentLane(row, lane);
  customRows.prepend(row); updateIndependentRowActions();
  return row;
}
function resetIndependentRows(requests = [defaultIndependentRow()]) {
  customRows.replaceChildren();
  for (const request of requests) addIndependentRow(request);
}
function updateIndependentRowActions() {
  const rows = customRowCards();
  for (const [rowIndex, row] of rows.entries()) {
    row.querySelector("h3")!.textContent = `Row ${rowIndex + 1}${rowIndex === 0 ? " · bottom" : rowIndex === rows.length - 1 ? " · top" : ""}`;
    for (const action of ["higher", "lower", "duplicate", "remove", "add-lane"]) {
      const button = row.querySelector<HTMLButtonElement>(`[data-row-action="${action}"]`)!;
      button.disabled = action === "higher" ? rowIndex === rows.length - 1 : action === "lower" ? rowIndex === 0
        : action === "remove" ? rows.length <= 1 : action === "duplicate" ? rows.length >= INDEPENDENT_ROWS_LIMITS.requestedRows
        : customLaneCards(row).length >= INDEPENDENT_ROWS_LIMITS.lanesPerRow;
      button.setAttribute("aria-label", `${action === "higher" ? "Move higher" : action === "lower" ? "Move lower" : action === "duplicate" ? "Duplicate" : action === "remove" ? "Remove" : "Add a lane to"} row ${rowIndex + 1}`);
    }
    const lanes = customLaneCards(row).reverse();
    for (const [laneIndex, lane] of lanes.entries()) {
      lane.querySelector("h4")!.textContent = `Lane ${laneIndex + 1}${laneIndex === 0 ? " · right" : laneIndex === lanes.length - 1 ? " · left" : ""}`;
      for (const action of ["left", "right", "duplicate", "remove"]) {
        const button = lane.querySelector<HTMLButtonElement>(`[data-lane-action="${action}"]`)!;
        button.disabled = action === "left" ? laneIndex === lanes.length - 1 : action === "right" ? laneIndex === 0
          : action === "duplicate" ? lanes.length >= INDEPENDENT_ROWS_LIMITS.lanesPerRow : lanes.length <= 1;
        button.setAttribute("aria-label", `${action === "left" || action === "right" ? `Move ${action}` : action === "duplicate" ? "Duplicate" : "Remove"} lane ${laneIndex + 1} in row ${rowIndex + 1}`);
      }
    }
  }
  $<HTMLButtonElement>("addIndependentRow").disabled = rows.length >= INDEPENDENT_ROWS_LIMITS.requestedRows;
  updateIndependentRowSummaries();
}
function updateIndependentRowSummaries() {
  const rows = customRowCards(), map = $("independentRowOrder");
  map.replaceChildren();
  for (const row of rows.slice().reverse()) {
    const rowIndex = rows.indexOf(row), band = document.createElement("div"); band.className = "custom-row-band";
    const title = document.createElement("strong"); title.textContent = `Row ${rowIndex + 1}`; band.append(title);
    for (const lane of customLaneCards(row)) {
      const label = document.createElement("span");
      label.textContent = `${lane.querySelector<HTMLInputElement>('[data-lane-field="canHeight"]')!.value} mm`;
      band.append(label);
    }
    map.append(band);
    row.querySelector<HTMLElement>("[data-row-height-fixed]")!.hidden = row.querySelector<HTMLSelectElement>('[data-row-field="rowHeightMode"]')!.value === "auto";
    row.querySelector<HTMLElement>("[data-row-span-fixed]")!.hidden = row.querySelector<HTMLSelectElement>('[data-row-field="rowSpanMode"]')!.value === "auto";
  }
}
function cloneIndependentCard(source: HTMLElement): HTMLElement {
  const copy = source.cloneNode(true) as HTMLElement;
  const sourceFields = source.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input,select");
  copy.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input,select").forEach((field, index) => {
    field.value = sourceFields[index].value;
    if (field instanceof HTMLInputElement && field.type === "checkbox") field.checked = (sourceFields[index] as HTMLInputElement).checked;
  });
  return copy;
}
function moveIndependentCard(card: HTMLElement, earlier: boolean) {
  const neighbor = earlier ? card.previousElementSibling : card.nextElementSibling;
  if (!neighbor) return;
  const focused = card.contains(document.activeElement) ? document.activeElement as HTMLButtonElement : null;
  card.parentElement!.insertBefore(card, earlier ? neighbor : neighbor.nextElementSibling);
  updateIndependentRowActions();
  const focus = focused?.disabled ? card.querySelector<HTMLButtonElement>("button:not([disabled])") : focused;
  focus?.focus({ preventScroll: true }); card.scrollIntoView({ block: "nearest" });
  $("independentRowOrderStatus").textContent = "Row and lane order updated. Row 1 is at the bottom; Lane 1 is on the right.";
  editDesign();
}
$("addIndependentRow").addEventListener("click", () => {
  if (customRowCards().length >= INDEPENDENT_ROWS_LIMITS.requestedRows) return;
  addIndependentRow(); editDesign();
});
customRows.addEventListener("click", event => {
  const button = (event.target as Element).closest<HTMLButtonElement>("[data-row-action],[data-lane-action]");
  if (!button || button.disabled) return;
  const row = button.closest<HTMLElement>(".custom-row-card")!, lane = button.closest<HTMLElement>(".custom-lane-card");
  const action = button.dataset.laneAction ?? button.dataset.rowAction;
  if (action === "higher" || action === "left") { moveIndependentCard(lane ?? row, true); return; }
  if (action === "lower" || action === "right") { moveIndependentCard(lane ?? row, false); return; }
  if (action === "duplicate") (lane ?? row).after(cloneIndependentCard(lane ?? row));
  else if (action === "remove") (lane ?? row).remove();
  else if (action === "add-lane") addIndependentLane(row);
  if (lane) row.querySelector<HTMLInputElement>('[data-row-field="laneCount"]')!.value = String(customLaneCards(row).length);
  updateIndependentRowActions(); editDesign();
});
customRows.addEventListener("keydown", event => {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const button = (event.target as Element).closest<HTMLButtonElement>("[data-row-action],[data-lane-action]");
  if (!button) return;
  const lane = button.closest<HTMLElement>(".custom-lane-card"), row = button.closest<HTMLElement>(".custom-row-card")!;
  const earlier = lane ? event.key === "ArrowLeft" : event.key === "ArrowUp";
  const later = lane ? event.key === "ArrowRight" : event.key === "ArrowDown";
  if (!earlier && !later) return;
  event.preventDefault(); moveIndependentCard(lane ?? row, earlier);
});
function editIndependentRowInput(input: HTMLInputElement | HTMLSelectElement) {
  const lane = input.closest<HTMLElement>(".custom-lane-card");
  if (lane) {
    if (input.dataset.laneField === "preset" && input.value !== "custom") {
      const [diameter, height] = input.value.split(",");
      lane.querySelector<HTMLInputElement>('[data-lane-field="canDiameter"]')!.value = diameter;
      lane.querySelector<HTMLInputElement>('[data-lane-field="canHeight"]')!.value = height;
    } else if (input.dataset.laneField === "canDiameter" || input.dataset.laneField === "canHeight")
      lane.querySelector<HTMLSelectElement>('[data-lane-field="preset"]')!.value = "custom";
  }
  if (input.dataset.rowField === "laneCount") {
    const row = input.closest<HTMLElement>(".custom-row-card")!, count = Number(input.value || NaN);
    if (Number.isSafeInteger(count) && count >= 1 && count <= INDEPENDENT_ROWS_LIMITS.lanesPerRow) {
      while (customLaneCards(row).length < count) addIndependentLane(row);
      while (customLaneCards(row).length > count) customLaneCards(row)[0].remove();
      updateIndependentRowActions();
    }
  }
  updateIndependentRowSummaries(); editDesign();
}

function sharedStackOptions() {
  const checkbox = (name: string) => (form.elements.namedItem(name) as HTMLInputElement).checked;
  const number = (name: string) => Number((form.elements.namedItem(name) as HTMLInputElement).value || NaN);
  return { cascade: checkbox("cascade"), slope: number("slope"), lipGap: number("lipGap"),
    cover: checkbox("cover"), rearLoad: checkbox("rearLoad"), stackable: (form.elements.namedItem("stackable") as HTMLSelectElement).value === "on" };
}
function defaultStacks(): MixedStackRequest[] {
  const shelfDepth = (form.elements.namedItem("d") as HTMLInputElement).valueAsNumber;
  const frontGap = (form.elements.namedItem("front") as HTMLInputElement).valueAsNumber;
  const usableDepth = shelfDepth - frontGap;
  const depth = Number.isFinite(usableDepth) && usableDepth >= LIMITS.d.min ? Math.min(480, usableDepth) : 480;
  return Array.from({ length: 2 }, () => ({ canDiameter: 66, canHeight: 122.5, depth, tiers: "auto", ...sharedStackOptions() }));
}

function stackRows() { return [...stackEditor.querySelectorAll<HTMLElement>(".stack-card")]; }

function stackValues() {
  return stackRows().map((row) => {
    const value = (field: string) => row.querySelector<HTMLInputElement | HTMLSelectElement>(`[data-stack-field="${field}"]`)!.value;
    const checked = (field: string) => row.querySelector<HTMLInputElement>(`[data-stack-field="${field}"]`)!.checked;
    return { canDiameter: Number(value("canDiameter") || NaN), canHeight: Number(value("canHeight") || NaN),
      depth: Number(value("requestedDepth") || NaN), tiers: value("tierMode") === "auto" ? "auto" : Number(value("tiers") || NaN),
      cascade: checked("cascade"), slope: Number(value("slope") || NaN), lipGap: Number(value("lipGap") || NaN),
      cover: checked("cover"), rearLoad: checked("rearLoad"), stackable: checked("stackable") };
  });
}

function updateStackActions() {
  const rows = stackRows();
  rows.forEach((row, index) => {
    row.querySelector("h3")!.textContent = `Stack ${index + 1}`;
    row.querySelector("[data-stack-handle]")!.setAttribute("aria-label", `Reorder stack ${index + 1}`);
    for (const action of ["earlier", "later", "duplicate", "remove"]) {
      const button = row.querySelector<HTMLButtonElement>(`[data-stack-action="${action}"]`)!;
      button.disabled = action === "earlier" ? index === 0 : action === "later" ? index === rows.length - 1 : action === "duplicate" ? rows.length >= 8 : rows.length <= 2;
      button.setAttribute("aria-label", action === "earlier" ? `Move stack ${index + 1} up` : action === "later" ? `Move stack ${index + 1} down` : `${button.textContent} stack ${index + 1}`);
    }
    const automatic = row.querySelector<HTMLSelectElement>('[data-stack-field="tierMode"]')!.value === "auto";
    row.querySelector<HTMLElement>(".fixed-tiers")!.hidden = automatic;
    const singleTier = !automatic && row.querySelector<HTMLInputElement>('[data-stack-field="tiers"]')!.valueAsNumber === 1;
    const feeding = row.querySelector<HTMLInputElement>('[data-stack-field="cascade"]')!;
    if (singleTier && !feeding.disabled) {
      feeding.dataset.multipleTierChoice = String(feeding.checked);
      feeding.checked = false;
    } else if (!singleTier && feeding.disabled) {
      feeding.checked = feeding.dataset.multipleTierChoice === "true";
      delete feeding.dataset.multipleTierChoice;
    }
    feeding.disabled = singleTier;
    row.querySelector<HTMLElement>("[data-stack-feeding-note]")!.hidden = !singleTier;
  });
  $<HTMLButtonElement>("addStack").disabled = rows.length >= 8;
  updateStackSummaries();
}

function addStack(request: MixedStackRequest, after?: HTMLElement) {
  const row = document.createElement("section"); row.className = "stack-card";
  row.innerHTML = `<div class="stack-heading"><h3></h3><button type="button" class="stack-action stack-handle" data-stack-handle aria-describedby="stackReorderHint">⠿ Reorder</button></div><div class="row"><label class="grow">Can preset<select data-stack-field="preset"></select></label></div><div class="dims">
    <label>Can diameter<input data-stack-field="canDiameter" type="number" min="20" max="200" step="0.1"><span>mm</span></label>
    <label>Can height<input data-stack-field="canHeight" type="number" min="40" max="400" step="0.1"><span>mm</span></label>
    <label class="stack-depth-entry">Exact container depth<input data-stack-field="requestedDepth" type="number" min="50" max="2000" step="0.1"><span>mm</span></label>
    <label class="stack-depth">Container depth<input data-stack-field="depth" aria-label="Container depth" type="range" min="50" max="2000" step="0.1"><output data-stack-depth-value></output><small class="hint" data-stack-depth-bounds></small></label>
    <div class="stack-depth-recovery" hidden><p class="hint" data-stack-depth-conflict></p><button type="button" class="stack-action" data-stack-action="adjustDepth">Adjust to fit</button></div>
    <label>Tiers<select data-stack-field="tierMode"><option value="auto">Automatic</option><option value="fixed">Fixed</option></select></label>
    <label class="fixed-tiers">Tier count<input data-stack-field="tiers" type="number" min="1" step="1"></label>
    </div><p class="stack-position hint"></p><details class="stack-options"><summary>Stack options<span class="option-state"></span></summary>
    <div class="dims">
    <label>Deck slope<input data-stack-field="slope" type="number" min="0" max="10" step="0.5"><span>°</span></label>
    <label>Lip headroom<input data-stack-field="lipGap" type="number" min="0" max="20" step="1"><span>mm</span></label>
    </div>
    <label class="check"><input data-stack-field="cascade" type="checkbox"> Auto-feed between tiers</label>
    <small class="hint" data-stack-feeding-note hidden>A single tier loads from the front. Auto-feed between tiers requires at least two tiers.</small>
    <label class="check"><input data-stack-field="cover" type="checkbox"> Cover on the top tier</label>
    <label class="check"><input data-stack-field="rearLoad" type="checkbox"> Load from the back</label>
    <label class="check"><input data-stack-field="stackable" type="checkbox"> Join another tier on top</label>
    </details><div class="stack-actions">
    <button type="button" class="stack-action" data-stack-action="duplicate">Duplicate</button>
    <button type="button" class="stack-action" data-stack-action="earlier">↑ Move up</button>
    <button type="button" class="stack-action" data-stack-action="later">↓ Move down</button>
    <button type="button" class="stack-action" data-stack-action="remove">Remove</button></div>`;
  for (const field of ["canDiameter", "canHeight"] as const) row.querySelector<HTMLInputElement>(`[data-stack-field="${field}"]`)!.value = String(request[field]);
  row.querySelector<HTMLInputElement>('[data-stack-field="requestedDepth"]')!.value = String(request.depth);
  const preset = row.querySelector<HTMLSelectElement>('[data-stack-field="preset"]')!;
  preset.replaceChildren(...[...canPresets.options].map((option) => option.cloneNode(true)));
  preset.value = [...canPresets.options].find((option) => {
    const [diameter, height] = option.value.split(",").map(Number);
    return diameter === request.canDiameter && height === request.canHeight;
  })?.value ?? "custom";
  row.querySelector<HTMLSelectElement>('[data-stack-field="tierMode"]')!.value = request.tiers === "auto" ? "auto" : "fixed";
  row.querySelector<HTMLInputElement>('[data-stack-field="tiers"]')!.value = request.tiers === "auto" ? "2" : String(request.tiers);
  const shared = sharedStackOptions();
  for (const field of ["slope", "lipGap"] as const) row.querySelector<HTMLInputElement>(`[data-stack-field="${field}"]`)!.value = String(request[field] ?? shared[field]);
  for (const field of ["cascade", "cover", "rearLoad", "stackable"] as const) row.querySelector<HTMLInputElement>(`[data-stack-field="${field}"]`)!.checked = request[field] ?? shared[field];
  if (after) after.after(row); else stackEditor.append(row);
  updateStackActions();
}

function resetStacks(requests = defaultStacks()) {
  finishStackDrag(true);
  stackEditor.replaceChildren();
  for (const request of requests) addStack(request);
}

function syncMode() {
  const mixed = buildMode.value === "mixed", rows = buildMode.value === "rows";
  if (!mixed) finishStackDrag(true);
  if (mixed && !stacksInitialized) { resetStacks(); stacksInitialized = true; }
  if (rows && !independentRowsInitialized) { resetIndependentRows(); independentRowsInitialized = true; }
  $("uniformCan").hidden = mixed || rows;
  $("mixedEditor").hidden = !mixed;
  $("rowsEditor").hidden = !rows;
  $("baseOptions").hidden = rows;
  $("outerJoins").hidden = mixed || rows;
  $("outerJoinsHint").hidden = mixed || rows;
  $("gridAlignment").hidden = mixed || rows;
  $("uniformAssembly").hidden = mixed || rows;
  $("mixedAssembly").hidden = !mixed;
  $("sharedWallAssembly").hidden = true;
  $("rowsAssembly").hidden = !rows;
  for (const id of ["sharedCascade", "sharedCover", "sharedRearLoad", "sharedSlope", "sharedLipGap", "sharedStackable"]) $(id).hidden = mixed || rows;
  $("optionsLegend").textContent = rows ? "Customize all rows" : mixed ? "Customize all stacks" : "Customize";
  $("feedingOptions").hidden = mixed || rows;
  updateControlSummaries();
}

function updateStackSummaries() {
  const rows = stackRows();
  $("mixedOrder").replaceChildren(...rows.slice().reverse().map((row) => {
    const number = rows.indexOf(row) + 1;
    const item = document.createElement("span"); item.dataset.stackNumber = String(number);
    const label = document.createElement("strong"); label.textContent = String(number);
    const size = document.createElement("small"); size.textContent = `${row.querySelector<HTMLInputElement>('[data-stack-field="canHeight"]')!.value} mm`;
    item.append(label, size); return item;
  }));
  rows.forEach((row, index) => {
    const value = (field: string) => row.querySelector<HTMLInputElement>(`[data-stack-field="${field}"]`)!;
    row.querySelector("[data-stack-depth-value]")!.textContent = value("requestedDepth").value ? `${value("requestedDepth").value} mm` : "Enter a depth";
    row.querySelector(".stack-position")!.textContent = index === 0 ? "Rightmost stack in the front view" : index === rows.length - 1 ? "Leftmost stack in the front view" : `Front view: ${index + 1} from the right`;
    row.querySelector(".option-state")!.textContent = `${value("slope").value}° slope · ${value("lipGap").value} mm headroom · ${value("cascade").checked ? "auto-feed" : "separate tiers"} · ${value("cover").checked ? "covered" : "uncovered"}${value("rearLoad").checked ? " · rear loading" : ""}${value("stackable").checked ? " · joins on top" : ""}`;
  });
}

// Regular positions are tenths of a millimetre from the minimum. The exact
// shelf limit is also selectable when the final interval is shorter.
function nearestStackDepth(value: number, minimum: number, maximum: number): number {
  if (maximum <= minimum || value <= minimum) return minimum;
  if (value >= maximum) return maximum;
  const tick = Number((minimum + Math.round((value - minimum) * 10) / 10).toFixed(8));
  return Math.abs(maximum - value) <= Math.abs(tick - value) ? maximum : tick;
}

function updateStackDepthControls() {
  const shelfDepth = (form.elements.namedItem("d") as HTMLInputElement).valueAsNumber;
  const frontGap = (form.elements.namedItem("front") as HTMLInputElement).valueAsNumber;
  const fit = (form.elements.namedItem("fit") as HTMLInputElement).valueAsNumber;
  for (const [index, row] of stackRows().entries()) {
    const depth = row.querySelector<HTMLInputElement>('[data-stack-field="depth"]')!;
    const requested = row.querySelector<HTMLInputElement>('[data-stack-field="requestedDepth"]')!;
    const canDiameter = row.querySelector<HTMLInputElement>('[data-stack-field="canDiameter"]')!.valueAsNumber;
    const bounds = row.querySelector<HTMLElement>("[data-stack-depth-bounds]")!;
    const recovery = row.querySelector<HTMLElement>(".stack-depth-recovery")!;
    const conflict = row.querySelector<HTMLElement>("[data-stack-depth-conflict]")!;
    const adjust = row.querySelector<HTMLButtonElement>('[data-stack-action="adjustDepth"]')!;
    bounds.id = `stack-depth-bounds-${index}`;
    conflict.id = `stack-depth-conflict-${index}`;
    requested.setAttribute("aria-describedby", `${bounds.id} ${conflict.id}`);
    depth.setAttribute("aria-describedby", bounds.id);
    requested.removeAttribute("aria-invalid");
    recovery.hidden = true;
    conflict.textContent = "";
    adjust.hidden = true;
    const validNumber = (value: number, name: string) => Number.isFinite(value) && value >= LIMITS[name].min && value <= LIMITS[name].max;
    if (!validNumber(shelfDepth, "d") || !validNumber(frontGap, "front") || !validNumber(canDiameter, "canD") || !validNumber(fit, "fit")) {
      depth.disabled = true;
      depth.setAttribute("aria-valuetext", "Unavailable until shelf and can inputs are valid");
      bounds.textContent = "Enter a valid shelf depth, front gap, can diameter and fit to adjust depth.";
      continue;
    }
    const cascade = row.querySelector<HTMLInputElement>('[data-stack-field="cascade"]')!.checked;
    // Match the geometry's 1e-8 comparison precision without rounding up to a slider step.
    const minimum = Math.max(LIMITS.d.min, Number(minimumLaneLength({ ...DEFAULTS, canD: canDiameter, cascade, fit }).toFixed(8)));
    const maximum = shelfDepth - frontGap;
    const displayedMaximum = Number(maximum.toFixed(8));
    const requestedDepth = requested.valueAsNumber;
    const outsideBounds = !Number.isFinite(requestedDepth) || requestedDepth < minimum || requestedDepth > maximum;
    depth.min = String(minimum);
    depth.max = String(maximum);
    const intervals = (maximum - minimum) * 10;
    depth.step = Math.abs(intervals - Math.round(intervals)) < 1e-8 ? "0.1" : "any";
    depth.value = String(Number.isFinite(requestedDepth) ? nearestStackDepth(requestedDepth, minimum, maximum) : minimum);
    depth.disabled = maximum < minimum || outsideBounds;
    depth.setAttribute("aria-valuetext", outsideBounds ? "Unavailable while the requested depth is outside the bounds"
      : Number(depth.value) === requestedDepth ? `${requestedDepth} millimetres`
      : `Requested ${requestedDepth} millimetres; slider ${depth.value} millimetres`);
    bounds.textContent = maximum < minimum
      ? `Needs at least ${minimum} mm; only ${displayedMaximum} mm is available after the front gap.`
      : `One-can minimum ${minimum} mm · Shelf limit ${displayedMaximum} mm`;
    if (outsideBounds) {
      requested.setAttribute("aria-invalid", "true");
      recovery.hidden = false;
      conflict.textContent = !Number.isFinite(requestedDepth) ? "Enter an exact container depth."
        : requestedDepth > maximum ? `Requested ${requestedDepth} mm exceeds the ${displayedMaximum} mm shelf limit. Your depth has been kept.`
        : `Requested ${requestedDepth} mm is below the ${minimum} mm one-can minimum. Your depth has been kept.`;
      if (maximum >= minimum && Number.isFinite(requestedDepth)) {
        adjust.hidden = false;
        adjust.value = String(Math.max(minimum, Math.min(maximum, requestedDepth)));
        const target = requestedDepth > maximum ? displayedMaximum : minimum;
        adjust.textContent = `Adjust to fit (${target} mm)`;
        adjust.setAttribute("aria-label", `Adjust stack ${index + 1} to fit (${target} mm)`);
      }
    }
  }
  updateStackSummaries();
}

function updateControlSummaries() {
  const value = (name: string) => (form.elements.namedItem(name) as HTMLInputElement).value;
  const checked = (name: string) => (form.elements.namedItem(name) as HTMLInputElement).checked;
  $("feedingSummary").textContent = `${checked("cascade") ? "Auto-feed alternatives" : "Separate tiers"} · ${checked("cover") ? "covered" : "uncovered"}${checked("rearLoad") ? " · rear loading" : ""} · ${value("slope")}°`;
  const pattern = form.elements.namedItem("pattern") as HTMLSelectElement;
  $("appearanceSummary").textContent = `${value("design") === "minimal" ? "Minimal filament" : "Standard"} · ${checked("solid") ? "solid walls" : pattern.selectedOptions[0]?.textContent ?? "Choose a pattern"} · ${checked("hexAuto") ? "automatic cells" : `${value("hexR")} mm cells`}`;
  (form.elements.namedItem("hexR") as HTMLInputElement).readOnly = checked("hexAuto");
  $("patternSample").dataset.pattern = checked("solid") ? "solid" : value("pattern");
  const standsOn = value("base");
  $("baseSummary").textContent = `${standsOn === "flat" ? "Flat on shelf" : standsOn === "feet" ? "24 mm feet" : "Gridfinity"}${checked("magnets") && standsOn !== "flat" ? " · magnet pockets" : ""}`;
  $("gridAlignment").hidden = buildMode.value === "mixed" || buildMode.value === "rows" || standsOn !== "gridfinity";
  (form.elements.namedItem("magnets") as HTMLInputElement).closest("label")!.hidden = standsOn === "flat";
  $("fitSummary").textContent = `${Number(value("fit")).toFixed(2)} mm added clearance`;
}

function editDesign() {
  if (legacyRecovery) {
    legacyRecovery.edited = true;
    if (legacyRecovery.phase === "waiting") { clearTimeout(recoveryTimer); legacyRecovery.phase = "paused"; legacyRecovery.epoch = ++recoveryEpoch; }
  }
  updateControlSummaries();
  updateStackSummaries();
  updateIndependentRowSummaries();
  refit();
  queueHash();
}

function announceStackOrder(row: HTMLElement) {
  $("stackOrderStatus").textContent = `Stack moved to position ${stackRows().indexOf(row) + 1} of ${stackRows().length}.`;
}

function reorderStack(row: HTMLElement, before: Element | null, announce = true) {
  if (before === row || row.nextElementSibling === before) return;
  const focused = row.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
  stackEditor.insertBefore(row, before);
  updateStackActions();
  const focusTarget = focused instanceof HTMLButtonElement && focused.disabled ? row.querySelector<HTMLButtonElement>("[data-stack-handle]") : focused;
  focusTarget?.focus({ preventScroll: true });
  editDesign();
  if (announce) announceStackOrder(row);
}

function moveStack(row: HTMLElement, direction: "earlier" | "later") {
  const neighbor = direction === "earlier" ? row.previousElementSibling : row.nextElementSibling;
  if (!neighbor) return;
  reorderStack(row, direction === "earlier" ? neighbor : neighbor.nextElementSibling);
  row.scrollIntoView({ block: "nearest" });
}

stackEditor.addEventListener("keydown", (event) => {
  const slider = event.target;
  if (slider instanceof HTMLInputElement && slider.dataset.stackField === "depth"
    && !event.altKey && !event.ctrlKey && !event.metaKey && (event.key === "Home" || event.key === "End")) {
    const endpoint = event.key === "Home" ? slider.min : slider.max;
    const requested = slider.closest(".stack-card")!.querySelector<HTMLInputElement>('[data-stack-field="requestedDepth"]')!;
    event.preventDefault();
    if (requested.valueAsNumber !== Number(endpoint)) {
      requested.value = endpoint;
      requested.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return;
  }
  if (slider instanceof HTMLInputElement && slider.dataset.stackField === "depth" && slider.step === "any"
    && !event.altKey && !event.ctrlKey && !event.metaKey && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
    event.preventDefault();
    const minimum = Number(slider.min), maximum = Number(slider.max);
    const forward = event.key === "ArrowUp" || event.key === "ArrowRight";
    const tick = Number(((slider.valueAsNumber - minimum) * 10).toFixed(8));
    const next = minimum + (forward ? Math.floor(tick) + 1 : Math.ceil(tick) - 1) / 10;
    const nextValue = Math.max(minimum, Math.min(maximum, Number(next.toFixed(8))));
    if (nextValue === slider.valueAsNumber) return;
    slider.value = String(nextValue);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  if (!(event.target as Element).closest("[data-stack-handle]") || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
  event.preventDefault();
  if (stackDrag) return;
  moveStack((event.target as Element).closest<HTMLElement>(".stack-card")!, event.key === "ArrowUp" ? "earlier" : "later");
});

let stackDrag: { row: HTMLElement; pointerIdentifier: number; startY: number; currentY: number; originalRows: HTMLElement[]; started: boolean; frame: number; previousFrameTime: number | null } | null = null;

function dragStackFrame(frameTime = performance.now()) {
  if (!stackDrag?.started) return;
  // Keep the existing 12 px at 60 Hz speed independent of the viewer's frame rate.
  // Cap a delayed frame so returning to a stalled tab cannot jump through the list.
  const elapsedSeconds = stackDrag.previousFrameTime === null ? 1 / 60
    : Math.min(0.1, Math.max(0, (frameTime - stackDrag.previousFrameTime) / 1000));
  stackDrag.previousFrameTime = frameTime;
  const { row, currentY } = stackDrag;
  const scrollingControls = form.scrollHeight > form.clientHeight;
  const bounds = scrollingControls ? form.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  const top = Math.max(0, bounds.top), bottom = Math.min(window.innerHeight, bounds.bottom);
  const editorBounds = stackEditor.getBoundingClientRect();
  const distance = 720 * elapsedSeconds;
  // Scroll positions may round to whole pixels; cross the fractional stopping edge.
  const scroll = currentY < top + 48 && editorBounds.top < top + 48 ? -Math.min(distance, Math.ceil(top + 48 - editorBounds.top))
    : currentY > bottom - 48 && editorBounds.bottom > bottom - 48 ? Math.min(distance, Math.ceil(editorBounds.bottom - (bottom - 48))) : 0;
  if (scroll) {
    if (scrollingControls) form.scrollTop += scroll;
    else window.scrollBy(0, scroll);
  }
  const before = stackRows().find((candidate) => candidate !== row && currentY < candidate.getBoundingClientRect().top + candidate.offsetHeight / 2) ?? null;
  reorderStack(row, before, false);
  stackDrag.frame = requestAnimationFrame(dragStackFrame);
}

function finishStackDrag(cancelled: boolean) {
  if (!stackDrag) return;
  const { row, originalRows, pointerIdentifier, frame, started } = stackDrag;
  stackDrag = null;
  cancelAnimationFrame(frame);
  row.classList.remove("is-dragging");
  if (stackEditor.hasPointerCapture(pointerIdentifier)) stackEditor.releasePointerCapture(pointerIdentifier);
  if (!started) return;
  if (cancelled) {
    for (const originalRow of originalRows) stackEditor.append(originalRow);
    updateStackActions();
    editDesign();
    $("stackOrderStatus").textContent = "Stack move cancelled.";
  } else announceStackOrder(row);
  row.querySelector<HTMLButtonElement>("[data-stack-handle]")!.focus({ preventScroll: true });
}

stackEditor.addEventListener("pointerdown", (event) => {
  const handle = (event.target as Element).closest<HTMLButtonElement>("[data-stack-handle]");
  if (!handle || event.button !== 0 || !event.isPrimary || stackDrag) return;
  event.preventDefault();
  handle.focus({ preventScroll: true });
  stackDrag = { row: handle.closest<HTMLElement>(".stack-card")!, pointerIdentifier: event.pointerId,
    startY: event.clientY, currentY: event.clientY, originalRows: stackRows(), started: false, frame: 0, previousFrameTime: null };
  // Capture on the stable editor so moving a card cannot release the pointer.
  stackEditor.setPointerCapture(event.pointerId);
});
stackEditor.addEventListener("pointermove", (event) => {
  if (!stackDrag || stackDrag.pointerIdentifier !== event.pointerId) return;
  stackDrag.currentY = event.clientY;
  if (!stackDrag.started && Math.abs(event.clientY - stackDrag.startY) >= 5) {
    stackDrag.started = true;
    stackDrag.row.classList.add("is-dragging");
    dragStackFrame();
  }
});
stackEditor.addEventListener("pointerup", (event) => {
  if (stackDrag?.pointerIdentifier !== event.pointerId) return;
  if (stackDrag.started) {
    cancelAnimationFrame(stackDrag.frame);
    stackDrag.currentY = event.clientY;
    dragStackFrame();
  }
  finishStackDrag(false);
});
stackEditor.addEventListener("pointercancel", (event) => {
  if (stackDrag?.pointerIdentifier === event.pointerId) finishStackDrag(true);
});
stackEditor.addEventListener("lostpointercapture", () => finishStackDrag(true));
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && stackDrag) { event.preventDefault(); finishStackDrag(true); }
});
window.addEventListener("blur", () => finishStackDrag(true));

$("addStack").addEventListener("click", () => {
  if (stackRows().length >= 8) return;
  addStack(defaultStacks()[0]); editDesign();
});
stackEditor.addEventListener("click", (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>("[data-stack-action]");
  if (!button || button.disabled) return;
  const row = button.closest<HTMLElement>(".stack-card")!;
  switch (button.dataset.stackAction) {
    case "earlier": case "later": moveStack(row, button.dataset.stackAction); return;
    case "adjustDepth": {
      const requested = row.querySelector<HTMLInputElement>('[data-stack-field="requestedDepth"]')!;
      requested.value = button.value;
      editDesign();
      requested.focus({ preventScroll: true });
      return;
    }
    case "remove": row.remove(); break;
    case "duplicate": {
      const copy = row.cloneNode(true) as HTMLElement;
      const sourceFields = row.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-stack-field]");
      copy.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-stack-field]").forEach((field, index) => {
        field.value = sourceFields[index].value;
        if (field instanceof HTMLInputElement && field.type === "checkbox") field.checked = (sourceFields[index] as HTMLInputElement).checked;
      });
      row.after(copy); break;
    }
  }
  updateStackActions(); editDesign();
});
resetStacks(); resetIndependentRows(); syncMode();

/** The form as the solver takes it; throws naming a bad field. */
function readOptions(): FormValues {
  const f = new FormData(form);
  const values = optionsFrom((name) => { const v = f.get(name); return v === null ? null : String(v); });
  values.base.bedKeepOut = keepOut;
  return values;
}

form.addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement | HTMLSelectElement;
  // Profile controls have their own change handlers. Only bed inputs change geometry.
  if (t.closest(".profile")) return;
  if (["bedX", "bedY", "bedZ"].includes(t.name)) showVolumeWarning();
  if (t.closest("#customRows")) { editIndependentRowInput(t); return; }
  const stack = t.closest<HTMLElement>(".stack-card");
  if (stack) {
    if (t instanceof HTMLInputElement && t.dataset.stackField === "depth")
      stack.querySelector<HTMLInputElement>('[data-stack-field="requestedDepth"]')!.value =
        String(nearestStackDepth(t.valueAsNumber, Number(t.min), Number(t.max)));
    const preset = stack.querySelector<HTMLSelectElement>('[data-stack-field="preset"]')!;
    if (t.dataset.stackField === "preset" && t.value !== "custom") {
      const [diameter, height] = t.value.split(",");
      stack.querySelector<HTMLInputElement>('[data-stack-field="canDiameter"]')!.value = diameter;
      stack.querySelector<HTMLInputElement>('[data-stack-field="canHeight"]')!.value = height;
    } else if (t.dataset.stackField === "canDiameter" || t.dataset.stackField === "canHeight") {
      preset.value = "custom";
    }
  }
  if (t.name === "preset") {
    if (t.value !== "custom") {
      const [d, l] = t.value.split(",");
      (form.elements.namedItem("canD") as HTMLInputElement).value = d;
      (form.elements.namedItem("canL") as HTMLInputElement).value = l;
    }
  } else if (t.name === "canD" || t.name === "canL") {
    (form.elements.namedItem("preset") as HTMLSelectElement).value = "custom";
  }
  if (t.name === "fit") (form.elements.namedItem("fitOut") as HTMLOutputElement).value = Number(t.value).toFixed(2);
  if (t.name === "lipGap") (form.elements.namedItem("lipGapOut") as HTMLOutputElement).value = t.value;
  if (t.name === "base") syncJoins();
  incomingFlagErrors.delete(t.name);
  if (t.name === "buildMode") {
    clearUniformIntent();
    incomingDesignError = null;
    syncMode();
  }
  if (t.dataset.stackField === "tierMode" || t.dataset.stackField === "tiers") updateStackActions();
  editDesign();
});

/** On a grid the baseplate joins the lanes, so the side selects have nothing to say. */
function syncJoins() {
  const grid = (form.elements.namedItem("base") as HTMLSelectElement).value === "gridfinity";
  for (const side of ["left", "right"]) (form.elements.namedItem(side) as HTMLSelectElement).disabled = grid;
}
form.addEventListener("submit", (e) => e.preventDefault());

// ------------------------------------------------------------- layouts
/** Recommendations follow current inputs; requested intent resolves independently. */
function refit(_want = 0) {
  automaticArrangement = undefined;
  uniformConflict = null;
  renderUniformRequest();
  retireExport("the design changed");
  if (buildMode.value === "mixed") updateStackDepthControls();
  if (buildMode.value === "rows") clearIndependentRowsResolution();
  const incomingError = incomingLinkError();
  if (incomingError) { rejectDesign(incomingError); return; }
  if (buildMode.value === "rows") {
    try {
      const fields = new FormData(form);
      const { space, request } = independentRowsOptionsFrom(name => { const value = fields.get(name); return value === null ? null : String(value); }, independentRowValues());
      request.shared.bedKeepOut = keepOut;
      const layout = resolveIndependentRows(space, request);
      renderIndependentRowsResolution(layout);
      layouts = [layout];
      const box = $("layouts"); box.replaceChildren();
      const heading = document.createElement("h2"); heading.textContent = "Your custom rows";
      const details = document.createElement("p"); details.className = "hint";
      details.textContent = `${layout.rows.length} rows · ${layout.cans} cans · ${layout.footprint.map(dimension => dimension.toFixed(1)).join(" × ")} mm`;
      box.append(heading, details); choose(0, space);
    } catch (error) { rejectDesign(reason(error)); }
    return;
  }
  if (buildMode.value === "mixed") {
    try {
      const fields = new FormData(form);
      const { space, request } = mixedOptionsFrom((name) => { const value = fields.get(name); return value === null ? null : String(value); }, stackValues());
      request.shared.bedKeepOut = keepOut;
      const layout = resolveMixedBuild(space, request);
      layouts = [layout];
      const box = $("layouts"); box.replaceChildren();
      const heading = document.createElement("h2"); heading.textContent = "Your connected organizer";
      const details = document.createElement("p"); details.className = "hint";
      details.textContent = `${layout.stacks.length} stacks · ${layout.cans} cans · ${layout.footprint.map((dimension) => dimension.toFixed(1)).join(" × ")} mm`;
      box.append(heading, details); choose(0, space);
    } catch (error) { rejectDesign(reason(error)); }
    return;
  }
  let space: Space, base: Options, cascade: boolean;
  try {
    ({ space, base, cascade } = readOptions());
  } catch (err) {
    // Say which field is wrong rather than building nothing and staying quiet. Not
    // fail(): this fires on every keystroke while a number is half typed.
    rejectDesign(reason(err), "Check your numbers");
    return;
  }
  const candidates = fitSpace(space, base, { cascade });
  const requested = standardArrangement ?? legacyRecovery?.arrangement;
  let requestedIndex = -1;
  if (requested) {
    try {
      const exact = resolveUniformArrangement(space, base, requested, { cascade });
      requestedIndex = candidates.findIndex(candidate => candidate.style === requested.style && candidate.options.tiers === requested.tiers
        && candidate.options.lanesWide === requested.lanesWide && candidate.derived.L === requested.length);
      if (requestedIndex < 0) { candidates.unshift(exact); requestedIndex = 0; }
    } catch (error) { uniformConflict = reason(error); }
  }
  renderUniformRequest();
  layouts = candidates;
  const box = $("layouts");
  box.innerHTML = "";
  if (!layouts.length) {
    const need = laneNeeds(base, space);
    const usableDepth = space.d - space.front;
    const diagnosticOptions: Options = { ...base, cascade: false, lanesWide: 1, tiers: 1,
      shelfCells: [Math.floor(usableDepth / K.gridPitch), Math.floor(space.w / K.gridPitch)] };
    const minimum = minimumLaneLength(diagnosticOptions);
    let nothing: string;
    if (usableDepth < minimum) {
      nothing = `Nothing fits. Usable depth is ${usableDepth.toFixed(0)} mm after the front gap; lanes need at least ${Number(minimum.toFixed(3))} mm. Increase shelf depth or reduce the front gap.`;
    } else {
      diagnosticOptions.length = Math.ceil(minimum) <= usableDepth ? Math.ceil(minimum) : minimum;
      let failures = check(diagnosticOptions, solve(diagnosticOptions)).filter(message => message.startsWith("FAIL"));
      if (failures.length && diagnosticOptions.length !== minimum) {
        diagnosticOptions.length = minimum;
        failures = check(diagnosticOptions, solve(diagnosticOptions)).filter(message => message.startsWith("FAIL"));
      }
      nothing = failures.length
        ? `Nothing fits. A minimum-length separate tier cannot print with these printer settings: ${failures.join("; ")}. Check the printer build volume and can size.`
        : need.alternatives
          ? `Nothing fits. Single-lane options: ${need.alternatives.map(option => `${Number(option.w.toFixed(1))} mm wide × ${Math.ceil(option.h * 10) / 10} mm high`).join(" or ")}. These use different lane lengths. Check usable shelf depth (${usableDepth.toFixed(0)} mm), front gap and printer build volume too.`
          : `Nothing fits. A single lane needs ${Number(need.w.toFixed(1))} mm of width and ${Math.ceil(need.h * 10) / 10} mm of height. Check usable shelf depth (${usableDepth.toFixed(0)} mm), front gap and printer build volume too.`;
    }
    const message = document.createElement("p"); message.className = "empty"; message.textContent = nothing;
    box.appendChild(message);
    setStatus(nothing);
    dropBuild();
    return;
  }
  const h = document.createElement("h2"); h.textContent = "Layouts that fit"; box.appendChild(h);
  const start = legacyRecovery ? -1 : standardArrangement ? requestedIndex : 0;
  candidates.forEach((l, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "layout"; b.setAttribute("aria-pressed", String(i === start));
    const d = l.derived;
    const perDeck = l.style === "cascade" ? `${d.nBottom} on the bottom deck, ${d.n} per upper deck` : `${d.n} per deck`;
    b.innerHTML = `<span class="cans">${l.cans}<small>cans</small></span>
      <span class="line">${l.options.lanesWide} lane${l.options.lanesWide > 1 ? "s" : ""} wide × ${l.options.tiers} tier${l.options.tiers > 1 ? "s" : ""}, ${l.style === "cascade" ? "auto-feed" : "separate tiers"}</span>
      <span class="line muted">${l.footprint.map((dimension, index) => Number(dimension.toFixed([1, 8, 0][index]))).join(" × ")} mm · ${perDeck} · ~${(l.gramsEst / 1000).toFixed(1)} kg</span>`;
    b.addEventListener("click", () => {
      clearTimeout(recoveryTimer);
      standardArrangement = arrangementOf(l); automaticArrangement = undefined; legacyRecovery = undefined; recoveryEpoch++;
      box.querySelectorAll(".layout").forEach((x) => x.setAttribute("aria-pressed", "false"));
      b.setAttribute("aria-pressed", "true"); uniformConflict = null;
      choose(i, space); renderUniformRequest(); syncHash();
    });
    box.appendChild(b);
  });
  if (start >= 0) choose(start, space);
  else {
    setStatus(workerDead ?? ($("uniformRequestDetails").textContent || "Review the requested arrangement before building."));
    dropBuild(); renderUniformRequest();
  }
}

function rejectDesign(message: string, prefix = "Check your design") {
  uniformConflict = message;
  setStatus(`${prefix}: ${message}`);
  $("layouts").replaceChildren();
  dropBuild();
  renderUniformRequest();
}

function choose(i: number, space: Space) {
  $("viewerMessage").hidden = true;
  chosen = layouts[i];
  chosenShelf = space;
  if (isMixedLayout(chosen) || isIndependentRowsLayout(chosen)) standardArrangement = undefined;
  else if (!standardArrangement && !legacyRecovery) automaticArrangement = arrangementOf(chosen);
  const hasSharedWalls = isMixedLayout(chosen) && chosen.boundaries?.some((boundary) => boundary.kind === "shared") === true;
  $("sharedWallAssembly").hidden = !hasSharedWalls;
  $("mixedAssembly").hidden = !isMixedLayout(chosen) || hasSharedWalls;
  $("rowsAssembly").hidden = !isIndependentRowsLayout(chosen);
  if (isIndependentRowsLayout(chosen)) {
    $("rowsAssembly").querySelector<HTMLElement>('[data-row-assembly="connections"]')!.hidden = !chosen.rows.some(row => row.layout.connections.length > 0);
    $("rowsAssembly").querySelector<HTMLElement>('[data-row-assembly="shared"]')!.hidden = !chosen.rows.some(row => row.layout.boundaries?.some(boundary => boundary.kind === "shared"));
    const hasTransitions = chosen.transitions.length > 0;
    $("rowsAssembly").querySelectorAll<HTMLElement>('[data-row-assembly="transitions"]').forEach(step => { step.hidden = !hasTransitions; });
  }
  chosenIndex = i;
  // Retire the in-flight build here, not when the debounce fires. chosen has already
  // moved on, so a result still carrying the old id would be welded to the new layout:
  // new capacity over old geometry, and the downloads unlocked on top of it.
  buildId++;
  resetCanTargets();
  retireExport("the selected arrangement changed");
  clearTimeout(buildTimer);
  pendingBuild = null;
  pendingEstimate = null;
  estimateIdentifier++;
  estimateFailure = null;
  estimatedGrams = null;
  setBuildPending(true);
  buildStatusRevision = statusRevision;
  buildTimer = window.setTimeout(build, 250);
  renderUniformRequest();
}

/** The form no longer describes what was built: take the old result off the page so the
 *  downloads cannot hand out geometry for numbers that are gone. */
function dropBuild() {
  buildId++;
  resetCanTargets();
  retireExport("the design is no longer ready to print");
  clearTimeout(buildTimer);
  pendingBuild = null;
  buildPending = false;
  pendingEstimate = null;
  estimateIdentifier++;
  estimateFailure = null;
  estimatedGrams = null;
  chosen = null; chosenShelf = null; chosenIndex = 0; built = null;
  $("sharedWallAssembly").hidden = true;
  $("mixedAssembly").hidden = buildMode.value !== "mixed";
  $("rowsAssembly").hidden = buildMode.value !== "rows";
  $("rowsAssembly").querySelectorAll<HTMLElement>("[data-row-assembly]").forEach(step => { step.hidden = true; });
  for (const id of ["dl3mf", "dlstl"]) $<HTMLButtonElement>(id).disabled = true; // nothing to export
  $("results").hidden = true;
  $("printRecovery").hidden = false;
  $("tabs").innerHTML = "";
  $("assemblyParts").replaceChildren();
  $("partIdentifier").textContent = "No part selected";
  $("viewer").removeAttribute("aria-labelledby");
  $("viewer").setAttribute("aria-label", "Organizer preview");
  for (const id of ["showCans", "explode", "showGrid", "showBed"]) $(id).hidden = true;
  viewer.reset();
  $("viewerMessage").textContent = $("status").textContent;
  $("viewerMessage").hidden = false;
  setBuildPending(false);
  renderUniformRequest();
}

/** Downloads export whatever the worker built last, so block them until it matches the screen. */
function setBuildPending(pending: boolean) {
  buildPending = pending;
  for (const id of ["dl3mf", "dlstl"]) $<HTMLButtonElement>(id).disabled = pending || !built || !chosen || !!hashPicks || !!workerDead || !!legacyRecovery;
  $("profileClear").hidden = !profile && !hashPicks && !profileNote;
  printTargetNotice.hidden = !hashPicks;
  const availability = legacyRecovery ? "The original link can be copied while its arrangement waits for review." : "Preview and Share remain available.";
  printTargetNotice.textContent = catalogueFailure
    ? `Downloads are paused because this link's printer settings could not be loaded: ${catalogueFailure}. Import a 3MF or Clear print settings to continue. ${availability}`
    : `Downloads wait for this link's printer settings to load. ${availability} Import a 3MF or Clear print settings to use another target.`;
  if (profile) printTargetNotice.textContent += " Clear removes saved print settings.";
}

// ------------------------------------------------------------- build
function build() {
  if (!chosen || !chosenShelf) return;
  if (workerDead) { setStatus(workerDead); return; } // posting to a dead worker would only overwrite the message
  const id = buildId; // choose() already claimed it
  setBuildPending(true);
  if (buildStatusRevision === statusRevision) {
    setStatus("Building parts…", true);
    buildStatusRevision = statusRevision;
  }
  const settings = estimateSettings(profile?.config, index ?? undefined);
  const req: Req = isIndependentRowsLayout(chosen)
    ? { type: "build-rows", id, layout: chosen, keepOut, shelf: chosenShelf, estimateSettings: settings }
    : isMixedLayout(chosen)
    ? { type: "build-mixed", id, layout: chosen, keepOut, shelf: chosenShelf, estimateSettings: settings }
    : { type: "build", id, options: chosen.options, keepOut, shelf: chosenShelf, estimateSettings: settings };
  pendingBuild = req;
  sendPendingBuild();
}

/** A busy worker keeps one request on the page, replaced by each debounced edit. */
function sendPendingBuild() {
  if (inFlightBuildIdentifier !== null || !pendingBuild) return;
  const request = pendingBuild;
  pendingBuild = null;
  inFlightBuildIdentifier = request.id;
  worker.postMessage(request);
}

/** The geometry worker with the page's handlers on it: at load, and again after a kernel abort. */
function startWorker(refresh = false): Worker {
  const workerUrl = new URL("worker.js", document.baseURI);
  if (refresh) workerUrl.searchParams.set("recovery", String(Date.now()));
  const started = new Worker(workerUrl, { type: "module" });
  started.onmessage = onWorkerMessage;
  started.onerror = onWorkerError;
  started.addEventListener("messageerror", event => stopWorker("The geometry engine sent an unreadable reply - reload the page.", event));
  return started;
}

/** A kernel abort leaves the worker's module unusable, and the build queued behind the
 *  one that aborted died with it. Start a fresh worker and send the build on screen again,
 *  once: a layout that aborts the kernel every time gets an error, not a loop. `last`,
 *  the export source, dies too; the rebuild restores it and the downloads wait for it. */
function restartWorker(r: Extract<Res, { type: "error" }>) {
  failUniformRecovery("The geometry engine restarted during link recovery.");
  retireExport("the geometry engine restarted");
  worker.terminate();
  inFlightEstimate = null; pendingEstimate = null;
  inFlightBuildIdentifier = null;
  pendingBuild = null;
  clearTimeout(buildTimer);
  worker = startWorker();
  console.warn(`the geometry kernel aborted on ${r.of} #${r.id} (${r.message}); started a fresh worker`);
  if (!chosen) return;
  if (restartedFor === buildId) {
    setBuildPending(false); dropBuild();
    fail(`The geometry engine crashed twice building this layout: ${r.message}`);
    return;
  }
  restartedFor = buildId;
  build();
}

function onWorkerMessage(e: MessageEvent<Res>) {
  const r = e.data;
  if (workerDead) { console.warn(`ignored ${r.type} after the geometry engine stopped`); return; }
  if (r.type === "uniform-recovered" || (r.type === "error" && r.of === "recover-uniform")) {
    if (!legacyRecovery || r.id !== legacyRecovery.epoch || legacyRecovery.phase !== "recovering") return;
    clearTimeout(recoveryTimer);
    if (r.type === "error") failUniformRecovery(r.message);
    else if (r.recovery.kind !== "recovered") { legacyRecovery.phase = r.recovery.kind; legacyRecovery.message = r.recovery.reason; }
    else {
      legacyRecovery.phase = "review"; legacyRecovery.arrangement = r.recovery.arrangement;
      legacyRecovery.usedBaselineFallback = r.recovery.usedBaselineFallback; legacyRecovery.effectiveIndex = r.recovery.effectiveIndex;
    }
    refit();
    return;
  }
  if (r.type === "built" || (r.type === "error" && (r.of === "build" || r.of === "build-mixed" || r.of === "build-rows"))) {
    if (r.id === inFlightBuildIdentifier) inFlightBuildIdentifier = null;
    if (!(r.type === "error" && r.fatal)) sendPendingBuild();
  }
  if (r.type === "estimated") {
    if (r.id === inFlightEstimate) inFlightEstimate = null;
    sendPendingEstimate();
    if (r.id !== estimateIdentifier || r.buildId !== buildId || !built || buildPending) return;
    estimatedGrams = r.grams;
    renderResults();
    return;
  }
  if (r.type === "error") {
    if (r.of === "export" && (r.id !== activeExport?.id || r.buildId !== activeExport.buildId || r.buildId !== buildId || !built || buildPending) && !r.fatal) {
      console.warn(`superseded export #${r.id} failed: ${r.message}`); return;
    }
    if (r.of === "estimate") {
      if (r.id === inFlightEstimate) inFlightEstimate = null;
      if (!r.fatal) sendPendingEstimate();
      if (!r.fatal) {
        if (r.id !== estimateIdentifier || r.buildId !== buildId || !built || buildPending) {
          console.warn(`superseded estimate #${r.id} failed: ${r.message}`); return;
        }
        estimateIdentifier++;
        estimatedGrams = null;
        estimateFailure = r.message;
        renderResults();
        fail(`Material estimate unavailable: ${r.message}. Change print settings to retry.`, r.message);
        return;
      }
    }
    if (r.fatal) { restartWorker(r); return; }
    if (r.of === "export") activeExport = null;
    // A superseded build's error is about numbers no longer on screen: it would overwrite
    // "Building parts…" or the build that replaced it with news about neither.
    if ((r.of === "build" || r.of === "build-mixed" || r.of === "build-rows") && r.id !== buildId) { console.warn(`superseded build #${r.id} failed: ${r.message}`); return; }
    // The build on screen failed, so take it off: leaving it up re-enables the downloads
    // over the previous build's geometry, under an error about this one. An export's
    // error leaves the build alone.
    if (r.of === "build" || r.of === "build-mixed" || r.of === "build-rows") { setBuildPending(false); dropBuild(); }
    fail(`Something went wrong: ${r.message}`);
    return;
  }
  if (r.type === "file") {
    // A second download click supersedes the first. Hashing may let responses arrive
    // out of order; only the active export and current build may publish a download.
    // Retired responses still report cancellation rather than disappearing silently.
    if (r.id === activeExport?.id && r.buildId === activeExport.buildId && r.buildId === buildId && built && !buildPending) {
      const ownsStatus = activeExport.statusRevision === statusRevision;
      activeExport = null;
      downloadNotice.hidden = true;
      download(r.name, r.bytes);
      if (ownsStatus) setStatus("Download ready.");
    }
    else {
      console.info(`dropped a superseded ${r.name} export (#${r.id}, now on #${exportId})`);
    }
    return;
  }
  if (r.id !== buildId || !chosen) return; // a newer build is already on its way
  built = { parts: r.parts, plan: r.plan, nplates: r.nplates, layout: chosen };
  resetCanTargets(chosen);
  setBuildPending(false);
  viewer.reset();
  refreshEstimates(r.estimateKey);
  renderTabs(); renderResults();
  showTab("assembly");
  if (buildStatusRevision === statusRevision)
    setStatus(`${built.layout.cans} cans · ${r.nplates} plates · ~${(totalGrams(r.parts) / 1000).toFixed(2)} kg · built in ${(r.ms / 1000).toFixed(1)} s`);
}

// Transport failures invalidate the cached export source and all outstanding work.
function stopWorker(message: string, error: unknown) {
  failUniformRecovery("The geometry engine stopped during link recovery.");
  retireExport("the geometry engine stopped");
  clearTimeout(buildTimer);
  pendingBuild = null;
  inFlightBuildIdentifier = null;
  inFlightEstimate = null; pendingEstimate = null;
  workerDead = message;
  worker.terminate();
  dropBuild();
  fail(message, error);
}

function onWorkerError(e: ErrorEvent) {
  e.preventDefault();
  stopWorker(`The geometry engine failed to start or stopped responding (${e.message || "no detail"}) - reload the page.`, e);
}

// ------------------------------------------------------------- stage
function partLabel(name: string) {
  return name.replace(/^row-(\d+)-stack-(\d+)-/, "Level $1 · Lane $2 · ").replace(/^row-(\d+)-/, "Level $1 · ").replace(/^transition-(\d+)-/, "Transition $1 · ").replace(/^stack-(\d+)-/, "Stack $1 · ").replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function filterParts() {
  const query = $<HTMLInputElement>("partSearch").value.trim().toLowerCase();
  const buttons = [...$("tabs").querySelectorAll<HTMLButtonElement>("button")];
  for (const button of buttons) button.hidden = button.dataset.key !== "assembly" && !`${button.textContent} ${button.dataset.key}`.toLowerCase().includes(query);
  const selected = buttons.find((button) => button.getAttribute("aria-selected") === "true" && !button.hidden);
  const tabStop = selected ?? buttons[0];
  for (const button of buttons) button.tabIndex = button === tabStop ? 0 : -1;
}
$("partSearch").addEventListener("input", filterParts);
$("tabs").addEventListener("keydown", (event) => {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
  const buttons = [...$("tabs").querySelectorAll<HTMLButtonElement>("button")].filter((button) => !button.hidden && !button.disabled);
  const current = buttons.indexOf(event.target as HTMLButtonElement);
  if (current < 0) return;
  event.preventDefault();
  const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (current + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
  buttons[next].click(); buttons[next].focus(); buttons[next].scrollIntoView({ block: "nearest", inline: "nearest" });
});

function renderTabs() {
  const tabs = $("tabs"); tabs.replaceChildren();
  $<HTMLInputElement>("partSearch").value = "";
  const add = (key: string, label: string) => {
    const button = document.createElement("button"); button.type = "button"; button.textContent = label; button.dataset.key = key;
    button.id = `previewTab-${tabs.children.length}`; button.setAttribute("role", "tab"); button.setAttribute("aria-controls", "viewer");
    button.addEventListener("click", () => showTab(key)); tabs.appendChild(button);
  };
  add("assembly", "Assembly");
  for (const part of built!.parts) add(`part:${part.name}`, partLabel(part.name));
  const inspection = $("assemblyParts"); inspection.replaceChildren();
  for (const kind of ["deck", "wall", "cover", "key", "spline"]) {
    const part = built!.parts.find((candidate) => candidate.name.includes(kind));
    if (!part) continue;
    const button = document.createElement("button"); button.type = "button"; button.textContent = `Inspect ${kind === "spline" ? "stack joining key" : kind}`;
    button.addEventListener("click", () => {
      $<HTMLInputElement>("partSearch").value = ""; filterParts(); showTab(`part:${part.name}`);
      $("previewHeading").scrollIntoView({ block: "start" }); $("previewHeading").focus({ preventScroll: true });
    }); inspection.append(button);
  }
}

function showTab(key: string) {
  if (!built) throw new Error("showTab before a build: dropBuild clears the tabs, so nothing can call it then");
  const tab = $("tabs").querySelector<HTMLButtonElement>(`button[data-key="${CSS.escape(key)}"]`);
  $("tabs").querySelectorAll("button").forEach((button) => button.setAttribute("aria-selected", String(button.dataset.key === key)));
  filterParts();
  if (tab) { $("viewer").setAttribute("aria-labelledby", tab.id); }
  else { $("viewer").removeAttribute("aria-labelledby"); $("viewer").setAttribute("aria-label", `Print plate ${Number(key.slice(6)) + 1}`); }
  $("partIdentifier").textContent = key.startsWith("part:") ? key.slice(5) : key === "assembly" ? "Assembly" : `Plate ${Number(key.slice(6)) + 1}`;
  $("plates").querySelectorAll(".plate").forEach((b) => b.setAttribute("aria-pressed", String(b.getAttribute("data-key") === key)));
  const { layout, parts, plan } = built;
  const bed = isMixedLayout(layout) || isIndependentRowsLayout(layout) ? layout.request.shared.bed : layout.options.bed;
  $("showCans").hidden = $("explode").hidden = key !== "assembly";
  // the plate view is the bed, so its toggles make no sense there
  $("showGrid").hidden = $("showBed").hidden = key.startsWith("plate:");
  if (key === "assembly") {
    if (isIndependentRowsLayout(layout)) viewer.showIndependentRowsAssembly(parts, layout);
    else if (isMixedLayout(layout)) viewer.showMixedAssembly(parts, layout);
    else viewer.showAssembly(parts, layout.options, layout.derived);
  }
  else if (key.startsWith("part:")) { const p = parts.find((x) => x.name === key.slice(5)); if (p) viewer.showPart(p, bed); }
  else if (key.startsWith("plate:")) { const n = Number(key.slice(6)); viewer.showPlate({ geometries: plan.geometries, placements: plan.placements.filter((p) => p.plate === n) }, bed); }
}

let estimateIdentifier = 0;
let estimatedGrams: Record<string, number> | null = null;
let estimateFailure: string | null = null;
let inFlightEstimate: number | null = null;
let pendingEstimate: Extract<Req, {type:"estimate"}> | null = null;
function sendPendingEstimate() {
  if (inFlightEstimate !== null || !pendingEstimate || buildPending) return;
  const request = pendingEstimate; pendingEstimate = null;
  inFlightEstimate = request.id; worker.postMessage(request);
}
let estimateLabel = "reference settings: 3 walls, 6% infill, 1 mm skins, density 1.27 g/cm³";
function refreshEstimates(completedKey?: string) {
  estimatedGrams = null;
  estimateFailure = null;
  pendingEstimate = null;
  estimateIdentifier++;
  if (!built || buildPending) return;
  const settings = estimateSettings(profile?.config, index ?? undefined);
  estimateLabel = (settings.infill === 1 ? "solid; " : "") + (settings.assumptions.length
    ? `approximate; assumed ${settings.assumptions.join(", ")}`
    : "approximate from selected print settings; excludes supports, adhesion and purge");
  if (completedKey === JSON.stringify(settings)) {
    estimatedGrams = Object.fromEntries(built.parts.map((part) => [part.name, part.grams]));
    return;
  }
  pendingEstimate = { type: "estimate", id: estimateIdentifier, buildId, settings };
  sendPendingEstimate();
}
const partGrams = (part: PartOut) => estimatedGrams?.[part.name] ?? part.grams;
const totalGrams = (parts: PartOut[]) => parts.reduce((sum, part) => sum + partGrams(part) * part.qty, 0);

function renderResults() {
  const { parts, plan, nplates, layout } = built!;
  const printActions = $("printActions");
  const printSection = $("printSection");
  const printScrollTop = printSection.scrollTop, printScrollLeft = printSection.scrollLeft;
  const documentScrollTop = window.scrollY, documentScrollLeft = window.scrollX;
  const focusedAction = printActions.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
  const estimateWasOpen = $<HTMLDetailsElement>("estimateDetails")?.open ?? false;
  const stackDetailsWereOpen = $<HTMLDetailsElement>("stackDetails")?.open ?? false;
  const rowDetailsWereOpen = $<HTMLDetailsElement>("rowDetails")?.open ?? false;
  const dimensionsWereOpen = $<HTMLDetailsElement>("dimensionDetails")?.open ?? false;
  const quantitiesWereOpen = $<HTMLDetailsElement>("quantityDetails")?.open ?? false;
  const focusedDetail = document.activeElement?.matches("#summary details[id] > summary")
    ? document.activeElement.parentElement!.id : null;
  // Retain the actual action nodes and their export listeners across result refreshes.
  printActions.remove();
  const g = (n: number) => estimateFailure ? "—" : `${n.toFixed(0)} g`;
  if (isIndependentRowsLayout(layout)) renderIndependentRowsSummary(layout, parts, nplates);
  else if (isMixedLayout(layout)) renderMixedSummary(layout, parts, nplates);
  else {
  const d = layout.derived, o = layout.options;
  const grams = totalGrams(parts);
  const preview = previewCounts(o, d);
  $("summary").innerHTML = `<h2>What you get</h2><dl>
    <dt>Capacity</dt><dd>${layout.cans} cans</dd>
    <dt>Footprint</dt><dd>${layout.footprint.map((dimension, index) => Number(dimension.toFixed([1, 8, 0][index]))).join(" × ")} mm</dd>
    <dt>Lane</dt><dd>${Number(d.L.toFixed(8))} × ${d.OW.toFixed(0)} × ${d.H} mm${d.split ? `, ${d.seams.length + 1} keyed sections` : ""}</dd>
    ${o.base === "gridfinity" ? `<dt>Base</dt><dd>Gridfinity feet, ${d.floorCells[0]} × ${d.floorCells[1]} cells per lane, lane ${o.along === "centre" && o.across === "centre" ? "centred" : `at the ${[o.along, o.across].filter((p) => p !== "centre").join(" ")}`}${d.foot[3] - d.foot[1] > d.floor[3] - d.floor[1] + 0.01 ? `; ${((d.OW - (d.floor[3] - d.floor[1])) / 2).toFixed(1)} mm skirt a side past the baseplate` : ""}${o.magnets ? "; 6 × 2 mm magnet pockets" : ""}</dd>` : ""}
    <dt>Deck slope</dt><dd>${o.slope}° — ${o.slope >= 3 ? "intended to help cans roll forward; test printed friction" : o.slope > 0 ? "shallow, cans may need a nudge" : "flat, cans stay where you put them"}</dd>
    <dt>Grab from</dt><dd>the front, over a ${K.lipH} mm lip on ${layout.style === "cascade" ? "the bottom tier" : "every tier"}; ${(d.Hb - K.deckLo - K.lipH - K.lipInset * d.tan - o.canD).toFixed(0)} mm over the can as it clears the lip</dd>
    <dt>Load from</dt><dd>${layout.style === "cascade" ? `the top${o.cover ? ", through the cover window" : ""} at the ${o.tiers % 2 === 0 ? "front" : "back (odd tier count)"}` : "the front of each tier"}${rearTier(o) >= 0 ? `, or the back of ${o.tiers > 1 ? "the top tier" : "the lane"}` : ""}</dd>
    <dt>Filament</dt><dd>${estimateFailure ? "Unavailable for current print settings" : `~${(grams / 1000).toFixed(2)} kg (${estimatedGrams ? "estimated" : "recalculating for print settings"})`}</dd>
    <dt>Plates</dt><dd>${nplates} on a ${o.bed[0]} × ${o.bed[1]} bed</dd></dl>
    ${preview.sampled ? `<p class="muted">Preview shows ${Math.ceil(preview.cans / preview.stride)} of ${preview.cans} cans; capacity and export quantities include every part.</p>` : ""}
    ${layout.warnings.length ? `<p class="warn">${layout.warnings.join("<br>")}</p>` : ""}`;
  }
  const summary = $("summary");
  const primary = summary.querySelector("dl")!;
  // Keep four useful quantities above downloads; retain the full dimensional detail below.
  const primaryTerms = new Set(["Capacity", "Footprint", "Filament", "Plates"]);
  const supporting = document.createElement("dl");
  for (const term of [...primary.querySelectorAll("dt")]) if (!primaryTerms.has(term.textContent!)) {
    const description = term.nextElementSibling!; supporting.append(term, description);
  }
  const consequences = document.createElement("div"); consequences.className = "result-consequences";
  for (const warning of [...summary.querySelectorAll<HTMLElement>(":scope > .warn")]) consequences.append(warning);
  for (const term of [...supporting.querySelectorAll("dt")]) if (term.textContent === "Load from") {
    const loading = document.createElement("dl"); loading.className = "hint";
    loading.append(term, term.nextElementSibling!);
    consequences.append(loading);
  }
  primary.after(consequences, printActions);
  const settingsReminder = document.createElement("p"); settingsReminder.className = "hint print-settings-reminder";
  settingsReminder.textContent = profile ? `Print settings: ${profile.name}` : "Using reference material assumptions. Choose print settings in Setup before downloading.";
  printActions.append(settingsReminder);
  // The reminder is the only regenerated child of the persistent action block.
  for (const reminder of [...printActions.querySelectorAll(".print-settings-reminder")].slice(0, -1)) reminder.remove();
  const estimate = document.createElement("details"); estimate.id = "estimateDetails"; estimate.className = "result-details"; estimate.open = estimateWasOpen;
  const estimateHeading = document.createElement("summary"); estimateHeading.textContent = "Material estimate and assumptions";
  const settings = estimateSettings(profile?.config, index ?? undefined);
  const readable = document.createElement("p");
  readable.textContent = `${Math.round(settings.infill * 100)}% infill · ${settings.shell.toFixed(2)} mm walls · ${settings.topSkin.toFixed(2)} / ${settings.bottomSkin.toFixed(2)} mm top / bottom skins · ${settings.density.toFixed(2)} g/cm³ material density. Approximate; excludes supports, adhesion and purge.`;
  const technical = document.createElement("p"); technical.className = estimateFailure ? "warn" : "technical-settings";
  technical.textContent = estimateFailure ? `Material estimate unavailable: ${estimateFailure}. Change print settings to retry.`
    : estimatedGrams ? estimateLabel : "Recalculating for print settings";
  estimate.append(estimateHeading, readable, technical); printActions.after(estimate);
  if (supporting.children.length) {
    const detail = document.createElement("details"); detail.id = "dimensionDetails"; detail.className = "result-details"; detail.open = dimensionsWereOpen;
    const heading = document.createElement("summary"); heading.textContent = "Dimensions and loading"; detail.append(heading, supporting); estimate.after(detail);
  }
  const stackSections = [...summary.querySelectorAll(".stack-summary")];
  if (stackSections.length) {
    const detail = document.createElement("details"); detail.id = "stackDetails"; detail.className = "result-details"; detail.open = stackDetailsWereOpen;
    const heading = document.createElement("summary"); heading.textContent = "Details for each stack"; detail.append(heading, ...stackSections); estimate.after(detail);
  }
  const rowSections = [...summary.querySelectorAll(".custom-row-result")];
  if (rowSections.length) {
    const detail = document.createElement("details"); detail.id = "rowDetails"; detail.className = "result-details"; detail.open = rowDetailsWereOpen;
    const heading = document.createElement("summary"); heading.textContent = "Details for each row"; detail.append(heading, ...rowSections); estimate.after(detail);
  }
  const quantities = document.createElement("details"); quantities.id = "quantityDetails";
  quantities.className = "result-details"; quantities.open = quantitiesWereOpen;
  const quantityHeading = document.createElement("summary"); quantityHeading.textContent = "STL files and print copies";
  const quantityHint = document.createElement("p"); quantityHint.textContent = "STL ZIP contains one model per file. Set these copy counts in your slicer. Read base codes underneath, with the dot at the bottom: match the number before the dot; the number after it identifies each section. Interchangeable levels share a code. Codes apply to this job only.";
  const quantityTable = document.createElement("table"); quantityTable.className = "part-quantities";
  const quantityHeader = document.createElement("thead");
  quantityHeader.innerHTML = "<tr><th scope=\"col\">File</th><th scope=\"col\">Print copies</th><th scope=\"col\">Base mark</th></tr>";
  const quantityBody = document.createElement("tbody");
  for (const part of parts) {
    const row = document.createElement("tr");
    const file = document.createElement("th"); file.scope = "row"; file.textContent = `${part.name}.stl`;
    const copies = document.createElement("td"); copies.textContent = String(part.qty);
    const mark = document.createElement("td");
    mark.textContent = part.baseMark ? `${part.baseMark.code} · ${part.baseMark.uses.join("; ")}${part.baseMark.site ? "" : ` · Unmarked: ${part.baseMark.reason}`}` : "—";
    row.append(file, copies, mark); quantityBody.append(row);
  }
  quantityTable.append(quantityHeader, quantityBody); quantities.append(quantityHeading, quantityHint, quantityTable);
  printActions.after(quantities);
  const pl = $("plates");
  const selectedPlate = pl.querySelector<HTMLElement>('.plate[aria-pressed="true"]')?.dataset.key;
  const focusedPlate = pl.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
  pl.innerHTML = "<h2>Print plates</h2>";
  const byPlate = new Map<number, PackedPlacement[]>();
  for (const p of plan.placements) { if (!byPlate.has(p.plate)) byPlate.set(p.plate, []); byPlate.get(p.plate)!.push(p); }
  const gramsOf = (part: string) => { const p = parts.find((p) => p.name === part); return p ? partGrams(p) : 0; };
  for (const [n, items] of [...byPlate.entries()].sort((a, b) => a[0] - b[0])) {
    const b = document.createElement("button"); b.type = "button"; b.className = "plate"; b.setAttribute("data-key", `plate:${n}`);
    const summary = plateSummary(items.map((item) => ({ ...item, part: partLabel(item.part) })));
    b.innerHTML = `<span class="n">${n + 1}</span><span>${summary}</span><span class="g"${estimateFailure ? ' aria-label="Material estimate unavailable" title="Material estimate unavailable"' : ""}>${g(items.reduce((a, i) => a + gramsOf(i.part), 0))}</span>`;
    b.setAttribute("aria-pressed", String(selectedPlate === `plate:${n}`));
    b.addEventListener("click", event => {
      showTab(`plate:${n}`);
      if (event.detail > 0 && matchMedia("(max-width: 760px)").matches) $("previewHeading").scrollIntoView({ block: "start" });
    });
    pl.appendChild(b);
  }
  $("results").hidden = false;
  $("printRecovery").hidden = true;
  focusedAction?.focus({ preventScroll: true });
  if (focusedDetail) summary.querySelector<HTMLElement>(`#${CSS.escape(focusedDetail)} > summary`)?.focus({ preventScroll: true });
  if (focusedPlate) pl.querySelector<HTMLButtonElement>(`[data-key="${CSS.escape(focusedPlate)}"]`)?.focus({ preventScroll: true });
  // Removing open disclosures can temporarily clamp either scroll container.
  // Restore the user's current position only after every result node is back.
  printSection.scrollTop = printScrollTop; printSection.scrollLeft = printScrollLeft;
  window.scrollTo(documentScrollLeft, documentScrollTop);
}

function renderMixedSummary(layout: MixedLayout, parts: PartOut[], plates: number) {
  const preview = mixedPreviewCounts(layout), shared = layout.request.shared;
  const materialEstimate = !estimatedGrams ? "recalculating for print settings"
    : estimateSettings(profile?.config, index ?? undefined).assumptions.length ? "approximate; reference assumptions"
    : "approximate from print settings";
  const summary = $("summary"); summary.replaceChildren();
  const heading = document.createElement("h2"); heading.textContent = "What you get"; summary.append(heading);
  const details = (parent: HTMLElement, entries: [string, string][]) => {
    const list = document.createElement("dl");
    for (const [label, value] of entries) {
      const term = document.createElement("dt"); term.textContent = label;
      const description = document.createElement("dd"); description.textContent = value;
      list.append(term, description);
    }
    parent.append(list);
  };
  details(summary, [["Capacity", `${layout.cans} cans in ${layout.stacks.length} stacks`],
    ["Footprint", `${layout.footprint.map((dimension) => dimension.toFixed(1)).join(" × ")} mm`],
    ["Filament", estimateFailure ? "Unavailable for current print settings" : `~${(totalGrams(parts) / 1000).toFixed(2)} kg (${estimatedGrams ? "estimated" : materialEstimate})`],
    ["Plates", `${plates} on a ${shared.bed[0]} × ${shared.bed[1]} mm bed`]]);
  if (layout.request.shareCompatibleWalls) {
    const boundaries = layout.boundaries;
    if (!boundaries) throw new Error("Wall sharing is missing its resolved boundary plan");
    const sharedCount = boundaries.filter((boundary) => boundary.kind === "shared").length;
    const result = document.createElement("section"); result.id = "wallSharingResult"; result.className = "wall-sharing-result";
    const description = document.createElement("p");
    description.textContent = `${sharedCount} of ${boundaries.length} adjacent boundaries share a wall · ${(sharedCount * (shared.wall + K.gangGap)).toFixed(1)} mm width saved.${sharedCount === 0 ? " No compatible boundaries; both walls are retained at every boundary." : ""}`;
    result.append(description);
    const retained = document.createElement("ul");
    for (const boundary of boundaries) if (boundary.kind === "retained") {
      const item = document.createElement("li");
      item.textContent = `Stacks ${boundary.firstStackIndex + 1} and ${boundary.secondStackIndex + 1} keep both walls: ${boundary.reason}`;
      retained.append(item);
    }
    if (retained.children.length) result.append(retained);
    summary.append(result);
  }
  for (const [index, stack] of layout.stacks.entries()) {
    const options = stack.options;
    const section = document.createElement("section"); section.className = "stack-summary";
    const title = document.createElement("h3"); title.textContent = `Stack ${index + 1}`; section.append(title);
    const loading = options.cascade
      ? `the top at the ${options.tiers % 2 === 0 ? "front" : "back"}${options.cover ? ", through the cover window" : ""}`
      : "the front of each tier";
    details(section, [["Can", `${options.canD} mm diameter × ${options.canL} mm height`],
      ["Depth", `${stack.derived.L} mm`], ["Tiers", `${options.tiers}${layout.request.stacks[index].tiers === "auto" ? " (automatic)" : " (fixed)"}`],
      ["Capacity", `${stack.cans} cans`],
      ["Deck slope", `${options.slope}°`], ["Lip headroom", `${options.lipGap} mm`],
      ["Auto-feed", options.cascade ? "between tiers" : "off; load each tier separately"],
      ["Cover", options.cover ? "on the top tier" : "none"], ["Join on top", options.stackable ? "another tier" : "nothing"],
      ["Grab from", `the front of ${options.cascade ? "the bottom tier" : "each tier"}`],
      ["Load from", `${loading}${rearTier(options) >= 0 ? ", or the back of the top tier" : ""}`]]);
    summary.append(section);
  }
  if (preview.sampled) {
    const note = document.createElement("p"); note.className = "hint";
    note.textContent = `Preview samples the assembly; capacity and export quantities include every part and all ${preview.cans} cans.`; summary.append(note);
  }
  for (const warning of layout.warnings) { const note = document.createElement("p"); note.className = "warn"; note.textContent = warning; summary.append(note); }
}

function clearIndependentRowsResolution() {
  for (const row of customRowCards()) {
    row.querySelector("[data-row-resolution]")!.textContent = "";
    for (const lane of customLaneCards(row)) lane.querySelector("[data-lane-resolution]")!.textContent = "";
  }
}
function independentRowGaps(row: IndependentRowsLayout["rows"][number]): string {
  return row.gaps.map((gap, index) => row.layout.boundaries?.[index]?.kind === "shared" ? "shared wall" : `${gap.toFixed(1)} mm`).join(" / ") || "one lane; no internal gap";
}
function renderIndependentRowsResolution(layout: IndependentRowsLayout) {
  const cards = customRowCards();
  for (const row of layout.rows) {
    if (row.repeatIndex !== 0) continue;
    const card = cards[row.requestIndex];
    if (!card) throw new Error(`Resolved Row ${row.requestIndex + 1} has no editor card`);
    card.querySelector("[data-row-resolution]")!.textContent = `Resolved height ${row.height.toFixed(1)} mm · span ${row.span.toFixed(1)} mm · ${independentRowGaps(row)}`;
    const lanes = customLaneCards(card).reverse();
    for (const lane of row.lanes) lanes[lane.index].querySelector("[data-lane-resolution]")!.textContent = `Natural height ${lane.naturalHeight.toFixed(1)} mm · added headroom ${lane.heightPadding.toFixed(1)} mm · ${lane.cans} cans`;
  }
}
function renderIndependentRowsSummary(layout: IndependentRowsLayout, parts: PartOut[], plates: number) {
  const summary = $("summary"); summary.replaceChildren();
  const heading = document.createElement("h2"); heading.textContent = "What you get"; summary.append(heading);
  const details = (parent: HTMLElement, entries: [string, string][]) => {
    const list = document.createElement("dl");
    for (const [label, value] of entries) {
      const term = document.createElement("dt"); term.textContent = label;
      const description = document.createElement("dd"); description.textContent = value; list.append(term, description);
    }
    parent.append(list);
  };
  details(summary, [["Capacity", `${layout.cans} cans in ${layout.rows.length} row${layout.rows.length === 1 ? "" : "s"}`],
    ["Footprint", `${layout.footprint.map(dimension => dimension.toFixed(1)).join(" × ")} mm`],
    ["Filament", estimateFailure ? "Unavailable for current print settings" : `~${(totalGrams(parts) / 1000).toFixed(2)} kg (${estimatedGrams ? "estimated" : "recalculating for print settings"})`],
    ["Plates", `${plates} on a ${layout.request.shared.bed[0]} × ${layout.request.shared.bed[1]} mm bed`]]);
  const transition = document.createElement("p"); transition.className = "hint";
  const heights = layout.transitions.map((item, index) => `Transition ${index + 1}: ${item.carrierThickness.toFixed(1)} mm carrier + ${item.shoeHeight.toFixed(1)} mm shoes`).join("; ");
  transition.textContent = `${layout.transitions.length} carrier transition${layout.transitions.length === 1 ? "" : "s"}${heights ? ` · ${heights}` : ""}. Every support is included in the footprint, filament estimate and downloads. Top cover ${layout.request.topCover ? "on" : "off"}.`;
  summary.append(transition);
  for (const row of layout.rows.slice().reverse()) {
    const section = document.createElement("section"); section.className = "custom-row-result"; section.dataset.resolvedRow = String(row.index);
    const title = document.createElement("h3");
    title.textContent = `Level ${row.index + 1} · Row ${row.requestIndex + 1}${row.request.repeat > 1 ? `, copy ${row.repeatIndex + 1} of ${row.request.repeat}` : ""}`;
    section.append(title);
    details(section, [["Height", `${row.height.toFixed(1)} mm (${row.request.rowHeight === "auto" ? "automatic" : "exact"}; minimum ${row.minimumHeight.toFixed(1)} mm)`],
      ["Span", `${row.span.toFixed(1)} mm (${row.request.rowSpan === "auto" ? "compact" : "exact"})`],
      ["Gaps between lanes", independentRowGaps(row)], ["Alignment", row.request.alignment], ["Loading", row.request.rearLoad ? "from the back" : "from the front of this row"]]);
    for (const lane of row.lanes.slice().reverse()) {
      const title = document.createElement("h4"); title.textContent = `Lane ${lane.index + 1}`; section.append(title);
      details(section, [["Can", `${lane.options.canD} mm diameter × ${lane.options.canL} mm height`],
        ["Depth", `${lane.derived.L} mm`], ["Capacity", `${lane.cans} cans`],
        ["Headroom added to fit row", `${lane.heightPadding.toFixed(1)} mm`], ["Deck slope", `${lane.options.slope}°`], ["Lip headroom", `${lane.options.lipGap} mm`]]);
    }
    if (layout.request.shareCompatibleWalls) {
      const boundaries = row.layout.boundaries;
      if (!boundaries) throw new Error(`Row ${row.requestIndex + 1} is missing its wall-sharing plan`);
      const sharing = document.createElement("p");
      const count = boundaries.filter(boundary => boundary.kind === "shared").length;
      sharing.textContent = `${count} of ${boundaries.length} adjacent boundaries share a wall${count === 0 ? "; no eligible shared boundary in this row" : ""}.`;
      section.append(sharing);
      const reasons = document.createElement("ul");
      for (const boundary of boundaries) if (boundary.kind === "retained") {
        const item = document.createElement("li"); item.textContent = `Lanes ${boundary.firstStackIndex + 1} and ${boundary.secondStackIndex + 1} keep both walls: ${boundary.reason}`; reasons.append(item);
      }
      if (reasons.children.length) section.append(reasons);
    }
    summary.append(section);
  }
  const preview = independentRowsPreviewCounts(layout);
  if (preview.sampled) {
    const note = document.createElement("p"); note.className = "hint";
    note.textContent = `Preview samples the assembly; capacity and export quantities include every row, support and all ${preview.cans} cans.`; summary.append(note);
  }
  const sources = new Map<string, { key: string; message: string; level: string; pair?: string }>();
  for (const row of layout.rows) {
    // Match rows.ts rowLevelLabel and retained-boundary formats exactly; unmatched warnings stay verbatim.
    const level = `Level ${row.index + 1} (Row ${row.requestIndex + 1}${row.request.repeat > 1 ? `, copy ${row.repeatIndex + 1} of ${row.request.repeat}` : ""})`;
    const retained = new Map<string, { reason: string; pair: string }>();
    for (const boundary of row.layout.boundaries ?? []) if (boundary.kind === "retained") {
      const pair = `${boundary.firstStackIndex + 1} and ${boundary.secondStackIndex + 1}`;
      retained.set(`Lanes ${pair} retain both walls: ${boundary.reason}`, { reason: boundary.reason, pair });
    }
    for (const warning of row.layout.warnings) {
      const boundary = retained.get(warning);
      sources.set(`${level}: ${warning}`, {
        key: boundary ? `reason:${boundary.reason}` : `message:${warning}`,
        message: boundary ? `Both walls retained: ${boundary.reason}` : warning,
        level, pair: boundary?.pair,
      });
    }
  }
  type WarningGroup = { message: string; levels: Map<string, string[]> };
  const groups = new Map<string, WarningGroup>();
  const entries: (string | WarningGroup)[] = [];
  for (const warning of layout.warnings) {
    const source = sources.get(warning);
    if (!source) { entries.push(warning); continue; }
    let group = groups.get(source.key);
    if (!group) {
      group = { message: source.message, levels: new Map() };
      groups.set(source.key, group); entries.push(group);
    }
    let pairs = group.levels.get(source.level);
    if (!pairs) { pairs = []; group.levels.set(source.level, pairs); }
    if (source.pair) pairs.push(source.pair);
  }
  for (const entry of entries) {
    const note = document.createElement("p"); note.className = "warn";
    note.textContent = typeof entry === "string" ? entry
      : `${entry.message} · ${[...entry.levels].map(([level, pairs]) => `${level}${pairs.length ? `: lanes ${pairs.join(", ")}` : ""}`).join("; ")}`;
    summary.append(note);
  }
}

// ------------------------------------------------------------- downloads
function download(name: string, bytes: Uint8Array) {
  const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type: "application/octet-stream" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const downloadNotice = document.createElement("div");
downloadNotice.className = "hint";
downloadNotice.id = "downloadNotice";
downloadNotice.setAttribute("role", "status");
downloadNotice.hidden = true;
$("printActions").append(downloadNotice);
const printTargetNotice = document.createElement("div");
printTargetNotice.className = "hint";
printTargetNotice.id = "printTargetNotice";
printTargetNotice.setAttribute("role", "status");
printTargetNotice.hidden = true;
$("printActions").append(printTargetNotice);
/** Retire only the requested file; later responses must not replace newer feedback. */
function retireExport(cause: string, settingsOnly = false) {
  if (settingsOnly && activeExport?.format === "stl") return;
  exportId++;
  const retired = activeExport;
  activeExport = null;
  if (!retired) return;
  const message = `Download cancelled because ${cause}. Download again when ready.`;
  downloadNotice.textContent = message;
  downloadNotice.hidden = false;
  if (retired.statusRevision === statusRevision) setStatus(message);
}

function exportFile(format: "3mf" | "stl") {
  if (!built || buildPending || hashPicks || workerDead || legacyRecovery) return;
  const replaced = activeExport !== null;
  retireExport("a newer download was requested");
  downloadNotice.hidden = true;
  setStatus(`Packing ${format === "3mf" ? "3MF" : "STL zip"}…${replaced ? " Earlier download cancelled." : ""}`, true);
  activeExport = { id: ++exportId, buildId, format, statusRevision };
  worker.postMessage({ type: "export", id: activeExport.id, buildId, format, ...(format === "3mf" ? { profile: profile?.config, measuredCans: assignedCans } : {}) } satisfies Req);
}
$("dl3mf").addEventListener("click", () => exportFile("3mf"));
$("dlstl").addEventListener("click", () => exportFile("stl"));

// ------------------------------------------------------------- slicer profile
// Kept out of the hash on purpose: it is tens of KB, and the hash is the shareable part.
let profile: StoredProfile | null = null;
let profileNote = "";
let storedProfileClearFailure: string | null = null;
let profileIntent = 0;
let pendingProfileImportIntent: number | null = null;
let shownProfileConfig: Uint8Array | null = null;
let customProfileSettings: boolean | null = false; // null until the catalogue can identify exact named settings
let customShareMessage = "";
let activePicks: Picks | null = null;
/** The loaded printer's keep-out area, which the packer has to leave clear. */
let keepOut: [number, number, number, number][] = [];
/** Presentation metadata only: custom form dimensions still own generation and packing. */
let profileVolume: [number, number, number] | null = null;

function showVolumeWarning() {
  const dimensions = ["bedX", "bedY", "bedZ"].map(name => {
    const input = form.elements.namedItem(name) as HTMLInputElement;
    return input.value.trim() ? input.valueAsNumber : NaN;
  });
  const valid = dimensions.every((dimension, axis) => {
    const limit = LIMITS[["bedX", "bedY", "bedZ"][axis]]!;
    return Number.isFinite(dimension) && dimension >= limit.min && dimension <= limit.max;
  });
  // A link's pending target may replace the provisional saved profile.
  const mismatch = !hashPicks && profileVolume && valid && dimensions.some((dimension, axis) => dimension !== profileVolume![axis]);
  const text = mismatch
    ? `Custom build volume: ${dimensions.join(" × ")} mm. Loaded print settings specify ${profileVolume!.join(" × ")} mm. Parts are arranged for the custom volume; the 3MF keeps the loaded print settings. Confirm the build volume in your slicer before printing.`
    : "";
  for (const id of ["setupVolumeWarning", "printVolumeWarning"]) {
    const warning = $(id);
    if (warning.textContent !== text) warning.textContent = text;
    warning.hidden = !text;
  }
}

// textContent, not innerHTML: the file name is whatever the user named the file.
function showProfile() {
  const nextConfig = profile?.config ?? null;
  if (shownProfileConfig !== nextConfig && (!shownProfileConfig || !nextConfig
    || shownProfileConfig.length !== nextConfig.length || shownProfileConfig.some((byte, index) => byte !== nextConfig[index])))
    retireExport("print settings changed", true);
  shownProfileConfig = nextConfig;
  // The plates are packed round the printer's keep-out, so a new one repacks them. A
  // profile that cannot say where it is packs as if there were none, and says why.
  let next: typeof keepOut = [], picks: Picks | null = null, note = "";
  profileVolume = null;
  if (profile) {
    try {
      const volume = bedFromConfig(profile.config);
      if (!volume.every(dimension => Number.isFinite(dimension) && dimension > 0)) throw new Error("profile build dimensions must be positive finite numbers");
      profileVolume = volume;
    } catch (error) {
      console.warn("the loaded print settings give no usable build volume to compare with the custom volume", error);
    }
    try { next = keepOutFromConfig(profile.config); } catch (err) {
      console.warn("ignoring the profile's keep-out area", err);
      note = ` Its keep-out area is unreadable (${reason(err)}), so plates are packed as if it had none.`;
    }
    // a profile stored before imports were checked can still be one no parser reads
    try { picks = index && picksFromConfig(index, profile.config); } catch (err) { console.warn("the profile names no presets we can read", err); }
  }
  const changed = JSON.stringify(next) !== JSON.stringify(keepOut);
  keepOut = next;
  if (changed && (chosen || standardArrangement || automaticArrangement || legacyRecovery)) refit(chosenIndex);
  $("profileNow").textContent = profile
    ? `Using settings from ${profile.name}.${note}${profileNote}`
    // Bambu Studio 2.8 calls a project with no settings "invalid config" and pops a
    // dialog, but still loads every plate and part. Say so, or the dialog reads as failure.
    : `No print settings loaded. Bambu Studio will warn about an invalid config and fall back to the slicer's own defaults; plates and parts still load.${profileNote}`;
  customProfileSettings = profile ? (index ? true : null) : false;
  if (profile && index && picks) {
    try {
      const stockConfig = composeProfile(index, picks);
      customProfileSettings = stockConfig.length !== profile.config.length || stockConfig.some((byte, index) => byte !== profile!.config[index]);
    } catch (error) { console.warn("the imported settings cannot be reproduced by named presets", error); }
  }
  customShareMessage = picks
    ? "Imported custom settings are not included; the recipient gets named preset defaults."
    : "Imported custom settings and unrecognized printer presets are not included; the recipient uses their own saved settings.";
  if (customProfileSettings === true)
    $("profileNow").textContent += picks
      ? " Shared links include the design and named preset choices, but omit imported custom settings."
      : " Shared links include the design but no named printer presets for these settings; imported custom settings are omitted, so recipients use their own saved settings.";
  else if (customProfileSettings === null)
    $("profileNow").textContent += catalogueFailure
      ? " Shared links include the design; named printer choices are unavailable, and loaded 3MF bytes are not included."
      : " Shared links include the design. Printer choices can be checked once the printer list loads; loaded 3MF bytes are not included.";
  if (catalogueFailure)
    $("profileNow").textContent += ` Couldn't load the printer list, so only a 3MF can supply print settings: ${catalogueFailure}`;
  $("profileClear").hidden = !profile && !hashPicks && !profileNote;
  activePicks = picks;
  if (index) showPicks(picks);
  showVolumeWarning();
  refreshEstimates();
  setBuildPending(buildPending);
  if (built && !buildPending) renderResults();
}
$("profileClear").addEventListener("click", () => {
  if (legacyRecovery) { legacyRecovery.targetBed = undefined; legacyRecovery.edited = true; }
  profileIntent++; hashPicks = null; appliedLinkPicks = null; profile = null;
  storedProfileClearFailure = null;
  try { clearStoredProfile(); }
  catch (error) {
    storedProfileClearFailure = ` No print settings are active for this visit. Saved settings removal could not be confirmed: ${reason(error)}. They may return on reload. Retry Clear to remove them.`;
  }
  profileNote = storedProfileClearFailure ?? "";
  showProfile(); maybeRecoverUniform(); syncLocalProfile();
});

/** State and label move together, so the two can never disagree. */
function adoptProfile(loaded: StoredProfile, persist = true) {
  if (legacyRecovery) { legacyRecovery.targetBed = undefined; if (persist) legacyRecovery.edited = true; }
  if (persist) appliedLinkPicks = null;
  profile = loaded;
  profileNote = "";
  const previousStatusRevision = statusRevision;
  showProfile();
  if (!persist) return; // applied from a link: this session only, the stored profile stands
  const failure = saveStoredProfile(loaded);
  if (!failure) storedProfileClearFailure = null;
  const message = failure
    ? `Using ${loaded.name} for this session; couldn't save it for next time: ${failure}`
    : `Print settings loaded from ${loaded.name}.`;
  if (failure) {
    profileNote = ` ${message}`;
    $("profileNow").textContent += profileNote;
    console.warn(`Could not save print settings from ${loaded.name}: ${failure}`);
  }
  // A profile can change during an invalid design, build or worker failure.
  // Keep that actionable status; the profile line already confirms adoption.
  if (chosen && !buildPending && !workerDead && !activeExport && previousStatusRevision === statusRevision) setStatus(message);
}

function loadProfile() {
  if (storedProfileClearFailure) { profile = null; profileNote = storedProfileClearFailure; return; }
  profile = loadStoredProfile();
  profileNote = "";
  if (!profile) {
    if (hasStoredProfile()) profileNote = " Saved print settings could not be used. They are preserved; reimport a 3MF or Clear to remove them.";
    return;
  }
  try {
    const parsed = parseConfig(profile.config);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("print settings must be a JSON object");
  } catch (error) {
    console.warn("saved print settings were not adopted; their stored bytes are preserved", error);
    profile = null;
    profileNote = ` Saved print settings could not be used (${reason(error)}). They are preserved; reimport a 3MF or Clear to remove them.`;
  }
}

/** Keep the active saved target truthful while incoming catalogue picks are unresolved. */
function restoreProfileBed() {
  const incoming = new URLSearchParams(location.hash.slice(1));
  if (!profile || ["bedX", "bedY", "bedZ"].some(name => incoming.has(name))) return false;
  try {
    const bed = bedFromConfig(profile.config);
    let changed = false;
    ["bedX", "bedY", "bedZ"].forEach((name, axis) => {
      const input = form.elements.namedItem(name) as HTMLInputElement;
      if (Number(input.value) !== bed[axis]) changed = true;
      input.value = String(bed[axis]);
    });
    return changed;
  } catch (error) {
    console.warn("the saved profile gives no bed size; keeping the current build volume", error);
    return false;
  }
}

// ------------------------------------------------------------- built-in print settings
// Printer → nozzle → process → filament, out of Bambu Studio's own preset catalogue.
// The lower selects only ever list what fits the chosen machine.
let index: ProfileIndex | null = null;
let catalogueFailure: string | null = null;
let hashPicks: Picks | null = null; // print settings a shared link carried, waiting for the index
let appliedLinkPicks: Picks | null = null;
const pick = {
  printer: $<HTMLSelectElement>("pickPrinter"), nozzle: $<HTMLSelectElement>("pickNozzle"),
  process: $<HTMLSelectElement>("pickProcess"), filament: $<HTMLSelectElement>("pickFilament"),
  translucent: $<HTMLInputElement>("pickTranslucent"),
};

function fillSelect(select: HTMLSelectElement, options: { value: string; label: string; group?: string }[], value: string) {
  select.replaceChildren();
  let group: HTMLOptGroupElement | null = null;
  for (const option of options) {
    const element = new Option(option.label, option.value);
    if (!option.group) { select.append(element); continue; }
    if (group?.label !== option.group) { group = document.createElement("optgroup"); group.label = option.group; select.append(group); }
    group.append(element);
  }
  select.value = value;
  select.disabled = !options.length;
  const settingLabel = select.closest<HTMLElement>(".profile-setting");
  if (settingLabel) settingLabel.hidden = !options.length;
}

/** Redraw the four selects around `picks`, or back to "Pick a printer…" when there are none. */
function showPicks(picks: Picks | null) {
  const machine = picks && index!.machines.find((m) => m.name === picks.machine);
  fillSelect(pick.printer, [{ value: "", label: "Pick a printer…" }, ...printersOf(index!).map((p) => ({ value: p, label: p }))], machine?.printer ?? "");
  pick.printer.options[0].disabled = !!machine;
  // No Bambu recipe for a 0.2 nozzle, and at 20 mm/s it would run for months.
  pick.translucent.disabled = !machine || machine.nozzle === "0.2";
  pick.translucent.checked = !pick.translucent.disabled && !!picks?.translucent;
  if (!machine || !picks) { for (const select of [pick.nozzle, pick.process, pick.filament]) fillSelect(select, [], ""); return; }
  fillSelect(pick.nozzle, machinesFor(index!, machine.printer).map((m) => ({ value: m.name, label: `${m.nozzle} mm nozzle` })), machine.name);
  fillSelect(pick.process, processesFor(index!, machine.name).map((p) => ({ value: p.name, label: p.name.replace(/ @.*$/, "") })), picks.process);
  const filaments = filamentsFor(index!, machine.name);
  fillSelect(pick.filament, vendorsOf(filaments).flatMap((vendor) =>
    filaments.filter((f) => f.vendor === vendor).map((f) => ({ value: f.name, label: f.label, group: vendor }))), picks.filament);
}

function applyPicks(picks: Picks, persist = true) {
  if (persist) { profileIntent++; hashPicks = null; }
  const machine = index!.machines.find((candidate) => candidate.name === picks.machine);
  const turnedOffTranslucent = !!picks.translucent && machine?.nozzle === "0.2";
  const acceptedPicks = turnedOffTranslucent ? { ...picks, translucent: false } : { ...picks };
  const config = composeProfile(index!, acceptedPicks);
  adoptProfile({ name: describePicks(index!, acceptedPicks), config }, persist);
  if (!persist) appliedLinkPicks = acceptedPicks;
  hashPicks = null;
  if (turnedOffTranslucent) {
    profileNote += " Translucent mode was turned off because it is unavailable for a 0.2 mm nozzle.";
    showProfile();
  }
  // The printer picked is the bed the parts must fit, so the form follows.
  followBed(bedFromConfig(config));
  setBuildPending(buildPending);
  if (built && !buildPending) renderResults();
  maybeRecoverUniform();
  if (persist) syncLocalProfile();
}

/** Put a profile's bed in the form, refit if it moved, and put it in the link. refit(chosenIndex),
 *  not refit(): the default resets the choice to 0, and a shared link carrying both a layout
 *  and a printer had its layout dropped when the catalogue landed. */
function followBed(bed: [number, number, number]) {
  if (legacyRecovery) legacyRecovery.targetBed = [...bed];
  let changed = false;
  (["bedX", "bedY", "bedZ"] as const).forEach((name, axis) => {
    const input = form.elements.namedItem(name) as HTMLInputElement;
    if (Number(input.value) === bed[axis]) return;
    input.value = String(bed[axis]); changed = true;
  });
  showVolumeWarning();
  if (changed) refit(chosenIndex);
  queueHash();
}

pick.printer.addEventListener("change", () => {
  const machines = machinesFor(index!, pick.printer.value);
  if (!machines.length) return;
  applyPicks({ ...defaultPicks(index!, (machines.find((m) => m.nozzle === "0.4") ?? machines[0]).name), translucent: pick.translucent.checked });
});
pick.nozzle.addEventListener("change", () => applyPicks({ ...defaultPicks(index!, pick.nozzle.value), translucent: pick.translucent.checked }));
for (const control of [pick.process, pick.filament, pick.translucent])
  control.addEventListener("change", () => applyPicks({ machine: pick.nozzle.value, process: pick.process.value, filament: pick.filament.value, translucent: pick.translucent.checked }));
pick.translucent.addEventListener("change", () => { if (built) renderResults(); });

function applyHashProfile() {
  try {
    if (hashPicks) applyPicks(hashPicks, false);
    else showProfile();
  } catch (err) {
    console.warn("rejected the link's print settings", err);
    hashPicks = null;
    const rejectedSettingsMessage = `That link's print settings are unavailable or incompatible, so your own are in use: ${reason(err)}`;
    profileNote = ` ${rejectedSettingsMessage}`;
    const restoredBed = restoreProfileBed();
    showProfile();
    if (restoredBed) refit(chosenIndex);
    setStatus(rejectedSettingsMessage);
    queueHash();
  }
  maybeRecoverUniform();
}

fetch(INDEX_URL)
  .then((response) => { if (!response.ok) throw new Error(`${response.status} ${response.statusText}`); return response.json(); })
  .then((loaded: ProfileIndex) => {
    index = loaded;
    // loadHash ran long before this resolved, so a link's picks are applied here. An
    // unknown machine (a catalogue that moved on) falls through to the stored profile.
    // A link's picks apply for the session but are not written to storage: the recipient
    // may have imported their own 3MF, and that is the one thing a link cannot rebuild.
    // composeProfile throws when a preset name has moved on between Bambu releases, and
    // an uncaught throw here lands in the fetch's catch - which reports the catalogue as
    // unloadable and leaves every select empty, with no way to pick a printer.
    applyHashProfile();
  })
  .catch((err) => {
    // On the print-settings label, not the status line: the first build lands ~250 ms
    // later and would wipe it before anyone read it.
    console.error(err);
    catalogueFailure = reason(err);
    showProfile();
  });

$<HTMLInputElement>("profileIn").addEventListener("change", async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  const intent = ++profileIntent;
  pendingProfileImportIntent = intent;
  input.value = "";
  let loaded: StoredProfile;
  try {
    loaded = { name: file.name, config: extractProfile(new Uint8Array(await file.arrayBuffer())) };
    const parsed = parseConfig(loaded.config);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("print settings must be a JSON object");
  } catch (err) {
    if (pendingProfileImportIntent === intent) pendingProfileImportIntent = null;
    if (intent !== profileIntent) { console.warn(`superseded profile import ${file.name} failed`, err); return; }
    // A bad drop keeps whatever profile was already working.
    fail(`Couldn't read that 3MF: ${reason(err)}`, err);
    maybeRecoverUniform();
    return;
  }
  if (intent !== profileIntent) { console.info(`ignored superseded profile import ${file.name}`); return; }
  pendingProfileImportIntent = null;
  hashPicks = null;
  setBuildPending(buildPending);
  adoptProfile(loaded);
  // The project is the printer the parts go to, so its bed is the one they must fit. A
  // project that does not say keeps the bed typed in, and the profile line says so.
  try { followBed(bedFromConfig(loaded.config)); } catch (err) {
    console.warn("the imported profile gives no bed size", err);
    $("profileNow").textContent += ` It gives no bed size (${reason(err)}), so the bed below stays as typed.`;
  }
  maybeRecoverUniform();
  syncLocalProfile();
});

loadProfile();
showProfile();

// ------------------------------------------------------------- url state
// Every field readOptions() consumes, plus the layout the user clicked. Checkboxes are
// written as on/off rather than through FormData, which omits an unchecked box entirely,
// so a link with cascade turned off used to load with it back on.
const ROW_KEYS = ["w", "d", "h", "front", "bedX", "bedY", "bedZ", "solid", "design", "pattern", "hexR", "hexAuto", "fit"];
const KEYS = UNIFORM_KEYS;
// replaceState is rate limited - Chrome drops past ~100 in 30 s, Safari throws - and the
// hash write used to run once per input event while the build was debounced. Holding an
// arrow key in a number field is ~30 events a second, and the writes the browser dropped
// included the one Share makes, so Share copied a stale link and said "Link copied."
let hashTimer = 0;
let appliedHash = location.hash;
function queueHash() {
  clearTimeout(hashTimer);
  hashTimer = window.setTimeout(syncHash, 250);
}
function writePresetNames(parameters: URLSearchParams, picks: Picks) {
  parameters.set("machine", picks.machine);
  parameters.set("process", picks.process);
  parameters.set("filament", picks.filament);
  if (picks.translucent) parameters.set("translucent", "on");
  else parameters.delete("translucent");
}

function syncLocalProfile() {
  if (syncHash() || legacyRecovery || location.hash !== appliedHash) return;
  // An invalid edit keeps the last usable design, but its old printer must not win on reload.
  const previous = new URLSearchParams(appliedHash.slice(1));
  if (!previous.has("machine")) return;
  for (const key of ["machine", "process", "filament", "translucent"]) previous.delete(key);
  history.replaceState(null, "", "#" + previous.toString());
  appliedHash = location.hash;
}

function syncHash() {
  clearTimeout(hashTimer); // a queued write would only repeat this one
  // Navigation changes location before hashchange runs. A queued edit must not
  // replace that incoming link while its event is still waiting in the task queue.
  if (location.hash !== appliedHash) { loadHashNavigation(); return !incomingLinkError(); }
  if (legacyRecovery) return true; // every writer preserves the raw source until explicit review/choice
  if (incomingLinkError()) return false;
  const q = new URLSearchParams();
  for (const k of buildMode.value === "rows" ? ROW_KEYS : KEYS) {
    const el = form.elements.namedItem(k) as HTMLInputElement;
    q.set(k, el.type === "checkbox" ? (el.checked ? "on" : "off") : el.value);
  }
  if (buildMode.value === "rows") {
    try {
      const fields = new FormData(form);
      const { request } = independentRowsOptionsFrom(name => { const value = fields.get(name); return value === null ? null : String(value); }, independentRowValues());
      q.set("v", "5"); q.set("mode", "rows"); q.set("rows", JSON.stringify(request.rows));
      q.set("shareWalls", request.shareCompatibleWalls ? "on" : "off"); q.set("topCover", request.topCover ? "on" : "off");
    } catch (error) { console.info(`Shared link is waiting for valid row inputs: ${reason(error)}`); return false; }
  } else if (buildMode.value === "mixed") {
    try {
      const fields = new FormData(form);
      const { request } = mixedOptionsFrom((name) => { const value = fields.get(name); return value === null ? null : String(value); }, stackValues());
      q.set("v", request.shareCompatibleWalls ? "4" : "3"); q.set("mode", "mixed"); q.set("stacks", JSON.stringify(request.stacks));
      if (request.shareCompatibleWalls) q.set("shareWalls", "on");
    } catch (error) {
      console.info(`Shared link is waiting for valid stack inputs: ${reason(error)}`);
      return false;
    }
  } else {
    const arrangement = standardArrangement ?? automaticArrangement;
    if (!arrangement) { renderUniformRequest(); return false; }
    writeUniformArrangement(q, arrangement);
    try { readUniformLink(q); }
    catch (error) { console.info(`Shared link is waiting for valid uniform inputs: ${reason(error)}`); return false; }
  }
  // Incoming presets belong to this link. Local settings reload from their exact saved bytes.
  const incoming = hashPicks ?? appliedLinkPicks;
  if (incoming) writePresetNames(q, incoming);
  history.replaceState(null, "", "#" + q.toString());
  appliedHash = location.hash;
  return true;
}
function loadHash() {
  clearUniformIntent();
  hashPicks = null;
  appliedLinkPicks = null;
  incomingDesignError = null;
  incomingFlagErrors.clear();
  stacksInitialized = false; independentRowsInitialized = false;
  shareWalls.checked = false; rowsShareWalls.checked = false; rowsTopCover.checked = true;
  buildMode.value = "uniform";
  resetStacks(); resetIndependentRows();
  syncMode();
  if (!location.hash.length) return;
  const q = new URLSearchParams(location.hash.slice(1));
  if (ownsUniformLink(q)) {
    try { standardArrangement = readUniformLink(q); }
    catch (error) {
      console.warn("Rejected the uniform arrangement link", error);
      incomingDesignError = `Couldn't read this uniform link: ${reason(error)}. Use automatic recommendations or change Organizer layout to start a new design.`;
    }
  } else if (isLegacyUniformLink(q)) {
    legacyRecovery = { epoch: ++recoveryEpoch, originalHash: location.hash, fields: legacyUniformFieldsFrom(q), values: legacyUniformControlValuesFrom(q), phase: "waiting", edited: false };
  }
  for (const k of q.get("mode") === "rows" ? ROW_KEYS : KEYS) {
    const el = form.elements.namedItem(k) as HTMLInputElement | null; if (!el || (!legacyRecovery && !q.has(k))) continue;
    const value = legacyRecovery ? legacyRecovery.values[k] : q.get(k);
    if (el.type === "checkbox") el.checked = value === "on"; else el.value = value ?? "none";
    if (ownsUniformLink(q) && !incomingDesignError && el.type === "range" && Number(el.value) !== Number(value)) {
      incomingDesignError = `Couldn't read this uniform link: ${k} does not match this control's supported increments. Use automatic recommendations to choose supported settings.`;
      console.warn(incomingDesignError);
    }
  }
  hashPicks = q.has("machine")
    ? { machine: q.get("machine")!, process: q.get("process") ?? "", filament: q.get("filament") ?? "", translucent: q.get("translucent") === "on" }
    : null;
  (form.elements.namedItem("preset") as HTMLSelectElement).value = "custom";
  (form.elements.namedItem("fitOut") as HTMLOutputElement).value = Number((form.elements.namedItem("fit") as HTMLInputElement).value).toFixed(2);
  (form.elements.namedItem("lipGapOut") as HTMLOutputElement).value = (form.elements.namedItem("lipGap") as HTMLInputElement).value;
  if (ownsUniformLink(q)) {
    // The strict uniform reader ran before native controls could sanitize input.
  } else if (q.get("mode") === "rows" || q.get("v") === "5") {
    buildMode.value = "rows";
    try {
      if (q.getAll("mode").length !== 1 || q.getAll("v").length !== 1 || q.get("mode") !== "rows" || q.get("v") !== "5")
        throw new Error("This custom-row link has an unsupported version or mode");
      if (q.getAll("rows").length !== 1) throw new Error("A version-5 link must contain one row request");
      resetIndependentRows(independentRowsFrom(JSON.parse(q.get("rows")!)));
      independentRowsInitialized = true;
      for (const [name, input, label] of [["shareWalls", rowsShareWalls, "Share compatible walls"],
        ["topCover", rowsTopCover, "Cover the top row"]] as const) {
        try {
          const values = q.getAll(name);
          if (values.length !== 1 || !["on", "off"].includes(values[0]))
            throw new Error(`${name} in a version-5 link must be explicitly on or off`);
          input.checked = values[0] === "on";
        } catch (error) {
          console.warn(`Rejected the custom-row link's ${name} flag`, error);
          incomingFlagErrors.set(input.name, `Couldn't read this custom-row link: ${reason(error)}. Change “${label}” to choose its value.`);
        }
      }
    } catch (error) {
      console.warn("Rejected the custom-row link", error);
      incomingDesignError = `Couldn't read this custom-row link: ${reason(error)}. Open a valid link or change Organizer layout to start a new design.`;
    }
    syncMode();
  } else if (q.has("mode") || q.has("v")) {
    buildMode.value = "mixed";
    try {
      if (q.get("mode") !== "mixed" || !["2", "3", "4"].includes(q.get("v") ?? "")) throw new Error("This mixed-organizer link has an unsupported version or mode");
      // Restore independently valid stack settings before checking link flags.
      resetStacks(mixedStacksFrom(JSON.parse(q.get("stacks") ?? "null")));
      stacksInitialized = true;
      if (q.get("v") === "4") {
        try {
          const flags = q.getAll("shareWalls");
          if (flags.length !== 1 || !["on", "off"].includes(flags[0]))
            throw new Error("Wall sharing in a version-4 link must be explicitly on or off");
          shareWalls.checked = flags[0] === "on";
        } catch (error) {
          console.warn("Rejected the mixed-organizer link's wall-sharing flag", error);
          incomingFlagErrors.set(shareWalls.name, `Couldn't read this mixed-organizer link: ${reason(error)}. Change “Share compatible walls” to choose its value.`);
        }
      }
    } catch (error) {
      console.warn("Rejected the mixed-organizer link", error);
      incomingDesignError = `Couldn't read this mixed-organizer link: ${reason(error)}. Open a valid link or change Organizer layout to start a new design.`;
    }
    syncMode();
  }
  return Number(q.get("layout") ?? 0);
}

/** Fragment navigation is a new shared design, just as opening it in a fresh tab is. */
function loadHashNavigation() {
  if (location.hash === appliedHash) return;
  profileIntent++;
  retireExport("a shared design was opened");
  clearTimeout(hashTimer);
  appliedHash = location.hash;
  form.reset();
  const layout = loadHash();
  syncJoins();
  loadProfile();
  restoreProfileBed();
  showProfile();
  refit(layout);
  updateControlSummaries();
  if (index) applyHashProfile();
  maybeRecoverUniform();
  syncHash();
}
window.addEventListener("hashchange", loadHashNavigation);

$("share").addEventListener("click", async () => {
  if (!syncHash()) { setStatus("Fix the design inputs before sharing this organizer."); return; }
  try {
    const sharedUrl = new URL(location.href);
    if (legacyRecovery) sharedUrl.hash = legacyRecovery.originalHash;
    else if (!hashPicks && !appliedLinkPicks && activePicks) {
      const parameters = new URLSearchParams(sharedUrl.hash.slice(1));
      writePresetNames(parameters, activePicks);
      sharedUrl.hash = parameters.toString();
    }
    await navigator.clipboard.writeText(sharedUrl.href);
    setStatus(legacyRecovery ? "Original link copied. Local edits and recovery have not been added." : customProfileSettings === true ? `Link copied. ${customShareMessage}` : "Link copied.");
  } catch (err) {
    fail(`Couldn't copy the link: ${reason(err)}`, err);
  }
});

// What the WebGL context holds, for the UI test that watches for a leak.
(window as unknown as { viewerInfo: () => ReturnType<Viewer["info"]> }).viewerInfo = () => viewer.info();

// Serialize requested numeric depths, including shelf conflicts, rather than the range
// presentation that the browser clamps and step-snaps. Share and reload retain that intent.
const arrivedWithHash = location.hash.length > 0;
const requestedLayout = loadHash();
syncJoins();
restoreProfileBed();
showVolumeWarning();
refit(requestedLayout);
updateControlSummaries();
maybeRecoverUniform();
if (arrivedWithHash) syncHash();
