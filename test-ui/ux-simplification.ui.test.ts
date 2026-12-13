import { uniformFixtureUrl } from "./uniform-fixtures";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { serveDist } from "../dev";
import { INDEX_URL, defaultPicks, type ProfileIndex } from "../src/profiles";
import type { IndependentRowRequest } from "../src/model";
import type { Req } from "../src/worker";

type SimplificationWindow = Window & {
  simplificationRequests: Req[];
  simplificationBounds: number[][];
  holdSimplificationEstimate: boolean;
  releaseSimplificationEstimate?: () => void;
};
let browser: Browser;
let server: ReturnType<typeof serveDist>;
let address: string;
const catalogue: ProfileIndex = await Bun.file(INDEX_URL).json();
const lane = { canDiameter: 66, canHeight: 122.5, depth: 240, slope: 3, lipGap: 5 };
const row = (repeat = 1): IndependentRowRequest => ({ lanes: [lane, { ...lane }], repeat, rowHeight: "auto", rowSpan: "auto", alignment: "centre", rearLoad: false });
const profileConfig = (volume = [180, 180, 180]) => strToU8(`\uFEFF${JSON.stringify({ printable_area: ["0x0", `${volume[0]}x0`, `${volume[0]}x${volume[1]}`, `0x${volume[1]}`], printable_height: String(volume[2]), filament_density: ["1.27"], custom_setting: "preserve exact original bytes" }, null, 2)}\n`);
const profileFile = (config: Uint8Array, name = "custom.3mf") => ({ name, mimeType: "model/3mf", buffer: Buffer.from(zipSync({ "3D/3dmodel.model": strToU8("<model/>"), "Metadata/project_settings.config": config })) });
const savedProfile = (config: Uint8Array) => JSON.stringify({ v: 2, name: "saved.3mf", configBase64: Buffer.from(config).toString("base64") });

beforeAll(async () => {
  const exitCode = await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited;
  if (exitCode !== 0) throw new Error("build.ts failed");
  server = serveDist(0); address = `http://localhost:${server.port}/index.html`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

function link(mode = "uniform", fields: Record<string, string> = {}) {
  const parameters = { w: "500", d: "260", h: "500", front: "0", cascade: "off", cover: "on", left: "none", right: "none", ...fields };
  if (mode === "mixed") Object.assign(parameters, { v: "3", mode, stacks: JSON.stringify([{ ...lane, tiers: 1 }, { ...lane, tiers: 1 }]) });
  if (mode === "rows") Object.assign(parameters, { v: "5", mode, rows: JSON.stringify([row()]), shareWalls: "off", topCover: "on", base: "flat" });
  const url = `${address}#${new URLSearchParams({ ...parameters, ...fields })}`;
  return mode === "uniform" ? uniformFixtureUrl(url, { style: "flat", tiers: 5, lanesWide: 3, length: 220 }) : url;
}
async function instrument(page: Page, saved?: string) {
  await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
  await page.addInitScript(saved => {
    if (saved) localStorage.setItem("can-you-dig-it.profile", saved);
    const state = window as unknown as SimplificationWindow;
    state.simplificationRequests = []; state.simplificationBounds = []; state.holdSimplificationEstimate = false;
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      override postMessage(message: unknown, transferOrOptions: Transferable[] | StructuredSerializeOptions = []) {
        state.simplificationRequests.push(structuredClone(message) as Req);
        if (Array.isArray(transferOrOptions)) super.postMessage(message, transferOrOptions);
        else super.postMessage(message, transferOrOptions);
      }
      override set onmessage(callback: ((this: Worker, event: MessageEvent) => unknown) | null) {
        super.onmessage = event => {
          if (!callback) return;
          if (event.data.type === "built") state.simplificationBounds = event.data.plan.placements.map((placement: { bbox: number[] }) => placement.bbox);
          if (event.data.type === "estimated" && state.holdSimplificationEstimate) {
            state.holdSimplificationEstimate = false;
            state.releaseSimplificationEstimate = () => { delete state.releaseSimplificationEstimate; callback.call(this, event); };
          } else callback.call(this, event);
        };
      }
    };
  }, saved);
}
async function ready(page: Page) {
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90_000 });
  await page.waitForFunction(() => !document.getElementById("status")!.classList.contains("busy")
    && !/recalculating/i.test(document.getElementById("estimateDetails")?.textContent ?? "recalculating"), null, { timeout: 90_000 });
}
async function volume(page: Page, dimensions: number[]) {
  for (const [axis, dimension] of dimensions.entries()) await page.locator(`[name='${["bedX", "bedY", "bedZ"][axis]}']`).fill(String(dimension));
}
async function warning(page: Page, dimensions: number[], loaded: number[]) {
  const text = await page.locator("#setupVolumeWarning").textContent();
  expect(text).toContain(`Custom build volume: ${dimensions.join(" × ")} mm`);
  expect(text).toContain(`Loaded print settings specify ${loaded.join(" × ")} mm`);
  expect(await page.locator("#setupVolumeWarning").isHidden()).toBe(false);
  expect(await page.locator("#printVolumeWarning").textContent()).toBe(text);
  expect(await page.locator("#printVolumeWarning").getAttribute("hidden")).toBeNull();
}
async function noWarning(page: Page) {
  for (const selector of ["#setupVolumeWarning", "#printVolumeWarning"]) {
    expect(await page.locator(selector).getAttribute("hidden")).not.toBeNull();
    expect(await page.locator(selector).textContent()).toBe("");
  }
}

for (const mode of ["uniform", "mixed", "rows"]) test(`${mode} custom volume controls real packing while exported profile bytes remain unchanged`, async () => {
  const page = await browser.newPage();
  const config = profileConfig();
  try {
    await instrument(page); await page.goto(link(mode)); await ready(page);
    expect(await page.getByRole("combobox", { name: "Organizer layout", exact: true }).inputValue()).toBe(mode);
    await page.setInputFiles("#profileIn", profileFile(config)); await ready(page); await noWarning(page);
    await volume(page, [300, 300, 300]); await ready(page); await warning(page, [300, 300, 300], [180, 180, 180]);
    expect(await page.locator("#dlstl").isEnabled()).toBe(true);
    const observed = await page.evaluate(() => {
      const state = window as unknown as SimplificationWindow;
      const request = state.simplificationRequests.filter(request => ["build", "build-mixed", "build-rows"].includes(request.type)).at(-1)!;
      const bed = request.type === "build" ? request.options.bed : request.type === "build-mixed" || request.type === "build-rows" ? request.layout.request.shared.bed : [];
      return { bed, bounds: state.simplificationBounds };
    });
    expect(observed.bed).toEqual([300, 300, 300]);
    expect(observed.bounds.length).toBeGreaterThan(0);
    expect(observed.bounds.some(bounds => bounds[3]! > 180 || bounds[4]! > 180)).toBe(true);
    for (const bounds of observed.bounds) for (let axis = 0; axis < 3; axis++) {
      expect(bounds[axis]!).toBeGreaterThanOrEqual(axis === 2 ? -0.0001 : 3 - 0.0001);
      expect(bounds[axis + 3]!).toBeLessThanOrEqual(axis === 2 ? 300.0001 : 297.0001);
    }
    const completed = page.waitForEvent("download"); await page.click("#dl3mf");
    const stream = await (await completed).createReadStream(); if (!stream) throw new Error("3MF download has no stream");
    const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const files = unzipSync(new Uint8Array(Buffer.concat(chunks)));
    expect(Buffer.from(files["Metadata/project_settings.config"]!)).toEqual(Buffer.from(config));
    expect(strFromU8(files["3D/3dmodel.model"]!)).toContain("<vertex ");
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("can-you-dig-it.profile")!).configBase64);
    expect(stored).toBe(Buffer.from(config).toString("base64"));
    expect(new URL(page.url()).hash).toContain("bedX=300");
    await warning(page, [300, 300, 300], [180, 180, 180]);
  } finally { await page.close(); }
}, 180_000);

test("row details retain physical identities, keyboard focus and scroll across passive estimates", async () => {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    try {
      await instrument(page); await page.goto(link("rows", { rows: JSON.stringify([row(3)]), h: "800" })); await ready(page);
      const disclosure = page.locator("#rowDetails");
      expect(await disclosure.evaluate(element => (element as HTMLDetailsElement).open)).toBe(false);
      expect(await page.locator("#summary .custom-row-result").first().isVisible()).toBe(false);
      expect(await page.locator("#dl3mf").isVisible()).toBe(true);
      await page.selectOption("#pickPrinter", "Bambu Lab P2S"); await ready(page);
      await page.evaluate(() => { (window as unknown as SimplificationWindow).holdSimplificationEstimate = true; });
      await page.check("#pickTranslucent");
      await page.waitForFunction(() => !!(window as unknown as SimplificationWindow).releaseSimplificationEstimate);
      const heading = page.getByText("Details for each row", { exact: true });
      await heading.focus(); await page.keyboard.press("Enter");
      const titles = await page.locator("#rowDetails .custom-row-result > h3").allTextContents();
      expect(titles).toEqual(["Level 3 · Row 1, copy 3 of 3", "Level 2 · Row 1, copy 2 of 3", "Level 1 · Row 1, copy 1 of 3"]);
      expect(await page.locator("#rowDetails").textContent()).toContain("Lane 2");
      const before = await page.evaluate(() => ({ document: scrollY, print: document.getElementById("printSection")!.scrollTop }));
      expect(width > 760 ? before.print : before.document).toBeGreaterThan(0);
      await page.evaluate(() => (window as unknown as SimplificationWindow).releaseSimplificationEstimate!()); await ready(page);
      expect(await disclosure.evaluate(element => (element as HTMLDetailsElement).open)).toBe(true);
      expect(await heading.evaluate(element => element === document.activeElement)).toBe(true);
      expect(await page.evaluate(() => ({ document: scrollY, print: document.getElementById("printSection")!.scrollTop }))).toEqual(before);
    } finally { await page.close(); }
  }
}, 180_000);

test("volume comparison handles ordered axes, fractional and invalid input without changing override policy", async () => {
  const page = await browser.newPage();
  const loaded = [256, 250, 240];
  try {
    await instrument(page, savedProfile(profileConfig(loaded))); await page.goto(link("uniform", { bedX: "300", bedY: "251", bedZ: "241" })); await ready(page);
    await warning(page, [300, 251, 241], loaded);
    for (const dimensions of [[255.5, 250, 240], [256, 249.5, 240], [256, 250, 239.5], [250, 256, 240], [256, 250, 241]]) {
      await volume(page, dimensions); await warning(page, dimensions, loaded);
    }
    await volume(page, loaded); await noWarning(page);
    await volume(page, [300, 250, 240]); await warning(page, [300, 250, 240], loaded);
    await page.locator("[name='canD']").fill("");
    await warning(page, [300, 250, 240], loaded);
    expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
    await page.locator("[name='bedY']").fill(""); await noWarning(page);
    await page.locator("[name='bedY']").fill("1001"); await noWarning(page);
    await page.locator("[name='bedY']").fill("250"); await warning(page, [300, 250, 240], loaded);
    await page.locator("[name='canD']").fill("66"); await ready(page);
    await page.setInputFiles("#profileIn", { name: "bad.3mf", mimeType: "model/3mf", buffer: Buffer.from("not a zip") });
    await page.waitForFunction(() => document.getElementById("status")!.textContent!.includes("Couldn't read that 3MF"));
    await warning(page, [300, 250, 240], loaded);
    await page.click("#profileClear"); await noWarning(page);
    expect(await page.locator("[name='bedX']").inputValue()).toBe("300");
    await page.setInputFiles("#profileIn", profileFile(strToU8('{"filament_density":["1.4"],"custom_setting":"no volume"}'), "no-bed.3mf")); await ready(page);
    await noWarning(page); expect(await page.locator("#profileNow").textContent()).toContain("gives no bed size");
    expect(await page.locator("[name='bedX']").inputValue()).toBe("300");
    await page.setInputFiles("#profileIn", profileFile(profileConfig(loaded))); await ready(page); await noWarning(page);
    expect(await page.locator("[name='bedX']").inputValue()).toBe("256");
    await page.evaluate(fragment => new Promise<void>(resolve => { window.addEventListener("hashchange", () => resolve(), { once: true }); location.hash = fragment; }), new URL(link("uniform", { bedX: "300", bedY: "250", bedZ: "240" })).hash);
    await ready(page); await warning(page, [300, 250, 240], loaded);
    await page.selectOption("#pickPrinter", "Bambu Lab P2S"); await ready(page); await noWarning(page);
    expect(await page.locator("[name='bedX']").inputValue()).toBe("256");
  } finally { await page.close(); }
}, 180_000);

test("restored saved bed clears the provisional startup comparison before the catalogue arrives", async () => {
  const page = await browser.newPage();
  let releaseCatalogue!: () => void;
  const catalogueHeld = new Promise<void>(resolve => { releaseCatalogue = resolve; });
  try {
    await instrument(page, savedProfile(profileConfig()));
    await page.route(`**/${INDEX_URL}`, async route => { await catalogueHeld; await route.continue(); });
    await page.goto(`${address}#w=500&d=260&h=500&front=0&cascade=off&cover=on&left=none&right=none`);
    await page.waitForSelector("#confirmUniform:not([hidden])");
    expect(await page.isDisabled("#dl3mf")).toBe(true);
    await page.click("#confirmUniform"); await ready(page);
    expect(await page.locator("#pickPrinter option").count()).toBe(1);
    for (const axis of ["bedX", "bedY", "bedZ"]) expect(await page.locator(`[name='${axis}']`).inputValue()).toBe("180");
    await noWarning(page);
  } finally { releaseCatalogue(); await page.close(); }
}, 180_000);

test("explicit startup volume is compared with saved settings before the catalogue arrives", async () => {
  const page = await browser.newPage();
  let releaseCatalogue!: () => void;
  const catalogueHeld = new Promise<void>(resolve => { releaseCatalogue = resolve; });
  try {
    await instrument(page, savedProfile(profileConfig()));
    await page.route(`**/${INDEX_URL}`, async route => { await catalogueHeld; await route.continue(); });
    await page.goto(link("uniform", { bedX: "300", bedY: "300", bedZ: "300" }));
    await ready(page);
    expect(await page.locator("#pickPrinter option").count()).toBe(1);
    await warning(page, [300, 300, 300], [180, 180, 180]);
    releaseCatalogue();
    await page.waitForFunction(() => (document.getElementById("pickPrinter") as HTMLSelectElement).options.length > 1);
    await warning(page, [300, 300, 300], [180, 180, 180]);
  } finally { releaseCatalogue(); await page.close(); }
}, 180_000);

test("pending incoming printer settings keep their existing notice and replace provisional comparisons", async () => {
  const page = await browser.newPage();
  let releaseCatalogue!: () => void;
  const catalogueHeld = new Promise<void>(resolve => { releaseCatalogue = resolve; });
  try {
    await instrument(page, savedProfile(profileConfig()));
    await page.route(`**/${INDEX_URL}`, async route => { await catalogueHeld; await route.continue(); });
    const picks = defaultPicks(catalogue, "Bambu Lab P2S 0.4 nozzle");
    await page.goto(link("uniform", { bedX: "300", bedY: "300", bedZ: "300", machine: picks.machine, process: picks.process, filament: picks.filament }));
    await page.waitForFunction(() => !document.getElementById("results")!.hidden);
    await noWarning(page);
    expect(await page.locator("#printTargetNotice").textContent()).toContain("Downloads wait");
    expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
    releaseCatalogue(); await ready(page); await noWarning(page);
    expect(await page.locator("[name='bedX']").inputValue()).toBe("256");
    await page.evaluate(fragment => new Promise<void>(resolve => { window.addEventListener("hashchange", () => resolve(), { once: true }); location.hash = fragment; }), new URL(link("uniform", { bedX: "300", bedY: "300", bedZ: "300", machine: "unavailable printer", process: picks.process, filament: picks.filament })).hash);
    await ready(page); await warning(page, [300, 300, 300], [180, 180, 180]);
    expect(await page.locator("#profileNow").textContent()).toContain("unavailable or incompatible");
  } finally { releaseCatalogue(); await page.close(); }
}, 180_000);
