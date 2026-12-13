import { uniformFixtureUrl } from "./uniform-fixtures";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { strToU8, unzipSync, zipSync } from "fflate";
import { serveDist } from "../dev";
import { composeProfile, defaultPicks, INDEX_URL, type ProfileIndex } from "../src/profiles";

const catalogue: ProfileIndex = await Bun.file(INDEX_URL).json();
const picks = defaultPicks(catalogue, "Bambu Lab P2S 0.4 nozzle");
const importedProfile = strToU8('{"custom_setting":"retain these exact imported bytes","layer_height":"0.28"}\n');
type CompletionSnapshot = {
  parameters: Record<string, string | null>;
  label: string;
  checked: boolean;
  storedName: string | null;
  storedTranslucent: boolean | null;
};
type CompletionWindow = Window & {
  holdProfileDebounce: boolean;
  captureProfileCompletion: () => CompletionSnapshot;
  importCompletionSnapshot?: Promise<CompletionSnapshot>;
};

let browser: Browser;
let server: ReturnType<typeof serveDist>;
let address: string;
beforeAll(async () => {
  const exitCode = await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited;
  if (exitCode !== 0) throw new Error("build.ts failed");
  server = serveDist(0); address = `http://localhost:${server.port}/index.html`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

async function ready(page: Page) {
  await page.waitForFunction(() => (document.getElementById("pickPrinter") as HTMLSelectElement).options.length > 1
    && !(document.getElementById("dl3mf") as HTMLButtonElement).disabled
    && !document.getElementById("status")!.classList.contains("busy")
    && !/recalculating/i.test(document.getElementById("estimateDetails")?.textContent ?? "recalculating"), null, { timeout: 90_000 });
}

async function open() {
  const page = await browser.newPage();
  await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
  await page.addInitScript(() => {
    const state = window as unknown as CompletionWindow;
    // Reload creates a new unarmed document; no held outgoing callback is released.
    state.holdProfileDebounce = false;
    const schedule = window.setTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, timeout?: number, ...arguments_: unknown[]) => {
      if (timeout === 250 && state.holdProfileDebounce) return schedule(() => {}, timeout);
      return schedule(handler, timeout, ...arguments_);
    }) as typeof window.setTimeout;
    state.captureProfileCompletion = () => {
      const parameters = new URLSearchParams(location.hash.slice(1));
      const raw = localStorage.getItem("can-you-dig-it.profile");
      const stored = raw ? JSON.parse(raw) : null;
      const config = stored ? JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(stored.configBase64), character => character.charCodeAt(0)))) : null;
      return {
        parameters: Object.fromEntries(["machine", "process", "filament", "translucent"].map(name => [name, parameters.get(name)])),
        label: document.getElementById("profileNow")!.textContent!,
        checked: (document.getElementById("pickTranslucent") as HTMLInputElement).checked,
        storedName: stored?.name ?? null,
        storedTranslucent: config ? config.sparse_infill_pattern === "alignedrectilinear" && config.fan_max_speed?.[0] === "0" : null,
      };
    };
  });
  await page.goto(uniformFixtureUrl(`${address}#${new URLSearchParams({ ...picks, translucent: "off", w: "168", d: "305", h: "254" })}`, { style: "cascade", tiers: 2, lanesWide: 1, length: 287 }));
  await ready(page);
  await page.evaluate(() => { (window as unknown as CompletionWindow).holdProfileDebounce = true; });
  return page;
}

async function exportedProfile(page: Page) {
  const completed = page.waitForEvent("download", { timeout: 90_000 });
  await page.click("#dl3mf");
  const stream = await (await completed).createReadStream();
  if (!stream) throw new Error("download has no readable stream");
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return unzipSync(new Uint8Array(Buffer.concat(chunks)))["Metadata/project_settings.config"];
}

test("completed translucent selection clears incoming URL presets before a held debounce and survives immediate reload", async () => {
  const page = await open();
  try {
    await page.check("#pickTranslucent");
    // Read the browser's actual hash immediately, without waiting for URL synchronization.
    const completed = await page.evaluate(() => (window as unknown as CompletionWindow).captureProfileCompletion());
    expect(completed.checked).toBe(true);
    expect(completed.label).toContain("translucent");
    expect(completed.storedName).toContain("translucent");
    expect(completed.storedTranslucent).toBe(true);
    expect(completed.parameters).toEqual({ machine: null, process: null, filament: null, translucent: null });
    await page.reload(); await ready(page);
    expect(await page.evaluate(() => (window as unknown as CompletionWindow).holdProfileDebounce)).toBe(false);
    expect(await page.isChecked("#pickTranslucent")).toBe(true);
    expect(await page.textContent("#profileNow")).toContain("translucent");
    expect(await exportedProfile(page)).toEqual(new Uint8Array(composeProfile(catalogue, { ...picks, translucent: true })));
  } finally { await page.close(); }
}, 120_000);

test("completed Clear removes explicit preset URL keys before a held debounce and immediate reload", async () => {
  const page = await open();
  try {
    await page.click("#profileClear");
    const completed = await page.evaluate(() => (window as unknown as CompletionWindow).captureProfileCompletion());
    expect(completed.storedName).toBeNull();
    expect(completed.label).toContain("No print settings loaded");
    expect(completed.parameters).toEqual({ machine: null, process: null, filament: null, translucent: null });
    await page.reload(); await ready(page);
    expect(await page.evaluate(() => (window as unknown as CompletionWindow).holdProfileDebounce)).toBe(false);
    expect(await page.inputValue("#pickPrinter")).toBe("");
    expect(await page.textContent("#profileNow")).toContain("No print settings loaded");
    expect(await exportedProfile(page)).toBeUndefined();
  } finally { await page.close(); }
}, 120_000);

test("completed unrecognized no-bed import removes old preset URL keys before a held debounce and immediate reload", async () => {
  const page = await open();
  const filename = "completed-custom-no-bed.3mf";
  try {
    await page.evaluate(expected => {
      const state = window as unknown as CompletionWindow;
      state.importCompletionSnapshot = new Promise(resolve => {
        const observer = new MutationObserver(() => {
          if (!document.getElementById("profileNow")!.textContent!.includes(expected)) return;
          observer.disconnect();
          // The async import's synchronous completion has finished in this task.
          resolve(state.captureProfileCompletion());
        });
        observer.observe(document.getElementById("profileNow")!, { childList: true, characterData: true, subtree: true });
      });
    }, filename);
    await page.setInputFiles("#profileIn", { name: filename, mimeType: "model/3mf", buffer: Buffer.from(zipSync({
      "3D/3dmodel.model": strToU8("<model/>"), "Metadata/project_settings.config": importedProfile,
    })) });
    // Observe import completion, rather than polling until the old URL eventually changes.
    const completed = await page.evaluate(() => (window as unknown as CompletionWindow).importCompletionSnapshot!);
    expect(completed.storedName).toBe(filename);
    expect(completed.label).toContain(filename);
    expect(completed.label).toContain("It gives no bed size");
    expect(completed.parameters).toEqual({ machine: null, process: null, filament: null, translucent: null });
    await page.reload(); await ready(page);
    expect(await page.evaluate(() => (window as unknown as CompletionWindow).holdProfileDebounce)).toBe(false);
    expect(await page.inputValue("#pickPrinter")).toBe("");
    expect(await page.textContent("#profileNow")).toContain(filename);
    expect(await exportedProfile(page)).toEqual(importedProfile);
  } finally { await page.close(); }
}, 120_000);

test("P3C smooth PEI import survives reload and Share sends only catalogue choices", async () => {
  const page = await open();
  const selected = { ...defaultPicks(catalogue, "Bambu Lab P3C 0.4 nozzle"), filament: "Bambu PETG Translucent @BBL P3C" };
  const stock = composeProfile(catalogue, selected);
  const smooth = strToU8(JSON.stringify({
    ...JSON.parse(new TextDecoder().decode(stock)), curr_bed_type: "High Temp Plate", wall_loops: "5",
    different_settings_to_system: ["wall_loops", "", ""],
  }, null, 2));
  try {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.fill("#form [name=w]", "");
    await page.setInputFiles("#profileIn", {
      name: "smooth.3mf", mimeType: "model/3mf",
      buffer: Buffer.from(zipSync({ "Metadata/project_settings.config": smooth })),
    });
    await page.waitForFunction(() => document.getElementById("profileNow")!.textContent!.includes("smooth.3mf"));
    const completed = await page.evaluate(() => (window as unknown as CompletionWindow).captureProfileCompletion());
    expect(completed.parameters).toEqual({ machine: null, process: null, filament: null, translucent: null });
    await page.reload(); await ready(page);
    expect(await exportedProfile(page)).toEqual(smooth);
    const localUrl = page.url();
    expect(localUrl).not.toContain("machine=");
    await page.click("#share");
    await page.waitForFunction(() => document.getElementById("status")!.textContent!.startsWith("Link copied."));
    expect(await page.textContent("#status")).toContain("Imported custom settings are not included");
    const shared = await page.evaluate(() => navigator.clipboard.readText());
    expect(page.url()).toBe(localUrl);
    const parameters = new URLSearchParams(new URL(shared).hash.slice(1));
    expect(parameters.get("machine")).toBe(selected.machine);
    expect(parameters.get("process")).toBe(selected.process);
    expect(parameters.get("filament")).toBe(selected.filament);
    expect(shared).not.toContain("curr_bed_type");
    expect(shared).not.toContain("wall_loops");
    await page.reload(); await ready(page);
    expect(await exportedProfile(page)).toEqual(smooth);
    const recipient = await browser.newPage();
    try {
      await recipient.goto(shared); await ready(recipient);
      expect(await exportedProfile(recipient)).toEqual(new Uint8Array(stock));
      await recipient.fill("#form [name=w]", "169");
      await recipient.waitForFunction(() => new URLSearchParams(location.hash.slice(1)).get("w") === "169");
      expect(new URLSearchParams(new URL(recipient.url()).hash.slice(1)).get("machine")).toBe(selected.machine);
      await recipient.reload(); await ready(recipient);
      expect(await recipient.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBeNull();
      expect(await exportedProfile(recipient)).toEqual(new Uint8Array(stock));
    } finally { await recipient.close(); }
  } finally { await page.close(); }
}, 120_000);
