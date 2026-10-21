import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser } from "playwright";
import { serveDist } from "../dev";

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

test("uniform no-fit guidance exposes the actual minimum-lane printer restriction", async () => {
  const page = await browser.newPage();
  try {
    await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
    await page.goto(`${address}#w=600&d=520&h=500&front=0&canL=180&bedX=180&bedY=180&bedZ=180&cascade=off&left=none&right=none`);
    await page.waitForFunction(() => document.getElementById("layouts")?.textContent?.includes("minimum-length separate tier"));
    expect(await page.locator("#layouts").textContent()).toContain("Nothing fits");
    expect(await page.locator("#layouts").textContent()).toContain("FAIL end wall");
    expect(await page.locator("#layouts").textContent()).toContain("neither orientation");
    expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
    expect(await page.locator("#dlstl").isDisabled()).toBe(true);
    expect(await page.locator("#results").isHidden()).toBe(true);
  } finally { await page.close(); }
}, 120_000);

test("shallow-depth guidance reports the supported physical minimum precisely", async () => {
  const page = await browser.newPage();
  try {
    await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
    await page.goto(`${address}#w=150&d=100&h=105&front=0&cascade=off&left=none&right=none`);
    await page.waitForFunction(() => document.getElementById("layouts")?.textContent?.includes("Usable depth"));
    expect(await page.locator("#layouts").textContent()).toContain("100 mm");
    expect(await page.locator("#layouts").textContent()).toContain("112.6 mm");
    expect(await page.locator("#dl3mf").isDisabled()).toBe(true);
  } finally { await page.close(); }
}, 120_000);
