import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { serveDist } from "../dev";
import type { IndependentRowRequest } from "../src/model";
import type { Req } from "../src/worker";

type RowWarningWindow = Window & { rowWarningRequests: Extract<Req, { type: "build-rows" }>[] };
let browser: Browser;
let server: ReturnType<typeof serveDist>;
let address: string;
const lane = { canDiameter: 66, canHeight: 122.5, depth: 240, slope: 3, lipGap: 5 };
const row = (overrides: Partial<IndependentRowRequest> = {}): IndependentRowRequest => ({
  lanes: [lane, { ...lane }, { ...lane }], repeat: 1, rowHeight: "auto", rowSpan: "auto", alignment: "centre", rearLoad: false, ...overrides,
});
const repeatedRows = [row({ repeat: 2, rearLoad: true }), row({ lanes: [{ ...lane, slope: 0 }, lane, { ...lane }] })];
const carrier = "Carrier and shoe interfaces currently require separate walls";
const slopes = "Different deck slopes";
const firstCopy = "Level 1 (Row 1, copy 1 of 2)";
const secondCopy = "Level 2 (Row 1, copy 2 of 2)";
const finalLevel = "Level 3 (Row 2)";
const originalWarnings = [
  `${firstCopy}: Lanes 1 and 2 retain both walls: ${carrier}`,
  `${firstCopy}: Lanes 2 and 3 retain both walls: ${carrier}`,
  `${secondCopy}: Lanes 1 and 2 retain both walls: ${carrier}`,
  `${secondCopy}: Lanes 2 and 3 retain both walls: ${carrier}`,
  `${finalLevel}: Lanes 1 and 2 retain both walls: ${slopes}`,
  `${finalLevel}: Lanes 2 and 3 retain both walls: ${carrier}`,
];
const groupedWarnings = [
  `Both walls retained: ${carrier} · ${firstCopy}: lanes 1 and 2, 2 and 3; ${secondCopy}: lanes 1 and 2, 2 and 3; ${finalLevel}: lanes 2 and 3`,
  `Both walls retained: ${slopes} · ${finalLevel}: lanes 1 and 2`,
];

beforeAll(async () => {
  const exitCode = await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited;
  if (exitCode !== 0) throw new Error("build.ts failed, cannot test row-warning grouping");
  server = serveDist(0); address = `http://localhost:${server.port}/index.html`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

function link(rows = repeatedRows, sharing = true) {
  return `${address}#${new URLSearchParams({ v: "5", mode: "rows", rows: JSON.stringify(rows), shareWalls: sharing ? "on" : "off",
    topCover: "on", w: "600", d: "400", h: "500", front: "0", base: "flat" })}`;
}
async function instrument(page: Page) {
  await page.addInitScript(() => {
    const observed = window as unknown as RowWarningWindow; observed.rowWarningRequests = [];
    const NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      override postMessage(message: unknown, transfers: Transferable[] | StructuredSerializeOptions = []) {
        const request = message as Req;
        if (request.type === "build-rows") observed.rowWarningRequests.push(structuredClone(request));
        if (Array.isArray(transfers)) super.postMessage(message, transfers);
        else super.postMessage(message, transfers);
      }
    };
  });
}
async function sourceWarnings(page: Page) {
  return page.evaluate(() => {
    const request = (window as unknown as RowWarningWindow).rowWarningRequests.at(-1);
    if (!request) throw new Error("No real independent-row build request was observed");
    return request.layout.warnings;
  });
}
async function ready(page: Page) {
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90_000 });
  await page.waitForFunction(() => !document.getElementById("status")!.classList.contains("busy")
    && !/recalculating/i.test(document.getElementById("estimateDetails")?.textContent ?? "recalculating"), null, { timeout: 90_000 });
}
const warnings = (page: Page) => page.locator("#summary .result-consequences > .warn");
const occurrences = (text: string, phrase: string) => text.split(phrase).length - 1;

async function expectDownloads(page: Page) {
  expect(await page.locator("#dl3mf").isEnabled()).toBe(true);
  expect(await page.locator("#dlstl").isEnabled()).toBe(true);
}

test("repeated row warnings show each exact reason once with every physical level and lane pair", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await instrument(page); await page.goto(link()); await ready(page);
    expect(await sourceWarnings(page)).toEqual(originalWarnings);
    const messages = await warnings(page).allTextContents();
    expect(messages).toEqual(groupedWarnings);
    expect(occurrences(messages[0], carrier)).toBe(1);
    expect(occurrences(messages[1], slopes)).toBe(1);
    for (const level of [firstCopy, secondCopy, finalLevel]) expect(occurrences(messages[0], level)).toBe(1);
    expect(occurrences(messages[0], "1 and 2")).toBe(2);
    expect(occurrences(messages[0], "2 and 3")).toBe(3);
    expect(occurrences(messages[1], finalLevel)).toBe(1);
    expect(occurrences(messages[1], "1 and 2")).toBe(1);
    expect(messages[1]).not.toContain("copy");
    expect(await page.locator("#rowDetails").evaluate(element => (element as HTMLDetailsElement).open)).toBe(false);
    expect(await warnings(page).evaluateAll(elements => elements.every(element => !element.closest("details")))).toBe(true);
    expect(await page.locator("#printActions").evaluate(element => !!(element.previousElementSibling?.classList.contains("result-consequences")))).toBe(true);
    await expectDownloads(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await page.close(); }
}, 180_000);

test("sharing, slope and repetition edits refresh grouped targets while preserving individual row detail", async () => {
  const page = await browser.newPage();
  try {
    await instrument(page); await page.goto(link()); await ready(page);
    expect(await sourceWarnings(page)).toEqual(originalWarnings);
    expect(await warnings(page).allTextContents()).toEqual(groupedWarnings);
    await page.uncheck('[name="rowsShareWalls"]'); await ready(page);
    expect(await sourceWarnings(page)).toEqual([]);
    expect(await warnings(page).allTextContents()).toEqual([]);
    await expectDownloads(page);
    await page.check('[name="rowsShareWalls"]'); await ready(page);
    expect(await sourceWarnings(page)).toEqual(originalWarnings);
    expect(await warnings(page).allTextContents()).toEqual(groupedWarnings);
    const upperCard = page.locator(".custom-row-card").first();
    await upperCard.locator(".custom-lane-card").last().locator('[data-lane-field="slope"]').fill("3"); await ready(page);
    expect(await sourceWarnings(page)).toEqual([
      `${firstCopy}: Lanes 1 and 2 retain both walls: ${carrier}`,
      `${firstCopy}: Lanes 2 and 3 retain both walls: ${carrier}`,
      `${secondCopy}: Lanes 1 and 2 retain both walls: ${carrier}`,
      `${secondCopy}: Lanes 2 and 3 retain both walls: ${carrier}`,
      `${finalLevel}: Lanes 1 and 2 retain both walls: ${carrier}`,
      `${finalLevel}: Lanes 2 and 3 retain both walls: ${carrier}`,
    ]);
    expect(await warnings(page).allTextContents()).toEqual([
      `Both walls retained: ${carrier} · ${firstCopy}: lanes 1 and 2, 2 and 3; ${secondCopy}: lanes 1 and 2, 2 and 3; ${finalLevel}: lanes 1 and 2, 2 and 3`,
    ]);
    await upperCard.locator(".custom-lane-card").last().locator('[data-lane-field="slope"]').fill("0"); await ready(page);
    expect(await sourceWarnings(page)).toEqual(originalWarnings);
    expect(await warnings(page).allTextContents()).toEqual(groupedWarnings);
    await page.locator(".custom-row-card").last().locator('[data-row-field="repeat"]').fill("1"); await ready(page);
    expect(await sourceWarnings(page)).toEqual([
      `Level 1 (Row 1): Lanes 1 and 2 retain both walls: ${carrier}`,
      `Level 1 (Row 1): Lanes 2 and 3 retain both walls: ${carrier}`,
      `Level 2 (Row 2): Lanes 1 and 2 retain both walls: ${slopes}`,
      `Level 2 (Row 2): Lanes 2 and 3 retain both walls: ${carrier}`,
    ]);
    expect(await warnings(page).allTextContents()).toEqual([
      `Both walls retained: ${carrier} · Level 1 (Row 1): lanes 1 and 2, 2 and 3; Level 2 (Row 2): lanes 2 and 3`,
      `Both walls retained: ${slopes} · Level 2 (Row 2): lanes 1 and 2`,
    ]);
    expect((await warnings(page).allTextContents()).join(" ")).not.toContain("copy");
    const disclosure = page.locator("#rowDetails > summary"); await disclosure.focus(); await page.keyboard.press("Enter");
    expect(await disclosure.evaluate(element => element === document.activeElement)).toBe(true);
    expect(await page.locator("#rowDetails .custom-row-result > h3").allTextContents()).toEqual(["Level 2 · Row 2", "Level 1 · Row 1"]);
    expect(await page.locator('[data-resolved-row="0"] ul > li').allTextContents()).toEqual([
      `Lanes 1 and 2 keep both walls: ${carrier}`, `Lanes 2 and 3 keep both walls: ${carrier}`,
    ]);
    expect(await page.locator('[data-resolved-row="1"] ul > li').allTextContents()).toEqual([
      `Lanes 1 and 2 keep both walls: ${slopes}`, `Lanes 2 and 3 keep both walls: ${carrier}`,
    ]);
    await expectDownloads(page);
  } finally { await page.close(); }
}, 180_000);

test("navigating to actually shared or singleton rows removes every obsolete warning group", async () => {
  const page = await browser.newPage();
  try {
    await instrument(page); await page.goto(link()); await ready(page);
    expect(await sourceWarnings(page)).toEqual(originalWarnings);
    expect(await warnings(page).allTextContents()).toEqual(groupedWarnings);
    await page.goto(link([row({ lanes: [lane, { ...lane, canHeight: 134 }] })])); await ready(page);
    expect(await sourceWarnings(page)).toEqual([]);
    expect(await warnings(page).count()).toBe(0);
    expect(await page.locator("#rowDetails").textContent()).toContain("1 of 1 adjacent boundaries share a wall");
    expect(await page.locator("#rowDetails ul > li").count()).toBe(0);
    await expectDownloads(page);
    await page.goto(link([row({ lanes: [lane] })])); await ready(page);
    expect(await sourceWarnings(page)).toEqual([]);
    expect(await warnings(page).count()).toBe(0);
    expect(await page.locator("#rowDetails").textContent()).toContain("0 of 0 adjacent boundaries share a wall");
    expect(await page.locator("#rowDetails .custom-row-result > h3").allTextContents()).toEqual(["Level 1 · Row 1"]);
    await expectDownloads(page);
  } finally { await page.close(); }
}, 180_000);
