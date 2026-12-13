import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { zipSync, unzipSync, strToU8, strFromU8, Deflate } from "fflate";
import { auditedThreeMf, packPlan, type MeshData } from "../src/export";
import { createAuditAssembly } from "../src/audit";
import { DEFAULTS, solve } from "../src/geometry";

let browser: Browser;
let page: Page;
let server: ReturnType<typeof Bun.serve>;
const files = new Map<string, Uint8Array>();
let nextFile = 0;
beforeAll(async () => {
  const bundle = await Bun.build({ entrypoints: ["src/audit-reader.ts"], target: "browser", format: "esm" });
  if (!bundle.success) throw new Error(bundle.logs.map(String).join("\n"));
  const source = await bundle.outputs[0].text();
  server = Bun.serve({ port: 0, fetch: request => {
    const path = new URL(request.url).pathname;
    if (path === "/reader.js") return new Response(source, { headers: { "Content-Type": "application/javascript" } });
    if (files.has(path)) return new Response(new Uint8Array(files.get(path)!).buffer);
    return new Response("<!doctype html><title>3MF reader fixture</title>", { headers: { "Content-Type": "text/html" } });
  } });
  browser = await chromium.launch(); page = await browser.newPage(); await page.goto(`http://localhost:${server.port}/`);
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

const CORE = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02";
const PRODUCTION = "http://schemas.microsoft.com/3dmanufacturing/production/2015/06";
const relationships = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="root" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>';
const triangle = '<mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="0" y="20" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh>';
function legacy(model = `<model xmlns="${CORE}" unit="millimeter"><resources><object id="1">${triangle}</object></resources><build><item objectid="1" transform="0 1 0 -1 0 0 0 0 1 30 40 5"/></build></model>`, extra: Record<string, Uint8Array> = {}) {
  return zipSync({ "_rels/.rels": strToU8(relationships), "3D/3dmodel.model": strToU8(model), ...extra });
}
async function inspect(bytes: Uint8Array, printLayoutOnly = false) {
  const path = `/file-${++nextFile}.3mf`; files.set(path, bytes);
  try {
    return await page.evaluate(async ({ path, printLayoutOnly }) => {
      const module = await import(new URL("/reader.js", location.href).href);
      const model = await module.readInspectionArchive(new Uint8Array(await (await fetch(path)).arrayBuffer()), { printLayoutOnly });
      return { audit: model.audit, notice: model.notice, objects: model.buildObjects, nonPrintable: model.nonPrintableObjects,
        vertices: model.storedVertices, triangles: model.storedTriangles, repeated: model.repeatedIndexTriangles,
        positions: model.positions.map((value: Float64Array) => [...value]), indices: model.meshes.map((mesh: MeshData) => [...mesh.idx]),
        views: model.views };
    }, { path, printLayoutOnly });
  } finally { files.delete(path); }
}
const cube: MeshData = { name: "cube", pos: new Float32Array([0,0,0,10,0,0,10,20,0,0,20,0,0,0,30,10,0,30,10,20,30,0,20,30]),
  idx: new Uint32Array([0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]), bbox: [0,0,0,10,20,30] };
async function audited() {
  const options = { ...DEFAULTS, length: 200, tiers: 2, lanesWide: 1, cascade: false, cover: false, slope: 0 };
  const build = { mode: "uniform" as const, options, derived: solve(options) }, context = { shelf: null, measuredCans: [], generator: { name: "can-you-dig-it" as const, sourceDigest: null } };
  const assembly = createAuditAssembly(build, context), plan = packPlan(assembly.sources.map(source => ({ mesh: { ...cube, name: source.id }, qty: source.quantity })), [256,256,256], 3);
  return await auditedThreeMf(plan, [256,256,256], build, context);
}

test("legacy transforms preserve geometry and expose file coordinates without assembly", async () => {
  const model = await inspect(legacy());
  expect(model.audit).toBeNull(); expect(model.objects).toBe(1); expect(model.vertices).toBe(3);
  expect(model.positions[0]).toEqual([0,0,0,10,0,0,0,20,0]);
  expect(model.views[0].bounds).toEqual([10,40,5,30,50,5]);
  expect(model.notice).toContain("Print layout only");
});
test("audited roundtrip recovers complete sources and recorded assembly", async () => {
  const model = await inspect(await audited());
  expect(model.audit?.sourceCount).toBeGreaterThan(0);
  expect(model.views.some((view: { kind: string }) => view.kind === "assembly")).toBe(true);
  expect(model.objects).toBe(10);
  const recovered = model.positions[model.positions.length - 1];
  for (let index = 0; index < recovered.length; index++) expect(recovered[index]).toBeCloseTo(cube.pos[index], 8);
});
test("recorded nontrivial poses are used without regenerating the current solver", async () => {
  const members = unzipSync(await audited()), document = JSON.parse(strFromU8(members["Metadata/can-you-dig-it.audit.json"]));
  for (const occurrence of document.occurrences) { occurrence.pose.rotate = [90,0,90]; occurrence.pose.translate = [100,200,300]; }
  members["Metadata/can-you-dig-it.audit.json"] = strToU8(JSON.stringify(document));
  const model = await inspect(zipSync(members));
  const view = model.views.find((view: { kind: string }) => view.kind === "assembly")!;
  expect(view.bounds).toEqual([100,200,300,130,210,320]);
});
test("stale integrity rejects normal import and allows explicit print-layout-only inspection", async () => {
  const members = unzipSync(await audited()); members["3D/3dmodel.model"] = strToU8(strFromU8(members["3D/3dmodel.model"]).replace('</resources>', '</resources>\n'));
  const bytes = zipSync(members);
  await expect(inspect(bytes)).rejects.toThrow("hash mismatch");
  const model = await inspect(bytes, true);
  expect(model.audit).toBeNull(); expect(model.views.some((view: { kind: string }) => view.kind === "assembly")).toBe(false);
  expect(model.notice).toContain("explicitly requested");
});
test("production component matrices compose before the root build matrix", async () => {
  const model = `<model xmlns="${CORE}" xmlns:p="${PRODUCTION}" requiredextensions="p"><resources><object id="2"><components><component objectid="1" p:path="/3D/Objects/child.model" transform="1 0 0 0 1 0 0 0 1 2 3 4"/></components></object></resources><build><item objectid="2" transform="0 1 0 -1 0 0 0 0 1 30 40 5"/></build></model>`;
  const child = `<model xmlns="${CORE}"><resources><object id="1">${triangle}</object></resources><build/></model>`;
  const references = relationships.replace('Id="root"', 'Id="child"').replace('/3D/3dmodel.model','/3D/Objects/child.model');
  const result = await inspect(legacy(model, { "3D/Objects/child.model": strToU8(child), "3D/_rels/3dmodel.model.rels": strToU8(references) }));
  expect(result.views[0].bounds).toEqual([7,42,9,27,52,9]);
});
for (const [name, change, message] of [
  ["nonfinite vertex", (text: string) => text.replace('x="10"','x="1e400"'), "numeric"],
  ["hex vertex", (text: string) => text.replace('x="10"','x="0x10"'), "numeric"],
  ["missing vertex", (text: string) => text.replace('v3="2"','v3="99"'), "missing vertex"],
  ["unknown required extension", (text: string) => text.replace('unit="millimeter"','unit="millimeter" requiredextensions="unknown"'), "namespace"],
  ["DTD", (text: string) => '<!DOCTYPE model [<!ENTITY danger "expanded">]>' + text, "forbidden"],
] as const) test(`reader rejects ${name}`, async () => {
  const entries = unzipSync(legacy()); entries["3D/3dmodel.model"] = strToU8(change(strFromU8(entries["3D/3dmodel.model"])));
  await expect(inspect(zipSync(entries))).rejects.toThrow(message);
});

for (const unit of ["inch","micron"] as const) test(`${unit} file coordinates convert to millimetres`, async () => {
  const entries = unzipSync(legacy()); entries["3D/3dmodel.model"] = strToU8(strFromU8(entries["3D/3dmodel.model"]).replace('unit="millimeter"', `unit="${unit}"`));
  const result = await inspect(zipSync(entries)), factor = unit === "inch" ? 25.4 : .001;
  const expected = [10,40,5,30,50,5].map(value => value * factor);
  for (let index = 0; index < 6; index++) expect(result.views[0].bounds[index]).toBeCloseTo(expected[index], 8);
});
test("mirrored file geometry preserves the original indices and displays a corrected reflected copy", async () => {
  const entries = unzipSync(legacy()); entries["3D/3dmodel.model"] = strToU8(strFromU8(entries["3D/3dmodel.model"]).replace('0 1 0 -1 0 0 0 0 1 30 40 5','-1 0 0 0 1 0 0 0 1 30 40 5'));
  const model = await inspect(zipSync(entries));
  expect(model.indices[0]).toEqual([0,1,2]); expect(model.indices[1]).toEqual([0,2,1]);
  expect(model.views[0].bounds).toEqual([20,40,5,30,60,5]);
});
test("repeated-index triangles are retained and counted instead of repaired", async () => {
  const entries = unzipSync(legacy()); entries["3D/3dmodel.model"] = strToU8(strFromU8(entries["3D/3dmodel.model"]).replace('v3="2"','v3="1"'));
  const result = await inspect(zipSync(entries)); expect(result.repeated).toBe(1); expect(result.indices[0]).toEqual([0,1,1]);
});
for (const kind of ["missing hash", "duplicate hash", "wrong algorithm", "unknown version", "unknown source", "wrong quantity", "nonfinite pose"]) test(`audit reader refuses ${kind}`, async () => {
  const entries = unzipSync(await audited()), document = JSON.parse(strFromU8(entries["Metadata/can-you-dig-it.audit.json"]));
  if (kind === "missing hash") document.integrity.pop();
  if (kind === "duplicate hash") document.integrity[1] = document.integrity[0];
  if (kind === "wrong algorithm") document.integrity[0].algorithm = "SHA-1";
  if (kind === "unknown version") document.version = 99;
  if (kind === "unknown source") document.occurrences[0].sourceId = "missing";
  if (kind === "wrong quantity") document.sources[0].quantity++;
  entries["Metadata/can-you-dig-it.audit.json"] = strToU8(JSON.stringify(document));
  if (kind === "nonfinite pose") entries["Metadata/can-you-dig-it.audit.json"] = strToU8(strFromU8(entries["Metadata/can-you-dig-it.audit.json"]).replace('"translate":[', '"translate":[1e400,'));
  await expect(inspect(zipSync(entries))).rejects.toThrow();
});
test("different geometry in repeated source copies is rejected even when declared member hashes are updated", async () => {
  const entries = unzipSync(await audited()), document = JSON.parse(strFromU8(entries["Metadata/can-you-dig-it.audit.json"]));
  const source = document.sources.find((source: { quantity: number }) => source.quantity > 1);
  const copies = document.printCopies.filter((copy: { sourceId: string }) => copy.sourceId === source.id), identifier = copies[1].objectId;
  let model = strFromU8(entries["3D/3dmodel.model"]);
  model = model.replace(new RegExp(`(<object id="${identifier}"[^>]*>[\\s\\S]*?<vertex x=")([^"]+)`), (_, prefix, value) => prefix + (Number(value) + .1));
  entries["3D/3dmodel.model"] = strToU8(model);
  const hash = await crypto.subtle.digest("SHA-256", new Uint8Array(entries["3D/3dmodel.model"]).buffer);
  document.integrity.find((entry: { member: string }) => entry.member === "3D/3dmodel.model").digest = [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2,"0")).join("");
  entries["Metadata/can-you-dig-it.audit.json"] = strToU8(JSON.stringify(document));
  await expect(inspect(zipSync(entries))).rejects.toThrow("source geometry");
});
test("case-aliased ZIP members are rejected without choosing one", async () => {
  const entries = unzipSync(legacy()); entries["3D/3DMODEL.model"] = entries["3D/3dmodel.model"];
  await expect(inspect(zipSync(entries))).rejects.toThrow("aliased");
});
test("stored ZIP members and Unicode display names preserve numeric geometry", async () => {
  const entries = unzipSync(legacy()); entries["3D/3dmodel.model"] = strToU8(strFromU8(entries["3D/3dmodel.model"]).replace('<object id="1">','<object id="1" name="Café &amp; cans">'));
  const result = await inspect(zipSync(entries, { level: 0 }));
  expect(result.views[0].occurrences[0].label).toBe("Café & cans · object 1 · build 1");
});
test("cyclic component references cannot expand indefinitely", async () => {
  const model = `<model xmlns="${CORE}"><resources><object id="1"><components><component objectid="1"/></components></object></resources><build><item objectid="1"/></build></model>`;
  await expect(inspect(legacy(model))).rejects.toThrow("Cyclic");
});

for (const wide of [false,true]) for (const signature of [false,true]) test(`streaming ${wide ? "ZIP64" : "ZIP32"} descriptors ${signature ? "with" : "without"} signatures import correctly`, async () => {
  const { inspectionZip } = await import("./inspection-zip-fixtures");
  const entries = unzipSync(legacy()), bytes = inspectionZip(entries, { streaming: true, wide, signature });
  expect(unzipSync(bytes)["3D/3dmodel.model"]).toEqual(entries["3D/3dmodel.model"]);
  expect((await inspect(bytes)).views[0].bounds).toEqual([10,40,5,30,50,5]);
});
for (const kind of ["truncated", "trailing"] as const) test(`${kind} raw-deflate data cannot pass XML or CRC checks alone`, async () => {
  const { inspectionZip } = await import("./inspection-zip-fixtures");
  const bytes = inspectionZip(unzipSync(legacy()), kind === "truncated" ? { truncate: true } : { tail: new Uint8Array([19,55]) });
  await expect(inspect(bytes)).rejects.toThrow("deflate");
});
test("streaming descriptor corruption is rejected before parsing geometry", async () => {
  const { inspectionZip } = await import("./inspection-zip-fixtures");
  const bytes = inspectionZip(unzipSync(legacy()), { streaming: true });
  const view = new DataView(bytes.buffer);
  for (let index = 0; index < bytes.length - 4; index++) if (view.getUint32(index,true) === 0x08074b50) { bytes[index+4] ^= 1; break; }
  await expect(inspect(bytes)).rejects.toThrow("descriptor");
});
test("overlapping ZIP local entries are rejected", async () => {
  const bytes = legacy(), view = new DataView(bytes.buffer), central: number[] = [];
  for (let index = 0; index < bytes.length - 46; index++) if (view.getUint32(index,true) === 0x02014b50) central.push(index);
  view.setUint32(central[1]+42,view.getUint32(central[0]+42,true),true);
  await expect(inspect(bytes)).rejects.toThrow("Overlapping");
});
test("actual inflated limits apply even when declared sizes lie", async () => {
  const { inspectionZip } = await import("./inspection-zip-fixtures");
  const entries = unzipSync(legacy()); entries["3D/3dmodel.model"] = new Uint8Array(16e6+1).fill(32);
  const bytes = inspectionZip(entries, { lieAboutSize: true });
  await expect(inspect(bytes)).rejects.toThrow("actual inspection size limit");
});


test("duplicate human names keep distinct internal geometries and occurrence identities", async () => {
  const model = `<model xmlns="${CORE}"><resources><object id="1" name="same">${triangle}</object><object id="2" name="same">${triangle.replace('x="10"','x="30"')}</object></resources><build><item objectid="1"/><item objectid="2" transform="1 0 0 0 1 0 0 0 1 100 0 0"/></build></model>`;
  const result = await inspect(legacy(model));
  expect(result.positions.length).toBe(2);
  expect(new Set(result.views[0].occurrences.map((occurrence: { label: string }) => occurrence.label)).size).toBe(2);
  expect(result.views[0].bounds).toEqual([0,0,0,130,20,0]);
});


test("a megabyte compressed expansion bomb is bounded and leaves the reader usable", async () => {
  const { inspectionZip } = await import("./inspection-zip-fixtures");
  const chunks: Uint8Array[] = [], block = new Uint8Array(1024 * 1024);
  const compressor = new Deflate({ level: 1 }, chunk => chunks.push(chunk));
  for (let index = 0; index < 1200; index++) compressor.push(block, index === 1199);
  const compressed = new Uint8Array(chunks.reduce((size,chunk) => size + chunk.length,0)); let position = 0;
  for (const chunk of chunks) { compressed.set(chunk,position); position += chunk.length; }
  expect(compressed.length).toBeGreaterThan(1e6);
  const bytes = inspectionZip(unzipSync(legacy()), { lieAboutSize: true, compressedModel: compressed });
  await expect(inspect(bytes)).rejects.toThrow("actual inspection size limit");
  expect((await inspect(legacy())).objects).toBe(1);
}, 120000);
test("legacy malformed plate metadata falls back to a labelled complete build view", async () => {
  const bytes = legacy(undefined, { "Metadata/model_settings.config": strToU8('<config><plate><model_instance><metadata key="object_id" value="1"/></model_instance></plate></config>') });
  const model = await inspect(bytes); expect(model.views.length).toBe(1); expect(model.notice).toContain("Plate grouping could not be read");
});
