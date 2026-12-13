import { uniformFixtureUrl } from "./uniform-fixtures";
import { test, expect, beforeAll, afterAll } from "bun:test";
import { chromium, type Browser, type Page, type Download } from "playwright";
import { zipSync, unzipSync, strToU8 } from "fflate";
import { serveDist } from "../dev";
import { INDEX_URL, composeProfile, defaultPicks, type ProfileIndex } from "../src/profiles";

const catalogue: ProfileIndex = await Bun.file(INDEX_URL).json();
const machine = "Bambu Lab P2S 0.4 nozzle";
const stockPicks = defaultPicks(catalogue, machine);
const stockConfig = composeProfile(catalogue, stockPicks);
const customConfig = strToU8(JSON.stringify({ ...JSON.parse(new TextDecoder().decode(stockConfig)), custom_setting: "keep these exact bytes" }, null, 2));
const laterPicks = defaultPicks(catalogue, "Bambu Lab H2D 0.4 nozzle");
const laterConfig = strToU8(JSON.stringify({ ...JSON.parse(new TextDecoder().decode(composeProfile(catalogue, laterPicks))), custom_setting: "later nondefault printer" }, null, 2));
const miniConfig = strToU8(JSON.stringify({
  printable_area: ["0x0", "180x0", "180x180", "0x180"], printable_height: "180",
  bed_exclude_area: ["0x0", "10x0", "10x10", "0x10"], custom_setting: "saved mini",
}));
const profileFile = (name: string, config: Uint8Array) => ({ name, mimeType: "model/3mf", buffer: Buffer.from(zipSync({
  "3D/3dmodel.model": strToU8("<model/>"), "Metadata/project_settings.config": config,
})) });
const storedProfile = (config: Uint8Array, name = "saved.3mf") => JSON.stringify({ v: 2, name, configBase64: Buffer.from(config).toString("base64") });

type IntentWindow = Window & {
  importReleases: Record<string, () => void>;
  delayedImports: string[];
  delayNextExport: boolean;
  heldExports: { event: MessageEvent; deliver: (event: MessageEvent) => void }[];
  holdNextBuildDebounce: boolean;
  heldBuildDebounce: (() => void) | null;
  delayNextBuildResponse: boolean;
  heldBuildResponses: { event: MessageEvent; deliver: (event: MessageEvent) => void }[];
  buildFeedback: { id: number; before: string; after: string }[];
  auditRequests: { type: string; id: number; format?: string; options?: { bed: number[]; bedKeepOut: number[][] } }[];
};

let browser: Browser;
let server: ReturnType<typeof serveDist>;
let address: string;

beforeAll(async () => {
  const exitCode = await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited;
  if (exitCode !== 0) throw new Error("build.ts failed");
  server = serveDist(0);
  address = `http://localhost:${server.port}/index.html`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

async function instrumentedPage(saved?: string) {
  const page = await browser.newPage();
  await page.addInitScript((savedProfile) => {
    if (savedProfile) localStorage.setItem("can-you-dig-it.profile", savedProfile);
    const state = window as unknown as IntentWindow;
    state.importReleases = {}; state.delayedImports = []; state.heldExports = []; state.auditRequests = [];
    state.delayNextExport = false;
    state.holdNextBuildDebounce = false; state.heldBuildDebounce = null;
    state.delayNextBuildResponse = false; state.heldBuildResponses = []; state.buildFeedback = [];
    const schedule = window.setTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, timeout?: number, ...arguments_: unknown[]) => {
      if (timeout === 250 && state.holdNextBuildDebounce && typeof handler === "function") {
        state.holdNextBuildDebounce = false;
        const timer = schedule(() => {}, timeout);
        state.heldBuildDebounce = () => { clearTimeout(timer); state.heldBuildDebounce = null; handler(...arguments_); };
        return timer;
      }
      return schedule(handler, timeout, ...arguments_);
    }) as typeof window.setTimeout;
    const readFile = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function () {
      const bytes = await readFile.call(this);
      if (this.name.startsWith("delayed")) {
        await new Promise<void>(resolve => { state.importReleases[this.name] = resolve; state.delayedImports.push(this.name); });
      }
      return bytes;
    };
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      override postMessage(message: unknown, transferOrOptions: Transferable[] | StructuredSerializeOptions = []) {
        state.auditRequests.push(structuredClone(message) as IntentWindow["auditRequests"][number]);
        if (Array.isArray(transferOrOptions)) super.postMessage(message, transferOrOptions);
        else super.postMessage(message, transferOrOptions);
      }
      override set onmessage(callback: ((this: Worker, event: MessageEvent) => unknown) | null) {
        super.onmessage = event => {
          if (!callback) return;
          const deliver = (response: MessageEvent) => {
            const before = document.getElementById("status")!.textContent ?? "";
            callback.call(this, response);
            if (response.data.type === "built") state.buildFeedback.push({ id: response.data.id, before, after: document.getElementById("status")!.textContent ?? "" });
          };
          if (event.data.type === "built" && state.delayNextBuildResponse) {
            state.delayNextBuildResponse = false;
            state.heldBuildResponses.push({ event, deliver });
            return;
          }
          if (event.data.type === "file" && state.delayNextExport) {
            state.delayNextExport = false;
            state.heldExports.push({ event, deliver });
          } else deliver(event);
        };
      }
    };
  }, saved);
  return page;
}

async function ready(page: Page) {
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90_000 });
  await page.waitForFunction(() => !document.getElementById("status")!.classList.contains("busy"));
}
async function previewReady(page: Page) {
  await page.waitForFunction(() => !document.getElementById("results")!.hidden
    && !document.getElementById("status")!.classList.contains("busy"), null, { timeout: 90_000 });
}
async function open(page: Page, fragment = "w=168&d=305&h=254") {
  await page.goto(fragment ? uniformFixtureUrl(`${address}#${fragment}`, { style: "cascade", tiers: 2, lanesWide: 1, length: 287 }) : address);
  await ready(page);
}
async function pickerReady(page: Page) {
  await page.waitForFunction(() => (document.getElementById("pickPrinter") as HTMLSelectElement).options.length > 1);
}
async function profileLabel(page: Page, name: string) {
  await page.waitForFunction(expected => document.getElementById("profileNow")!.textContent!.includes(expected), name);
}
async function uploadDelayed(page: Page, name: string, config: Uint8Array = customConfig) {
  await page.setInputFiles("#profileIn", profileFile(name, config));
  await page.waitForFunction(expected => (window as unknown as IntentWindow).delayedImports.includes(expected), name);
}
async function releaseImport(page: Page, name: string) {
  await page.evaluate(expected => (window as unknown as IntentWindow).importReleases[expected]!(), name);
}
async function archive(download: Download) {
  const stream = await download.createReadStream();
  if (!stream) throw new Error("download has no readable stream");
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return unzipSync(new Uint8Array(Buffer.concat(chunks)));
}
async function exportedArchive(page: Page, button = "#dl3mf") {
  await ready(page);
  const completed = page.waitForEvent("download", { timeout: 90_000 });
  await page.click(button);
  return archive(await completed);
}
async function holdExport(page: Page, button: string) {
  await page.evaluate(() => { (window as unknown as IntentWindow).delayNextExport = true; });
  await page.click(button);
  await page.waitForFunction(() => (window as unknown as IntentWindow).heldExports.length === 1, null, { timeout: 90_000 });
}
async function releaseExport(page: Page, asError = false) {
  await page.evaluate(failResponse => {
    const held = (window as unknown as IntentWindow).heldExports.shift();
    if (!held) throw new Error("no held export response");
    held.deliver(failResponse ? new MessageEvent("message", { data: {
      type: "error", of: "export", id: held.event.data.id, buildId: held.event.data.buildId, message: "delayed export failure",
    } }) : held.event);
  }, asError);
}
async function releaseBuiltResponse(page: Page) {
  await page.evaluate(() => {
    const held = (window as unknown as IntentWindow).heldBuildResponses.shift();
    if (!held) throw new Error("no held actual build response");
    held.deliver(held.event);
  });
}

test("out-of-order file reads retain the latest import and exact exported bytes", async () => {
  const page = await instrumentedPage();
  try {
    await open(page);
    await uploadDelayed(page, "delayed-first.3mf", stockConfig);
    await uploadDelayed(page, "delayed-latest.3mf");
    await releaseImport(page, "delayed-latest.3mf");
    await profileLabel(page, "delayed-latest.3mf");
    const ignored = page.waitForEvent("console", { predicate: message => message.text().includes("ignored superseded profile import delayed-first") });
    await releaseImport(page, "delayed-first.3mf"); await ignored;
    expect(await page.textContent("#profileNow")).toContain("delayed-latest.3mf");
    expect((await exportedArchive(page))["Metadata/project_settings.config"]).toEqual(customConfig);
  } finally { await page.close(); }
});

for (const action of ["printer", "clear", "navigation"] as const) {
  test(`a later ${action} action retires an outstanding import`, async () => {
    const page = await instrumentedPage(storedProfile(stockConfig));
    try {
      await open(page); await pickerReady(page);
      await uploadDelayed(page, "delayed-old.3mf");
      if (action === "printer") await page.selectOption("#pickPrinter", "Bambu Lab X1 Carbon");
      else if (action === "clear") await page.click("#profileClear");
      else await page.evaluate(() => { location.hash = "w=169&d=305&h=254"; });
      await page.waitForFunction(expected => expected === "clear"
        ? document.getElementById("profileNow")!.textContent!.includes("No print settings loaded")
        : expected === "printer" ? (document.getElementById("pickPrinter") as HTMLSelectElement).value === "Bambu Lab X1 Carbon"
        : (document.querySelector('[name="w"]') as HTMLInputElement).value === "169", action);
      const expectedStorage = await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"));
      const expectedLabel = await page.textContent("#profileNow");
      const ignored = page.waitForEvent("console", { predicate: message => message.text().includes("ignored superseded profile import delayed-old") });
      await releaseImport(page, "delayed-old.3mf"); await ignored;
      expect(await page.textContent("#profileNow")).toBe(expectedLabel);
      expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(expectedStorage);
    } finally { await page.close(); }
  });
}

test("a superseded invalid import logs its failure without replacing the latest status", async () => {
  const page = await instrumentedPage();
  try {
    await open(page); await pickerReady(page);
    await page.setInputFiles("#profileIn", { name: "delayed-bad.3mf", mimeType: "model/3mf", buffer: Buffer.from("not a zip") });
    await page.waitForFunction(() => (window as unknown as IntentWindow).delayedImports.length === 1);
    await page.selectOption("#pickPrinter", "Bambu Lab P2S"); await ready(page);
    const latestStatus = await page.textContent("#status");
    const logged = page.waitForEvent("console", { predicate: message => message.type() === "warning" && message.text().includes("superseded profile import delayed-bad") });
    await releaseImport(page, "delayed-bad.3mf"); await logged;
    expect(await page.textContent("#status")).toBe(latestStatus);
    expect(await page.textContent("#profileNow")).toContain("Bambu Lab P2S");
  } finally { await page.close(); }
});

for (const action of ["import", "clear", "navigation"] as const) {
  test(`late catalogue loading respects a newer ${action} action`, async () => {
    const saved = storedProfile(customConfig);
    const page = await instrumentedPage(saved);
    let releaseCatalogue!: () => void;
    const heldCatalogue = new Promise<void>(resolve => { releaseCatalogue = resolve; });
    await page.route("**/profiles/index.json", async route => { await heldCatalogue; await route.continue(); });
    try {
      const incoming = defaultPicks(catalogue, "Bambu Lab A1 mini 0.4 nozzle");
      await page.goto(uniformFixtureUrl(`${address}#${new URLSearchParams({ ...incoming, translucent: "off", w: "168", d: "305", h: "254" })}`, { style: "cascade", tiers: 2, lanesWide: 1, length: 287 }));
      await previewReady(page);
      expect(await page.isDisabled("#dl3mf")).toBe(true);
      expect(await page.isDisabled("#dlstl")).toBe(true);
      if (action === "import") { await page.setInputFiles("#profileIn", profileFile("newest.3mf", laterConfig)); await profileLabel(page, "newest.3mf"); }
      else if (action === "clear") await page.click("#profileClear");
      else await page.evaluate(fragment => { location.hash = fragment; }, new URL(uniformFixtureUrl(`${address}#${new URLSearchParams({ ...laterPicks, translucent: "off", w: "169", d: "305", h: "254" })}`, { style: "cascade", tiers: 2, lanesWide: 1, length: 287 })).hash);
      releaseCatalogue(); await pickerReady(page);
      if (action === "clear") {
        expect(await page.inputValue("#pickPrinter")).toBe("");
        expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBeNull();
      } else {
        await page.waitForFunction(() => (document.getElementById("pickNozzle") as HTMLSelectElement).value === "Bambu Lab H2D 0.4 nozzle");
        for (const [axis, dimension] of [["bedX", "350"], ["bedY", "320"], ["bedZ", "325"]]) expect(await page.inputValue(`#form [name="${axis}"]`)).toBe(dimension!);
        if (action === "import") expect((await exportedArchive(page))["Metadata/project_settings.config"]).toEqual(laterConfig);
        else expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(saved);
      }
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.click("#share");
      await page.waitForFunction(() => document.getElementById("status")!.textContent!.startsWith("Link copied."));
      const shared = new URLSearchParams(new URL(await page.evaluate(() => navigator.clipboard.readText())).hash.slice(1));
      expect(shared.get("machine")).toBe(action === "clear" ? null : laterPicks.machine);
    } finally { releaseCatalogue(); await page.close(); }
  });
}

test("settings changes visibly cancel 3MF without a stale file replacing newer feedback", async () => {
  const page = await instrumentedPage(storedProfile(stockConfig));
  let downloads = 0; page.on("download", () => { downloads++; });
  try {
    await open(page); await pickerReady(page);
    await holdExport(page, "#dl3mf");
    await page.selectOption("#pickFilament", { label: "Generic PETG" });
    expect(await page.textContent("#status")).toContain("Download cancelled because print settings changed");
    expect(await page.locator("#status").getAttribute("class")).not.toContain("busy");
    const latestStatus = await page.textContent("#status");
    const dropped = page.waitForEvent("console", { predicate: message => message.text().includes("dropped a superseded") });
    await releaseExport(page); await dropped;
    expect(downloads).toBe(0);
    expect(await page.textContent("#status")).toBe(latestStatus);
    await page.fill('#form [name="w"]', "10");
    expect(await page.textContent("#status")).toContain("Check your numbers");
  } finally { await page.close(); }
});

test("settings-only changes preserve an in-flight STL download and its packing status", async () => {
  const page = await instrumentedPage(storedProfile(stockConfig));
  try {
    await open(page); await pickerReady(page);
    await holdExport(page, "#dlstl");
    await page.selectOption("#pickFilament", { label: "Generic PETG" });
    expect(await page.textContent("#status")).toBe("Packing STL zip…");
    const completed = page.waitForEvent("download");
    await releaseExport(page);
    const files = await archive(await completed);
    expect(Object.keys(files).some(name => name.endsWith(".stl"))).toBe(true);
    expect(files["Metadata/project_settings.config"]).toBeUndefined();
    expect(await page.textContent("#status")).toBe("Download ready.");
  } finally { await page.close(); }
});

for (const asError of [false, true]) {
  test(`an old export ${asError ? "error" : "file"} cannot displace a newer completed download`, async () => {
    const page = await instrumentedPage();
    let downloads = 0; page.on("download", () => { downloads++; });
    try {
      await open(page);
      await holdExport(page, "#dl3mf");
      const completed = page.waitForEvent("download");
      await page.click("#dlstl");
      expect(await page.locator("#downloadNotice").isHidden()).toBe(true);
      expect(Object.keys(await archive(await completed)).some(name => name.endsWith(".stl"))).toBe(true);
      const latestStatus = await page.textContent("#status");
      const dropped = page.waitForEvent("console", { predicate: message => message.text().includes(asError ? "superseded export" : "dropped a superseded") });
      await releaseExport(page, asError); await dropped;
      expect(downloads).toBe(1);
      expect(await page.textContent("#status")).toBe(latestStatus);
    } finally { await page.close(); }
  });
}

for (const change of ["bed", "exclusion"] as const) {
  test(`a real ${change} change cancels a pending STL and rebuilds`, async () => {
    const page = await instrumentedPage(storedProfile(stockConfig));
    let downloads = 0; page.on("download", () => { downloads++; });
    try {
      await open(page); await pickerReady(page);
      await holdExport(page, "#dlstl");
      const initialBuilds = await page.evaluate(() => (window as unknown as IntentWindow).auditRequests.filter(request => request.type === "build").length);
      if (change === "bed") await page.fill('#form [name="bedX"]', "255");
      else {
        const exclusionConfig = strToU8(JSON.stringify({ ...JSON.parse(new TextDecoder().decode(stockConfig)), bed_exclude_area: ["0x0", "10x0", "10x10", "0x10"] }));
        await page.setInputFiles("#profileIn", profileFile("exclusion.3mf", exclusionConfig));
        await profileLabel(page, "exclusion.3mf");
      }
      expect(await page.isDisabled("#dlstl")).toBe(true);
      await ready(page);
      expect(await page.evaluate(() => (window as unknown as IntentWindow).auditRequests.filter(request => request.type === "build").length)).toBeGreaterThan(initialBuilds);
      expect(await page.locator("#downloadNotice").isVisible()).toBe(true);
      expect(await page.textContent("#downloadNotice")).toContain("Download cancelled");
      const latestStatus = await page.textContent("#status");
      const dropped = page.waitForEvent("console", { predicate: message => message.text().includes("dropped a superseded") });
      await releaseExport(page); await dropped;
      expect(downloads).toBe(0);
      expect(await page.textContent("#status")).toBe(latestStatus);
    } finally { await page.close(); }
  });
}

test("custom settings have persistent Share disclosure while stock settings keep exact copy confirmation", async () => {
  const page = await instrumentedPage();
  try {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await open(page); await pickerReady(page);
    await page.selectOption("#pickPrinter", "Bambu Lab P2S"); await ready(page);
    expect(await page.locator('#pickPrinter option[value=""]').isDisabled()).toBe(true);
    await page.click("#share");
    await page.waitForFunction(() => document.getElementById("status")!.textContent === "Link copied.");
    await page.setInputFiles("#profileIn", profileFile("custom.3mf", customConfig));
    await profileLabel(page, "custom.3mf");
    expect(await page.textContent("#profileNow")).toContain("omit imported custom settings");
    await page.click("#share");
    await page.waitForFunction(() => document.getElementById("status")!.textContent!.includes("Imported custom settings are not included"));
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain(`machine=${encodeURIComponent(machine).replaceAll("%20", "+")}`);
    expect(copied).not.toContain("custom_setting");
    expect((await exportedArchive(page))["Metadata/project_settings.config"]).toEqual(customConfig);
    await page.click("#profileClear");
    expect(await page.inputValue("#pickPrinter")).toBe("");
    expect(await page.locator('#pickPrinter option[value=""]').isDisabled()).toBe(false);
  } finally { await page.close(); }
});

for (const fragment of ["", "w=168&d=305&h=254"]) {
  test(`saved bed and exclusions own the first build on ${fragment ? "a design without a target" : "a bare visit"}`, async () => {
    const saved = storedProfile(miniConfig, "mini.3mf");
    const page = await instrumentedPage(saved);
    try {
      if (fragment) {
        await page.goto(`${address}#${fragment}`);
        await page.waitForSelector("#confirmUniform:not([hidden])");
        expect(await page.isDisabled("#dl3mf")).toBe(true);
        await page.click("#confirmUniform"); await ready(page);
      } else await open(page, fragment);
      const builds = await page.evaluate(() => (window as unknown as IntentWindow).auditRequests.filter(request => request.type === "build"));
      expect(builds.length).toBeGreaterThan(0);
      for (const build of builds) {
        expect(build.options!.bed).toEqual([180, 180, 180]);
        expect(build.options!.bedKeepOut).toEqual([[0, 0, 10, 10]]);
      }
      expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(saved);
      expect((await exportedArchive(page))["Metadata/project_settings.config"]).toEqual(miniConfig);
    } finally { await page.close(); }
  });
}

test("blank navigation restores the saved volume while an explicit link retains its volume", async () => {
  const saved = storedProfile(miniConfig, "mini.3mf");
  const page = await instrumentedPage(saved);
  try {
    await open(page, "w=168&d=305&h=254&bedX=220&bedY=221&bedZ=222");
    expect(await page.inputValue('#form [name="bedX"]')).toBe("220");
    const explicitBuilds = await page.evaluate(() => (window as unknown as IntentWindow).auditRequests.filter(request => request.type === "build"));
    expect(explicitBuilds.length).toBeGreaterThan(0);
    for (const build of explicitBuilds) {
      expect(build.options!.bed).toEqual([220, 221, 222]);
      expect(build.options!.bedKeepOut).toEqual([[0, 0, 10, 10]]);
    }
    await page.evaluate(() => { (window as unknown as IntentWindow).auditRequests = []; location.hash = ""; });
    await page.waitForFunction(() => (window as unknown as IntentWindow).auditRequests.some(request => request.type === "build"));
    await ready(page);
    const builds = await page.evaluate(() => (window as unknown as IntentWindow).auditRequests.filter(request => request.type === "build"));
    for (const build of builds) {
      expect(build.options!.bed).toEqual([180, 180, 180]);
      expect(build.options!.bedKeepOut).toEqual([[0, 0, 10, 10]]);
    }
    await page.evaluate(() => {
      (window as unknown as IntentWindow).auditRequests = [];
      location.hash = "w=168&d=305&h=254&machine=Unavailable&process=Unavailable&filament=Unavailable";
    });
    await profileLabel(page, "unavailable or incompatible");
    await page.waitForSelector("#confirmUniform:not([hidden])");
    expect(await page.isDisabled("#dl3mf")).toBe(true);
    await page.click("#confirmUniform");
    await page.waitForFunction(() => (window as unknown as IntentWindow).auditRequests.some(request => request.type === "build"));
    await ready(page);
    const fallbackBuilds = await page.evaluate(() => (window as unknown as IntentWindow).auditRequests.filter(request => request.type === "build"));
    for (const build of fallbackBuilds) {
      expect(build.options!.bed).toEqual([180, 180, 180]);
      expect(build.options!.bedKeepOut).toEqual([[0, 0, 10, 10]]);
    }
    expect((await exportedArchive(page))["Metadata/project_settings.config"]).toEqual(miniConfig);
    expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(saved);
  } finally { await page.close(); }
});

for (const target of ["valid", "invalid"] as const) {
  test(`a held ${target} target keeps an explicit provisional volume distinct from saved settings and blocks manufacturing downloads`, async () => {
    const saved = storedProfile(miniConfig, "mini.3mf");
    const page = await instrumentedPage(saved);
    let releaseCatalogue!: () => void;
    const catalogueGate = new Promise<void>(resolve => { releaseCatalogue = resolve; });
    await page.route("**/profiles/index.json", async route => { await catalogueGate; await route.continue(); });
    const incoming = target === "valid" ? stockPicks : { ...stockPicks, machine: "Unavailable printer 0.4 nozzle" };
    try {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(uniformFixtureUrl(`${address}#${new URLSearchParams({ ...incoming, translucent: "off", w: "168", d: "305", h: "254", bedX: "220", bedY: "221", bedZ: "222" })}`, { style: "cascade", tiers: 2, lanesWide: 1, length: 287 }));
      await previewReady(page);
      const provisionalBuilds = await page.evaluate(() => (window as unknown as IntentWindow).auditRequests.filter(request => request.type === "build"));
      expect(provisionalBuilds.length).toBeGreaterThan(0);
      for (const build of provisionalBuilds) {
        expect(build.options!.bed).toEqual([220, 221, 222]);
        expect(build.options!.bedKeepOut).toEqual([[0, 0, 10, 10]]);
      }
      expect(await page.isDisabled("#dl3mf")).toBe(true);
      expect(await page.isDisabled("#dlstl")).toBe(true);
      expect(await page.locator("#printTargetNotice").isVisible()).toBe(true);
      expect(await page.textContent("#printTargetNotice")).toContain("Downloads wait");
      await page.evaluate(() => {
        document.getElementById("dl3mf")!.dispatchEvent(new MouseEvent("click"));
        document.getElementById("dlstl")!.dispatchEvent(new MouseEvent("click"));
      });
      expect(await page.evaluate(() => (window as unknown as IntentWindow).auditRequests.some(request => request.type === "export"))).toBe(false);
      await page.click("#share");
      await page.waitForFunction(() => document.getElementById("status")!.textContent!.startsWith("Link copied."));
      const pendingShare = new URLSearchParams(new URL(await page.evaluate(() => navigator.clipboard.readText())).hash.slice(1));
      expect(pendingShare.get("machine")).toBe(incoming.machine);
      releaseCatalogue();
      if (target === "invalid") await profileLabel(page, "unavailable or incompatible");
      else await page.waitForFunction(() => (document.getElementById("pickNozzle") as HTMLSelectElement).value === "Bambu Lab P2S 0.4 nozzle");
      await ready(page);
      const finalBed = target === "valid" ? ["256", "256", "256"] : ["220", "221", "222"];
      for (const [index, axis] of ["bedX", "bedY", "bedZ"].entries()) expect(await page.inputValue(`#form [name="${axis}"]`)).toBe(finalBed[index]);
      expect(await page.locator("#printTargetNotice").isHidden()).toBe(true);
      expect((await exportedArchive(page))["Metadata/project_settings.config"]).toEqual(new Uint8Array(target === "valid" ? stockConfig : miniConfig));
      expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(saved);
    } finally { releaseCatalogue(); await page.close(); }
  });
}

for (const recovery of ["import", "clear"] as const) {
  test(`catalogue failure retains the unresolved link until ${recovery} explicitly recovers downloads`, async () => {
    const page = await instrumentedPage(recovery === "import" ? storedProfile(miniConfig, "mini.3mf") : undefined);
    await page.route("**/profiles/index.json", route => route.abort("failed"));
    try {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(uniformFixtureUrl(`${address}#${new URLSearchParams({ ...stockPicks, translucent: "off", w: "168", d: "305", h: "254" })}`, { style: "cascade", tiers: 2, lanesWide: 1, length: 287 }));
      await previewReady(page);
      await profileLabel(page, "Couldn't load the printer list");
      expect(await page.isDisabled("#dl3mf")).toBe(true);
      expect(await page.isDisabled("#dlstl")).toBe(true);
      expect(await page.textContent("#printTargetNotice")).toContain("Import a 3MF or Clear print settings");
      expect(await page.locator("#profileClear").isVisible()).toBe(true);
      await page.click("#share");
      await page.waitForFunction(() => document.getElementById("status")!.textContent!.startsWith("Link copied."));
      const pendingShare = new URLSearchParams(new URL(await page.evaluate(() => navigator.clipboard.readText())).hash.slice(1));
      expect(pendingShare.get("machine")).toBe(machine);
      expect(pendingShare.get("process")).toBe(stockPicks.process);
      if (recovery === "import") {
        await page.setInputFiles("#profileIn", profileFile("recovery.3mf", miniConfig));
        await profileLabel(page, "recovery.3mf");
      } else await page.click("#profileClear");
      await ready(page);
      expect(await page.locator("#printTargetNotice").isHidden()).toBe(true);
      const files = await exportedArchive(page);
      if (recovery === "import") expect(files["Metadata/project_settings.config"]).toEqual(miniConfig);
      else expect(files["Metadata/project_settings.config"]).toBeUndefined();
      await page.click("#share");
      await page.waitForFunction(() => document.getElementById("status")!.textContent!.startsWith("Link copied."));
      const recoveredShare = new URLSearchParams(new URL(await page.evaluate(() => navigator.clipboard.readText())).hash.slice(1));
      expect(recoveredShare.get("machine")).toBeNull();
    } finally { await page.close(); }
  });
}

test("a failed import preserves unresolved link picks until the catalogue applies them", async () => {
  const saved = storedProfile(miniConfig, "mini.3mf");
  const page = await instrumentedPage(saved);
  let releaseCatalogue!: () => void;
  const catalogueGate = new Promise<void>(resolve => { releaseCatalogue = resolve; });
  await page.route("**/profiles/index.json", async route => { await catalogueGate; await route.continue(); });
  try {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(uniformFixtureUrl(`${address}#${new URLSearchParams({ ...stockPicks, translucent: "off", w: "168", d: "305", h: "254" })}`, { style: "cascade", tiers: 2, lanesWide: 1, length: 287 }));
    await previewReady(page);
    await page.setInputFiles("#profileIn", { name: "bad.3mf", mimeType: "model/3mf", buffer: Buffer.from("not a zip") });
    await page.waitForFunction(() => document.getElementById("status")!.textContent!.includes("Couldn't read that 3MF"));
    expect(await page.isDisabled("#dl3mf")).toBe(true);
    expect(await page.textContent("#profileNow")).toContain("mini.3mf");
    expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(saved);
    await page.click("#share");
    await page.waitForFunction(() => document.getElementById("status")!.textContent === "Link copied.");
    const shared = new URLSearchParams(new URL(await page.evaluate(() => navigator.clipboard.readText())).hash.slice(1));
    expect(shared.get("machine")).toBe(machine);
    expect(shared.get("process")).toBe(stockPicks.process);
    releaseCatalogue();
    await page.waitForFunction(() => (document.getElementById("pickNozzle") as HTMLSelectElement).value === "Bambu Lab P2S 0.4 nozzle");
    expect((await exportedArchive(page))["Metadata/project_settings.config"]).toEqual(new Uint8Array(stockConfig));
    expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(saved);
  } finally { releaseCatalogue(); await page.close(); }
});

test("a later successful file read wins after the pending catalogue profile applies", async () => {
  const page = await instrumentedPage(storedProfile(miniConfig, "mini.3mf"));
  let releaseCatalogue!: () => void;
  const catalogueGate = new Promise<void>(resolve => { releaseCatalogue = resolve; });
  await page.route("**/profiles/index.json", async route => { await catalogueGate; await route.continue(); });
  try {
    await page.goto(uniformFixtureUrl(`${address}#${new URLSearchParams({ ...stockPicks, translucent: "off", w: "168", d: "305", h: "254" })}`, { style: "cascade", tiers: 2, lanesWide: 1, length: 287 }));
    await previewReady(page);
    await uploadDelayed(page, "delayed-after-catalogue.3mf", laterConfig);
    releaseCatalogue();
    await page.waitForFunction(() => (document.getElementById("pickNozzle") as HTMLSelectElement).value === "Bambu Lab P2S 0.4 nozzle");
    await releaseImport(page, "delayed-after-catalogue.3mf");
    await profileLabel(page, "delayed-after-catalogue.3mf");
    expect((await exportedArchive(page))["Metadata/project_settings.config"]).toEqual(laterConfig);
    for (const [axis, dimension] of [["bedX", "350"], ["bedY", "320"], ["bedZ", "325"]]) expect(await page.inputValue(`#form [name="${axis}"]`)).toBe(dimension!);
  } finally { releaseCatalogue(); await page.close(); }
});

for (const translucent of [false, true]) {
  test(`saved stock ${translucent ? "translucent" : "standard"} settings are never mislabeled as imported custom settings`, async () => {
    const picks = translucent ? { ...stockPicks, filament: "Bambu PETG Translucent @BBL P2S 0.4 nozzle", translucent: true } : stockPicks;
    const config = composeProfile(catalogue, picks);
    const page = await instrumentedPage(storedProfile(config));
    let releaseCatalogue!: () => void;
    const catalogueGate = new Promise<void>(resolve => { releaseCatalogue = resolve; });
    await page.route("**/profiles/index.json", async route => { await catalogueGate; await route.continue(); });
    try {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await open(page);
      expect(await page.textContent("#profileNow")).not.toContain("imported custom settings");
      await page.click("#share");
      await page.waitForFunction(() => document.getElementById("status")!.textContent === "Link copied.");
      releaseCatalogue(); await pickerReady(page);
      expect(await page.textContent("#profileNow")).not.toContain("imported custom settings");
      expect(await page.isChecked("#pickTranslucent")).toBe(translucent);
      await page.click("#share");
      await page.waitForFunction(() => document.getElementById("status")!.textContent === "Link copied.");
      expect((await exportedArchive(page))["Metadata/project_settings.config"]).toEqual(new Uint8Array(config));
    } finally { releaseCatalogue(); await page.close(); }
  });
}

test("a storage failure remains disclosed after an imported-bed rebuild and late catalogue refresh", async () => {
  const page = await instrumentedPage();
  let releaseCatalogue!: () => void;
  const catalogueGate = new Promise<void>(resolve => { releaseCatalogue = resolve; });
  await page.route("**/profiles/index.json", async route => { await catalogueGate; await route.continue(); });
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "can-you-dig-it.profile") throw new DOMException("profile storage blocked", "QuotaExceededError");
      write.call(this, key, value);
    };
  });
  try {
    await open(page);
    await page.setInputFiles("#profileIn", profileFile("session-mini.3mf", miniConfig));
    await profileLabel(page, "session-mini.3mf"); await ready(page);
    expect(await page.textContent("#profileNow")).toContain("couldn't save it for next time: profile storage blocked");
    expect(await page.inputValue('#form [name="bedX"]')).toBe("180");
    releaseCatalogue(); await pickerReady(page);
    expect(await page.textContent("#profileNow")).toContain("couldn't save it for next time: profile storage blocked");
    expect(await page.textContent("#profileNow")).toContain("no named printer presets");
    expect((await exportedArchive(page))["Metadata/project_settings.config"]).toEqual(miniConfig);
    expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBeNull();
  } finally { releaseCatalogue(); await page.close(); }
});

test("profile adoption and Clear cannot enable downloads for an invalid design", async () => {
  const page = await instrumentedPage(storedProfile(stockConfig));
  try {
    await open(page); await pickerReady(page);
    await page.fill('#form [name="w"]', "10");
    await page.click("#profileClear");
    expect(await page.isDisabled("#dl3mf")).toBe(true);
    expect(await page.isDisabled("#dlstl")).toBe(true);
    await page.setInputFiles("#profileIn", profileFile("invalid-design.3mf", customConfig));
    await profileLabel(page, "invalid-design.3mf");
    expect(await page.isDisabled("#dl3mf")).toBe(true);
    expect(await page.isDisabled("#dlstl")).toBe(true);
    expect(await page.textContent("#status")).toContain("Check your numbers");
  } finally { await page.close(); }
});

for (const timing of ["before queued build", "during actual build"] as const) {
  test(`Share feedback survives ${timing}, and a later edit owns fresh build feedback`, async () => {
    const page = await instrumentedPage();
    try {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await open(page);
      await page.evaluate(beforeBuild => {
        const state = window as unknown as IntentWindow;
        state.holdNextBuildDebounce = beforeBuild;
        state.delayNextBuildResponse = true;
      }, timing === "before queued build");
      await page.fill('#form [name="w"]', "169");
      if (timing === "before queued build") {
        await page.waitForFunction(() => (window as unknown as IntentWindow).heldBuildDebounce !== null);
      } else {
        await page.waitForFunction(() => (window as unknown as IntentWindow).heldBuildResponses.length === 1, null, { timeout: 90_000 });
        expect(await page.textContent("#status")).toBe("Building parts…");
      }
      const beforeShareRequests = await page.evaluate(() => (window as unknown as IntentWindow).auditRequests.filter(request => request.type === "build").length);
      await page.click("#share");
      await page.waitForFunction(() => document.getElementById("status")!.textContent === "Link copied.");
      const copied = new URLSearchParams(new URL(await page.evaluate(() => navigator.clipboard.readText())).hash.slice(1));
      expect(copied.get("w")).toBe("169");
      if (timing === "before queued build") {
        expect(await page.evaluate(() => (window as unknown as IntentWindow).auditRequests.filter(request => request.type === "build").length)).toBe(beforeShareRequests);
        await page.evaluate(() => {
          const release = (window as unknown as IntentWindow).heldBuildDebounce;
          if (!release) throw new Error("no held actual debounce callback");
          release();
        });
        expect(await page.textContent("#status")).toBe("Link copied.");
        await page.waitForFunction(() => (window as unknown as IntentWindow).heldBuildResponses.length === 1, null, { timeout: 90_000 });
        expect(await page.evaluate(() => (window as unknown as IntentWindow).auditRequests.filter(request => request.type === "build").length)).toBeGreaterThan(beforeShareRequests);
      }
      await releaseBuiltResponse(page); await ready(page);
      expect(await page.textContent("#status")).toBe("Link copied.");
      const preserved = await page.evaluate(() => (window as unknown as IntentWindow).buildFeedback.at(-1));
      expect(preserved).toMatchObject({ before: "Link copied.", after: "Link copied." });
      await page.evaluate(() => { (window as unknown as IntentWindow).delayNextBuildResponse = true; });
      await page.fill('#form [name="w"]', "170");
      await page.waitForFunction(() => (window as unknown as IntentWindow).heldBuildResponses.length === 1, null, { timeout: 90_000 });
      expect(await page.textContent("#status")).toBe("Building parts…");
      await releaseBuiltResponse(page); await ready(page);
      expect(await page.textContent("#status")).toMatch(/cans · .*plates · .*built in/);
      const renewed = await page.evaluate(() => (window as unknown as IntentWindow).buildFeedback.at(-1));
      expect(renewed!.before).toBe("Building parts…");
      expect(renewed!.after).toMatch(/built in/);
    } finally { await page.close(); }
  });
}

test("catalogue failure remains explicit after a later profile refresh", async () => {
  const page = await instrumentedPage(storedProfile(stockConfig));
  await page.route("**/profiles/index.json", route => route.abort("failed"));
  try {
    await open(page); await profileLabel(page, "Couldn't load the printer list");
    await page.setInputFiles("#profileIn", profileFile("current.3mf", customConfig));
    await profileLabel(page, "current.3mf");
    expect(await page.textContent("#profileNow")).toContain("Couldn't load the printer list");
    expect(await page.textContent("#profileNow")).toContain("named printer choices are unavailable");
    expect(await page.textContent("#profileNow")).not.toContain("once the printer list loads");
    expect((await exportedArchive(page))["Metadata/project_settings.config"]).toEqual(customConfig);
  } finally { await page.close(); }
});

test("a successful import without bed metadata removes pending link picks before reload", async () => {
  const page = await instrumentedPage();
  let releaseCatalogue!: () => void;
  const catalogueGate = new Promise<void>(resolve => { releaseCatalogue = resolve; });
  await page.route("**/profiles/index.json", async route => { await catalogueGate; await route.continue(); });
  const withoutBed = strToU8('{"custom_setting":"no bed metadata","layer_height":"0.28"}');
  try {
    await page.goto(uniformFixtureUrl(`${address}#${new URLSearchParams({ ...stockPicks, translucent: "off", w: "168", d: "305", h: "254" })}`, { style: "cascade", tiers: 2, lanesWide: 1, length: 287 }));
    await previewReady(page);
    await page.setInputFiles("#profileIn", profileFile("without-bed.3mf", withoutBed));
    await profileLabel(page, "without-bed.3mf");
    await page.waitForFunction(() => !new URLSearchParams(location.hash.slice(1)).has("machine"));
    expect(await page.textContent("#profileNow")).toContain("It gives no bed size");
    await page.reload(); await ready(page);
    expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("machine")).toBeNull();
    expect(await page.textContent("#profileNow")).toContain("without-bed.3mf");
    expect((await exportedArchive(page))["Metadata/project_settings.config"]).toEqual(withoutBed);
  } finally { releaseCatalogue(); await page.close(); }
});
