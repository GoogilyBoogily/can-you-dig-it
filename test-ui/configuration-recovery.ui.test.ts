import { uniformFixtureUrl } from "./uniform-fixtures";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { zipSync, unzipSync, strToU8 } from "fflate";
import { serveDist } from "../dev";
import { INDEX_URL, defaultPicks, composeProfile, type ProfileIndex } from "../src/profiles";
import type { Req, Res } from "../src/worker";

const catalogue: ProfileIndex = await Bun.file(INDEX_URL).json();
const picks = defaultPicks(catalogue, "Bambu Lab P2S 0.4 nozzle");
const config = composeProfile(catalogue, picks);
const stored = (bytes: Uint8Array) => JSON.stringify({ v: 2, name: "saved.3mf", configBase64: Buffer.from(bytes).toString("base64") });
const upload = (text: string, name = "incoming.3mf") => ({ name, mimeType: "model/3mf", buffer: Buffer.from(zipSync({
  "3D/3dmodel.model": strToU8("<model/>"), "Metadata/project_settings.config": strToU8(text),
})) });
type HeldReply = { event: MessageEvent<Res>; deliver: (event: MessageEvent<Res>) => void };
type RecoveryWindow = Window & {
  requests: Req[]; workerForTest: Worker; workerCount: number;
  holdEstimate: boolean; heldEstimate: HeldReply | null;
  holdFile: boolean; heldFile: HeldReply | null;
  breakEstimate: boolean; errors: Extract<Res, { type: "error" }>[];
  removalBlocked: boolean; saveBlocked: boolean; holdBuildDebounce: boolean; heldBuildDebounce: (() => void) | null;
};
let browser: Browser;
let server: ReturnType<typeof serveDist>;
let address: string;
beforeAll(async () => {
  if (await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited) throw new Error("build failed");
  server = serveDist(0); address = `http://localhost:${server.port}/index.html`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });
function link(fields: Record<string, string> = {}, withPicks = false) {
  const url = `${address}#${new URLSearchParams({ w: "300", d: "305", h: "200", front: "0", cascade: "off", cover: "off", slope: "0", base: "flat", left: "tongue", right: "socket", bedX: "256", bedY: "256", bedZ: "256", ...(withPicks ? { machine: picks.machine, process: picks.process, filament: picks.filament } : {}), ...fields })}`;
  return fields.mode ? url : uniformFixtureUrl(url, { style: "flat", tiers: fields.base === "feet" ? 1 : 2, lanesWide: fields.base === "gridfinity" ? 1 : 2, length: 286 });
}
async function ready(page: Page) {
  await page.waitForFunction(() => !document.getElementById("results")!.hidden
    && !(document.getElementById("dl3mf") as HTMLButtonElement).disabled
    && !document.getElementById("status")!.classList.contains("busy")
    && !/recalculating/i.test(document.getElementById("summary")!.textContent ?? ""));
}
async function instrumented(saved?: string) {
  const page = await browser.newPage();
  await page.addInitScript(savedProfile => {
    if (savedProfile) localStorage.setItem("can-you-dig-it.profile", savedProfile);
    const state = window as unknown as RecoveryWindow;
    state.requests = []; state.workerCount = 0; state.errors = [];
    state.holdEstimate = false; state.heldEstimate = null; state.holdFile = false; state.heldFile = null; state.breakEstimate = false; state.removalBlocked = false; state.saveBlocked = false;
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "can-you-dig-it.profile" && state.saveBlocked) throw new Error("controlled save refusal");
      save.call(this, key, value);
    };
    const remove = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (key) {
      if (key === "can-you-dig-it.profile" && state.removalBlocked) throw new Error("controlled removal refusal");
      remove.call(this, key);
    };
    state.holdBuildDebounce = false; state.heldBuildDebounce = null;
    const schedule = window.setTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...arguments_: unknown[]) => {
      if (delay === 250 && state.holdBuildDebounce && typeof handler === "function") {
        state.holdBuildDebounce = false;
        const timer = schedule(() => {}, delay);
        state.heldBuildDebounce = () => { clearTimeout(timer); state.heldBuildDebounce = null; handler(...arguments_); };
        return timer;
      }
      return schedule(handler, delay, ...arguments_);
    }) as typeof window.setTimeout;
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) { super(url, options); state.workerForTest = this; state.workerCount++; }
      override postMessage(message: unknown, transferOrOptions: Transferable[] | StructuredSerializeOptions = []) {
        const request = message as Req;
        state.requests.push(structuredClone(request));
        // Deliberately malformed settings produce an ordinary error in the real worker.
        const sent = request.type === "estimate" && state.breakEstimate ? { ...request, settings: null } : message;
        if (request.type === "estimate") state.breakEstimate = false;
        if (Array.isArray(transferOrOptions)) super.postMessage(sent, transferOrOptions);
        else super.postMessage(sent, transferOrOptions);
      }
      override set onmessage(callback: ((this: Worker, event: MessageEvent<Res>) => unknown) | null) {
        super.onmessage = event => {
          if (!callback) return;
          if (event.data.type === "error") state.errors.push(event.data);
          const reply = { event, deliver: (response: MessageEvent<Res>) => { callback.call(this, response); } };
          if (event.data.type === "estimated" && state.holdEstimate) {
            state.holdEstimate = false; state.heldEstimate = reply;
          } else if (event.data.type === "file" && state.holdFile) {
            state.holdFile = false; state.heldFile = reply;
          } else reply.deliver(event);
        };
      }
    };
  }, saved);
  return page;
}
async function failHeldEstimate(page: Page, fatal = false) {
  await page.evaluate(fatal => {
    const state = window as unknown as RecoveryWindow;
    const held = state.heldEstimate!;
    if (held.event.data.type !== "estimated") throw new Error("Expected an actual held estimate reply");
    held.deliver(new MessageEvent("message", { data: { type: "error", of: "estimate", id: held.event.data.id,
      buildId: held.event.data.buildId, fatal, message: "controlled held estimate failure" } }));
    state.heldEstimate = null;
  }, fatal);
}
async function archive(page: Page) {
  const download = page.waitForEvent("download"); await page.click("#dl3mf");
  const stream = await (await download).createReadStream();
  if (!stream) throw new Error("Missing download stream");
  const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return unzipSync(new Uint8Array(Buffer.concat(chunks)));
}

for (const [before, after] of [["gridfinity", "flat"], ["gridfinity", "feet"], ["flat", "gridfinity"], ["feet", "flat"]]) {
  test(`first ${before} to ${after} build matches a fresh link and connector controls`, async () => {
    const page = await instrumented(); const fresh = await instrumented();
    try {
      await page.goto(link({ base: before })); await ready(page);
      const count = await page.evaluate(() => (window as unknown as RecoveryWindow).requests.length);
      await page.evaluate(fragment => { location.hash = fragment; }, new URL(link({ base: after })).hash);
      await page.waitForFunction(() => (document.querySelector('#form [name="base"]') as HTMLSelectElement).value === new URLSearchParams(location.hash.slice(1)).get("base"));
      await ready(page);
      const first = await page.evaluate(count => (window as unknown as RecoveryWindow).requests.slice(count).find(request => request.type === "build"), count);
      await fresh.goto(link({ base: after })); await ready(fresh);
      const equivalent = await fresh.evaluate(() => (window as unknown as RecoveryWindow).requests.find(request => request.type === "build"));
      expect(first?.type).toBe("build"); expect(equivalent?.type).toBe("build");
      if (first?.type !== "build" || equivalent?.type !== "build") throw new Error("Missing actual build capture");
      expect(first.options).toEqual(equivalent.options);
      expect(first.options.left).toBe(after === "gridfinity" ? "none" : "tongue");
      expect(first.options.right).toBe(after === "gridfinity" ? "none" : "socket");
      expect(await page.locator('#form [name="left"]').isDisabled()).toBe(after === "gridfinity");
      expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("left")).toBe("tongue");
    } finally { await page.close(); await fresh.close(); }
  });
}

test("changed saved keep-outs cannot trigger a first flat build with stale disabled connectors", async () => {
  const page = await instrumented();
  try {
    await page.goto(link({ base: "gridfinity" })); await ready(page);
    const saved = stored(strToU8(JSON.stringify({ printable_area: ["0x0", "256x0", "256x256", "0x256"], printable_height: "256", bed_exclude_area: ["0x0", "10x0", "10x10", "0x10"] })));
    await page.evaluate(saved => localStorage.setItem("can-you-dig-it.profile", saved), saved);
    const count = await page.evaluate(() => (window as unknown as RecoveryWindow).requests.length);
    await page.evaluate(fragment => { location.hash = fragment; }, new URL(link()).hash); await ready(page);
    const first = await page.evaluate(count => (window as unknown as RecoveryWindow).requests.slice(count).find(request => request.type === "build"), count);
    if (first?.type !== "build") throw new Error("Missing first build");
    expect(first.options.left).toBe("tongue"); expect(first.options.right).toBe("socket");
    expect(first.keepOut).toEqual([[0, 0, 10, 10]]);
  } finally { await page.close(); }
});

test("an old held estimate error cannot replace a newer invalid-input error", async () => {
  const page = await instrumented();
  try {
    await page.goto(link({}, true)); await ready(page);
    await page.evaluate(() => { (window as unknown as RecoveryWindow).holdEstimate = true; });
    await page.check("#pickTranslucent");
    await page.waitForFunction(() => !!(window as unknown as RecoveryWindow).heldEstimate);
    await page.fill('#form [name="w"]', "10");
    const error = await page.textContent("#status"); expect(error).toContain("Check your numbers");
    await failHeldEstimate(page);
    expect(await page.textContent("#status")).toBe(error);
    expect(await page.isDisabled("#dl3mf")).toBe(true); expect(await page.isHidden("#results")).toBe(true);
    await page.fill('#form [name="w"]', "300"); await ready(page);
  } finally { await page.close(); }
});

test("a current real worker estimate error finishes, hides stale grams and recovers without rebuilding", async () => {
  const page = await instrumented();
  try {
    await page.goto(link({}, true)); await ready(page);
    const builds = await page.evaluate(() => (window as unknown as RecoveryWindow).requests.filter(request => request.type === "build").length);
    await page.evaluate(() => { (window as unknown as RecoveryWindow).breakEstimate = true; });
    await page.check("#pickTranslucent");
    await page.waitForFunction(() => document.getElementById("status")!.textContent!.startsWith("Material estimate unavailable"));
    expect(await page.textContent("#summary")).not.toMatch(/recalculating|~[\d.]+ kg/i);
    expect(await page.textContent("#estimateDetails")).toContain("Change print settings to retry");
    expect(await page.isEnabled("#dl3mf")).toBe(true);
    expect(await page.locator(".plate .g").first().textContent()).toBe("—");
    expect(await page.locator(".plate .g").first().getAttribute("aria-label")).toBe("Material estimate unavailable");
    const captured = await page.evaluate(() => (window as unknown as RecoveryWindow).errors.at(-1));
    expect(captured?.of).toBe("estimate"); expect(captured?.buildId).toBeGreaterThan(0);
    await page.uncheck("#pickTranslucent"); await ready(page);
    expect(await page.textContent("#summary")).not.toContain("Unavailable");
    expect(await page.evaluate(() => (window as unknown as RecoveryWindow).requests.filter(request => request.type === "build").length)).toBe(builds);
  } finally { await page.close(); }
});

test("a superseded fatal estimate still retires its kernel while preserving invalid input", async () => {
  const page = await instrumented();
  try {
    await page.goto(link({}, true)); await ready(page);
    await page.evaluate(() => { (window as unknown as RecoveryWindow).holdEstimate = true; });
    await page.check("#pickTranslucent");
    await page.waitForFunction(() => !!(window as unknown as RecoveryWindow).heldEstimate);
    await page.fill('#form [name="w"]', "10"); await failHeldEstimate(page, true);
    expect(await page.evaluate(() => (window as unknown as RecoveryWindow).workerCount)).toBe(2);
    expect(await page.textContent("#status")).toContain("Check your numbers");
    expect(await page.isDisabled("#dl3mf")).toBe(true);
    await page.fill('#form [name="w"]', "300"); await ready(page);
  } finally { await page.close(); }
});

for (const fault of ["error", "messageerror"] as const) {
  test(`late worker ${fault} retires a real held download and blocks subsequent actions until reload`, async () => {
    const page = await instrumented(); let downloads = 0; page.on("download", () => downloads++);
    try {
      await page.goto(link({}, true)); await ready(page);
      await page.evaluate(() => { (window as unknown as RecoveryWindow).holdFile = true; });
      await page.click("#dl3mf"); await page.waitForFunction(() => !!(window as unknown as RecoveryWindow).heldFile);
      await page.evaluate(fault => {
        const worker = (window as unknown as RecoveryWindow).workerForTest;
        worker.dispatchEvent(fault === "error" ? new ErrorEvent("error", { message: "controlled late failure", cancelable: true }) : new MessageEvent("messageerror"));
      }, fault);
      expect(await page.textContent("#status")).toContain("reload the page");
      expect(await page.isDisabled("#dl3mf")).toBe(true); expect(await page.isDisabled("#dlstl")).toBe(true);
      expect(await page.isHidden("#results")).toBe(true);
      await page.evaluate(() => { const held = (window as unknown as RecoveryWindow).heldFile!; held.deliver(held.event); });
      expect(downloads).toBe(0);
      expect(await page.textContent("#downloadNotice")).toContain("geometry engine stopped");
      await page.click("#profileClear");
      expect(await page.isDisabled("#dl3mf")).toBe(true);
      const stopped = await page.textContent("#status");
      const count = await page.evaluate(() => (window as unknown as RecoveryWindow).requests.length);
      await page.evaluate(() => { (window as unknown as RecoveryWindow).holdBuildDebounce = true; });
      await page.fill('#form [name="w"]', "310");
      await page.waitForFunction(() => !!(window as unknown as RecoveryWindow).heldBuildDebounce);
      await page.evaluate(() => (window as unknown as RecoveryWindow).heldBuildDebounce!());
      expect(await page.textContent("#status")).toBe(stopped);
      expect(await page.evaluate(() => (window as unknown as RecoveryWindow).requests.length)).toBe(count);
      expect(await page.isDisabled("#dl3mf")).toBe(true);
      await page.reload(); await ready(page);
    } finally { await page.close(); }
  });
}

test("non-object imported JSON never replaces working profile bytes or stored settings", async () => {
  const page = await instrumented();
  try {
    await page.goto(link({}, true)); await ready(page);
    await page.setInputFiles("#profileIn", upload(new TextDecoder().decode(config), "working.3mf")); await ready(page);
    const saved = await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"));
    for (const [index, invalid] of ["null", "[]", "42", "true", '"a string"'].entries()) {
      const rejected = page.waitForEvent("console", { predicate: message => message.type() === "error" && message.text().includes("print settings must be a JSON object") });
      await page.setInputFiles("#profileIn", upload(invalid, `invalid-${index}.3mf`));
      await rejected;
      expect(await page.textContent("#profileNow")).toContain("working.3mf");
      expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(saved);
    }
    expect((await archive(page))["Metadata/project_settings.config"]).toEqual(new Uint8Array(config));
  } finally { await page.close(); }
});

for (const [name, raw] of [["non-object config", stored(strToU8("null"))], ["corrupt envelope", "{bad json"], ["obsolete envelope", JSON.stringify({ name: "old", config: "{}" })]]) {
  test(`${name} remains stored but inactive through boot and shared navigation`, async () => {
    const page = await instrumented(raw);
    try {
      await page.goto(link()); await ready(page);
      expect(await page.textContent("#profileNow")).toContain("They are preserved");
      expect(await page.isVisible("#profileClear")).toBe(true);
      expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(raw);
      expect((await archive(page))["Metadata/project_settings.config"]).toBeUndefined();
      await page.evaluate(fragment => { location.hash = fragment; }, new URL(link({ w: "310" })).hash); await ready(page);
      expect(await page.textContent("#profileNow")).toContain("They are preserved");
      expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(raw);
      await page.click("#profileClear"); await ready(page);
      expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBeNull();
      expect(await page.textContent("#profileNow")).not.toContain("They are preserved");
      if (name === "non-object config") {
        const replacement = '{"foreign_setting":true}';
        await page.setInputFiles("#profileIn", upload(replacement, "restored.3mf")); await ready(page);
        expect(await page.textContent("#profileNow")).toContain("restored.3mf");
        expect((await archive(page))["Metadata/project_settings.config"]).toEqual(strToU8(replacement));
      }
    } finally { await page.close(); }
  });
}

test("grid, mixed and custom-row links resolve their first builds before returning to uniform connectors", async () => {
  const page = await instrumented();
  try {
    await page.goto(link({ base: "gridfinity" })); await ready(page);
    const lane = { canDiameter: 66, canHeight: 122.5, depth: 240, slope: 0, lipGap: 5 };
    const incoming = [
      { type: "build-mixed", fields: { v: "3", mode: "mixed", stacks: JSON.stringify([1, 2].map(() => ({ ...lane, tiers: 1, cascade: false }))) } },
      { type: "build-rows", fields: { v: "5", mode: "rows", rows: JSON.stringify([{ lanes: [lane, lane], repeat: 1, rowHeight: "auto", rowSpan: "auto", alignment: "centre", rearLoad: false }]), shareWalls: "off", topCover: "off" } },
      { type: "build", fields: { base: "flat" } },
    ] as const;
    for (const target of incoming) {
      const count = await page.evaluate(() => (window as unknown as RecoveryWindow).requests.length);
      await page.evaluate(fragment => { location.hash = fragment; }, new URL(link(target.fields)).hash);
      await page.waitForFunction(({ count, type }) => (window as unknown as RecoveryWindow).requests.slice(count).some(request => request.type === type), { count, type: target.type });
      await ready(page);
      const first = await page.evaluate(count => (window as unknown as RecoveryWindow).requests.slice(count).find(request => request.type.startsWith("build")), count);
      expect(first?.type).toBe(target.type);
      if (first?.type === "build") { expect(first.options.left).toBe("tongue"); expect(first.options.right).toBe("socket"); }
      else if (first?.type === "build-mixed" || first?.type === "build-rows") expect(first.layout.request.shared.base).toBe("flat");
    }
  } finally { await page.close(); }
});


test("failed persistent Clear stays disclosed through navigation and can be retried without resurrecting settings", async () => {
  const page = await instrumented();
  const saved = stored(config);
  try {
    await page.goto(link()); await ready(page);
    await page.evaluate(saved => localStorage.setItem("can-you-dig-it.profile", saved), saved);
    await page.reload(); await ready(page);
    await page.evaluate(() => { (window as unknown as RecoveryWindow).removalBlocked = true; });
    await page.click("#profileClear"); await ready(page);
    expect(await page.textContent("#profileNow")).toContain("Saved settings removal could not be confirmed: controlled removal refusal");
    expect(await page.isVisible("#profileClear")).toBe(true);
    expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(saved);
    expect((await archive(page))["Metadata/project_settings.config"]).toBeUndefined();
    await page.evaluate(fragment => { location.hash = fragment; }, new URL(link({ w: "310" })).hash);
    await page.waitForFunction(() => (document.querySelector('#form [name="w"]') as HTMLInputElement).value === "310");
    await ready(page);
    expect(await page.textContent("#profileNow")).toContain("They may return on reload");
    expect((await archive(page))["Metadata/project_settings.config"]).toBeUndefined();
    await page.evaluate(() => { (window as unknown as RecoveryWindow).removalBlocked = false; });
    await page.click("#profileClear"); await ready(page);
    expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBeNull();
    expect(await page.isHidden("#profileClear")).toBe(true);
    await page.reload(); await ready(page);
    expect(await page.textContent("#profileNow")).not.toContain("removal could not be confirmed");
  } finally { await page.close(); }
});

test("failed replacement saves retain the Clear safeguard until a replacement is persisted", async () => {
  const page = await instrumented();
  const saved = stored(config);
  const replacement = '{"replacement":"explicit new settings"}';
  try {
    await page.goto(link()); await ready(page);
    await page.evaluate(saved => localStorage.setItem("can-you-dig-it.profile", saved), saved);
    await page.reload(); await ready(page);
    await page.evaluate(() => { (window as unknown as RecoveryWindow).removalBlocked = true; });
    await page.click("#profileClear"); await ready(page);
    expect(await page.textContent("#profileNow")).toContain("removal could not be confirmed");
    await page.evaluate(() => { (window as unknown as RecoveryWindow).saveBlocked = true; });
    await page.setInputFiles("#profileIn", upload(replacement, "session-only.3mf"));
    await page.waitForFunction(() => document.getElementById("profileNow")!.textContent!.includes("controlled save refusal"));
    await ready(page);
    expect(new TextDecoder().decode((await archive(page))["Metadata/project_settings.config"])).toBe(replacement);
    expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(saved);
    await page.evaluate(fragment => { location.hash = fragment; }, new URL(link({ w: "310" })).hash);
    await page.waitForFunction(() => (document.querySelector('#form [name="w"]') as HTMLInputElement).value === "310");
    await ready(page);
    expect(await page.textContent("#profileNow")).toContain("removal could not be confirmed");
    expect((await archive(page))["Metadata/project_settings.config"]).toBeUndefined();
    await page.evaluate(() => { (window as unknown as RecoveryWindow).saveBlocked = false; });
    await page.setInputFiles("#profileIn", upload(replacement, "persisted.3mf"));
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("can-you-dig-it.profile")!).name === "persisted.3mf");
    await ready(page);
    await page.evaluate(fragment => { location.hash = fragment; }, new URL(link({ w: "320" })).hash);
    await page.waitForFunction(() => (document.querySelector('#form [name="w"]') as HTMLInputElement).value === "320");
    await ready(page);
    expect(await page.textContent("#profileNow")).not.toContain("removal could not be confirmed");
    expect(new TextDecoder().decode((await archive(page))["Metadata/project_settings.config"])).toBe(replacement);
  } finally { await page.close(); }
});

test("an older failed estimate releases the latest queued settings without replacing feedback", async () => {
  const page = await instrumented();
  try {
    await page.goto(link({}, true)); await ready(page);
    const initialEstimates = await page.evaluate(() => (window as unknown as RecoveryWindow).requests.filter(request => request.type === "estimate").length);
    await page.evaluate(() => { (window as unknown as RecoveryWindow).holdEstimate = true; });
    await page.check("#pickTranslucent");
    await page.waitForFunction(() => !!(window as unknown as RecoveryWindow).heldEstimate);
    await page.uncheck("#pickTranslucent"); await page.check("#pickTranslucent"); await page.uncheck("#pickTranslucent");
    expect(await page.evaluate(() => (window as unknown as RecoveryWindow).requests.filter(request => request.type === "estimate").length)).toBe(initialEstimates + 1);
    await failHeldEstimate(page); await ready(page);
    const estimates = await page.evaluate(() => (window as unknown as RecoveryWindow).requests.filter(request => request.type === "estimate"));
    expect(estimates).toHaveLength(initialEstimates + 2);
    expect(estimates.at(-1)?.settings.infill).toBeLessThan(1);
    expect(await page.textContent("#status")).not.toContain("controlled held estimate failure");
    expect(await page.textContent("#estimateDetails")).not.toMatch(/recalculating|unavailable/i);
  } finally { await page.close(); }
});
