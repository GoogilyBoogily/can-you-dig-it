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

test("the narrow-can 442 mm requested cascade reaches ready downloads through the real worker", async () => {
  const page = await browser.newPage();
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const replies: { type: string; message?: string; parts?: { name: string; qty: number }[] }[] = [];
    (window as unknown as { buildReplies: typeof replies }).buildReplies = replies;
    const OriginalWorker = window.Worker;
    window.Worker = class extends OriginalWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        this.addEventListener("message", event => {
          if (event.data.type === "built" || event.data.type === "error" && event.data.of === "build")
            replies.push({ type: event.data.type, message: event.data.message,
              parts: event.data.parts?.map((part: { name: string; qty: number }) => ({ name: part.name, qty: part.qty })) });
        });
      }
    };
  });
  await page.goto(uniformFixtureUrl(`${address}#w=180&d=442&h=300&front=0&canL=40&cascade=on`,
    { style: "cascade", tiers: 3, lanesWide: 2, length: 442 }));
  await page.waitForFunction(() => (window as unknown as { buildReplies: unknown[] }).buildReplies.length > 0, undefined, { timeout: 90000 });
  const replies = await page.evaluate(() => (window as unknown as { buildReplies: { type: string; message?: string; parts?: { name: string; qty: number }[] }[] }).buildReplies);
  expect(replies.filter(reply => reply.type === "error")).toEqual([]);
  const parts = replies.find(reply => reply.type === "built")!.parts!;
  expect(parts).toHaveLength(25);
  expect(parts.reduce((total, part) => total + part.qty, 0)).toBe(76);
  await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
  expect(await page.isDisabled("#dlstl")).toBe(false);
  expect(JSON.parse(new URLSearchParams(new URL(page.url()).hash.slice(1)).get("arrangement")!)).toEqual(["cascade", 3, 2, 442]);
  expect(pageErrors).toEqual([]);
  await page.close();
});
