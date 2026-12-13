import { test, expect, beforeAll, afterAll } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { serveDist } from "../dev";
import { writeUniformArrangement } from "../src/uniform-link";
import defaults from "../test/fixtures/legacy-uniform/baseline-form-defaults.json";
import normalization from "../test/fixtures/legacy-uniform/form-normalization.json";
import { zipSync, strToU8 } from "fflate";

let browser: Browser, server: ReturnType<typeof serveDist>, address: string;
beforeAll(async () => {
  if (await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited) throw new Error("Build failed");
  server = serveDist(0); address = `http://localhost:${server.port}/index.html`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

function identity(parameters: Record<string, string> = {}, length = 240): string {
  const query = new URLSearchParams();
  for (const field of defaults.fields) query.set(field.key, field.type === "checkbox" ? (field.checked ? "on" : "off") : field.value);
  for (const [name, value] of Object.entries({ w: "200", d: "305", h: "700", left: "none", right: "none", ...parameters })) query.set(name, value);
  writeUniformArrangement(query, { style: "flat", tiers: 2, lanesWide: 1, length });
  return query.toString();
}

test("uniform layout cards and built dimensions retain fractional lane depth", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(`${address}#${identity({ d: "550" }, 480.4)}`);
    await page.waitForFunction(() => !(document.getElementById("dl3mf") as HTMLButtonElement).disabled
      && document.querySelector("#summary dt")?.textContent === "Capacity");
    expect(await page.locator('.layout[aria-pressed="true"]').textContent()).toContain(" × 480.4 × ");
    expect(await page.locator("#summary dt", { hasText: "Footprint" }).locator("+ dd").textContent()).toContain(" × 480.4 × ");
    expect(await page.locator("#summary dt", { hasText: /^Lane$/ }).locator("+ dd").textContent()).toStartWith("480.4 × ");
  } finally { await page.close(); }
}, 120_000);

async function pageWithClipboard(): Promise<Page> {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (value: string) => { (window as unknown as { copied: string }).copied = value; } } });
  });
  return page;
}

test("legacy recovery preserves raw link and blocks manufacture/upgrade until explicit review", async () => {
  const page = await pageWithClipboard();
  const requests: string[] = []; page.on("request", request => requests.push(request.url()));
  const original = "w=168&d=305&h=200";
  await page.goto(`${address}#${original}`);
  await page.waitForSelector("#confirmUniform:not([hidden])");
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("287 mm");
  expect(await page.locator("#uniformRequestContext").textContent()).toContain("custom printer settings");
  expect(await page.locator("#uniformRequestContext").textContent()).toContain("creator's app version");
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  expect(new URL(page.url()).hash).toBe(`#${original}`);
  await page.click("#share");
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(`${address}#${original}`);
  expect(requests.filter(url => url.endsWith("/legacy-uniform.js"))).toHaveLength(1);
  await page.click("#confirmUniform");
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  const query = new URLSearchParams(new URL(page.url()).hash.slice(1));
  expect(query.get("v")).toBe("6"); expect(query.get("mode")).toBe("uniform"); expect(query.has("layout")).toBe(false);
  expect(JSON.parse(query.get("arrangement")!)).toEqual(["cascade", 2, 1, 287]);
  await page.close();
});

test("exact v6 arrangement outside shortlist survives edits, conflict, Share and reload", async () => {
  const page = await pageWithClipboard();
  const requests: string[] = []; page.on("request", request => requests.push(request.url()));
  await page.goto(`${address}#${identity()}`);
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  expect(await page.locator(".layout[aria-pressed=true]").textContent()).toContain("2 tiers");
  expect(requests.some(url => url.endsWith("/legacy-uniform.js"))).toBe(false);
  await page.fill('[name="d"]', "200");
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("exceeds usable shelf depth"));
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  expect(await page.locator('.layout[aria-pressed="true"]').count()).toBe(0);
  await page.click("#share");
  const shared = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(JSON.parse(new URLSearchParams(new URL(shared).hash.slice(1)).get("arrangement")!)).toEqual(["flat", 2, 1, 240]);
  await page.reload();
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("exceeds usable shelf depth"));
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.fill('[name="d"]', "305");
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  expect(await page.locator('.layout[aria-pressed="true"]').textContent()).toContain("2 tiers");
  await page.close();
});

test("automatic editing persists a concrete v6 selection and reload pins it", async () => {
  const page = await pageWithClipboard();
  await page.goto(address);
  await page.waitForSelector(".layout[aria-pressed=true]");
  await page.fill('[name="w"]', "450");
  await page.click("#share");
  const query = new URLSearchParams(new URL(page.url()).hash.slice(1)); expect(query.get("v")).toBe("6");
  const before = query.get("arrangement");
  await page.reload();
  await page.waitForSelector("#uniformRequest:not([hidden])");
  expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("arrangement")).toBe(before);
  await page.click("#automaticUniform");
  expect(await page.isHidden("#uniformRequest")).toBe(true);
  await page.close();
});

test("malformed v6 preserves raw URL and does not clamp an invalid range into a valid link", async () => {
  const page = await pageWithClipboard(); const query = new URLSearchParams(identity()); query.set("fit", "9");
  const original = query.toString(); await page.goto(`${address}#${original}`);
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("fit must be"));
  expect(new URL(page.url()).hash.slice(1)).toBe(original); expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.click("#automaticUniform"); await page.waitForSelector(".layout[aria-pressed=true]");
  expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("fit")).toBe("0.3");
  await page.close();
});

test("pending catalogue captures once after settling; pre-capture edits pause recovery and preserve source", async () => {
  const page = await pageWithClipboard();
  let release!: () => void; const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/profiles/index.json", async route => { await held; await route.continue(); });
  const query = "w=168&d=305&h=200&machine=Bambu+Lab+P2S+0.4+nozzle&process=0.20mm+Standard+%40BBL+P2S&filament=Bambu+PLA+Basic+%40BBL+P2S";
  await page.goto(`${address}#${query}`);
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("Waiting"));
  await page.fill('[name="d"]', "400"); release();
  await page.waitForFunction(() => document.getElementById("profileNow")!.textContent!.includes("P2S"));
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("paused");
  expect(new URL(page.url()).hash.slice(1)).toBe(query);
  await page.click("#retryUniform");
  await page.waitForSelector("#confirmUniform:not([hidden])");
  expect(await page.inputValue('[name="d"]')).toBe("305");
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.close();
});

test("frozen native form normalization matches seventeen actual historical-browser cases", async () => {
  const compiled = await Bun.build({ entrypoints: ["src/uniform-link.ts"], target: "browser", format: "esm" });
  if (!compiled.success) throw new Error(String(compiled.logs));
  const source = await compiled.outputs[0].text(); const page = await browser.newPage();
  await page.route("**/uniform-codec.js", route => route.fulfill({ body: source, contentType: "text/javascript" }));
  await page.goto(address);
  const actual = await page.evaluate(async cases => {
    const moduleUrl = "/uniform-codec.js"; const codec = await import(moduleUrl);
    return cases.map(row => codec.legacyUniformFieldsFrom(new URLSearchParams(row.query)));
  }, normalization.cases);
  expect(actual).toEqual(normalization.cases.map(row => row.expected));
  await page.close();
});

test("catalogue failure stays pending until Clear settles one explicit recovery context", async () => {
  const page = await pageWithClipboard();
  await page.route("**/profiles/index.json", route => route.abort());
  await page.addInitScript(() => {
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function(message: unknown, transfer?: Transferable[] | StructuredSerializeOptions) {
      if ((message as { type: string }).type === "recover-uniform") (window as unknown as { recoveries: unknown[] }).recoveries.push(structuredClone(message));
      return original.call(this, message, Array.isArray(transfer) ? { transfer } : transfer);
    };
    (window as unknown as { recoveries: unknown[] }).recoveries = [];
  });
  const query = "w=168&d=305&h=200&bedX=180&bedY=180&bedZ=180&machine=Bambu+Lab+P2S+0.4+nozzle&process=missing&filament=missing";
  await page.goto(`${address}#${query}`);
  await page.waitForFunction(() => document.getElementById("profileNow")!.textContent!.includes("Couldn't load"));
  expect(await page.evaluate(() => (window as unknown as { recoveries: unknown[] }).recoveries.length)).toBe(0);
  expect(new URL(page.url()).hash.slice(1)).toBe(query);
  await page.click("#profileClear"); await page.waitForSelector("#confirmUniform:not([hidden])");
  const messages = await page.evaluate(() => (window as unknown as { recoveries: { input: { bed: number[] } }[] }).recoveries);
  expect(messages).toHaveLength(1); expect(messages[0].input.bed).toEqual([180, 180, 180]);
  expect(await page.isDisabled("#dl3mf")).toBe(true); expect(new URL(page.url()).hash.slice(1)).toBe(query);
  await page.close();
});

test("worker loss during recovery fails visibly and Retry starts a new request", async () => {
  const page = await pageWithClipboard();
  await page.addInitScript(() => {
    const NativeWorker = Worker; let failed = false;
    window.Worker = class extends NativeWorker {
      override postMessage(message: unknown, transfer?: Transferable[] | StructuredSerializeOptions) {
        if ((message as { type: string }).type === "recover-uniform" && !failed) {
          failed = true; queueMicrotask(() => this.dispatchEvent(new ErrorEvent("error", { message: "simulated recovery transport loss", cancelable: true }))); return;
        }
        super.postMessage(message, Array.isArray(transfer) ? { transfer } : transfer);
      }
    };
  });
  await page.goto(`${address}#w=168&d=305&h=200`);
  await page.waitForSelector("#retryUniform:not([hidden])");
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("stopped");
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.click("#retryUniform"); await page.waitForSelector("#confirmUniform:not([hidden])");
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("287 mm");
  await page.close();
});

test("stale recovery replies cannot replace a newly navigated v6 request", async () => {
  const page = await pageWithClipboard();
  await page.addInitScript(() => {
    const NativeWorker = Worker;
    window.Worker = class extends NativeWorker {
      override postMessage(message: unknown, transfer?: Transferable[] | StructuredSerializeOptions) {
        const request = message as { type: string; id: number };
        if (request.type === "recover-uniform") {
          (window as unknown as { deliverStale: () => void }).deliverStale = () => this.dispatchEvent(new MessageEvent("message", { data: { type: "uniform-recovered", id: request.id, recovery: { kind: "recovered", arrangement: { style: "cascade", tiers: 99, lanesWide: 99, length: 999 } } } }));
          return;
        }
        super.postMessage(message, Array.isArray(transfer) ? { transfer } : transfer);
      }
    };
  });
  await page.goto(`${address}#w=168&d=305&h=200`);
  await page.waitForFunction(() => typeof (window as unknown as { deliverStale?: () => void }).deliverStale === "function");
  await page.goto(`${address}#${identity()}`);
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  await page.evaluate(() => (window as unknown as { deliverStale: () => void }).deliverStale());
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("240 mm");
  expect(await page.isHidden("#confirmUniform")).toBe(true);
  expect(JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("arrangement")!)).toEqual(["flat", 2, 1, 240]);
  await page.close();
});

test("legacy Gridfinity recovery keeps disabled side choices when upgrading", async () => {
  const page = await pageWithClipboard();
  await page.goto(`${address}#w=200&d=305&h=254&base=gridfinity&cascade=off&left=socket&right=tongue`);
  await page.waitForSelector("#confirmUniform:not([hidden])");
  expect(await page.inputValue('[name="left"]')).toBe("socket"); expect(await page.inputValue('[name="right"]')).toBe("tongue");
  await page.click("#confirmUniform");
  const query = new URLSearchParams(new URL(page.url()).hash.slice(1));
  expect(query.get("v")).toBe("6"); expect(query.get("left")).toBe("socket"); expect(query.get("right")).toBe("tongue");
  await page.close();
});

test("settled named printer bed repairs an invalid original legacy bed before replay validation", async () => {
  const page = await pageWithClipboard();
  await page.goto(`${address}#w=168&d=305&h=200&bedX=oops&machine=Bambu+Lab+P2S+0.4+nozzle&process=0.20mm+Standard+%40BBL+P2S&filament=Bambu+PLA+Basic+%40BBL+P2S`);
  await page.waitForSelector("#confirmUniform:not([hidden])");
  expect(await page.inputValue('[name="bedX"]')).toBe("256");
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("287 mm");
  expect(new URL(page.url()).hash).toContain("bedX=oops");
  await page.close();
});

test("an old worker that ignores recovery times out visibly instead of staying pending forever", async () => {
  const page = await pageWithClipboard();
  await page.addInitScript(() => {
    const schedule = window.setTimeout.bind(window);
    window.setTimeout = ((callback: TimerHandler, delay?: number, ...arguments_: unknown[]) => {
      if (delay === 45_000 && typeof callback === "function") {
        (window as unknown as { expireRecovery: () => void }).expireRecovery = () => callback(...arguments_);
        return schedule(() => {}, 0);
      }
      return schedule(callback, delay, ...arguments_);
    }) as typeof window.setTimeout;
    const NativeWorker = Worker;
    window.Worker = class extends NativeWorker {
      override postMessage(message: unknown, transfer?: Transferable[] | StructuredSerializeOptions) {
        if ((message as { type: string }).type !== "recover-uniform") super.postMessage(message, Array.isArray(transfer) ? { transfer } : transfer);
      }
    };
  });
  await page.goto(`${address}#w=168&d=305&h=200`);
  await page.waitForFunction(() => typeof (window as unknown as { expireRecovery?: () => void }).expireRecovery === "function");
  await page.evaluate(() => (window as unknown as { expireRecovery: () => void }).expireRecovery());
  await page.waitForSelector("#retryUniform:not([hidden])");
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("45 seconds");
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.close();
});

for (const resolution of ["complete", "clear", "printer"] as const) test(`pending profile import: ${resolution} settles the single recovery context`, async () => {
  const page = await pageWithClipboard();
  let releaseCatalogue!: () => void;
  const catalogueGate = new Promise<void>(resolve => { releaseCatalogue = resolve; });
  await page.route("**/profiles/index.json", async route => { await catalogueGate; await route.continue(); });
  await page.addInitScript(() => {
    const state = window as unknown as { recoveryRequests: number; releaseProfileImport: () => void };
    state.recoveryRequests = 0;
    const originalRead = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = async function() {
      if (this.name === "held-context.3mf") await new Promise<void>(resolve => { state.releaseProfileImport = resolve; });
      return originalRead.call(this);
    };
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function(message: unknown, transfer?: Transferable[] | StructuredSerializeOptions) {
      if ((message as { type: string }).type === "recover-uniform") state.recoveryRequests++;
      return send.call(this, message, Array.isArray(transfer) ? { transfer } : transfer);
    };
  });
  await page.goto(`${address}#w=168&d=305&h=200&machine=Bambu+Lab+P2S+0.4+nozzle&process=0.20mm+Standard+%40BBL+P2S&filament=Bambu+PLA+Basic+%40BBL+P2S`);
  const config = { printable_area: ["0x0", "256x0", "256x256", "0x256"], printable_height: "256", bed_exclude_area: ["0x0", "100x0", "100x100", "0x100"] };
  await page.setInputFiles("#profileIn", { name: "held-context.3mf", mimeType: "model/3mf", buffer: Buffer.from(zipSync({ "3D/3dmodel.model": strToU8("<model/>"), "Metadata/project_settings.config": strToU8(JSON.stringify(config)) })) });
  await page.waitForFunction(() => typeof (window as unknown as { releaseProfileImport?: () => void }).releaseProfileImport === "function");
  releaseCatalogue();
  await page.waitForFunction(() => document.getElementById("profileNow")!.textContent!.includes("P2S"));
  expect(await page.evaluate(() => (window as unknown as { recoveryRequests: number }).recoveryRequests)).toBe(0);
  if (resolution === "clear") await page.click("#profileClear");
  if (resolution === "printer") await page.selectOption("#pickPrinter", "Bambu Lab X1 Carbon");
  const ignored = resolution === "complete" ? null : page.waitForEvent("console", { predicate: message => message.text().includes("ignored superseded profile import held-context") });
  await page.evaluate(() => (window as unknown as { releaseProfileImport: () => void }).releaseProfileImport());
  if (ignored) await ignored;
  await page.waitForSelector("#confirmUniform:not([hidden])");
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain(resolution === "complete" ? "221 mm" : "287 mm");
  expect(await page.evaluate(() => (window as unknown as { recoveryRequests: number }).recoveryRequests)).toBe(1);
  expect(await page.locator("#profileNow").textContent()).toContain(resolution === "complete" ? "held-context.3mf" : resolution === "clear" ? "No print settings loaded" : "X1 Carbon");
  await page.close();
});

test("invalid legacy inputs explain repair without offering a worker restart loop", async () => {
  const page = await pageWithClipboard(); const original = "w=oops&d=305&h=200";
  await page.goto(`${address}#${original}`);
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("invalid inputs"));
  expect(await page.isHidden("#retryUniform")).toBe(true); expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.fill('[name="w"]', "168"); await page.waitForSelector(".layout");
  expect(new URL(page.url()).hash.slice(1)).toBe(original);
  await page.locator(".layout").first().click();
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("w")).toBe("168");
  await page.close();
});

test("Retry restores original bed, tolerance displays and preset before reconciling the target", async () => {
  const page = await pageWithClipboard();
  let releaseCatalogue!: () => void;
  const gate = new Promise<void>(resolve => { releaseCatalogue = resolve; });
  await page.route("**/profiles/index.json", async route => { await gate; await route.continue(); });
  await page.goto(`${address}#w=168&d=305&h=200&bedX=180&bedY=180&bedZ=180&fit=0.1&lipGap=7&machine=Bambu+Lab+P2S+0.4+nozzle&process=missing&filament=missing`);
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("Waiting"));
  await page.fill('[name="bedX"]', "300");
  await page.evaluate(() => {
    for (const [name, value] of [["fit", "0.2"], ["lipGap", "9"]]) {
      const control = document.querySelector(`[name="${name}"]`) as HTMLInputElement;
      control.value = value; control.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  await page.selectOption('[name="preset"]', "66.3,115.2");
  await page.click("#retryUniform");
  await page.click("#profileClear"); releaseCatalogue();
  await page.waitForSelector("#confirmUniform:not([hidden])");
  expect(await page.inputValue('[name="bedX"]')).toBe("180");
  expect(await page.locator('[name="fitOut"]').textContent()).toBe("0.10"); expect(await page.locator('[name="lipGapOut"]').textContent()).toBe("7");
  expect(await page.inputValue('[name="preset"]')).toBe("custom");
  await page.close();
});

test("recovery basis stays captured when printer settings change, and Share keeps the labelled original", async () => {
  const page = await pageWithClipboard(); const original = "w=168&d=305&h=200&bedX=180&bedY=180&bedZ=180";
  await page.goto(`${address}#${original}`); await page.waitForSelector("#confirmUniform:not([hidden])");
  await page.waitForFunction(() => (document.getElementById("pickPrinter") as HTMLSelectElement).options.length > 1);
  await page.selectOption("#pickPrinter", "Bambu Lab P2S");
  expect(await page.locator("#uniformRequestContext").textContent()).toContain("180 × 180 × 180");
  expect(await page.locator("#uniformCurrentContext").textContent()).toContain("256 × 256 × 256");
  expect(await page.isVisible("#uniformRequestEdits")).toBe(true);
  expect(await page.locator("#share").textContent()).toBe("Copy original link");
  await page.click("#share");
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(`${address}#${original}`);
  await page.click("#confirmUniform");
  const query = new URLSearchParams(new URL(page.url()).hash.slice(1));
  expect(query.get("bedX")).toBe("256");
  expect(query.get("machine")).toBeNull();
  await page.click("#share");
  const shared = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(new URLSearchParams(new URL(shared).hash.slice(1)).get("machine")).toContain("P2S");
  await page.close();
});

test("out-of-range legacy index is disclosed before the recovered baseline zero is accepted", async () => {
  const page = await pageWithClipboard(); await page.goto(`${address}#w=168&d=305&h=200&layout=bad`);
  await page.waitForSelector("#confirmUniform:not([hidden])");
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("old index bad was unavailable; baseline index 0");
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.close();
});

for (const failure of ["transport", "build"] as const) test(`bare automatic selection stays shareable after ${failure} failure`, async () => {
  const page = await pageWithClipboard();
  if (failure === "transport") await page.route("**/worker.js", route => route.abort());
  else await page.addInitScript(() => {
    const NativeWorker = Worker;
    window.Worker = class extends NativeWorker {
      override postMessage(message: unknown, transfer?: Transferable[] | StructuredSerializeOptions) {
        const request = message as { type: string; id: number };
        if (request.type === "build") {
          queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data: { type: "error", of: "build", id: request.id, message: "simulated automatic build failure", fatal: false } })));
          return;
        }
        super.postMessage(message, Array.isArray(transfer) ? { transfer } : transfer);
      }
    };
  });
  await page.goto(address);
  await page.waitForFunction(message => document.getElementById("status")!.textContent!.includes(message), failure === "transport" ? "geometry engine failed" : "simulated automatic build failure");
  expect(await page.isDisabled("#dl3mf")).toBe(true); expect(await page.isDisabled("#share")).toBe(false);
  expect(await page.isHidden("#uniformRequest")).toBe(true);
  expect(await page.locator('.layout[aria-pressed="true"]').count()).toBe(1);
  await page.waitForFunction(() => (document.getElementById("pickPrinter") as HTMLSelectElement).options.length > 1);
  await page.selectOption("#pickPrinter", "Bambu Lab P2S");
  await page.click("#share");
  const query = new URLSearchParams(new URL(await page.evaluate(() => (window as unknown as { copied: string }).copied)).hash.slice(1));
  expect(query.get("machine")).toBe("Bambu Lab P2S 0.4 nozzle"); expect(query.get("v")).toBe("6");
  expect(JSON.parse(query.get("arrangement")!)).toHaveLength(4);
  await page.close();
});

test("Clear is immediately available while a legacy printer target is still unresolved", async () => {
  const page = await pageWithClipboard();
  let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/profiles/index.json", async route => { await gate; await route.continue(); });
  await page.goto(`${address}#w=168&d=305&h=200&machine=Bambu+Lab+P2S+0.4+nozzle&process=missing&filament=missing`);
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("Waiting"));
  expect(await page.isVisible("#profileClear")).toBe(true);
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("Waiting for this link's printer settings");
  await page.click("#profileClear"); release();
  await page.waitForSelector("#confirmUniform:not([hidden])");
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.close();
});

test("edits after capture revalidate the recovered identity without discarding the edits", async () => {
  const page = await pageWithClipboard();
  await page.addInitScript(() => {
    const NativeWorker = Worker;
    window.Worker = class extends NativeWorker {
      override postMessage(message: unknown, transfer?: Transferable[] | StructuredSerializeOptions) {
        if ((message as { type: string }).type === "recover-uniform") {
          (window as unknown as { releaseRecovery: () => void }).releaseRecovery = () => super.postMessage(message);
          return;
        }
        super.postMessage(message, Array.isArray(transfer) ? { transfer } : transfer);
      }
    };
  });
  await page.goto(`${address}#w=168&d=305&h=200`);
  await page.waitForFunction(() => typeof (window as unknown as { releaseRecovery?: () => void }).releaseRecovery === "function");
  await page.fill('[name="d"]', "400");
  expect(await page.isHidden("#retryUniform")).toBe(true);
  await page.evaluate(() => (window as unknown as { releaseRecovery: () => void }).releaseRecovery());
  await page.waitForSelector("#confirmUniform:not([hidden])");
  expect(await page.inputValue('[name="d"]')).toBe("400");
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("287 mm");
  await page.click("#confirmUniform");
  const query = new URLSearchParams(new URL(page.url()).hash.slice(1));
  expect(query.get("d")).toBe("400"); expect(JSON.parse(query.get("arrangement")!)).toEqual(["cascade", 2, 1, 287]);
  await page.close();
});
