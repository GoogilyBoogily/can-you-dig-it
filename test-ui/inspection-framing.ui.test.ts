import {afterAll, beforeAll, expect, test} from "bun:test";
import {chromium, type Browser, type Page} from "playwright";

let browser: Browser;
let server: ReturnType<typeof Bun.serve>;

beforeAll(async () => {
  const bundle = await Bun.build({entrypoints: [new URL("../src/viewer.ts", import.meta.url).pathname], target: "browser"});
  if (!bundle.success) throw new Error(bundle.logs.map(String).join("\n"));
  const script = await bundle.outputs[0].text();
  server = Bun.serve({port: 0, fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/viewer.js") return new Response(script, {headers: {"Content-Type": "application/javascript"}});
    if (path === "/styles.css") return new Response(Bun.file("styles.css"));
    return new Response('<link rel="stylesheet" href="/styles.css"><style>body{display:block;margin:0}#viewer{width:100vw;height:480px}</style><div id="viewer" class="viewer"></div><div class="stagebar"></div>', {headers: {"Content-Type": "text/html"}});
  }});
  browser = await chromium.launch();
});

afterAll(async () => {await browser?.close(); server?.stop(true);});

async function visibleCorners(page: Page) {
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  return page.evaluate(() => {
    const {viewer, positions} = (window as any).framingFixture;
    viewer.cam.updateMatrixWorld(true);
    const Vector = viewer.cam.position.constructor;
    const corners = [];
    for (let index = 0; index < positions.length; index += 3) {
      corners.push(new Vector(positions[index], positions[index + 1], positions[index + 2]).project(viewer.cam).toArray());
    }
    return {corners, positions: Array.from(positions)};
  });
}

for (const width of [240, 390, 1000]) test(`inspection framing keeps the complete model visible at ${width}px`, async () => {
  const page = await browser.newPage({viewport: {width, height: 1000}});
  try {
    await page.goto(`http://localhost:${server.port}`);
    const original = await page.evaluate(async () => {
      const {Viewer} = await import(`${location.origin}/viewer.js`);
      const viewer = new Viewer(document.getElementById("viewer")!);
      const positions = new Float32Array([0,0,0, 292,0,0, 292,185.5,0, 0,185.5,0, 0,0,222, 292,0,222, 292,185.5,222, 0,185.5,222]);
      const indices = new Uint32Array([0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7]);
      viewer.showImported({audit:null, notice:"Framing fixture", positions:[Float64Array.from(positions)],
        meshes:[{name:"box", pos:positions, idx:indices, bbox:[0,0,0,292,185.5,222]}],
        views:[{kind:"assembly",label:"Fixture",bounds:[0,0,0,292,185.5,222],occurrences:[{geometry:0,label:"box",push:[0,0,0],matrix:[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]}]}],
        buildObjects:1, nonPrintableObjects:0, storedVertices:8, storedTriangles:12, repeatedIndexTriangles:0}, 0);
      Object.assign(window, {framingFixture:{viewer, positions}});
      return Array.from(positions);
    });
    async function assertVisible() {
      const result = await visibleCorners(page);
      expect(result.positions).toEqual(original);
      for (const corner of result.corners) {
        expect(Math.abs(corner[0])).toBeLessThan(1);
        expect(Math.abs(corner[1])).toBeLessThan(1);
        expect(Math.abs(corner[2])).toBeLessThan(1);
      }
    }
    await assertVisible();
    await page.getByRole("button", {name:"Reset view", exact:true}).click();
    await assertVisible();
    await page.locator(".inspection > summary").click();
    for (const direction of ["front", "rear", "left", "right", "top", "bottom"]) {
      await page.getByRole("button", {name:`Inspect ${direction}`, exact:true}).click();
      await assertVisible();
    }
    await page.getByLabel("Inspect part", {exact:true}).selectOption({index:1});
    await page.getByRole("button", {name:"Zoom in", exact:true}).click();
    await page.getByRole("button", {name:"Frame selected", exact:true}).click();
    await assertVisible();
    await page.locator(".inspection > summary").click();
    await assertVisible();
    await page.locator(".inspection > summary").click();
    await page.locator(".can-envelope > summary").click();
    await page.getByLabel("Can overall length (mm)", {exact:true}).fill("155.8");
    await page.getByLabel("Can maximum diameter (mm)", {exact:true}).fill("57.5");
    await page.getByLabel("Reference centre X (mm)", {exact:true}).fill("1000");
    await page.getByRole("button", {name:"Apply envelope", exact:true}).click();
    await page.getByRole("button", {name:"Frame envelope", exact:true}).click();
    await visibleCorners(page);
    const referenceExtents = await page.evaluate(() => {
      const {viewer} = (window as any).framingFixture;
      const cylinder = viewer.canEnvelopeGroup.getObjectByName("can-reference-cylinder");
      cylinder.updateMatrixWorld(true);
      const Vector = viewer.cam.position.constructor;
      let horizontal = 0, vertical = 0;
      const positions = cylinder.geometry.attributes.position;
      for (let index = 0; index < positions.count; index++) {
        const projected = new Vector().fromBufferAttribute(positions, index).applyMatrix4(cylinder.matrixWorld).project(viewer.cam);
        horizontal = Math.max(horizontal, Math.abs(projected.x));
        vertical = Math.max(vertical, Math.abs(projected.y));
      }
      return {horizontal, vertical, targetX:viewer.target.x};
    });
    expect(referenceExtents.horizontal).toBeLessThan(1);
    expect(referenceExtents.vertical).toBeLessThan(1);
    expect(referenceExtents.targetX).toBeCloseTo(1000, 5);
  } finally {await page.close();}
});
