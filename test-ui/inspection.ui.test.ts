import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page } from "playwright";
import { unzipSync } from "fflate";
import { serveDist } from "../dev";
import { DEFAULTS, solve } from "../src/geometry";
import { assemblyPlacements, assemblyCans, partManifest, PREVIEW_INSTANCE_LIMIT } from "../src/assembly";
import * as THREE from "three";

let browser: Browser;
let fixtureServer: ReturnType<typeof Bun.serve>;
let applicationServer: ReturnType<typeof serveDist>;

beforeAll(async () => {
  const bundle = await Bun.build({ entrypoints: [new URL("../src/viewer.ts", import.meta.url).pathname], target: "browser" });
  if (!bundle.success) throw new Error(bundle.logs.map(String).join("\n"));
  const viewerSource = await bundle.outputs[0].text();
  fixtureServer = Bun.serve({ port: 0, fetch: request => {
    const path = new URL(request.url).pathname;
    if (path === "/viewer.js") return new Response(viewerSource, { headers: { "Content-Type": "application/javascript" } });
    if (path === "/styles.css") return new Response(Bun.file("styles.css"));
    return new Response('<link rel="stylesheet" href="/styles.css"><div id="viewer" class="viewer" style="width:800px;height:600px"></div><div class="stagebar"></div>', { headers: { "Content-Type": "text/html" } });
  } });
  browser = await chromium.launch();
}, 120_000);

afterAll(async () => { await browser?.close(); fixtureServer?.stop(true); applicationServer?.stop(true); });

async function rendered(page: Page) {
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

async function fixture(page: Page) {
  await page.goto(`http://localhost:${fixtureServer.port}`);
  await page.evaluate(async () => {
    const { Viewer } = await import(`${location.origin}/viewer.js`);
    const viewer = new Viewer(document.getElementById("viewer")!);
    const positions = new Float32Array([0,0,0, 10,0,0, 10,20,0, 0,20,0, 0,0,30, 10,0,30, 10,20,30, 0,20,30]);
    const indices = new Uint32Array([0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7]);
    const block = { name: "fixture-block", pos: positions, idx: indices, bbox: [0,0,0,10,20,30] };
    const other = { ...block, name: "other-block" };
    const plan = { geometries: [block, other], placements: [
      { name: "first", part: block.name, geometry: 0, plate: 0, rotation90: false, translation: [40,50,0], bbox: [40,50,0,50,70,30] },
      { name: "second", part: block.name, geometry: 0, plate: 0, rotation90: true, translation: [90,100,0], bbox: [70,100,0,90,110,30] },
      { name: "other", part: other.name, geometry: 1, plate: 0, rotation90: false, translation: [130,150,0], bbox: [130,150,0,140,170,30] },
    ] };
    viewer.showPlate(plan, [256,256,256]);
    Object.assign(window, { inspectionFixture: { viewer, positions, indices, originalPositions: Array.from(positions), originalIndices: Array.from(indices), plan } });
  });
  await rendered(page);
}

async function inspect(page: Page) {
  await page.locator(".inspection > summary").click();
  await rendered(page);
}

async function selectFirst(page: Page) {
  await page.getByLabel("Inspect part", { exact: true }).selectOption("fixture-block");
  await page.getByLabel("Shown copy", { exact: true }).fill("1");
  await page.getByRole("button", { name: "Isolate selected", exact: true }).click();
  await page.getByRole("button", { name: "Inspect front", exact: true }).click();
  await page.getByRole("button", { name: "Frame selected", exact: true }).click();
  await rendered(page);
}

test("inspection selects individual rotated copies and restores the untouched source meshes", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1100 } });
  try {
    await fixture(page);
    const originalView = await page.locator("#viewer canvas").screenshot();
    expect(await page.locator(".inspection").getAttribute("open")).toBeNull();
    expect(await page.locator(".camera-controls button").count()).toBe(5);
    await inspect(page);
    expect(await page.locator(".inspection-views button").count()).toBe(6);
    await page.getByLabel("Inspect part", { exact: true }).selectOption("fixture-block");
    expect(await page.locator(".inspection-bounds").textContent()).toContain("X 10.000 × Y 20.000 × Z 30.000 mm");
    await page.getByLabel("Shown copy", { exact: true }).fill("2");
    expect(await page.locator(".inspection-bounds").textContent()).toContain("X 20.000 × Y 10.000 × Z 30.000 mm");
    await page.getByRole("button", { name: "Hide selected", exact: true }).click();
    expect(await page.locator(".inspection-count").textContent()).toContain("2 of 3");
    await page.getByRole("button", { name: "Restore all", exact: true }).click();
    await page.getByRole("button", { name: "Isolate selected", exact: true }).click();
    expect(await page.locator(".inspection-count").textContent()).toContain("1 of 3");
    for (const side of ["front", "rear", "left", "right", "top", "bottom"]) {
      await page.getByRole("button", { name: `Inspect ${side}`, exact: true }).click();
      expect(await page.locator(".inspection-scale").textContent()).toContain("mm / px");
    }
    await page.locator(".inspection > summary").click();
    await rendered(page);
    expect(await page.locator("#viewer canvas").screenshot()).toEqual(originalView);
    const unchanged = await page.evaluate(() => {
      const state = (window as any).inspectionFixture;
      return JSON.stringify(Array.from(state.positions)) === JSON.stringify(state.originalPositions)
        && JSON.stringify(Array.from(state.indices)) === JSON.stringify(state.originalIndices);
    });
    expect(unchanged).toBe(true);
    await inspect(page);
    expect(await page.locator(".inspection-count").textContent()).toContain("3 of 3");
  } finally { await page.close(); }
});

test("vertex measurements use actual transformed mesh coordinates and clipping rejects the hidden front face", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1100 } });
  try {
    await fixture(page); await inspect(page); await selectFirst(page);
    await page.getByLabel("Click action", { exact: true }).selectOption("vertex");
    const scale = Number((await page.locator(".inspection-scale").textContent())!.match(/[\d.]+/)![0]);
    const canvas = (await page.locator("#viewer canvas").boundingBox())!;
    const centre = { x: canvas.x + canvas.width / 2, y: canvas.y + canvas.height / 2 };
    await page.mouse.click(centre.x + 9.6 / scale, centre.y + 14.6 / scale);
    await page.mouse.click(centre.x - 9.6 / scale, centre.y - 14.6 / scale);
    expect(await page.locator(".inspection-measurement").textContent()).toContain("36.056 mm");
    expect(await page.locator(".inspection-measurement").textContent()).toContain("40.000, 50.000, 0.000");
    expect(await page.locator(".inspection-measurement").textContent()).toContain("40.000, 70.000, 30.000");
    await page.getByLabel("Section axis", { exact: true }).selectOption("X");
    await page.getByLabel("Reverse section", { exact: true }).check();
    await page.getByLabel("Click action", { exact: true }).selectOption("surface");
    await page.mouse.click(centre.x, centre.y);
    expect(await page.locator(".inspection-measurement").textContent()).toContain("50.000, 60.000, 15.000");
    await page.getByLabel("Section axis", { exact: true }).selectOption("off");
    expect(await page.locator(".inspection-measurement").textContent()).not.toContain("50.000, 60.000, 15.000");
  } finally { await page.close(); }
});

test("inspection resets stale selections and survives repeated view toggles", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1100 } });
  try {
    await fixture(page); await inspect(page); await selectFirst(page);
    const first = await page.evaluate(() => (window as any).inspectionFixture.viewer.info());
    for (let index = 0; index < 8; index++) {
      await page.locator(".inspection > summary").click(); await inspect(page);
      await page.getByRole("button", { name: "Inspect top", exact: true }).click();
    }
    const later = await page.evaluate(() => (window as any).inspectionFixture.viewer.info());
    expect(later.geometries).toBeLessThanOrEqual(first.geometries + 1);
    await page.evaluate(() => (window as any).inspectionFixture.viewer.reset());
    expect(await page.getByLabel("Inspect part", { exact: true }).inputValue()).toBe("");
    expect(await page.getByRole("button", { name: "Hide selected", exact: true }).isDisabled()).toBe(true);
    expect(await page.locator(".inspection-count").textContent()).toContain("0 of 0");
    expect(await page.getByRole("button", { name: "Inspect front", exact: true }).isDisabled()).toBe(true);
    expect(await page.locator(".inspection-body").textContent()).toContain("Waiting for a model.");
    await page.evaluate(() => {
      const state = (window as any).inspectionFixture;
      const mesh = { ...state.plan.geometries[0], name: "replacement" };
      state.viewer.showPart({ name:mesh.name,mesh,role:"lane",qty:1,grams:0,solidGrams:0 }, [256,256,256]);
    });
    expect(await page.getByRole("button", { name: "Inspect front", exact: true }).isEnabled()).toBe(true);
    await page.getByLabel("Inspect part", { exact: true }).selectOption("replacement");
    expect(await page.locator(".inspection-bounds").textContent()).toContain("X 10.000 × Y 20.000 × Z 30.000 mm");
  } finally { await page.close(); }
});

test("section display changes the rendered half and top/bottom views remain pickable after keyboard pan", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1100 } });
  try {
    await fixture(page); await inspect(page); await selectFirst(page);
    const complete = await page.locator("#viewer canvas").screenshot();
    await page.getByLabel("Section axis", { exact: true }).selectOption("Z"); await rendered(page);
    expect(await page.locator(".inspection-body").textContent()).toContain("Z ≤ 15.000 mm");
    const lower = await page.locator("#viewer canvas").screenshot();
    expect(lower.equals(complete)).toBe(false);
    await page.getByLabel("Reverse section", { exact: true }).check(); await rendered(page);
    expect(await page.locator(".inspection-body").textContent()).toContain("Z ≥ 15.000 mm");
    expect((await page.locator("#viewer canvas").screenshot()).equals(lower)).toBe(false);
    await page.getByLabel("Section axis", { exact: true }).selectOption("off");
    for (const side of ["front", "rear", "left", "right", "top", "bottom"]) {
      await page.getByRole("button", { name: `Inspect ${side}`, exact: true }).click();
      await page.getByLabel("Click action", { exact: true }).selectOption("surface");
      await page.getByRole("button", { name: "Clear measurement", exact: true }).click();
      const canvas = page.locator("#viewer canvas"); await canvas.focus();
      await canvas.press("Shift+ArrowRight"); await canvas.press("Shift+ArrowDown");
      const bounds = (await canvas.boundingBox())!;
      await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      const measurement = await page.locator(".inspection-measurement").textContent();
      expect(measurement).toContain("A: fixture-block");
      expect(measurement).not.toMatch(/NaN|Infinity/);
      const coordinates = measurement!.match(/\(([-\d., ]+)\)/)![1].split(",").map(Number);
      const faces = { front:[0,40],rear:[0,50],left:[1,70],right:[1,50],top:[2,30],bottom:[2,0] };
      const [axis, expected] = faces[side as keyof typeof faces];
      expect(coordinates[axis]).toBeCloseTo(expected, 3);
    }
  } finally { await page.close(); }
});

test("inspection stays idle on hover, preserves partially typed copy numbers and disposes point graphics", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1100 } });
  try {
    await page.addInitScript(() => {
      (window as any).inspectionFrames = 0;
      const schedule = requestAnimationFrame.bind(window);
      window.requestAnimationFrame = callback => { (window as any).inspectionFrames++; return schedule(callback); };
    });
    await fixture(page); await inspect(page); await selectFirst(page); await rendered(page);
    const before = await page.evaluate(() => ({ frames:(window as any).inspectionFrames, graphics:(window as any).inspectionFixture.viewer.info().geometries }));
    const bounds = (await page.locator("#viewer canvas").boundingBox())!;
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.waitForTimeout(150);
    expect(await page.evaluate(() => (window as any).inspectionFrames)).toBe(before.frames);
    await page.getByLabel("Click action", { exact: true }).selectOption("surface");
    await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.mouse.click(bounds.x + bounds.width / 2 + 20, bounds.y + bounds.height / 2);
    await rendered(page);
    expect(await page.evaluate(() => (window as any).inspectionFixture.viewer.info().geometries)).toBe(before.graphics + 3);
    await page.getByRole("button", { name: "Clear measurement", exact: true }).click(); await rendered(page);
    expect(await page.evaluate(() => (window as any).inspectionFixture.viewer.info().geometries)).toBe(before.graphics);
    const copy = page.getByLabel("Shown copy", { exact: true });
    await copy.fill(""); expect(await copy.isEnabled()).toBe(true);
    await copy.pressSequentially("2"); expect(await copy.inputValue()).toBe("2");
  } finally { await page.close(); }
});

test("hidden copies cannot be picked, vertex snapping follows a rotated copy, and drag does not measure", async () => {
  const page = await browser.newPage({ viewport:{width:1200,height:1100} });
  try {
    await fixture(page); await inspect(page);
    await page.getByLabel("Inspect part", {exact:true}).selectOption("fixture-block");
    await page.getByLabel("Shown copy", {exact:true}).fill("2");
    await page.getByRole("button",{name:"Isolate selected",exact:true}).click();
    await page.getByRole("button",{name:"Inspect front",exact:true}).click();
    await page.getByRole("button",{name:"Frame selected",exact:true}).click();
    await page.getByLabel("Section axis",{exact:true}).selectOption("Y");
    expect(await page.locator(".inspection-body").textContent()).toContain("Y ≤ 105.000 mm");
    await page.getByRole("button",{name:"Restore all",exact:true}).click();
    expect(await page.locator(".inspection-body").textContent()).toContain("Y ≤ 110.000 mm");
    await page.getByRole("button",{name:"Isolate selected",exact:true}).click();
    expect(await page.locator(".inspection-body").textContent()).toContain("Y ≤ 105.000 mm");
    await page.getByLabel("Section axis",{exact:true}).selectOption("off");
    await page.getByLabel("Click action",{exact:true}).selectOption("vertex");
    const scale=Number((await page.locator(".inspection-scale").textContent())!.match(/[\d.]+/)![0]);
    const canvas=(await page.locator("#viewer canvas").boundingBox())!;
    const centre={x:canvas.x+canvas.width/2,y:canvas.y+canvas.height/2};
    await page.mouse.click(centre.x+4.6/scale,centre.y+14.6/scale);
    await page.mouse.click(centre.x-4.6/scale,centre.y-14.6/scale);
    expect(await page.locator(".inspection-measurement").textContent()).toContain("31.623 mm");
    expect(await page.locator(".inspection-measurement").textContent()).toContain("70.000, 100.000, 0.000");
    expect(await page.locator(".inspection-measurement").textContent()).toContain("70.000, 110.000, 30.000");
    await page.getByRole("button",{name:"Hide selected",exact:true}).click();
    expect(await page.getByRole("button",{name:"Restore all",exact:true}).evaluate(e=>e===document.activeElement)).toBe(true);
    await page.mouse.click(centre.x,centre.y);
    expect(await page.locator(".inspection-measurement").textContent()).not.toContain("A:");
    await page.getByRole("button",{name:"Restore all",exact:true}).click();
    await page.mouse.click(centre.x,centre.y);
    expect(await page.locator(".inspection-measurement").textContent()).toContain("A:");
    await page.getByRole("button",{name:"Clear measurement",exact:true}).click();
    await page.mouse.move(centre.x,centre.y);await page.mouse.down();
    await page.mouse.move(centre.x+10,centre.y);await page.mouse.move(centre.x,centre.y);await page.mouse.up();
    expect(await page.locator(".inspection-measurement").textContent()).not.toContain("A:");
    await page.mouse.click(centre.x,centre.y,{button:"right"});
    expect(await page.locator(".inspection-measurement").textContent()).not.toContain("A:");
  } finally { await page.close(); }
});

test("assembly offsets invalidate measurements, preserve hidden copies and disclose sampled coverage", async () => {
  const page = await browser.newPage({ viewport:{width:1200,height:1100} });
  try {
    await fixture(page);await inspect(page);
    const options={...DEFAULTS,canD:20,canL:40,length:200,tiers:2,lanesWide:1,cascade:false,cover:false,slope:0};
    const derived=solve(options), manifest=partManifest(options,derived);
    await page.evaluate(({options,derived,manifest})=>{
      const state=(window as any).inspectionFixture;
      state.viewer.showAssembly(manifest.map(part=>({...part,grams:0,solidGrams:0,mesh:{...state.plan.geometries[0],name:part.name}})),options,derived);
    },{options,derived,manifest});
    await page.getByLabel("Inspect part",{exact:true}).selectOption({index:1});
    await page.getByRole("button",{name:"Isolate selected",exact:true}).click();
    const visible=await page.locator(".inspection-count").textContent();
    await page.evaluate(()=>(window as any).inspectionFixture.viewer.explode(0.5));
    expect(await page.locator(".inspection-count").textContent()).toBe(visible);
    expect(await page.locator(".inspection-measurement").textContent()).not.toContain("A:");
    await page.evaluate(()=>{
      const state=(window as any).inspectionFixture;
      const mesh={...state.plan.geometries[0],name:"new-part"};
      state.viewer.showPart({name:mesh.name,mesh,role:"lane",qty:1,grams:0,solidGrams:0},[256,256,256]);
    });
    expect(await page.getByLabel("Inspect part",{exact:true}).inputValue()).toBe("");
    expect(await page.locator(".inspection-count").textContent()).toContain("1 of 1");
    expect(await page.getByLabel("Inspect part",{exact:true}).locator("option").allTextContents()).not.toContain(manifest[0].name);
    const large={...options,length:1900,tiers:40,lanesWide:35,bed:[1000,1000,1000] as [number,number,number]};
    const largeDerived=solve(large),largeManifest=partManifest(large,largeDerived);
    await page.evaluate(({options,derived,manifest})=>{
      const state=(window as any).inspectionFixture;
      state.viewer.showAssembly(manifest.map(part=>({...part,grams:0,solidGrams:0,mesh:{...state.plan.geometries[0],name:part.name}})),options,derived);
    },{options:large,derived:largeDerived,manifest:largeManifest});
    expect(await page.locator(".inspection-count").textContent()).toContain("Sampled preview");
    expect(await page.evaluate(()=>(window as any).inspectionFixture.viewer.info().instances)).toBeLessThanOrEqual(PREVIEW_INSTANCE_LIMIT+largeManifest.length);
  } finally { await page.close(); }
},120_000);

test("visible cans block picking, isolation preserves their preference, and exploded points follow their actual pose", async () => {
  const page=await browser.newPage({viewport:{width:1200,height:1100}});
  try {
    await fixture(page);
    const options={...DEFAULTS,length:200,tiers:1,lanesWide:1,cascade:false,cover:false,slope:0};
    const derived=solve(options),manifest=partManifest(options,derived),placements=[...assemblyPlacements(options,derived)];
    const chosen=placements.find(placement=>placement.push.some(value=>value!==0))!;
    expect(chosen).toBeDefined();
    const centreCan=[...assemblyCans(options,derived)][0].pose.translate;
    const lowX=centreCan[0]+options.canD/2+10;
    const sources=manifest.map(part=>{
      const pose=placements.find(placement=>placement.name===part.name)!.pose;
      const rotation=new THREE.Euler(...pose.rotate.map(value=>value*Math.PI/180) as [number,number,number],"ZYX");
      const inverse=new THREE.Matrix4().compose(new THREE.Vector3(...pose.translate),new THREE.Quaternion().setFromEuler(rotation),new THREE.Vector3(1,1,1)).invert();
      const vertices=part.name===chosen.name
        ? [[lowX,-options.canL/2,centreCan[2]-options.canD/2],[lowX+10,-options.canL/2,centreCan[2]-options.canD/2],[lowX+10,options.canL/2,centreCan[2]-options.canD/2],[lowX,options.canL/2,centreCan[2]-options.canD/2],[lowX,-options.canL/2,centreCan[2]+options.canD/2],[lowX+10,-options.canL/2,centreCan[2]+options.canD/2],[lowX+10,options.canL/2,centreCan[2]+options.canD/2],[lowX,options.canL/2,centreCan[2]+options.canD/2]]
        : [[1000,1000,1000],[1001,1000,1000],[1001,1001,1000],[1000,1001,1000],[1000,1000,1001],[1001,1000,1001],[1001,1001,1001],[1000,1001,1001]];
      const positions=vertices.flatMap(vertex=>new THREE.Vector3(...vertex as [number,number,number]).applyMatrix4(inverse).toArray());
      return {part,positions};
    });
    await page.evaluate(({options,derived,sources})=>{
      const state=(window as any).inspectionFixture;
      state.viewer.showAssembly(sources.map(({part,positions})=>({...part,grams:0,solidGrams:0,mesh:{...state.plan.geometries[0],name:part.name,pos:new Float32Array(positions)}})),options,derived);
    },{options,derived,sources});
    await inspect(page);
    await page.getByLabel("Inspect part",{exact:true}).selectOption(chosen.name);
    await page.getByRole("button",{name:"Inspect front",exact:true}).click();
    await page.getByRole("button",{name:"Frame selected",exact:true}).click();
    await page.getByLabel("Click action",{exact:true}).selectOption("surface");
    const canvas=(await page.locator("#viewer canvas").boundingBox())!,centre={x:canvas.x+canvas.width/2,y:canvas.y+canvas.height/2};
    const click=async()=>{
      const canvas=page.locator("#viewer canvas"); await canvas.scrollIntoViewIfNeeded();
      const bounds=(await canvas.boundingBox())!;
      await page.mouse.click(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
    };
    const clear=()=>page.getByRole("button",{name:"Clear measurement",exact:true}).click();
    await click();expect(await page.locator(".inspection-measurement").textContent()).not.toContain("A:");
    await page.getByRole("button",{name:"Isolate selected",exact:true}).click();
    await click();expect(await page.locator(".inspection-measurement").textContent()).toContain("A:");
    await page.evaluate(()=>(window as any).inspectionFixture.viewer.showCans(false));
    await page.getByRole("button",{name:"Restore all",exact:true}).click();await clear();await click();
    expect(await page.locator(".inspection-measurement").textContent()).toContain("A:");
    await page.evaluate(()=>(window as any).inspectionFixture.viewer.showCans(true));await clear();await click();
    expect(await page.locator(".inspection-measurement").textContent()).not.toContain("A:");
    await page.getByRole("button",{name:"Isolate selected",exact:true}).click();
    await page.evaluate(()=>(window as any).inspectionFixture.viewer.showCans(true));await clear();await click();
    expect(await page.locator(".inspection-measurement").textContent()).toContain("A:");
    await page.getByLabel("Click action",{exact:true}).selectOption("vertex");
    const readPoint=async()=>{
      await page.getByRole("button",{name:"Frame selected",exact:true}).click();
      const scale=Number((await page.locator(".inspection-scale").textContent())!.match(/[\d.]+/)![0]);
      await page.locator("#viewer canvas").scrollIntoViewIfNeeded();
      const bounds=(await page.locator("#viewer canvas").boundingBox())!;
      await page.mouse.click(bounds.x+bounds.width/2+(options.canL/2-.4)/scale,bounds.y+bounds.height/2+(options.canD/2-.4)/scale);
      return (await page.locator(".inspection-measurement").textContent())!.match(/\(([-\d., ]+)\)/)![1].split(",").map(Number);
    };
    const before=await readPoint();
    await page.evaluate(()=>(window as any).inspectionFixture.viewer.explode(.5));
    expect(await page.locator(".inspection-measurement").textContent()).not.toContain("A:");
    const after=await readPoint();
    for(let axis=0;axis<3;axis++)expect(after[axis]-before[axis]).toBeCloseTo(chosen.push[axis]*.5,2);
  } finally {await page.close();}
});

test("real app inspection preserves the design link and every exported archive member", async () => {
  if (await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited) throw new Error("build failed");
  applicationServer = serveDist(0);
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  try {
    await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
    const stacks = [{ canDiameter:66,canHeight:122.5,depth:240,tiers:2 },{ canDiameter:66,canHeight:170,depth:240,tiers:2 }];
    await page.goto(`http://localhost:${applicationServer.port}/#${new URLSearchParams({v:"4",mode:"mixed",shareWalls:"on",stacks:JSON.stringify(stacks),w:"600",d:"520",h:"400",cascade:"off",cover:"on",slope:"5"})}`);
    await page.waitForSelector("#dl3mf:not([disabled])", { timeout:90_000 });
    await page.waitForFunction(() => !/recalculating/i.test(document.getElementById("estimateDetails")?.textContent ?? "recalculating"));
    const download = async () => {
      const completed = page.waitForEvent("download"); await page.locator("#dl3mf").click();
      const stream = await (await completed).createReadStream();
      if (!stream) throw new Error("3MF download has no stream");
      const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk));
      return unzipSync(new Uint8Array(Buffer.concat(chunks)));
    };
    const original = await download(), originalHash = new URL(page.url()).hash;
    await inspect(page);
    await page.getByRole("button", { name:"Inspect bottom",exact:true }).click();
    await page.getByLabel("Section axis", { exact:true }).selectOption("Y");
    await page.getByLabel("Inspect part", { exact:true }).selectOption({index:1});
    await page.getByRole("button", { name:"Isolate selected",exact:true }).click();
    const inspected = await download();
    expect(new URL(page.url()).hash).toBe(originalHash);
    expect(Object.keys(inspected).sort()).toEqual(Object.keys(original).sort());
    for (const name of Object.keys(original)) expect(inspected[name]).toEqual(original[name]);
    for (const viewport of [{width:1440,height:1000},{width:1280,height:900},{width:1101,height:900},{width:820,height:1000},{width:768,height:900},{width:390,height:844}]) {
      await page.setViewportSize(viewport);
      await page.getByRole("button",{name:"Inspect front",exact:true}).click();
      await page.getByRole("button",{name:"Frame selected",exact:true}).click();
      await page.locator("#viewer canvas").scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const canvas=(await page.locator("#viewer canvas").boundingBox())!;
      expect(canvas.height).toBeGreaterThanOrEqual(200);
      expect(canvas.height).toBeLessThan(viewport.height);
      expect(canvas.width).toBeGreaterThanOrEqual(Math.min(320,viewport.width));
      expect(canvas.y).toBeGreaterThanOrEqual(0);
      expect(canvas.y+canvas.height).toBeLessThanOrEqual(viewport.height);
    }
  } finally { await page.close(); }
}, 120_000);
