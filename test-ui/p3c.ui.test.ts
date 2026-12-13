import { expect, test } from "bun:test";
import { chromium } from "playwright";
import { strFromU8, unzipSync } from "fflate";
import { serveDist } from "../dev";

test("P3C selection survives reload and exports the matching translucent profile", async () => {
  const build = await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited;
  expect(build).toBe(0);
  const server = serveDist(0);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(`http://localhost:${server.port}/index.html`);
    await page.selectOption("#pickPrinter", "Bambu Lab P3C");
    await page.selectOption("#pickFilament", { label: "Bambu PETG Translucent" });
    await page.check("#pickTranslucent");
    await page.waitForSelector("#dl3mf:enabled");
    await page.reload();
    await page.waitForSelector("#dl3mf:enabled");
    expect(await page.inputValue("#form [name=bedZ]")).toBe("260");
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#dl3mf")]);
    const archive = unzipSync(await Bun.file(await download.path()).bytes());
    const config = JSON.parse(strFromU8(archive["Metadata/project_settings.config"]!));
    expect(config.printer_settings_id).toBe("Bambu Lab P3C 0.4 nozzle");
    expect(config.print_settings_id).toBe("0.20mm Standard @BBL P3C");
    expect(config.filament_settings_id).toEqual(["Bambu PETG Translucent @BBL P3C"]);
    expect(config.printable_height).toBe("260");
    expect(config.different_settings_to_system[0]).toContain("outer_wall_speed");
    expect(config.outer_wall_speed).toEqual(["20", "20", "20"]);
  } finally {
    server.stop(true);
    await browser.close();
  }
});
