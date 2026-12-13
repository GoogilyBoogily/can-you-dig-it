import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { unzipSync, zipSync, strFromU8, strToU8 } from "fflate";
import { serveDist } from "../dev";
import { uniformFixtureUrl } from "./uniform-fixtures";
import { DEFAULTS, solve } from "../src/geometry";
import { createAuditAssembly } from "../src/audit";
import { auditedThreeMf, packPlan, type MeshData } from "../src/export";

let browser: Browser;
let server: ReturnType<typeof serveDist>;
let address: string;
beforeAll(async () => {
  if (await Bun.spawn(["bun","run","build.ts"], { stdout: "ignore", stderr: "inherit" }).exited) throw new Error("Import UI build failed");
  server = serveDist(0); address = `http://localhost:${server.port}/index.html`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });
async function ready(page: Page) {
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  await page.waitForFunction(() => !/recalculating/i.test(document.getElementById("estimateDetails")?.textContent ?? "recalculating"));
}
async function download(page: Page) {
  const completed = page.waitForEvent("download"); await page.click("#dl3mf");
  const stream = await (await completed).createReadStream(); if (!stream) throw new Error("No download stream");
  const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return new Uint8Array(Buffer.concat(chunks));
}
async function open(page: Page) {
  if (!await page.locator("#viewer-inspect").evaluate(element => (element as HTMLDetailsElement).open)) await page.locator("#viewer-inspect > summary").click();
  await page.click("#inspectFileOpen"); await page.waitForSelector("#fileInspection[open]");
}
async function load(page: Page, bytes: Uint8Array, name: string) {
  await page.setInputFiles("#inspectionFile", { name, mimeType: "model/3mf", buffer: Buffer.from(bytes) });
  await page.waitForFunction(name => document.getElementById("inspectionFileStatus")!.textContent!.startsWith(`Loaded ${name}.`), name);
}
function uniformUrl() { return uniformFixtureUrl(`${address}#w=600&d=520&h=400&base=flat`, { style: "flat", tiers: 1, lanesWide: 1, length: 240 }); }
for (const mode of ["uniform","mixed","rows"] as const) test(`${mode} exported geometry imports into independent Inspect without changing the design or downloads`, async () => {
  const page = await browser.newPage();
  try {
    const shared = { w: "600", d: "520", h: "400", front: "0", base: "flat" };
    const url = mode === "uniform" ? uniformUrl() : mode === "mixed" ? `${address}#${new URLSearchParams({ ...shared, v: "4", mode, shareWalls: "on", stacks: JSON.stringify([
      { canDiameter: 66, canHeight: 122.5, depth: 240, tiers: 2, cascade: false }, { canDiameter: 66, canHeight: 170, depth: 240, tiers: 2, cascade: false },
    ]) })}` : `${address}#${new URLSearchParams({ ...shared, v: "5", mode, shareWalls: "off", topCover: "on", rows: JSON.stringify([
      { lanes: [{ canDiameter: 66, canHeight: 122.5, depth: 240, slope: 3, lipGap: 5 }], repeat: 2, rowHeight: "auto", rowSpan: "auto", alignment: "centre", rearLoad: false },
    ]) })}`;
    await page.goto(url); await ready(page);
    const initial = await page.evaluate(() => ({ hash: location.hash, profile: localStorage.getItem("can-you-dig-it.profile"), form: [...new FormData(document.getElementById("form") as HTMLFormElement)] }));
    const before = await download(page); await open(page); await load(page, before, `${mode}-saved.3mf`);
    expect(await page.locator("#inspectionFileView option:checked").textContent()).toBe("Recorded assembly");
    expect(await page.textContent("#inspectionFileScope")).toContain("hashes verified");
    const duplicateIds = await page.evaluate(() => { const identifiers = [...document.querySelectorAll("[id]")].map(element => element.id); return identifiers.filter((identifier,index) => identifiers.indexOf(identifier) !== index); });
    expect(duplicateIds).toEqual([]);
    await page.selectOption("#inspectionFileView", "0");
    expect(await page.textContent("#inspectionFileBounds")).toContain("File print coordinates");
    await page.click("#fileInspectionClose");
    expect(await page.locator("#inspectFileOpen").evaluate(element => document.activeElement === element)).toBe(true);
    expect(await page.evaluate(() => ({ hash: location.hash, profile: localStorage.getItem("can-you-dig-it.profile"), form: [...new FormData(document.getElementById("form") as HTMLFormElement)] }))).toEqual(initial);
    const after = unzipSync(await download(page)), original = unzipSync(before);
    expect(Object.keys(after)).toEqual(Object.keys(original));
    for (const member of Object.keys(original)) expect(after[member]).toEqual(original[member]);
  } finally { await page.close(); }
}, 120000);

async function cubeArchive() {
  const options = { ...DEFAULTS, length: 200, tiers: 1, lanesWide: 1, cascade: false, cover: false, slope: 0 };
  const build = { mode: "uniform" as const, options, derived: solve(options) }, context = { shelf: null, measuredCans: [], generator: { name: "can-you-dig-it" as const, sourceDigest: null } };
  const cube: MeshData = { name: "cube", pos: new Float32Array([0,0,0,10,0,0,10,20,0,0,20,0,0,0,30,10,0,30,10,20,30,0,20,30]),
    idx: new Uint32Array([0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]), bbox: [0,0,0,10,20,30] };
  const assembly = createAuditAssembly(build, context), plan = packPlan(assembly.sources.map(source => ({ mesh: { ...cube, name: source.id }, qty: source.quantity })), [256,256,256], 3);
  const members = unzipSync(await auditedThreeMf(plan, [256,256,256], build, context));
  const document = JSON.parse(strFromU8(members["Metadata/can-you-dig-it.audit.json"]));
  for (const occurrence of document.occurrences) { occurrence.pose.rotate = [90,0,90]; occurrence.pose.translate = [100,200,300]; }
  members["Metadata/can-you-dig-it.audit.json"] = strToU8(JSON.stringify(document));
  return zipSync(members);
}
test("file Inspect renders recorded poses and picks actual transformed surface coordinates", async () => {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  try {
    await page.goto(uniformUrl()); await ready(page); await open(page); await load(page, await cubeArchive(), "known-poses.3mf");
    await page.selectOption("#importViewer-inspect-part", { index: 1 });
    const scope = page.locator("#fileInspection");
    await scope.getByRole("button", { name: "Isolate selected", exact: true }).click();
    await scope.getByRole("button", { name: "Inspect front", exact: true }).click();
    expect(await scope.locator(".inspection-bounds").textContent()).toContain("X 30.000 × Y 10.000 × Z 20.000 mm");
    await page.selectOption("#importViewer-inspect-action", "surface");
    const canvas = page.locator("#importViewer canvas"); await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!; await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    expect(await scope.locator(".inspection-measurement").textContent()).toContain("100.000, 205.000, 310.000");
  } finally { await page.close(); }
}, 120000);
test("failed import retains the previous file and explicit fallback never accepts stale assembly", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(uniformUrl()); await ready(page); const saved = await download(page); await open(page); await load(page, saved, "working.3mf");
    const altered = unzipSync(saved); altered["3D/3dmodel.model"] = strToU8(strFromU8(altered["3D/3dmodel.model"]).replace("</resources>","</resources>\n"));
    await page.setInputFiles("#inspectionFile", { name: "changed.3mf", mimeType: "model/3mf", buffer: Buffer.from(zipSync(altered)) });
    await page.waitForFunction(() => document.getElementById("inspectionFileStatus")!.textContent!.includes("hash mismatch"));
    expect(await page.textContent("#inspectionFileName")).toBe("working.3mf");
    expect(await page.locator("#inspectionFileView option:checked").textContent()).toBe("Recorded assembly");
    await page.click("#inspectionFileFallback");
    await page.waitForFunction(() => document.getElementById("inspectionFileStatus")!.textContent!.startsWith("Loaded changed.3mf."));
    expect(await page.textContent("#inspectionFileScope")).toContain("explicitly requested");
    expect(await page.locator("#inspectionFileView option").allTextContents()).not.toContain("Recorded assembly");
    expect(await page.locator("#inspectionFileExplode").isHidden()).toBe(true);
  } finally { await page.close(); }
}, 120000);

async function delayedFileReads(page: Page) {
  await page.addInitScript(() => {
    const original = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      if (this.name !== "slow.3mf") return original.call(this);
      return original.call(this).then(bytes => new Promise<ArrayBuffer>(resolve => {
        (window as any).inspectionReadBlocked = true;
        (window as any).releaseInspectionRead = () => resolve(bytes);
      }));
    };
  });
}
test("a late file read cannot replace a newer valid inspection", async () => {
  const page = await browser.newPage();
  try {
    await delayedFileReads(page); await page.goto(uniformUrl()); await ready(page); await open(page);
    const bytes = await cubeArchive();
    await page.setInputFiles("#inspectionFile", { name: "slow.3mf", mimeType: "model/3mf", buffer: Buffer.from(bytes) });
    await page.waitForFunction(() => (window as any).inspectionReadBlocked);
    await load(page, bytes, "newer.3mf");
    const cancelled = page.waitForEvent("console", message => message.type() === "info" && message.text().includes("Cancelled inspection import: slow.3mf"));
    await page.evaluate(() => (window as any).releaseInspectionRead()); await cancelled;
    expect(await page.textContent("#inspectionFileName")).toBe("newer.3mf");
    expect(await page.textContent("#inspectionFileStatus")).toContain("Loaded newer.3mf.");
  } finally { await page.close(); }
}, 120000);
test("closing and reopening cancels an old read without committing its file", async () => {
  const page = await browser.newPage();
  try {
    await delayedFileReads(page); await page.goto(uniformUrl()); await ready(page); await open(page);
    await page.setInputFiles("#inspectionFile", { name: "slow.3mf", mimeType: "model/3mf", buffer: Buffer.from(await cubeArchive()) });
    await page.waitForFunction(() => (window as any).inspectionReadBlocked);
    await page.click("#fileInspectionClose"); await open(page);
    const cancelled = page.waitForEvent("console", message => message.type() === "info" && message.text().includes("Cancelled inspection import: slow.3mf"));
    await page.evaluate(() => (window as any).releaseInspectionRead()); await cancelled;
    expect(await page.locator("#inspectionFileContent").isHidden()).toBe(true);
    expect(await page.textContent("#inspectionFileStatus")).toBe("Choose a file to inspect its geometry.");
  } finally { await page.close(); }
}, 120000);
test("normal hash navigation and builds do not replace the imported file", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(uniformUrl()); await ready(page); await open(page); await load(page, await cubeArchive(), "independent.3mf");
    const bounds = await page.textContent("#inspectionFileBounds");
    const replacement = uniformFixtureUrl(`${address}#w=600&d=600&h=400&base=flat`, { style: "flat", tiers: 1, lanesWide: 1, length: 250 });
    await page.evaluate(fragment => { location.hash = fragment; }, new URL(replacement).hash);
    await page.waitForFunction(() => (document.querySelector('[name="d"]') as HTMLInputElement).value === "600"); await ready(page);
    expect(await page.locator("#fileInspection").evaluate(element => (element as HTMLDialogElement).open)).toBe(true);
    expect(await page.textContent("#inspectionFileName")).toBe("independent.3mf");
    expect(await page.textContent("#inspectionFileBounds")).toBe(bounds);
    await page.click("#fileInspectionClose");
    const result = JSON.parse(strFromU8(unzipSync(await download(page))["Metadata/can-you-dig-it.audit.json"]));
    expect(result.build.options.length).toBe(250);
  } finally { await page.close(); }
}, 120000);


test("geometry failures offer no ineffective audit fallback", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(uniformUrl()); await ready(page); await open(page);
    await page.setInputFiles("#inspectionFile", { name: "broken.3mf", mimeType: "model/3mf", buffer: Buffer.from("not a ZIP") });
    await page.waitForFunction(() => document.getElementById("inspectionFileStatus")!.textContent!.startsWith("Could not inspect broken.3mf:"));
    expect(await page.locator("#inspectionFileFallback").isHidden()).toBe(true);
    expect(await page.locator("#inspectionFileContent").isHidden()).toBe(true);
  } finally { await page.close(); }
}, 120000);


test("same-named imported objects remain individually selectable", async () => {
  const page = await browser.newPage();
  try {
    const namespace = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02";
    const mesh = '<mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="0" y="20" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh>';
    const members = { "_rels/.rels": strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="root" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>'),
      "3D/3dmodel.model": strToU8(`<model xmlns="${namespace}"><resources><object id="1" name="same">${mesh}</object><object id="2" name="same">${mesh.replace('x="10"','x="30"')}</object></resources><build><item objectid="1"/><item objectid="2" transform="1 0 0 0 1 0 0 0 1 100 0 0"/></build></model>`) };
    await page.goto(uniformUrl()); await ready(page); await open(page); await load(page, zipSync(members), "same-names.3mf");
    await page.selectOption("#importViewer-inspect-part", { index: 2 });
    expect(await page.locator("#fileInspection .inspection-bounds").textContent()).toContain("X 30.000 × Y 20.000 × Z 0.000 mm");
  } finally { await page.close(); }
}, 120000);

test("repeated file inspection reuses its context and releases geometry buffers", async () => {
  const page = await browser.newPage();
  try {
    await page.addInitScript(`(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      const contexts = new Map();
      HTMLCanvasElement.prototype.getContext = function(...arguments_) {
        const context = original.apply(this, arguments_);
        if (context && (arguments_[0] === "webgl" || arguments_[0] === "webgl2") && !contexts.has(context)) {
          const buffers = new Set(), create = context.createBuffer.bind(context), remove = context.deleteBuffer.bind(context);
          context.createBuffer = () => { const buffer = create(); if (buffer) buffers.add(buffer); return buffer; };
          context.deleteBuffer = buffer => { buffers.delete(buffer); return remove(buffer); };
          contexts.set(context, { canvas: this, buffers });
        }
        return context;
      };
      window.importResourceCounts = () => ({ contexts: contexts.size, buffers: [...contexts.values()].find(value => value.canvas.parentElement?.id === "importViewer")?.buffers.size ?? 0 });
    })();`);
    await page.goto(uniformUrl()); await ready(page);
    const bytes = await cubeArchive(); let baseline: unknown;
    for (let index = 0; index < 4; index++) {
      await open(page); await load(page, bytes, `cycle-${index}.3mf`);
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      await page.click("#fileInspectionClose");
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const resources = await page.evaluate(() => (window as any).importResourceCounts());
      if (index === 0) baseline = resources;
      else expect(resources).toEqual(baseline);
      expect(resources.contexts).toBe(2);
    }
  } finally { await page.close(); }
}, 120000);


test("large imported previews sample display copies while keeping full inventory and envelope", async () => {
  const page = await browser.newPage();
  try {
    const namespace = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02";
    const mesh = '<mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="0" y="20" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh>';
    const items = Array.from({ length: 40001 }, (_, index) => `<item objectid="1" transform="1 0 0 0 1 0 0 0 1 ${index} 0 0"/>`).join("");
    const members = { "_rels/.rels": strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="root" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>'),
      "3D/3dmodel.model": strToU8(`<model xmlns="${namespace}"><resources><object id="1">${mesh}</object></resources><build>${items}</build></model>`) };
    await page.goto(uniformUrl()); await ready(page); await open(page); await load(page, zipSync(members), "many-copies.3mf");
    expect(await page.textContent("#inspectionFileCoverage")).toContain("13,334 of 40,001");
    expect(await page.textContent("#inspectionFileCoverage")).toContain("sampled preview");
    expect(await page.textContent("#inspectionFileInventory")).toContain("40,001 build objects");
    expect(await page.textContent("#inspectionFileBounds")).toContain("40010.000 × 20.000 × 0.000");
  } finally { await page.close(); }
}, 120000);
