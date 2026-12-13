import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser } from "playwright";
import { unzipSync } from "fflate";
import { serveDist } from "../dev";
import { composeProfile, defaultPicks, INDEX_URL, type ProfileIndex } from "../src/profiles";

const catalogue: ProfileIndex = await Bun.file(INDEX_URL).json();
const profile = composeProfile(catalogue, defaultPicks(catalogue, "Bambu Lab P2S 0.4 nozzle"));
let browser: Browser;
let server: ReturnType<typeof serveDist>;
beforeAll(async () => {
  const exitCode = await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited;
  if (exitCode) throw new Error("build failed");
  server = serveDist(0); browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

test("mixed download keeps custom packing bounds and raw P2S settings while using the profile's multi-plate grid", async () => {
  const page = await browser.newPage();
  try {
    await page.addInitScript(configBase64 => localStorage.setItem("can-you-dig-it.profile", JSON.stringify({ v: 2, name: "saved-p2s.3mf", configBase64 })), Buffer.from(profile).toString("base64"));
    const hash = new URLSearchParams({ v: "3", mode: "mixed", w: "500", d: "520", h: "250", front: "0", bedX: "240", bedY: "240", bedZ: "240",
      stacks: JSON.stringify([
        { canDiameter: 66, canHeight: 122.5, depth: 480, tiers: 1, cascade: false, cover: false, slope: 0 },
        { canDiameter: 53, canHeight: 134, depth: 300, tiers: 1, cascade: false, cover: false, slope: 0 },
      ]) });
    await page.goto(`http://localhost:${server.port}/index.html#${hash}`);
    await page.waitForFunction(() => !(document.getElementById("dl3mf") as HTMLButtonElement).disabled
      && !document.getElementById("status")!.classList.contains("busy") && !/recalculating/i.test(document.getElementById("summary")!.textContent ?? ""));
    expect(await page.locator('#form [name="bedX"]').inputValue()).toBe("240");
    expect(await page.textContent("#profileNow")).toContain("saved-p2s.3mf");
    const download = page.waitForEvent("download"); await page.click("#dl3mf");
    const stream = await (await download).createReadStream();
    if (!stream) throw new Error("Missing 3MF stream");
    const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const files = unzipSync(Buffer.concat(chunks));
    expect(files["Metadata/project_settings.config"]).toEqual(new Uint8Array(profile));
    const metadata = new TextDecoder().decode(files["Metadata/model_settings.config"]);
    const plates = [...metadata.matchAll(/<plate>[\s\S]*?<\/plate>/g)];
    expect(plates.length).toBeGreaterThan(3);
    const objectPlates = new Map<number, number>();
    for (const plate of plates) {
      const identifier = Number(plate[0].match(/key="plater_id" value="(\d+)"/)![1]) - 1;
      for (const object of plate[0].matchAll(/key="object_id" value="(\d+)"/g)) objectPlates.set(Number(object[1]), identifier);
    }
    const model = new TextDecoder().decode(files["3D/3dmodel.model"]);
    const columns = Math.ceil(Math.sqrt(plates.length));
    let inspectedVertices = 0;
    for (const object of model.matchAll(/<object id="(\d+)"[\s\S]*?<\/object>/g)) {
      const plate = objectPlates.get(Number(object[1]));
      if (plate === undefined) throw new Error("Object without assigned plate");
      const origin = [(plate % columns) * 256 * 6 / 5, -Math.floor(plate / columns) * 256 * 6 / 5];
      for (const vertex of object[0].matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)) {
        const local = [Number(vertex[1]) - origin[0], Number(vertex[2]) - origin[1], Number(vertex[3])];
        for (const coordinate of local) { expect(coordinate).toBeGreaterThanOrEqual(-1e-5); expect(coordinate).toBeLessThanOrEqual(240 + 1e-5); }
        inspectedVertices++;
      }
    }
    expect(inspectedVertices).toBeGreaterThan(100);
    expect(objectPlates.size).toBeGreaterThan(plates.length);
  } finally { await page.close(); }
});
