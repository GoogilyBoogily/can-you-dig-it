import { uniformFixtureUrl } from "./uniform-fixtures";
import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { serveDist } from "../dev";
import type { Options } from "../src/model";

type PreviewWindow = Window & {
  previewRequests: { type: string; options?: Options }[];
  previewFrames: number;
  previewParts: { name: string; qty: number }[];
  previewPlacements: { part: string }[];
  holdPreviewEstimate: boolean;
  releasePreviewEstimate?: () => void;
};
let browser: Browser;
let server: ReturnType<typeof serveDist>;
let address: string;
beforeAll(async () => {
  const result = await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited;
  if (result !== 0) throw new Error("build.ts failed");
  server = serveDist(0); address = `http://localhost:${server.port}/index.html`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

async function open(page: Page, fragment = "w=168&d=305&h=254", requested = { style: "cascade" as const, tiers: 2, lanesWide: 1, length: 287 }) {
  await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
  await page.addInitScript(() => {
    const state = window as unknown as PreviewWindow;
    state.previewRequests = []; state.previewParts = []; state.previewPlacements = []; state.previewFrames = 0; state.holdPreviewEstimate = false;
    const schedule = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => { state.previewFrames++; return schedule(callback); };
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      override postMessage(message: unknown, transferOrOptions: Transferable[] | StructuredSerializeOptions = []) {
        state.previewRequests.push(structuredClone(message) as PreviewWindow["previewRequests"][number]);
        if (Array.isArray(transferOrOptions)) super.postMessage(message, transferOrOptions);
        else super.postMessage(message, transferOrOptions);
      }
      override set onmessage(callback: ((this: Worker, event: MessageEvent) => unknown) | null) {
        super.onmessage = event => {
          if (!callback) return;
          if (event.data.type === "built") {
            state.previewParts = event.data.parts.map((part: { name: string; qty: number }) => ({ name: part.name, qty: part.qty }));
            state.previewPlacements = event.data.plan.placements.map((placement: { part: string }) => ({ part: placement.part }));
          }
          if (event.data.type === "estimated" && state.holdPreviewEstimate) {
            state.holdPreviewEstimate = false;
            state.releasePreviewEstimate = () => { delete state.releasePreviewEstimate; callback.call(this, event); };
          } else callback.call(this, event);
        };
      }
    };
  });
  await page.goto(uniformFixtureUrl(`${address}#${fragment}`, requested)); await ready(page);
}
async function ready(page: Page) {
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90_000 });
  await page.waitForFunction(() => !document.getElementById("status")!.classList.contains("busy")
    && !/recalculating/i.test(document.getElementById("estimateDetails")?.textContent ?? "recalculating"));
}
async function lastBuild(page: Page) {
  return page.evaluate(() => (window as unknown as PreviewWindow).previewRequests.filter(request => request.type === "build").at(-1)!.options!);
}
const arrangement = (options: Options) => ({ cascade: options.cascade, tiers: options.tiers, lanes: options.lanesWide, depth: options.length });

test("appearance edits preserve a non-first separate-tier arrangement by its actual build semantics", async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await open(page, "w=300&d=520&h=450", { style: "cascade", tiers: 4, lanesWide: 2, length: 520 });
    expect(await page.locator(".layout").nth(1).getAttribute("aria-pressed")).toBe("true");
    const separate = page.locator(".layout").filter({ hasText: "separate tiers" });
    expect(await separate.count()).toBe(2);
    await separate.last().click(); await ready(page);
    const previous = arrangement(await lastBuild(page));
    const requestedTuple = [previous.cascade ? "cascade" : "flat", previous.tiers, previous.lanes, previous.depth];
    expect(previous.cascade).toBe(false);
    expect(await page.locator(".layout[aria-pressed=true]").textContent()).toContain("separate tiers");
    await page.locator("#appearanceOptions > summary").click();
    const edits = [["pattern", "circle"], ["hexAuto", false], ["hexR", "14"], ["solid", true], ["design", "minimal"]] as const;
    for (const [name, value] of edits) {
      const field = page.locator(`#form [name='${name}']`);
      if (typeof value === "boolean") await field.setChecked(value);
      else if (name === "hexR") await field.fill(value);
      else await field.selectOption(value);
      await ready(page);
      const options = await lastBuild(page);
      expect(arrangement(options)).toEqual(previous);
      expect({ value: options[name as keyof Options] }).toEqual({ value: name === "hexR" ? Number(value) : value });
      await page.waitForFunction(tuple => new URLSearchParams(location.hash.slice(1)).get("arrangement") === JSON.stringify(tuple), requestedTuple);
    }
    // A half-typed value must invalidate exports without discarding arrangement intent.
    const retainedIndex = await page.locator(".layout").evaluateAll(elements => elements.findIndex(element => element.getAttribute("aria-pressed") === "true"));
    await page.locator("[name='hexR']").fill("2");
    await page.waitForSelector("#results[hidden]", { state: "attached" });
    expect(await page.locator("#status").textContent()).toMatch(/cell|hexR|between|at least/i);
    expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
    await page.locator("[name='hexR']").fill("");
    await page.locator("[name='hexR']").pressSequentially("14"); await ready(page);
    expect(arrangement(await lastBuild(page))).toEqual(previous);
    expect(await page.locator(".layout").nth(retainedIndex).getAttribute("aria-pressed")).toBe("true");
    await page.waitForFunction(tuple => new URLSearchParams(location.hash.slice(1)).get("arrangement") === JSON.stringify(tuple), requestedTuple);
    // Structural conflicts keep the request until an explicit fitting alternative is chosen.
    await page.locator("[name='hexR']").fill("2");
    await page.locator("[name='d']").fill("500");
    await page.locator("[name='hexR']").fill("14");
    await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("exceeds usable shelf depth"));
    expect(await page.isDisabled("#dl3mf")).toBe(true);
    expect(await page.locator('.layout[aria-pressed="true"]').count()).toBe(0);
    await page.waitForFunction(() => new URLSearchParams(location.hash.slice(1)).get("d") === "500");
    expect(JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("arrangement")!)).toEqual(requestedTuple);
    await page.locator(".layout").first().click(); await ready(page);
    expect(await page.locator(".layout").first().getAttribute("aria-pressed")).toBe("true");
    expect(await page.locator("#layouts [role='status']").count()).toBe(0);
  } finally { await page.close(); }
}, 240_000);

test("passive estimate completion retains plate selection, camera pixels, focus and scroll", async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await open(page);
    await page.selectOption("#pickPrinter", "Bambu Lab P2S"); await ready(page);
    await page.evaluate(() => { (window as unknown as PreviewWindow).holdPreviewEstimate = true; });
    await page.check("#pickTranslucent");
    await page.waitForFunction(() => !!(window as unknown as PreviewWindow).releasePreviewEstimate);
    const plate = page.locator("#plates .plate").first();
    await plate.focus(); await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Front view", exact: true }).click();
    await plate.focus();
    const canvas = page.locator("#viewer canvas");
    const before = await canvas.screenshot();
    const position = await page.evaluate(() => ({ document: scrollY, print: document.querySelector(".print-section")!.scrollTop }));
    await page.evaluate(() => (window as unknown as PreviewWindow).releasePreviewEstimate!()); await ready(page);
    expect(await page.locator("#plates .plate").first().getAttribute("aria-pressed")).toBe("true");
    expect(await page.locator("#plates .plate").first().evaluate(element => element === document.activeElement)).toBe(true);
    expect(await page.evaluate(() => ({ document: scrollY, print: document.querySelector(".print-section")!.scrollTop }))).toEqual(position);
    expect((await canvas.screenshot()).equals(before)).toBe(true);
    expect(await page.locator("#plates .plate").first().evaluate(element => getComputedStyle(element).boxShadow)).not.toBe("none");
  } finally { await page.close(); }
}, 120_000);

for (const width of [390, 1440]) test(`plate pointer navigation respects the ${width}px screen and keyboard list focus`, async () => {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  try {
    await open(page);
    const plate = page.locator("#plates .plate").first();
    await plate.scrollIntoViewIfNeeded();
    const prior = await page.locator("#previewHeading").boundingBox();
    await plate.click();
    const after = await page.locator("#previewHeading").boundingBox();
    expect(await plate.getAttribute("aria-pressed")).toBe("true");
    expect(await page.locator("#viewer").getAttribute("aria-label")).toBe("Print plate 1");
    if (width === 390) {
      expect(after!.y).toBeGreaterThanOrEqual(40);
      expect(after!.y).toBeLessThan(100);
    } else expect(after!.y).toBe(prior!.y);
    await plate.scrollIntoViewIfNeeded(); await plate.focus();
    const keyboardPosition = await page.evaluate(() => scrollY);
    await page.keyboard.press("Enter");
    expect(await plate.evaluate(element => element === document.activeElement)).toBe(true);
    expect(await page.evaluate(() => scrollY)).toBe(keyboardPosition);
    await page.keyboard.press("Space");
    expect(await plate.evaluate(element => element === document.activeElement)).toBe(true);
    expect(await page.evaluate(() => scrollY)).toBe(keyboardPosition);
  } finally { await page.close(); }
}, 120_000);

for (const theme of ["light", "dark"]) test(`${theme} result contrast and compact help remain accessible on desktop and phone`, async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await open(page);
    await page.selectOption("#theme", theme);
    const skip = page.locator(".skip-preview");
    expect((await skip.boundingBox())!.x).toBeLessThan(0);
    await skip.focus();
    expect((await skip.boundingBox())!.x).toBeGreaterThanOrEqual(0);
    expect(await page.locator("#viewer-camera-help").evaluate(element => element.tagName)).toBe("DETAILS");
    expect(await page.locator("#viewer-camera-help").evaluate(element => (element as HTMLDetailsElement).open)).toBe(false);
    const accessibility = await page.context().newCDPSession(page);
    const tree = await accessibility.send("Accessibility.getFullAXTree");
    const canvasNode = tree.nodes.find(node => node.name?.value === "3D organizer preview");
    expect(canvasNode?.description?.value).toMatch(/arrow keys[\s\S]*Shift \+ arrows[\s\S]*Home/);
    await accessibility.detach();
    await page.locator("#viewer-camera-help > summary").click();
    expect(await page.locator("#viewer-camera-help").evaluate(element => (element as HTMLDetailsElement).open)).toBe(true);
    expect(await page.locator("#viewer-camera-help").textContent()).toContain("Shift + arrows");
    expect(await page.locator(".camera-controls button").count()).toBe(5);
    await page.locator("#plates .plate").first().click();
    const contrasts = await page.evaluate(() => {
      const luminance = (color: string) => {
        const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(channel => channel / 255).map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
        return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
      };
      const ratio = (foreground: string, background: string) => {
        const values = [luminance(foreground), luminance(background)].sort((first, second) => second - first);
        return (values[0] + 0.05) / (values[1] + 0.05);
      };
      const probe = document.createElement("span"); probe.className = "warn";
      document.getElementById("summary")!.append(probe);
      const warning = getComputedStyle(probe).color; probe.remove();
      const plate = document.querySelector(".plate[aria-pressed=true] .n")!;
      let surfaceElement = document.querySelector(".print-section")!;
      while (getComputedStyle(surfaceElement).backgroundColor === "rgba(0, 0, 0, 0)" && surfaceElement.parentElement) surfaceElement = surfaceElement.parentElement;
      const surface = getComputedStyle(surfaceElement).backgroundColor;
      return { warning: ratio(warning, surface), plate: ratio(getComputedStyle(plate).color, surface), cue: getComputedStyle(plate).textDecorationLine };
    });
    expect(contrasts.warning).toBeGreaterThanOrEqual(4.5);
    expect(contrasts.plate).toBeGreaterThanOrEqual(4.5);
    expect(contrasts.cue).toContain("underline");
    for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 560 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect((await page.locator("#viewer canvas").boundingBox())!.height).toBeGreaterThanOrEqual(200);
    }
    expect(await page.locator("#pickTranslucent").locator("..").textContent()).toContain("selected material");
  } finally { await page.close(); }
}, 120_000);

test("a completed preview schedules no recurring app frames while idle and repaints every visible mutation", async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await open(page);
    const canvas = page.locator("#viewer canvas");
    const initial = await canvas.screenshot();
    await page.waitForTimeout(200);
    const frames = await page.evaluate(() => (window as unknown as PreviewWindow).previewFrames);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => (window as unknown as PreviewWindow).previewFrames)).toBe(frames);
    async function changes(action: () => Promise<unknown>) {
      const before = await canvas.screenshot(); await action();
      expect((await canvas.screenshot()).equals(before)).toBe(false);
    }
    await changes(() => page.getByRole("button", { name: "Front view", exact: true }).click());
    await changes(() => page.getByRole("button", { name: "Side view", exact: true }).click());
    await changes(() => page.getByRole("button", { name: "Reset view", exact: true }).click());
    await changes(() => page.getByRole("button", { name: "Zoom in", exact: true }).click());
    await changes(() => page.getByRole("button", { name: "Zoom out", exact: true }).click());
    await changes(async () => { await canvas.focus(); await page.keyboard.press("ArrowRight"); });
    await changes(() => page.keyboard.press("Shift+ArrowUp"));
    await changes(() => page.keyboard.press("+"));
    await changes(() => page.keyboard.press("Home"));
    await changes(async () => {
      const bounds = (await canvas.boundingBox())!;
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await page.mouse.down();
      await page.mouse.move(bounds.x + bounds.width / 2 + 40, bounds.y + bounds.height / 2 + 20);
      await page.mouse.up();
    });
    await changes(async () => { await canvas.hover(); await page.mouse.wheel(0, 120); });
    await changes(() => page.locator("#showCans input").uncheck());
    await changes(() => page.locator("#showGrid input").uncheck());
    await changes(() => page.locator("#showBed input").check());
    await changes(() => page.locator("#explode input").evaluate(element => {
      const input = element as HTMLInputElement; input.value = "0.8"; input.dispatchEvent(new Event("input", { bubbles: true }));
    }));
    await changes(() => page.locator("#tabs [data-key^='part:']").first().click());
    await changes(() => page.locator("#plates .plate").first().click());
    await changes(() => page.locator("#tabs [data-key='assembly']").click());
    expect((await canvas.screenshot()).equals(initial)).toBe(false);
    await page.setViewportSize({ width: 1280, height: 720 });
    expect((await canvas.screenshot()).length).toBeGreaterThan(2000);
    const beforeRestore = await canvas.screenshot();
    const contextSupport = await canvas.evaluate(element => {
      const canvas = element as HTMLCanvasElement;
      const context = canvas.getContext("webgl2");
      const extension = context?.getExtension("WEBGL_lose_context");
      if (!extension) return false;
      canvas.dataset.contextRestored = "false";
      canvas.addEventListener("webglcontextrestored", () => { canvas.dataset.contextRestored = "true"; }, { once: true });
      extension.loseContext();
      setTimeout(() => extension.restoreContext(), 100);
      return true;
    });
    if (contextSupport) {
      await page.waitForFunction(() => document.querySelector("#viewer canvas")?.getAttribute("data-context-restored") === "true");
      expect((await canvas.screenshot()).equals(beforeRestore)).toBe(true);
    } else console.warn("UNKNOWN: Chromium did not expose WEBGL_lose_context; context restore pixels were not verified.");
    const beforeClear = await canvas.screenshot();
    await page.locator("[name='canD']").fill("500");
    await page.waitForSelector("#results[hidden]", { state: "attached" });
    const cleared = await canvas.screenshot();
    expect(cleared.equals(beforeClear)).toBe(false);
    await page.waitForTimeout(200);
    const idle = await page.evaluate(() => (window as unknown as PreviewWindow).previewFrames);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => (window as unknown as PreviewWindow).previewFrames)).toBe(idle);
  } finally { await page.close(); }
}, 120_000);


test("STL copy guidance matches every physical copy and keeps disclosure focus during real estimate updates", async () => {
  const page = await browser.newPage();
  try {
    await open(page);
    const quantities = page.locator("#quantityDetails");
    expect(await quantities.evaluate(element => (element as HTMLDetailsElement).open)).toBe(false);
    await quantities.locator(":scope > summary").click();
    expect(await quantities.locator("summary").textContent()).toBe("STL files and print copies");
    const actual = await page.evaluate(() => {
      const state = window as unknown as PreviewWindow;
      return { parts: state.previewParts, counts: state.previewPlacements.reduce((counts, placement) => {
        counts[placement.part] = (counts[placement.part] ?? 0) + 1; return counts;
      }, {} as Record<string, number>), rows: [...document.querySelectorAll("#quantityDetails tbody tr")].map(row => ({
        file: row.querySelector("th")!.textContent!, copies: Number(row.querySelector("td")!.textContent),
      })) };
    });
    expect(actual.parts.length).toBeGreaterThan(0);
    expect(actual.rows).toEqual(actual.parts.map(part => ({ file: `${part.name}.stl`, copies: part.qty })));
    for (const part of actual.parts) expect(actual.counts[part.name]).toBe(part.qty);
    await page.selectOption("#pickPrinter", "Bambu Lab P2S"); await ready(page);
    expect(await quantities.evaluate(element => (element as HTMLDetailsElement).open)).toBe(true);
    await page.evaluate(() => { (window as unknown as PreviewWindow).holdPreviewEstimate = true; });
    await page.check("#pickTranslucent");
    await page.waitForFunction(() => !!(window as unknown as PreviewWindow).releasePreviewEstimate);
    const quantitySummary = quantities.locator(":scope > summary");
    await quantitySummary.focus();
    const position = await page.evaluate(() => ({ document: scrollY, print: document.querySelector(".print-section")!.scrollTop }));
    await page.evaluate(() => (window as unknown as PreviewWindow).releasePreviewEstimate!()); await ready(page);
    expect(await quantities.evaluate(element => (element as HTMLDetailsElement).open)).toBe(true);
    expect(await quantitySummary.evaluate(element => element === document.activeElement)).toBe(true);
    expect(await page.evaluate(() => ({ document: scrollY, print: document.querySelector(".print-section")!.scrollTop }))).toEqual(position);

    // A later response must honor focus that the user has already moved elsewhere.
    await page.evaluate(() => { (window as unknown as PreviewWindow).holdPreviewEstimate = true; });
    await page.uncheck("#pickTranslucent");
    await page.waitForFunction(() => !!(window as unknown as PreviewWindow).releasePreviewEstimate);
    await quantitySummary.focus();
    await page.locator("#share").focus();
    await page.evaluate(() => (window as unknown as PreviewWindow).releasePreviewEstimate!()); await ready(page);
    expect(await page.locator("#share").evaluate(element => element === document.activeElement)).toBe(true);
    expect(await quantities.evaluate(element => (element as HTMLDetailsElement).open)).toBe(true);
  } finally { await page.close(); }
}, 120_000);


test("every result disclosure retains keyboard focus and open state across held real estimates", async () => {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await open(page);
    await page.selectOption("#pickPrinter", "Bambu Lab P2S"); await ready(page);
    const details = ["estimateDetails", "dimensionDetails", "quantityDetails"];
    for (const [index, identifier] of details.entries()) {
      await page.evaluate(() => { (window as unknown as PreviewWindow).holdPreviewEstimate = true; });
      await page.locator("#pickTranslucent").setChecked(index % 2 === 0);
      await page.waitForFunction(() => !!(window as unknown as PreviewWindow).releasePreviewEstimate);
      const disclosure = page.locator(`#${identifier}`);
      const heading = disclosure.locator(":scope > summary");
      await heading.focus();
      if (!await disclosure.evaluate(element => (element as HTMLDetailsElement).open)) await page.keyboard.press("Enter");
      const before = await page.evaluate(() => ({ document: scrollY, print: document.querySelector(".print-section")!.scrollTop }));
      await page.evaluate(() => (window as unknown as PreviewWindow).releasePreviewEstimate!()); await ready(page);
      expect(await heading.evaluate(element => element === document.activeElement)).toBe(true);
      expect(await disclosure.evaluate(element => (element as HTMLDetailsElement).open)).toBe(true);
      expect(await page.evaluate(() => ({ document: scrollY, print: document.querySelector(".print-section")!.scrollTop }))).toEqual(before);
    }
    // Mixed stack details share the same stable-ID preservation path.
    await page.goto(`${address}#${new URLSearchParams({ v: "3", mode: "mixed", w: "400", d: "400", h: "300", cascade: "off", cover: "off", slope: "0",
      stacks: JSON.stringify([{ canDiameter: 66, canHeight: 122.5, depth: 240, tiers: 1 }, { canDiameter: 53, canHeight: 134, depth: 240, tiers: 1 }]) })}`);
    await ready(page);
    await page.selectOption("#pickPrinter", "Bambu Lab P2S"); await ready(page);
    await page.uncheck("#pickTranslucent"); await ready(page);
    await page.evaluate(() => { (window as unknown as PreviewWindow).holdPreviewEstimate = true; });
    await page.check("#pickTranslucent");
    await page.waitForFunction(() => !!(window as unknown as PreviewWindow).releasePreviewEstimate);
    const stackHeading = page.locator("#stackDetails > summary");
    await stackHeading.focus(); await page.keyboard.press("Enter");
    const before = await page.evaluate(() => ({ document: scrollY, print: document.querySelector(".print-section")!.scrollTop }));
    await page.evaluate(() => (window as unknown as PreviewWindow).releasePreviewEstimate!()); await ready(page);
    expect(await stackHeading.evaluate(element => element === document.activeElement)).toBe(true);
    expect(await page.locator("#stackDetails").evaluate(element => (element as HTMLDetailsElement).open)).toBe(true);
    expect(await page.evaluate(() => ({ document: scrollY, print: document.querySelector(".print-section")!.scrollTop }))).toEqual(before);
  } finally { await page.close(); }
}, 120_000);
