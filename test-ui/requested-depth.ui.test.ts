import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { serveDist } from "../dev";

let browser: Browser;
let server: ReturnType<typeof serveDist>;
let address: string;
beforeAll(async () => {
  const result = await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited;
  if (result !== 0) throw new Error("build.ts failed");
  server = serveDist(0);
  address = `http://localhost:${server.port}/index.html`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

const card = (page: Page, index: number) => page.locator(".stack-card").nth(index);
const requested = (page: Page, index: number) => card(page, index).locator('[data-stack-field="requestedDepth"]');
const slider = (page: Page, index: number) => card(page, index).locator('[data-stack-field="depth"]');
function link(depths = [480, 300], fields: Record<string, string> = {}) {
  const stacks = depths.map(depth => ({ canDiameter: 66, canHeight: 122.5, depth, tiers: 1, cascade: false }));
  return `${address}#${new URLSearchParams({ v: "3", mode: "mixed", stacks: JSON.stringify(stacks), w: "600", d: "520", h: "400", front: "0", bedX: "1000", bedY: "1000", bedZ: "1000", cascade: "off", cover: "off", slope: "0", ...fields })}`;
}
async function ready(page: Page) {
  await page.waitForFunction(() => !document.getElementById("results")!.hidden
    && !(document.getElementById("dl3mf") as HTMLButtonElement).disabled
    && !document.getElementById("status")!.classList.contains("busy")
    && !/recalculating/i.test(document.getElementById("summary")!.textContent!));
}
async function requests(page: Page) {
  return page.locator('[data-stack-field="requestedDepth"]').evaluateAll(elements => elements.map(element => (element as HTMLInputElement).valueAsNumber));
}
async function sharedDepths(page: Page, expected: number[]) {
  await page.waitForFunction(values => {
    const stacks = JSON.parse(new URLSearchParams(location.hash.slice(1)).get("stacks") ?? "[]");
    return JSON.stringify(stacks.map((stack: { depth: number }) => stack.depth)) === JSON.stringify(values);
  }, expected);
}

test("typing shelf dimensions preserves requested depths in controls, links and actual worker builds", async () => {
  const page = await browser.newPage();
  try {
    await page.addInitScript(() => {
      const captured = window as unknown as { depthBuilds: number[][] };
      captured.depthBuilds = [];
      const NativeWorker = window.Worker;
      window.Worker = class extends NativeWorker {
        override postMessage(message: unknown, transferOrOptions: Transferable[] | StructuredSerializeOptions = []) {
          const request = message as { type: string; layout: { stacks: { options: { length: number } }[] } };
          if (request.type === "build-mixed") captured.depthBuilds.push(request.layout.stacks.map(stack => stack.options.length));
          if (Array.isArray(transferOrOptions)) super.postMessage(message, transferOrOptions);
          else super.postMessage(message, transferOrOptions);
        }
      };
    });
    await page.goto(link()); await ready(page);
    const initialBuilds = await page.evaluate(() => (window as unknown as { depthBuilds: number[][] }).depthBuilds.length);
    expect(initialBuilds).toBeGreaterThan(0);
    const shelf = page.locator('#form [name="d"]');
    await shelf.fill("");
    for (const digit of "600") {
      await shelf.press(digit);
      expect(await requests(page)).toEqual([480, 300]);
      if (digit !== "0" || await shelf.inputValue() !== "600") expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
    }
    await ready(page); await sharedDepths(page, [480, 300]);
    expect(await slider(page, 0).inputValue()).toBe("480");
    expect(await page.evaluate(() => (window as unknown as { depthBuilds: number[][] }).depthBuilds.length)).toBeGreaterThan(initialBuilds);
    expect(await page.evaluate(() => (window as unknown as { depthBuilds: number[][] }).depthBuilds.every(depths => depths[0] === 480 && depths[1] === 300))).toBe(true);
    await shelf.fill("520"); await ready(page);
    await shelf.fill("600"); await ready(page);
    expect(await requests(page)).toEqual([480, 300]);
  } finally { await page.close(); }
});

test("incoming shelf conflicts survive reload until each stack is explicitly adjusted", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(link([600, 650], { d: "700", front: "20" })); await ready(page);
    await page.evaluate(fragment => { location.hash = fragment; }, new URL(link([600, 650], { d: "300", front: "20" })).hash);
    await page.waitForFunction(() => document.getElementById("status")!.textContent!.includes("exact depth 600"));
    expect(await requests(page)).toEqual([600, 650]);
    await sharedDepths(page, [600, 650]);
    expect(await slider(page, 0).isDisabled()).toBe(true);
    expect(await requested(page, 0).getAttribute("aria-invalid")).toBe("true");
    expect(await card(page, 0).locator("[data-stack-depth-value]").textContent()).toBe("600 mm");
    expect(await card(page, 0).locator("[data-stack-depth-conflict]").textContent()).toContain("280 mm shelf limit");
    expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
    await page.reload();
    await page.waitForFunction(() => document.getElementById("status")!.textContent!.includes("exact depth 600"));
    expect(await requests(page)).toEqual([600, 650]);
    await page.getByRole("button", { name: "Adjust stack 1 to fit (280 mm)", exact: true }).click();
    expect(await requests(page)).toEqual([280, 650]);
    expect(await requested(page, 0).evaluate(element => element === document.activeElement)).toBe(true);
    expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
    await page.getByRole("button", { name: "Adjust stack 2 to fit (280 mm)", exact: true }).click();
    await ready(page); await sharedDepths(page, [280, 280]);
    expect(await requested(page, 0).getAttribute("aria-invalid")).toBeNull();
  } finally { await page.close(); }
});

test("can minimum and impossible shelf conflicts preserve exact entry and offer only feasible adjustment", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(link([170, 200])); await ready(page);
    await page.locator('#form [name="d"]').fill("200");
    await page.locator('#form [name="front"]').fill("30");
    await card(page, 0).locator('[data-stack-field="canDiameter"]').fill("200");
    expect(await requested(page, 0).inputValue()).toBe("170");
    expect(await slider(page, 0).getAttribute("min")).toBe("220.5");
    expect(await card(page, 0).locator("[data-stack-depth-bounds]").textContent()).toContain("only 170 mm");
    expect(await card(page, 0).locator('[data-stack-action="adjustDepth"]').count()).toBe(1);
    expect(await card(page, 0).locator('[data-stack-action="adjustDepth"]').isHidden()).toBe(true);
    await page.locator('#form [name="d"]').fill("400");
    expect(await requested(page, 0).inputValue()).toBe("170");
    await page.getByRole("button", { name: "Adjust stack 1 to fit (220.5 mm)", exact: true }).click();
    expect(await requested(page, 0).inputValue()).toBe("220.5");
    expect(await requested(page, 1).inputValue()).toBe("200");
    await ready(page);
    await requested(page, 0).fill("200");
    expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
    expect(await page.locator("#status").textContent()).toContain("Stack 1");
    await requested(page, 0).fill("");
    expect(await requested(page, 0).inputValue()).toBe("");
    expect(await slider(page, 0).isDisabled()).toBe(true);
    expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
    await requested(page, 0).fill("240.7"); await ready(page);
    expect(await slider(page, 0).inputValue()).toBe("240.7");
    await sharedDepths(page, [240.7, 200]);
  } finally { await page.close(); }
});

test("invalid fractional requests survive duplication, reorder and shared-link reload", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(link([480.3, 200], { d: "300" }));
    await page.waitForFunction(() => document.getElementById("status")!.textContent!.includes("exact depth 480.3"));
    await page.getByRole("button", { name: "Duplicate stack 1", exact: true }).click();
    await page.getByRole("button", { name: "Move stack 3 up", exact: true }).click();
    expect(await requests(page)).toEqual([480.3, 200, 480.3]);
    await sharedDepths(page, [480.3, 200, 480.3]);
    expect(await page.locator("[data-stack-depth-bounds]").evaluateAll(elements => new Set(elements.map(element => element.id)).size)).toBe(3);
    await page.reload();
    await page.waitForFunction(() => document.querySelectorAll(".stack-card").length === 3);
    expect(await requests(page)).toEqual([480.3, 200, 480.3]);
    expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
  } finally { await page.close(); }
});

test("first mixed-mode entry and Add seed fitting depths without reseeding retained requests", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(`${address}#w=600&d=300&h=400&front=20&cascade=off&cover=off&bedX=1000&bedY=1000&bedZ=1000`);
    await page.selectOption("#buildMode", "mixed"); await ready(page);
    expect(await requests(page)).toEqual([280, 280]);
    await requested(page, 0).fill("240.7"); await ready(page);
    await page.locator("#addStack").click(); await ready(page);
    expect(await requests(page)).toEqual([240.7, 280, 280]);
    await page.selectOption("#buildMode", "uniform");
    await page.selectOption("#buildMode", "mixed"); await ready(page);
    expect(await requests(page)).toEqual([240.7, 280, 280]);
    await page.locator('#form [name="d"]').fill("100");
    await page.locator("#addStack").click();
    expect(await requested(page, 3).inputValue()).toBe("80");
    expect(await card(page, 3).locator("[data-stack-depth-bounds]").textContent()).toContain("only 80 mm");
    expect(await card(page, 3).locator('[data-stack-action="adjustDepth"]').count()).toBe(1);
    expect(await card(page, 3).locator('[data-stack-action="adjustDepth"]').isHidden()).toBe(true);
    expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
  } finally { await page.close(); }
});

test("fractional can minimum uses exact geometry bounds without a false conflict", async () => {
  const page = await browser.newPage();
  try {
    const stacks = [
      { canDiameter: 170.23, canHeight: 122.5, depth: 190.75, tiers: 1, cascade: false },
      { canDiameter: 66, canHeight: 122.5, depth: 200, tiers: 1, cascade: false },
    ];
    await page.goto(link([190.75, 200], { stacks: JSON.stringify(stacks) })); await ready(page);
    expect(await requested(page, 0).inputValue()).toBe("190.75");
    expect(await requested(page, 0).getAttribute("aria-invalid")).toBeNull();
    expect(await card(page, 0).locator(".stack-depth-recovery").isHidden()).toBe(true);
    expect(await slider(page, 0).getAttribute("min")).toBe("190.73");
    expect(await slider(page, 0).getAttribute("aria-valuetext")).toBe("Requested 190.75 millimetres; slider 190.73 millimetres");
    await requested(page, 0).fill("190.7");
    expect(await requested(page, 0).getAttribute("aria-invalid")).toBe("true");
    expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
    expect(await page.locator("#status").textContent()).toContain("Stack 1");
    await requested(page, 0).fill("600");
    const adjust = page.getByRole("button", { name: "Adjust stack 1 to fit (520 mm)", exact: true });
    expect(await adjust.textContent()).toBe("Adjust to fit (520 mm)");
    await adjust.click(); await ready(page);
    expect(await requested(page, 0).inputValue()).toBe("520");
    await sharedDepths(page, [520, 200]);
  } finally { await page.close(); }
});

test("fractional slider reaches the exact shelf limit and steps back onto its tenths grid", async () => {
  const page = await browser.newPage();
  try {
    const stacks = [
      { canDiameter: 170.23, canHeight: 122.5, depth: 200, tiers: 1, cascade: false },
      { canDiameter: 66, canHeight: 122.5, depth: 200, tiers: 1, cascade: false },
    ];
    await page.goto(link([200, 200], { stacks: JSON.stringify(stacks) })); await ready(page);
    const range = slider(page, 0);
    await range.press("End");
    expect(await requested(page, 0).inputValue()).toBe("520");
    await range.press("ArrowLeft");
    expect(await requested(page, 0).inputValue()).toBe("519.93");
    await range.press("ArrowLeft");
    expect(await requested(page, 0).inputValue()).toBe("519.83");
    await range.press("ArrowRight"); await range.press("ArrowRight");
    expect(await requested(page, 0).inputValue()).toBe("520");
    await range.press("Home");
    expect(await requested(page, 0).inputValue()).toBe("190.73");
    await requested(page, 0).fill("190.75");
    await range.press("ArrowLeft");
    expect(await requested(page, 0).inputValue()).toBe("190.75");
    await requested(page, 0).fill("519.99");
    await range.press("ArrowRight");
    expect(await requested(page, 0).inputValue()).toBe("519.99");
    await range.press("End");
    expect(await requested(page, 0).inputValue()).toBe("520");
  } finally { await page.close(); }
});

test("floating-point minimum arithmetic does not reject an exact decimal request", async () => {
  const page = await browser.newPage();
  try {
    const stacks = [
      { canDiameter: 115.8, canHeight: 122.5, depth: 253.6, tiers: 2, cascade: true },
      { canDiameter: 66, canHeight: 122.5, depth: 200, tiers: 1, cascade: false },
    ];
    await page.goto(link([253.6, 200], { stacks: JSON.stringify(stacks) })); await ready(page);
    expect(await requested(page, 0).inputValue()).toBe("253.6");
    expect(await requested(page, 0).getAttribute("aria-invalid")).toBeNull();
    expect(await slider(page, 0).getAttribute("min")).toBe("253.6");
  } finally { await page.close(); }
});
