import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser } from "playwright";
import { serveDist } from "../dev";
import { uniformFixtureUrl } from "./uniform-fixtures";

let browser: Browser, server: ReturnType<typeof serveDist>, address: string;
beforeAll(async () => {
  if (await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited) throw new Error("Build failed");
  server = serveDist(0); address = `http://localhost:${server.port}/index.html`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

test("a 313 mm physical row keeps its exact request when the shelf crosses its 317 mm boundary", async () => {
  const page = await browser.newPage();
  await page.addInitScript(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: async (value: string) => { (window as unknown as { copied: string }).copied = value; } } }); });
  const arrangement = { style: "flat", tiers: 2, lanesWide: 2, length: 480 } as const;
  await page.goto(uniformFixtureUrl(`${address}#w=317&d=500&h=400&left=tongue&right=tongue&flat=off`, arrangement));
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  expect(await page.locator("#summary").textContent()).toContain("313 × 480");
  expect(await page.locator('.layout[aria-pressed="true"]').textContent()).toContain("313 × 480");
  await page.fill('[name="w"]', "316");
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("shelf width"));
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  expect(await page.locator('.layout[aria-pressed="true"]').count()).toBe(0);
  await page.click("#share");
  const shared = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(JSON.parse(new URLSearchParams(new URL(shared).hash.slice(1)).get("arrangement")!)).toEqual(["flat", 2, 2, 480]);
  await page.reload();
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("shelf width"));
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.fill('[name="w"]', "317");
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  expect(await page.locator("#summary").textContent()).toContain("313 × 480");
  await page.close();
});

test("a lone lane retains 4 mm on each side of its actual outer tongue", async () => {
  const page = await browser.newPage();
  await page.goto(uniformFixtureUrl(`${address}#w=162&d=500&h=400&left=tongue&right=socket&flat=off`, { style: "flat", tiers: 2, lanesWide: 1, length: 480 }));
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("shelf width"));
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.fill('[name="w"]', "163");
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  expect(await page.locator("#summary").textContent()).toContain("155 × 480");
  await page.close();
});

test("short requested lanes fit without charging selected tongues that have no physical schedule", async () => {
  const page = await browser.newPage();
  await page.goto(uniformFixtureUrl(`${address}#w=283&d=260&h=400&left=tongue&right=tongue&flat=off`, { style: "flat", tiers: 2, lanesWide: 2, length: 260 }));
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  expect(await page.locator("#summary").textContent()).toContain("279 × 260");
  await page.close();
});

test("legacy recovery preserves the old two-lane identity and explains its corrected width conflict", async () => {
  const page = await browser.newPage();
  const original = "w=314&d=500&h=400&left=tongue&right=tongue&flat=off";
  await page.goto(`${address}#${original}`);
  await page.waitForSelector("#confirmUniform:not([hidden])");
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("2 lanes wide");
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("shelf width");
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  expect(new URL(page.url()).hash).toBe(`#${original}`);
  await page.click("#confirmUniform");
  const requested = new URLSearchParams(new URL(page.url()).hash.slice(1)).get("arrangement");
  expect(JSON.parse(requested!)[2]).toBe(2);
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.reload();
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("shelf width"));
  expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("arrangement")).toBe(requested);
  await page.fill('[name="w"]', "317");
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  expect(await page.locator("#summary").textContent()).toContain("313 ×");
  expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("arrangement")).toBe(requested);
  await page.close();
});

test("fractional physical width is retained in cards and the print summary", async () => {
  const page = await browser.newPage();
  await page.goto(uniformFixtureUrl(`${address}#w=84.4&d=500&h=400&canL=60.9&left=none&right=none&flat=off`, { style: "flat", tiers: 2, lanesWide: 1, length: 480 }));
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  expect(await page.locator("#summary").textContent()).toContain("76.4 × 480");
  expect(await page.locator('.layout[aria-pressed="true"]').textContent()).toContain("76.4 × 480");
  await page.close();
});


test("a width-height tradeoff shows two attainable single-lane alternatives", async () => {
  const page = await browser.newPage();
  await page.goto(uniformFixtureUrl(`${address}#w=145&d=260&h=150&canD=120&slope=10&cover=off&left=tongue&right=tongue&flat=off`, { style: "flat", tiers: 1, lanesWide: 1, length: 260 }));
  await page.waitForFunction(() => document.getElementById("layouts")!.textContent!.includes("Single-lane options"));
  const text = await page.locator("#layouts").textContent();
  expect(text).toContain("146 mm wide × 172 mm high");
  expect(text).toContain("180 mm wide × 151 mm high");
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.fill('[name="w"]', "146"); await page.fill('[name="h"]', "172");
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  await page.close();
});

test("a covered lane on feet accepts an exact nominal height without rounding away a tier", async () => {
  const page = await browser.newPage();
  const height = "262.6330127018922";
  await page.goto(uniformFixtureUrl(`${address}#w=146&d=260&h=${height}&canD=180&slope=10&cover=on&base=feet&left=tongue&right=tongue&flat=off`, { style: "flat", tiers: 1, lanesWide: 1, length: 260 }));
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  expect(await page.locator("#summary").textContent()).toContain("138 × 260");
  expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("h")).toBe(height);
  await page.fill('[name="h"]', String(Number(height) - 0.001));
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("shelf height"));
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.fill('[name="h"]', height);
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  await page.close();
});
