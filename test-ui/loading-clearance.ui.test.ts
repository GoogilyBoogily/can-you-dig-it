import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser } from "playwright";
import { unzipSync } from "fflate";
import { serveDist } from "../dev";
import { mixedPartManifest } from "../src/assembly";
import { defaultPicks, INDEX_URL, type ProfileIndex } from "../src/profiles";
import type { MixedLayout } from "../src/solver";
import type { PackedPlacement } from "../src/export";
import type { Req, Res } from "../src/worker";

type Point = [number, number];
type CaptureWindow = Window & { loadingCapture: { layouts: Record<number, MixedLayout>; built: { id: number; placements: PackedPlacement[]; plates: number } | null } };
const catalogue: ProfileIndex = await Bun.file(INDEX_URL).json();
const picks = defaultPicks(catalogue, "Bambu Lab P2S 0.4 nozzle");
let browser: Browser;
let server: ReturnType<typeof serveDist>;
beforeAll(async () => {
  const exitCode = await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited;
  if (exitCode) throw new Error("build failed");
  server = serveDist(0); browser = await chromium.launch();
});
afterAll(async () => { await browser?.close(); server?.stop(true); });

// Independent polygon clipping of written triangle projections; no kernel,
// production window builder, tessellated cylinder or plateOrigin is used.
function projectedAreaInside(triangle: Point[], rectangle: [number, number, number, number]) {
  let polygon = triangle;
  for (const [axis, boundary, greater] of [[0, rectangle[0], true], [1, rectangle[1], true], [0, rectangle[2], false], [1, rectangle[3], false]] as const) {
    const clipped: Point[] = [];
    for (let index = 0; index < polygon.length; index++) {
      const current = polygon[index], next = polygon[(index + 1) % polygon.length];
      const currentInside = greater ? current[axis] >= boundary : current[axis] <= boundary;
      const nextInside = greater ? next[axis] >= boundary : next[axis] <= boundary;
      if (currentInside) clipped.push(current);
      if (currentInside !== nextInside) {
        const fraction = (boundary - current[axis]) / (next[axis] - current[axis]);
        clipped.push([current[0] + fraction * (next[0] - current[0]), current[1] + fraction * (next[1] - current[1])]);
      }
    }
    polygon = clipped;
  }
  return Math.abs(polygon.reduce((sum, point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    return sum + point[0] * next[1] - point[1] * next[0];
  }, 0)) / 2;
}

test("the serialized-facet oracle detects a bridge even when every vertex is outside the opening", () => {
  const rectangle: [number, number, number, number] = [-0.5, -0.5, 0.5, 0.5];
  expect(projectedAreaInside([[-2, -2], [2, -2], [0, 2]], rectangle)).toBe(1);
  expect(projectedAreaInside([[2, 2], [3, 2], [2, 3]], rectangle)).toBe(0);
  expect(projectedAreaInside([[0.5, -1], [0.5, 0], [0.5, 1]], rectangle)).toBe(0);
});

for (const tiers of [2, 3]) {
  test(`actual ${tiers}-tier shared mixed download leaves the full loading projection empty in every serialized cover`, async () => {
    const page = await browser.newPage();
    try {
      await page.addInitScript(() => {
        const state = window as unknown as CaptureWindow;
        state.loadingCapture = { layouts: {}, built: null };
        const NativeWorker = window.Worker;
        window.Worker = class extends NativeWorker {
          override postMessage(message: unknown, transferOrOptions: Transferable[] | StructuredSerializeOptions = []) {
            const request = message as Req;
            if (request.type === "build-mixed") state.loadingCapture.layouts[request.id] = structuredClone(request.layout);
            if (Array.isArray(transferOrOptions)) super.postMessage(message, transferOrOptions);
            else super.postMessage(message, transferOrOptions);
          }
          override set onmessage(callback: ((this: Worker, event: MessageEvent<Res>) => unknown) | null) {
            super.onmessage = event => {
              const response = event.data as Res;
              if (response.type === "built") state.loadingCapture.built = { id: response.id, placements: structuredClone(response.plan.placements), plates: response.nplates };
              callback?.call(this, event);
            };
          }
        };
      });
      const hash = new URLSearchParams({ v: "4", mode: "mixed", shareWalls: "on", w: "800", d: "1000", h: "800", front: "0",
        machine: picks.machine, process: picks.process, filament: picks.filament, cascade: "on", cover: "on", slope: "3",
        design: tiers === 2 ? "standard" : "minimal", bedX: "256", bedY: "256", bedZ: "256",
        stacks: JSON.stringify([122.5, 134, 115].map(canHeight => ({ canDiameter: 66, canHeight, depth: tiers === 2 ? 640 : 900, tiers }))) });
      await page.goto(`http://localhost:${server.port}/index.html#${hash}`);
      await page.waitForFunction(() => !(document.getElementById("dl3mf") as HTMLButtonElement).disabled
        && !document.getElementById("status")!.classList.contains("busy") && !/recalculating/i.test(document.getElementById("summary")!.textContent ?? ""));
      const capture = await page.evaluate(() => (window as unknown as CaptureWindow).loadingCapture);
      if (!capture.built) throw new Error("No actual built response captured");
      const built = capture.built, layout = capture.layouts[built.id];
      expect(layout.boundaries?.filter(boundary => boundary.kind === "shared")).toHaveLength(2);
      const sources = new Map(mixedPartManifest(layout).map(part => [part.name, part.source]));
      const download = page.waitForEvent("download"); await page.click("#dl3mf");
      const stream = await (await download).createReadStream();
      if (!stream) throw new Error("No download stream");
      const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
      const files = unzipSync(Buffer.concat(chunks));
      const model = new TextDecoder().decode(files["3D/3dmodel.model"]);
      const objects = [...model.matchAll(/<object id="(\d+)"[\s\S]*?<\/object>/g)];
      expect(objects).toHaveLength(built.placements.length);
      const columns = Math.ceil(Math.sqrt(built.plates));
      let coverCount = 0, triangleCount = 0;
      for (const object of objects) {
        const placement = built.placements[Number(object[1]) - 1], source = sources.get(placement.part);
        if (source?.kind !== "stack" || source.source.kind !== "cover") continue;
        coverCount++;
        const { options, derived } = layout.stacks[source.stackIndex];
        const centre = derived.L / 2 - options.wall - 3 - (options.canD + 8) / 2;
        const rectangle: [number, number, number, number] = [centre - options.canD / 2, -derived.IW / 2, centre + options.canD / 2, derived.IW / 2];
        const origin = [(placement.plate % columns) * 256 * 6 / 5, -Math.floor(placement.plate / columns) * 256 * 6 / 5];
        const points: Point[] = [...object[0].matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)].map(vertex => {
          const x = Number(vertex[1]) - origin[0] - placement.translation[0];
          const y = Number(vertex[2]) - origin[1] - placement.translation[1];
          return placement.rotation90 ? [y, -x] : [x, y];
        });
        for (const triangle of object[0].matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)) {
          const area = projectedAreaInside(triangle.slice(1).map(index => points[Number(index)]), rectangle);
          expect(area, `${placement.part}: material in full-cylinder loading projection`).toBeLessThan(1e-6);
          triangleCount++;
        }
      }
      expect(coverCount).toBe(layout.stacks.reduce((count, stack) => count + stack.derived.seams.length + 1, 0));
      expect(coverCount).toBeGreaterThan(3);
      expect(triangleCount).toBeGreaterThan(100);
    } finally { await page.close(); }
  });
}
