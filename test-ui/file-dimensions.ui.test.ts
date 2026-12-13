import { expect, test } from "bun:test";
import { chromium } from "playwright";
import { serveDist } from "../dev";
import { uniformFixtureUrl } from "./uniform-fixtures";

test("Inspect compares recorded lane depth, shelf front gap and separate plate spans with the current form", async () => {
  expect(await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited).toBe(0);
  const server = serveDist(0);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(uniformFixtureUrl(`http://localhost:${server.port}/index.html#w=300&d=300&h=300&front=0&base=flat`,
      { style: "flat", tiers: 1, lanesWide: 1, length: 240 }));
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#dl3mf")]);
    const file = await download.path();
    await page.fill("#form [name=front]", "80");
    await page.locator("#viewer-inspect > summary").click();
    await page.click("#inspectFileOpen");
    await page.setInputFiles("#inspectionFile", { name: download.suggestedFilename(), mimeType: "model/3mf", buffer: Buffer.from(await Bun.file(file).bytes()) });
    await page.waitForSelector("#inspectionFileContent:visible");
    await page.locator("#inspectionReport summary").click();
    expect(await page.innerText("#inspectionShelfCheck")).toContain("Exceeds usable depth");
    expect(await page.innerText("#inspectionBedCheck")).toContain("All spans within these dimensions");
    expect(await page.innerText("#inspectionCanCheck")).toContain("remain unchecked");
  } finally {
    server.stop(true);
    await browser.close();
  }
});
