import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser } from "playwright";
import { unzipSync, strFromU8 } from "fflate";
import { serveDist } from "../dev";
import { composeProfile, defaultPicks, INDEX_URL, type ProfileIndex } from "../src/profiles";
import type { AuditDocument } from "../src/audit";
import { uniformFixtureUrl } from "./uniform-fixtures";

const sourceFiles = [...new Bun.Glob("src/**/*.ts").scanSync({ cwd: ".", dot: true })]
  .map(path => path.replaceAll("\\", "/"));
sourceFiles.push("build.ts", "bun.lock", "node_modules/manifold-3d/manifold.wasm");
const sourceManifest = await Promise.all(sourceFiles.sort().map(async path =>
  Bun.SHA256.hash(await Bun.file(path).bytes(), "hex") + "  " + path + "\n"));
const sourceDigest = Bun.SHA256.hash(sourceManifest.join(""), "hex");

const catalogue: ProfileIndex = await Bun.file(INDEX_URL).json();
const profile = composeProfile(catalogue, defaultPicks(catalogue, "Bambu Lab P2S 0.4 nozzle"));
let browser: Browser;
let server: ReturnType<typeof serveDist>;
beforeAll(async () => {
  const result = await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited;
  if (result) throw new Error("Production build failed before audited-download tests");
  server = serveDist(0); browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

for (const mode of ["uniform", "mixed", "rows"] as const) test(`${mode} browser download includes a complete audit manifest bound to the real archive`, async () => {
  const page = await browser.newPage();
  try {
    await page.addInitScript(configBase64 => localStorage.setItem("can-you-dig-it.profile", JSON.stringify({ v: 2, name: "audit-p2s.3mf", configBase64 })), Buffer.from(profile).toString("base64"));
    const address = `http://localhost:${server.port}/index.html`;
    const shared = { w: "600", d: "520", h: "400", front: "0", base: "flat" };
    const url = mode === "uniform" ? uniformFixtureUrl(`${address}#${new URLSearchParams(shared)}`, { style: "flat", tiers: 1, lanesWide: 1, length: 240 })
      : mode === "mixed" ? `${address}#${new URLSearchParams({ ...shared, v: "4", mode, shareWalls: "on", stacks: JSON.stringify([
        { canDiameter: 66, canHeight: 122.5, depth: 240, tiers: 2, cascade: false },
        { canDiameter: 66, canHeight: 170, depth: 240, tiers: 2, cascade: false },
      ]) })}` : `${address}#${new URLSearchParams({ ...shared, v: "5", mode, shareWalls: "off", topCover: "on", rows: JSON.stringify([
        { lanes: [{ canDiameter: 66, canHeight: 122.5, depth: 240, slope: 3, lipGap: 5 }], repeat: 2, rowHeight: "auto", rowSpan: "auto", alignment: "centre", rearLoad: false },
      ]) })}`;
    await page.goto(url);
    await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
    await page.waitForFunction(() => !/recalculating/i.test(document.getElementById("estimateDetails")?.textContent ?? "recalculating"));
    const designLink = await page.evaluate(() => location.hash);
    const download = page.waitForEvent("download"); await page.click("#dl3mf");
    const stream = await (await download).createReadStream();
    if (!stream) throw new Error("Audited browser download has no stream");
    const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const files = unzipSync(Buffer.concat(chunks));
    expect(files["Metadata/can-you-dig-it.audit.json"]).toBeDefined();
    expect(files["Metadata/project_settings.config"]).toEqual(new Uint8Array(profile));
    const manifest = JSON.parse(strFromU8(files["Metadata/can-you-dig-it.audit.json"])) as AuditDocument;
    expect(manifest.format).toBe("can-you-dig-it/audit"); expect(manifest.version).toBe(1);
    expect(manifest.build.mode).toBe(mode);
    expect(manifest.context).toEqual({ shelf: { w: 600, d: 520, h: 400, front: 0 }, measuredCans: [], generator: { name: "can-you-dig-it", sourceDigest } });
    const model = strFromU8(files["3D/3dmodel.model"]);
    const objectIdentifiers = [...model.matchAll(/<object id="(\d+)"/g)].map(match => Number(match[1]));
    expect(manifest.printCopies.map(copy => copy.objectId)).toEqual(objectIdentifiers);
    expect(manifest.printCopies.length).toBe(manifest.sources.reduce((total, source) => total + source.quantity, 0));
    expect(manifest.occurrences.length).toBe(manifest.printCopies.length);
    for (const source of manifest.sources) {
      expect(manifest.occurrences.filter(copy => copy.sourceId === source.id).length).toBe(source.quantity);
      expect(manifest.printCopies.filter(copy => copy.sourceId === source.id).length).toBe(source.quantity);
    }
    expect(manifest.integrity.map(entry => entry.member)).toEqual(["3D/3dmodel.model", "Metadata/model_settings.config", "Metadata/project_settings.config"]);
    for (const member of manifest.integrity) {
      expect(member.algorithm).toBe("SHA-256");
      const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(files[member.member]).buffer);
      expect(member.digest).toBe([...new Uint8Array(digest)].map(value => value.toString(16).padStart(2,"0")).join(""));
    }
    if (mode === "mixed") expect(manifest.sources.some(source => source.definition.kind === "shared-divider")).toBe(true);
    if (mode === "rows") expect(manifest.sources.some(source => source.definition.kind === "row-transition")).toBe(true);
    expect(await page.evaluate(() => location.hash)).toBe(designLink);
    expect(await page.isDisabled("#dl3mf")).toBe(false);
  } finally { await page.close(); }
}, 120000);
