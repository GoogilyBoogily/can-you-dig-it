import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { strToU8, unzipSync, zipSync } from "fflate";
import { serveDist } from "../dev";
import { uniformFixtureUrl } from "./uniform-fixtures";

let browser: Browser, server: ReturnType<typeof serveDist>, address: string;
beforeAll(async () => {
  if (await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited) throw new Error("Build failed");
  server = serveDist(0); address = `http://localhost:${server.port}/index.html`;
  browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

async function ready(page: Page) {
  await page.waitForFunction(() => !document.getElementById("results")!.hidden
    && !(document.getElementById("dl3mf") as HTMLButtonElement).disabled
    && !document.getElementById("status")!.classList.contains("busy")
    && !/recalculating/i.test(document.getElementById("summary")!.textContent ?? ""));
}

const shifted = strToU8(JSON.stringify({ printable_area: ["20x20", "240x20", "240x240", "20x240"], printable_height: "256" }));
const original = new Uint8Array([239, 187, 191, ...strToU8('{"filament_density":["1.27"]}')]);
const uploaded = (name: string, config: Uint8Array) => ({ name, mimeType: "model/3mf",
  buffer: Buffer.from(zipSync({ "Metadata/project_settings.config": config })) });

test("automatic fractional capacity reaches the actual worker and its complete download", async () => {
  const page = await browser.newPage();
  await page.goto(uniformFixtureUrl(`${address}#w=150&d=220&h=220&front=0&canD=66.1&slope=9.78&cascade=off&cover=off&left=none&right=none`,
    { style: "flat", tiers: 2, lanesWide: 1, length: 154 }));
  await ready(page);
  expect(await page.locator("#summary").textContent()).toContain("4 cans");
  await page.click("#automaticUniform");
  await page.waitForFunction(() => document.getElementById("summary")!.textContent!.includes("6 cans"));
  await ready(page);
  expect(await page.locator(".layout").first().textContent()).toContain("6");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#dl3mf")]);
  const files = unzipSync(new Uint8Array(await Bun.file(await download.path()).arrayBuffer()));
  const model = new TextDecoder().decode(files["3D/3dmodel.model"]);
  expect([...model.matchAll(/<item objectid=/g)]).toHaveLength(10);
  await page.close();
});

test("widening the shelf retains the real printable six-can lower lane family", async () => {
  const page = await browser.newPage();
  await page.goto(uniformFixtureUrl(`${address}#w=300&d=240&h=210&front=0&canL=230&cascade=off&left=none&right=none`,
    { style: "flat", tiers: 2, lanesWide: 1, length: 220 }));
  await ready(page);
  await page.click("#automaticUniform");
  await page.fill('[name="w"]', "600");
  await page.waitForFunction(() => !document.getElementById("uniformRequest")!.hidden === false
    && document.getElementById("summary")!.textContent!.includes("6 cans"));
  await ready(page);
  expect(await page.locator(".layout").count()).toBeGreaterThan(0);
  expect(await page.locator("#summary").textContent()).toContain("245.5 × 220");
  await page.close();
});

test("incompatible rear-loading links retain their exact tuple and block downloads through reload", async () => {
  const page = await browser.newPage();
  const request = { style: "cascade", tiers: 2, lanesWide: 1, length: 480 } as const;
  await page.goto(uniformFixtureUrl(`${address}#w=400&d=520&h=350&rearLoad=on&cascade=on`, request));
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("odd"));
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  expect(JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("arrangement")!)).toEqual(["cascade", 2, 1, 480]);
  await page.reload();
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("odd"));
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  expect(JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("arrangement")!)).toEqual(["cascade", 2, 1, 480]);
  await page.click("#automaticUniform");
  await ready(page);
  expect(await page.locator('.layout[aria-pressed="true"]').textContent()).toContain("3 tiers");
  await page.close();
});

test("shifted and oversized imports preserve the last working settings and exported raw bytes", async () => {
  const page = await browser.newPage();
  await page.goto(uniformFixtureUrl(`${address}#w=300&d=305&h=200&front=0&cascade=off&cover=off&slope=0`,
    { style: "flat", tiers: 2, lanesWide: 2, length: 286 }));
  await ready(page);
  await page.setInputFiles("#profileIn", uploaded("working.3mf", original));
  await page.waitForFunction(() => document.getElementById("profileNow")!.textContent!.includes("working.3mf"));
  const saved = await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"));
  await page.setInputFiles("#profileIn", uploaded("shifted.3mf", shifted));
  await page.waitForFunction(() => /shifted|origin|0x0/.test(document.getElementById("status")!.textContent ?? ""));
  expect(await page.locator("#profileNow").textContent()).toContain("working.3mf");
  expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(saved);
  const oversized = zipSync({ "Metadata/project_settings.config": strToU8(JSON.stringify({ notes: " ".repeat(4_010_000) })) });
  const header = new DataView(oversized.buffer, oversized.byteOffset, oversized.byteLength);
  header.setUint32(22, 100, true);
  let changed = false;
  for (let index = 0; index <= oversized.length - 46; index++) if (header.getUint32(index, true) === 0x02014b50) {
    header.setUint32(index + 24, 100, true); changed = true; break;
  }
  if (!changed) throw new Error("Oversized fixture has no central directory");
  await page.setInputFiles("#profileIn", { name: "oversized.3mf", mimeType: "model/3mf", buffer: Buffer.from(oversized) });
  await page.waitForFunction(() => document.getElementById("status")!.textContent!.includes("4 MB"));
  expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(saved);
  await ready(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#dl3mf")]);
  const files = unzipSync(new Uint8Array(await Bun.file(await download.path()).arrayBuffer()));
  expect(files["Metadata/project_settings.config"]).toEqual(original);
  await page.close();
});

test("stored shifted settings stay preserved but inactive on startup", async () => {
  const page = await browser.newPage();
  const saved = JSON.stringify({ v: 2, name: "shifted.3mf", configBase64: Buffer.from(shifted).toString("base64") });
  await page.addInitScript(value => localStorage.setItem("can-you-dig-it.profile", value), saved);
  await page.goto(uniformFixtureUrl(`${address}#w=300&d=305&h=200&front=0&cascade=off&cover=off&slope=0`,
    { style: "flat", tiers: 2, lanesWide: 2, length: 286 }));
  await ready(page);
  expect(await page.locator("#profileNow").textContent()).toContain("preserved");
  expect(await page.evaluate(() => localStorage.getItem("can-you-dig-it.profile"))).toBe(saved);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#dl3mf")]);
  const files = unzipSync(new Uint8Array(await Bun.file(await download.path()).arrayBuffer()));
  expect(files["Metadata/project_settings.config"]).toBeUndefined();
  await page.close();
});

test("fractional automatic recommendations preserve exact arrangement identity through Share and reload", async () => {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (value: string) => {
      (window as unknown as { copied: string }).copied = value;
    } } });
  });
  await page.goto(uniformFixtureUrl(`${address}#w=150&d=220&h=220&front=0&canD=66.1&slope=9.78&cascade=off&cover=off&left=none&right=none`,
    { style: "flat", tiers: 2, lanesWide: 1, length: 154 }));
  await ready(page);
  await page.click("#automaticUniform");
  await page.waitForFunction(() => document.getElementById("summary")!.textContent!.includes("6 cans"));
  await ready(page);
  await page.click("#share");
  const shared = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  const arrangement = new URLSearchParams(new URL(shared).hash.slice(1)).get("arrangement");
  const fields = JSON.parse(arrangement!);
  expect(fields.slice(0, 3)).toEqual(["flat", 2, 1]);
  expect(fields[3]).toBeCloseTo(219.8, 8);
  await page.goto(shared);
  await ready(page);
  expect(await page.locator("#summary").textContent()).toContain("6 cans");
  expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("arrangement")).toBe(arrangement);
  await page.close();
});

test("legacy even-tier rear-loading intent is recovered before current incompatibility is explained", async () => {
  const page = await browser.newPage();
  const originalHash = "w=400&d=520&h=240&rearLoad=on&layout=0";
  await page.goto(`${address}#${originalHash}`);
  await page.waitForSelector("#confirmUniform:not([hidden])");
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("2 tiers");
  expect(await page.locator("#uniformRequestDetails").textContent()).toContain("odd");
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  expect(new URL(page.url()).hash).toBe(`#${originalHash}`);
  await page.click("#confirmUniform");
  const arrangement = new URLSearchParams(new URL(page.url()).hash.slice(1)).get("arrangement");
  expect(JSON.parse(arrangement!).slice(0, 2)).toEqual(["cascade", 2]);
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.reload();
  await page.waitForFunction(() => document.getElementById("uniformRequestDetails")!.textContent!.includes("odd"));
  expect(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("arrangement")).toBe(arrangement);
  expect(await page.isDisabled("#dl3mf")).toBe(true);
  await page.close();
});
