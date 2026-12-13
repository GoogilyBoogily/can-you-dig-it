import { markDeckParts, type DeckMark } from "./deck-marks";
import Module from "manifold-3d";
import { estimateSettings, estimateVolume, type EstimateSettings } from "./estimate";
import { DENSITY, Geo, solve, buildAll, partList, type Options, type PartRole } from "./geometry";
import { inspectMesh, packPlan, auditedThreeMf, stlZip, meshDataOf, type MeshData, type PackedPlan, type Rect } from "./export";
import { buildMixedGeometry } from "./mixed-geometry";
import { buildIndependentRowsGeometry } from "./rows-geometry";
import type { IndependentRowsLayout } from "./rows";
import type { MixedLayout, Space } from "./solver";
import type { LegacyReplayInput, LegacyRecovery } from "./legacy-uniform";
import type { AuditBuild, AuditMeasuredCan } from "./audit";

// The production bundler injects the fingerprint. Direct source workers have no build identity.
declare const GENERATOR_SOURCE_DIGEST: string;
const sourceDigest = typeof GENERATOR_SOURCE_DIGEST === "undefined" ? null : GENERATOR_SOURCE_DIGEST;

export type Req =
  | { type: "recover-uniform"; id: number; input: LegacyReplayInput }
  | { type: "build"; id: number; options: Options; keepOut: Rect[]; shelf?: Space; estimateSettings?: EstimateSettings } // keepOut: the printer's bed_exclude_area
  | { type: "build-mixed"; id: number; layout: MixedLayout; keepOut: Rect[]; shelf?: Space; estimateSettings?: EstimateSettings }
  | { type: "build-rows"; id: number; layout: IndependentRowsLayout; keepOut: Rect[]; shelf?: Space; estimateSettings?: EstimateSettings }
  | { type: "estimate"; id: number; buildId: number; settings: EstimateSettings }
  | { type: "export"; id: number; buildId: number; format: "3mf" | "stl"; profile?: Uint8Array; measuredCans?: AuditMeasuredCan[] };

// solidGrams: the part printed 100 % dense, which the translucent settings do.
export interface PartOut { baseMark?: DeckMark; name: string; mesh: MeshData; qty: number; grams: number; solidGrams: number; role: PartRole }
export type Res =
  | { type: "uniform-recovered"; id: number; recovery: LegacyRecovery }
  | { type: "built"; id: number; parts: PartOut[]; plan: PackedPlan; nplates: number; ms: number; estimateKey: string }
  | { type: "estimated"; id: number; buildId: number; grams: Record<string, number> }
  | { type: "file"; id: number; buildId: number; name: string; bytes: Uint8Array }
  // fatal: the kernel aborted (WebAssembly.RuntimeError) and this worker's module is
  // unusable for good; the page starts a fresh worker
  | { type: "error"; id: number; of: Req["type"]; message: string; fatal: boolean; buildId?: number };

const wasmP = Module({ locateFile: () => new URL("manifold.wasm", import.meta.url).href }).then((w) => { w.setup(); return w; });
// A load failure rejects before any message arrives; mark it handled here (the first
// request reports it) so the worker does not also raise an unhandled rejection.
wasmP.catch((err) => console.error("geometry engine failed to load", err));

let last: { id: number; parts: PartOut[]; plan: PackedPlan; bed: Options["bed"]; audit: AuditBuild; shelf: Space | null } | null = null;
let buildGeneration = 0;

self.onmessage = async (e: MessageEvent<Req>) => {
  const req = e.data;
  const building = req.type === "build" || req.type === "build-mixed" || req.type === "build-rows";
  const generation = building ? ++buildGeneration : buildGeneration;
  if (building) last = null;
  try {
    if (req.type === "recover-uniform") {
      // A computed URL keeps this separately emitted module out of the worker's
      // initial bundle. Recovery neither awaits the kernel nor retires its cache.
      const compatibility = await import(new URL("legacy-uniform.js", import.meta.url).href) as typeof import("./legacy-uniform");
      const recovery = compatibility.recoverUniform(req.input);
      (self as any).postMessage({ type: "uniform-recovered", id: req.id, recovery } satisfies Res);
      return;
    }
    const wasm = await wasmP.catch((err) => { throw new Error(`the geometry engine failed to load - reload the page (${err instanceof Error ? err.message : err})`); });
    if (req.type === "build" || req.type === "build-mixed" || req.type === "build-rows") {
      if (generation !== buildGeneration) return;
      const t0 = performance.now();
      const o = req.type === "build" ? req.options : req.type === "build-mixed"
        ? req.layout.stacks[0]?.options : req.layout.rows[0]?.lanes[0]?.options;
      if (!o) throw new Error(req.type === "build-rows" ? "Custom rows build has no lanes" : "Mixed build has no stacks");
      const bed = req.type === "build" ? o.bed : req.layout.request.shared.bed;
      const bedMargin = req.type === "build" ? o.bedMargin : req.layout.request.shared.bedMargin;
      const settings = req.estimateSettings ?? estimateSettings();
      const audit: AuditBuild = req.type === "build" ? { mode: "uniform", options: o, derived: solve(o) }
        : req.type === "build-mixed" ? { mode: "mixed", layout: req.layout } : { mode: "rows", layout: req.layout };
      const g = new Geo(wasm);
      // Every shape the build makes is freed when the arena closes: builds run on a 250 ms
      // debounce from the form, and the WASM heap does not come back on its own. Only plain
      // data leaves it - meshDataOf copies every vertex, and `last` holds those copies.
      const parts: PartOut[] = g.arena(() => {
        const unmarked = audit.mode === "uniform"
        ? partList(buildAll(g, audit.options, audit.derived), audit.options) : audit.mode === "mixed"
        ? buildMixedGeometry(g, audit.layout) : buildIndependentRowsGeometry(g, audit.layout);
        const marked = markDeckParts(g, audit, unmarked);
        const marksBySource = new Map(marked.legend.map(mark => [mark.sourceId, mark]));
        return marked.parts.map((p) => {
        const status = p.mesh.status();
        if (status !== "NoError") throw new Error(`${p.name}: kernel status ${status}`);
        if (p.mesh.decompose().length !== 1) throw new Error(`${p.name}: expected one connected printable part`);
        const mesh = meshDataOf(p.name, p.mesh.getMesh());
        const degenerateFacets = inspectMesh(mesh, true);
        if (degenerateFacets) console.info(`${p.name}: retained ${degenerateFacets} zero-area kernel faces to preserve topology`);
        return {
          name: p.name, mesh, qty: p.qty, role: p.role, baseMark: marksBySource.get(p.name),
          grams: estimateVolume(p.mesh, settings) / 1000 * settings.density, solidGrams: p.mesh.volume() / 1000 * DENSITY,
        };
        });
      });
      const plan = packPlan(parts.map((p) => ({ mesh: p.mesh, qty: p.qty })), bed, bedMargin, undefined, req.keepOut);
      const nplates = plan.placements.reduce((count, placement) => Math.max(count, placement.plate + 1), 0);
      last = { id: req.id, parts, plan, bed, audit, shelf: req.shelf ?? null };
      const res: Res = { type: "built", id: req.id, parts, plan, nplates, ms: performance.now() - t0, estimateKey: JSON.stringify(settings) };
      (self as any).postMessage(res); // copied, not transferred: the worker keeps `last` for export
    } else if (req.type === "estimate") {
      if (!last || last.id !== req.buildId) {
        (self as any).postMessage({ type: "estimated", id: req.id, buildId: req.buildId, grams: {} } satisfies Res);
        return;
      }
      const grams: Record<string, number> = {};
      for (const part of last.parts) {
        const mesh = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: part.mesh.pos, triVerts: part.mesh.idx }));
        try { grams[part.name] = estimateVolume(mesh, req.settings) / 1000 * req.settings.density; }
        finally { mesh.delete(); }
      }
      (self as any).postMessage({ type: "estimated", id: req.id, buildId: req.buildId, grams } satisfies Res);
    } else if (req.type === "export") {
      if (!last) throw new Error("nothing built yet");
      if (last.id !== req.buildId) throw new Error("Export belongs to an obsolete build; rebuild the organizer before exporting");
      const exportingBuild = last;
      if (req.format === "3mf" && !globalThis.crypto?.subtle)
        throw new Error("3MF audit export needs Web Crypto. Open the app on localhost or HTTPS; STL export remains available.");
      const deckMarks = exportingBuild.parts.flatMap(part => part.baseMark ? [part.baseMark] : []);
      const bytes = req.format === "3mf"
        ? await auditedThreeMf(exportingBuild.plan, exportingBuild.bed, exportingBuild.audit,
          { shelf: exportingBuild.shelf, measuredCans: req.measuredCans === undefined ? [] : req.measuredCans, generator: { name: "can-you-dig-it", sourceDigest } }, { profile: req.profile, deckMarks })
        : stlZip(exportingBuild.parts.map((p) => p.mesh), deckMarks);
      // Hashing yields to queued builds; never publish a file from the retired record.
      if (last !== exportingBuild) throw new Error("Export belongs to an obsolete build; rebuild the organizer before exporting");
      const res: Res = { type: "file", id: req.id, buildId: exportingBuild.id, name: req.format === "3mf" ? "can-system.3mf" : "can-system-stl.zip", bytes };
      (self as any).postMessage(res, [bytes.buffer]);
    }
  } catch (err) {
    console.error(err); // the message crosses to the page; the stack only lives here
    const message = err instanceof Error ? err.message : String(err);
    const fatal = err instanceof WebAssembly.RuntimeError;
    (self as any).postMessage({ type: "error", id: req.id, of: req.type, message, fatal,
      ...(req.type === "export" || req.type === "estimate" ? { buildId: req.buildId } : {}) } satisfies Res);
  }
};
