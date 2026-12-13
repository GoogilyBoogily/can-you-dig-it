import { afterAll, beforeAll, expect, test } from "bun:test";
import { chromium, type Browser, type Page, type Locator } from "playwright";
import { unzipSync, zipSync, strToU8 } from "fflate";
import { serveDist } from "../dev";
import { uniformFixtureUrl } from "./uniform-fixtures";
import { DEFAULTS, solve } from "../src/geometry";
import { partManifest } from "../src/assembly";

let browser: Browser, fixtureServer: ReturnType<typeof Bun.serve>, applicationServer: ReturnType<typeof serveDist>;
beforeAll(async () => {
  const build = await Bun.spawn(["bun", "run", "build.ts"], { stdout: "ignore", stderr: "inherit" }).exited;
  if (build) throw new Error("Can-envelope production build failed");
  const bundle = await Bun.build({ entrypoints: [new URL("../src/viewer.ts", import.meta.url).pathname], target: "browser" });
  if (!bundle.success) throw new Error(bundle.logs.map(String).join("\n"));
  const source = await bundle.outputs[0].text();
  fixtureServer = Bun.serve({ port: 0, fetch: request => new URL(request.url).pathname === "/viewer.js"
    ? new Response(source, { headers: { "Content-Type": "application/javascript" } })
    : new Response('<div id="viewer" style="width:800px;height:600px"></div><div class="stagebar"></div>', { headers: { "Content-Type": "text/html" } }) });
  applicationServer = serveDist(0); browser = await chromium.launch();
}, 120000);
afterAll(async () => { await browser?.close(); fixtureServer?.stop(true); applicationServer?.stop(true); });

async function rendered(page: Page) { await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))); }
async function fixture(page: Page) {
  await page.goto(`http://localhost:${fixtureServer.port}`);
  await page.evaluate(async () => {
    const { Viewer } = await import(`${location.origin}/viewer.js`);
    const viewer = new Viewer(document.getElementById("viewer")!);
    const mesh = { name: "block", pos: new Float32Array([0,0,0,10,0,0,0,20,0,0,0,30]), idx: new Uint32Array([0,2,1,0,1,3,0,3,2,1,2,3]), bbox: [0,0,0,10,20,30] };
    viewer.showPart({ name: "block", role: "lane", mesh }, [256,256,256]);
    Object.assign(window, { envelopeFixture: { viewer, mesh } });
  });
  await page.locator("#viewer-inspect > summary").click();
  await page.locator(".can-envelope > summary").click(); await rendered(page);
}
const labels = { overallLength: "Can overall length (mm)", maximumDiameter: "Can maximum diameter (mm)", straightBodyLength: "Straight body length (optional mm)",
  insideWidth: "Lane inside width (optional mm)", centreX: "Reference centre X (mm)", centreY: "Reference centre Y (mm)", centreZ: "Reference centre Z (mm)",
  rotateX: "World X rotation (°)", rotateY: "World Y rotation (°)", rotateZ: "World Z rotation (°)", axialShift: "Axial shift along can axis (%)" };
async function apply(page: Page | Locator, values: Partial<Record<keyof typeof labels, number | string>>) {
  for (const key of Object.keys(values) as (keyof typeof labels)[]) await page.getByLabel(labels[key], { exact: true }).fill(String(values[key]));
  await page.getByRole("button", { name: "Apply envelope", exact: true }).click();
}
async function reference(page: Page) {
  await rendered(page);
  return page.evaluate(() => {
    const fixture = (window as any).envelopeFixture, viewer = fixture.viewer, group = viewer.canEnvelopeGroup;
    group.updateMatrixWorld(true);
    const cylinder = group.getObjectByName("can-reference-cylinder"), band = group.getObjectByName("can-reference-body-band");
    return { visible: group.visible, children: group.children.length,
      matrix: cylinder ? Array.from(cylinder.matrixWorld.elements) as number[] : null,
      cylinderPositions: cylinder ? Array.from(cylinder.geometry.attributes.position.array) as number[] : [],
      bandPositions: band ? Array.from(band.geometry.attributes.position.array) as number[] : null,
      bandMatrix: band ? Array.from(band.matrixWorld.elements) as number[] : null,
      geometries: viewer.info().geometries, original: Array.from(fixture.mesh.pos) };
  });
}
for (const [length, diameter, body, width, start, end, travel] of [[122.5,66,100,126,-37,37,3.5], [155.8,57.5,142.5,173.5,-55.75,55.75,17.7]])
  test(`measured ${length}mm can uses all shoulder allocations and axial travel`, async () => {
    const page = await browser.newPage(); try {
      await fixture(page); await apply(page, { overallLength: length, maximumDiameter: diameter, straightBodyLength: body, insideWidth: width });
      expect(await page.textContent(".can-envelope-summary")).toContain(`${start.toFixed(3)} to ${end.toFixed(3)} mm`);
      expect(await page.textContent(".can-envelope-summary")).toContain(`Total axial travel ${travel.toFixed(3)} mm`);
      const initial = await reference(page);
      await apply(page, { axialShift: 100 }); const right = await reference(page);
      await apply(page, { axialShift: -100 }); const left = await reference(page);
      await page.getByLabel(labels.insideWidth,{exact:true}).fill("1");
      expect(await page.getByLabel(labels.axialShift,{exact:true}).inputValue()).toBe("-100");
      await page.getByLabel(labels.insideWidth,{exact:true}).fill(String(width));
      expect(await page.getByLabel(labels.axialShift,{exact:true}).inputValue()).toBe("-100");
      expect(right.matrix![13]).toBeCloseTo(travel / 2, 8); expect(left.matrix![13]).toBeCloseTo(-travel / 2, 8);
      expect(right.bandMatrix).toEqual(initial.bandMatrix); expect(left.bandPositions).toEqual(initial.bandPositions);
      // Independently intersect all extreme body starts: [0,W-L]+[0,L-B] = [0,W-B].
      const intervals = [0,width-length].flatMap(offset => [0,length-body].map(shoulder => [offset+shoulder-width/2,offset+shoulder+body-width/2]));
      expect(Math.max(...intervals.map(interval => interval[0]))).toBeCloseTo(start, 10);
      expect(Math.min(...intervals.map(interval => interval[1]))).toBeCloseTo(end, 10);
      await apply(page, { overallLength: body });
      expect(await page.textContent(".can-envelope-summary")).toContain(`${start.toFixed(3)} to ${end.toFixed(3)} mm`);
      expect((await reference(page)).original).toEqual(initial.original);
    } finally { await page.close(); }
  });

test("reference uses independent Rz Ry Rx pose, exact full-cylinder bounds and circumscribed display", async () => {
  const page = await browser.newPage(); try {
    await fixture(page); await apply(page, { overallLength: 100, maximumDiameter: 60, insideWidth: 120, axialShift: 100,
      centreX: 100, centreY: 200, centreZ: 300, rotateX: 30, rotateY: 40, rotateZ: 50 });
    const actual = await reference(page), [x,y,z] = [30,40,50].map(degrees => degrees*Math.PI/180);
    // Independent hand-written multiplication Rz*Ry*Rx, column-major output.
    const rotation = [Math.cos(z)*Math.cos(y),Math.sin(z)*Math.cos(y),-Math.sin(y),
      Math.cos(z)*Math.sin(y)*Math.sin(x)-Math.sin(z)*Math.cos(x),Math.sin(z)*Math.sin(y)*Math.sin(x)+Math.cos(z)*Math.cos(x),Math.cos(y)*Math.sin(x),
      Math.cos(z)*Math.sin(y)*Math.cos(x)+Math.sin(z)*Math.sin(x),Math.sin(z)*Math.sin(y)*Math.cos(x)-Math.cos(z)*Math.sin(x),Math.cos(y)*Math.cos(x)];
    for (let column=0;column<3;column++) for (let row=0;row<3;row++) expect(actual.matrix![column*4+row]).toBeCloseTo(rotation[column*3+row],10);
    for (let row=0;row<3;row++) expect(actual.matrix![12+row]).toBeCloseTo([100,200,300][row]+rotation[3+row]*10,10);
    const summary = await page.evaluate(()=>(window as any).envelopeFixture.viewer.canEnvelopeBounds.textContent);
    // Independent rim-point oracle, rather than copying the analytic support function.
    // At radius30, 4096 angular samples miss a circular extreme by <0.00001mm.
    const extrema = [[Infinity,-Infinity],[Infinity,-Infinity],[Infinity,-Infinity]];
    for (const end of [-50,50]) for (let sample=0;sample<4096;sample++) {
      const angle=sample*2*Math.PI/4096, point=[30*Math.sin(angle),end+10,30*Math.cos(angle)];
      for(let row=0;row<3;row++) {
        const coordinate=[100,200,300][row]+rotation[row]*point[0]+rotation[row+3]*point[1]+rotation[row+6]*point[2];
        extrema[row][0]=Math.min(extrema[row][0],coordinate);extrema[row][1]=Math.max(extrema[row][1],coordinate);
      }
    }
    const reported=[...summary.matchAll(/([XYZ]) (-?\d+\.\d+)…(-?\d+\.\d+)/g)];expect(reported.length).toBe(3);
    for(let row=0;row<3;row++) for(let end=0;end<2;end++)expect(Math.abs(Number(reported[row][end+2])-extrema[row][end])).toBeLessThan(0.0006);
    const radii = actual.cylinderPositions.filter((_,index)=>index%3===0).map((value,index)=>Math.hypot(value,actual.cylinderPositions[index*3+2])).filter(value=>value>1);
    expect(Math.min(...radii)).toBeGreaterThan(30); expect(Math.max(...radii)-30).toBeLessThan(0.010);
    await apply(page,{centreX:100000,centreY:-100000,centreZ:100000});
    await page.getByRole("button",{name:"Frame envelope",exact:true}).click();
    expect(await page.evaluate(() => { const viewer=(window as any).envelopeFixture.viewer; return viewer.cam.far>viewer.cam.position.distanceTo(viewer.target); })).toBe(true);
  } finally { await page.close(); }
});

test("empty, point and unavailable body bands are distinguished; zero travel disables shift", async () => {
  const page=await browser.newPage(); try {
    await fixture(page); await apply(page,{overallLength:100,maximumDiameter:66,straightBodyLength:60,insideWidth:120});
    expect(await page.textContent(".can-envelope-summary")).toContain("0.000 to 0.000"); expect((await reference(page)).bandPositions).not.toBeNull();
    await apply(page,{straightBodyLength:59}); expect(await page.textContent(".can-envelope-summary")).toContain("No common"); expect((await reference(page)).bandPositions).toBeNull();
    await apply(page,{straightBodyLength:"",insideWidth:100}); expect(await page.textContent(".can-envelope-summary")).toContain("unavailable");
    expect(await page.getByLabel(labels.axialShift,{exact:true}).isDisabled()).toBe(true);
    await apply(page,{insideWidth:""}); expect(await page.textContent(".can-envelope-summary")).toContain("travel unknown");
  } finally { await page.close(); }
});

test("invalid and unfinished inputs preserve the last applied reference with explicit draft status", async () => {
  const page=await browser.newPage(); try {
    await fixture(page); await apply(page,{overallLength:122.5,maximumDiameter:66}); const original=await reference(page);
    for (const invalid of [{straightBodyLength:123},{straightBodyLength:"",insideWidth:122},{insideWidth:"",maximumDiameter:0},{maximumDiameter:2001},{maximumDiameter:66,centreX:100001},{centreX:0,rotateX:361}]) {
      await apply(page,invalid); expect(await page.textContent(".can-envelope-status")).toContain("Not applied"); expect((await reference(page)).matrix).toEqual(original.matrix);
    }
    await apply(page,{rotateX:0});
    const optional=page.getByLabel(labels.straightBodyLength,{exact:true}); await optional.fill(""); await optional.pressSequentially("1e");
    expect(await optional.evaluate(element=>(element as HTMLInputElement).validity.badInput)).toBe(true);
    await page.getByRole("button",{name:"Apply envelope",exact:true}).click();
    expect(await page.textContent(".can-envelope-status")).toContain("Not applied"); expect((await reference(page)).matrix).toEqual(original.matrix);
  } finally { await page.close(); }
});

test("reference survives measurement and sections, hides for actual explode and isolation, and clears on view changes", async () => {
  const page=await browser.newPage(); try {
    await fixture(page); await apply(page,{overallLength:122.5,maximumDiameter:66});
    await page.getByLabel("Section axis",{exact:true}).selectOption("X"); await page.getByRole("button",{name:"Clear measurement",exact:true}).click();
    expect((await reference(page)).children).toBe(1);
    await page.getByLabel("Inspect part",{exact:true}).selectOption("block");
    await page.getByRole("button",{name:"Isolate selected",exact:true}).click();expect((await reference(page)).visible).toBe(false);
    await page.getByRole("button",{name:"Restore all",exact:true}).click();expect((await reference(page)).visible).toBe(true);
    const options={...DEFAULTS,length:240,tiers:2,cascade:false,lanesWide:1},derived=solve(options),descriptors=partManifest(options,derived);
    await page.evaluate(({options,derived,descriptors})=>{const {viewer,mesh}=(window as any).envelopeFixture;
      viewer.showAssembly(descriptors.map(part=>({name:part.name,role:part.role,mesh:{...mesh,name:part.name}})),options,derived);
    },{options,derived,descriptors});
    await apply(page,{overallLength:122.5,maximumDiameter:66});
    await page.getByLabel("Inspect part",{exact:true}).selectOption(descriptors[0].name);
    await page.evaluate(()=>{(window as any).envelopeFixture.viewer.explode(0.5);});
    expect((await reference(page)).visible).toBe(false);expect(await page.getByRole("button",{name:"Centre on selected part (positioning aid)",exact:true}).isDisabled()).toBe(true);
    await page.evaluate(()=>{const {viewer,mesh}=(window as any).envelopeFixture;viewer.showPart({name:"block",role:"lane",mesh},[256,256,256]);});
    expect((await reference(page)).children).toBe(0);
    await apply(page,{overallLength:122.5,maximumDiameter:66});expect((await reference(page)).visible).toBe(true); // stale explodeT without moving batches
    await page.locator("#viewer-inspect > summary").click();expect((await reference(page)).visible).toBe(false);
    await page.locator("#viewer-inspect > summary").click();await rendered(page);expect((await reference(page)).visible).toBe(true);
  } finally { await page.close(); }
});

test("centre aid uses transformed selected bounds, and repeated apply/clear releases GPU geometries", async () => {
  const page=await browser.newPage(); try {
    await fixture(page);
    await page.evaluate(()=>{const {viewer,mesh}=(window as any).envelopeFixture;
      viewer.showPlate({geometries:[mesh],placements:[{name:"rotated",part:"block",geometry:0,plate:0,rotation90:true,translation:[100,200,300],bbox:[80,200,300,100,210,330]}]},[256,256,256]);
    });
    await page.getByLabel("Inspect part",{exact:true}).selectOption("block");
    await page.getByRole("button",{name:"Centre on selected part (positioning aid)",exact:true}).click();
    expect(await page.getByLabel(labels.centreX,{exact:true}).inputValue()).toBe("90");expect(await page.getByLabel(labels.centreY,{exact:true}).inputValue()).toBe("205");expect(await page.getByLabel(labels.centreZ,{exact:true}).inputValue()).toBe("315");
    const baseline=(await reference(page)).geometries;
    for(let index=0;index<6;index++) {
      await apply(page,{overallLength:122.5,maximumDiameter:66,straightBodyLength:100,insideWidth:126});
      await page.getByRole("button",{name:"Frame envelope",exact:true}).click();
      const allocated=await reference(page);
      expect(allocated.geometries).toBe(baseline+2);
      await page.getByRole("button",{name:"Clear envelope",exact:true}).click();await rendered(page);
      expect((await reference(page)).geometries).toBe(baseline);
    }
  } finally { await page.close(); }
});

test("surface picking and measurements reach printed geometry through the reference", async()=>{
  const page=await browser.newPage();try{
    await fixture(page);await page.getByLabel("Inspect part",{exact:true}).selectOption("block");
    await page.getByRole("button",{name:"Inspect front",exact:true}).click();await page.getByRole("button",{name:"Frame selected",exact:true}).click();
    await apply(page,{overallLength:100,maximumDiameter:80});
    await page.getByLabel("Click action",{exact:true}).selectOption("surface");
    for(const y of [5,6]){
      await page.locator("#viewer canvas").scrollIntoViewIfNeeded();await rendered(page);
      const point=await page.evaluate(y=>{const viewer=(window as any).envelopeFixture.viewer;viewer.cam.updateMatrixWorld();
        const point=viewer.target.clone().set(0,y,10).project(viewer.cam),bounds=viewer.ren.domElement.getBoundingClientRect();
        return{x:bounds.left+(point.x+1)*bounds.width/2,y:bounds.top+(1-point.y)*bounds.height/2};},y);
      await page.mouse.click(point.x,point.y);
    }
    expect(await page.locator(".inspection-measurement").textContent()).toContain("1.000 mm");
    expect(await page.locator(".inspection-count").textContent()).toContain("1 of 1");
  }finally{await page.close();}
});

test("gold body band remains visible over the transparent reference",async()=>{
  const page=await browser.newPage();try{
    await fixture(page);await page.getByRole("button",{name:"Inspect front",exact:true}).click();
    await apply(page,{overallLength:100,maximumDiameter:60,straightBodyLength:80,insideWidth:120,centreZ:100});
    await page.getByRole("button",{name:"Frame envelope",exact:true}).click();await rendered(page);
    const pixels=await page.evaluate(()=>{const viewer=(window as any).envelopeFixture.viewer;
      viewer.ren.render(viewer.scene,viewer.cam);const projected=viewer.target.clone().set(0,0,100).project(viewer.cam);
      const canvas=viewer.ren.domElement,context=viewer.ren.getContext(),pixels=new Uint8Array(5*5*4);
      context.readPixels(Math.round((projected.x+1)*canvas.width/2)-2,Math.round((projected.y+1)*canvas.height/2)-2,5,5,context.RGBA,context.UNSIGNED_BYTE,pixels);
      return Array.from(pixels);
    });
    // Readback is premultiplied on the transparent canvas; remove edge coverage alpha.
    expect(pixels.some((red,index)=>index%4===0&&pixels[index+3]>20
      &&red*255/pixels[index+3]>220&&pixels[index+1]*255/pixels[index+3]>185&&pixels[index+2]*255/pixels[index+3]<135)).toBe(true);
  }finally{await page.close();}
});

async function download(page: Page) {
  const waiting=page.waitForEvent("download");await page.click("#dl3mf");const stream=await(await waiting).createReadStream();if(!stream)throw new Error("Missing download stream");
  const chunks:Buffer[]=[];for await(const chunk of stream)chunks.push(Buffer.from(chunk));return Buffer.concat(chunks);
}
test("real app envelope and imported-view changes preserve design, profile and every exported member",async()=>{
  const page=await browser.newPage();try{
    await page.goto(uniformFixtureUrl(`http://localhost:${applicationServer.port}/index.html#w=600&d=520&h=400&base=flat`,{style:"flat",tiers:1,lanesWide:1,length:240}));
    await page.waitForSelector("#dl3mf:not([disabled])",{timeout:90000});
    await page.waitForFunction(()=>!/recalculating/i.test(document.getElementById("estimateDetails")?.textContent??"recalculating"));
    const snapshot=()=>page.evaluate(()=>({hash:location.hash,profile:localStorage.getItem("can-you-dig-it.profile"),form:[...new FormData(document.getElementById("form") as HTMLFormElement)]}));
    const beforeState=await snapshot(),before=await download(page);
    await page.locator("#viewer-inspect > summary").click();await page.locator("#viewer-inspect .can-envelope > summary").click();
    await apply(page,{overallLength:122.5,maximumDiameter:66,straightBodyLength:100,insideWidth:126});
    await page.click("#inspectFileOpen");await page.setInputFiles("#inspectionFile",{name:"audit.3mf",mimeType:"model/3mf",buffer:before});
    await page.waitForFunction(()=>document.getElementById("inspectionFileStatus")!.textContent!.startsWith("Loaded audit.3mf."));
    const imported=page.locator("#importViewer-inspect");await imported.locator(".can-envelope > summary").click();
    await apply(imported,{overallLength:155.8,maximumDiameter:57.5,straightBodyLength:142.5,insideWidth:173.5});
    expect(await imported.locator(".can-envelope-summary").textContent()).toContain("-55.750 to 55.750");
    await page.selectOption("#inspectionFileView","0");expect(await imported.locator(".can-envelope-summary").textContent()).toBe("");
    await page.click("#fileInspectionClose");expect(await snapshot()).toEqual(beforeState);
    const after=unzipSync(await download(page)),original=unzipSync(before);expect(Object.keys(after)).toEqual(Object.keys(original));
    for(const name of Object.keys(original))expect(after[name]).toEqual(original[name]);
  }finally{await page.close();}
},120000);

test("measured profiles persist only their dimensions and require explicit placement", async () => {
  const page = await browser.newPage();
  try {
    await fixture(page);
    const profiles = page.getByLabel("Measured can profile", { exact: true });
    const field = (key: keyof typeof labels) => page.getByLabel(labels[key], { exact: true });
    const save = page.getByRole("button", { name: "Save dimensions", exact: true });
    const forget = page.getByRole("button", { name: "Forget selected profile", exact: true });
    await profiles.selectOption({ label: "155.8 × 57.5 mm" });
    expect(await field("straightBodyLength").inputValue()).toBe("142.5");
    expect(await page.textContent(".can-envelope-summary")).toBe("");
    await field("overallLength").fill("123");
    await field("straightBodyLength").fill("130");
    await field("insideWidth").fill("126");
    await field("centreX").fill("70");
    await page.getByLabel("New profile name").fill("Shelf can");
    await save.click();
    expect(await profiles.locator("option").allTextContents()).not.toContain("Shelf can (saved)");
    await field("straightBodyLength").fill("");
    await save.click();
    await field("overallLength").fill("999");
    await page.getByLabel("New profile name").fill("Shelf can");
    await save.click();
    expect(await page.getByText(/That profile name is already saved/).isVisible()).toBe(true);

    await fixture(page);
    expect(await profiles.inputValue()).toBe("");
    expect(await field("overallLength").inputValue()).toBe("");
    await profiles.selectOption({ label: "Shelf can (saved)" });
    expect(await field("overallLength").inputValue()).toBe("123");
    expect(await field("maximumDiameter").inputValue()).toBe("57.5");
    expect(await field("straightBodyLength").inputValue()).toBe("");
    expect(await field("insideWidth").inputValue()).toBe("");
    expect(await field("centreX").inputValue()).toBe("0");
    expect(await page.textContent(".can-envelope-summary")).toBe("");
    await page.getByRole("button", { name: "Apply envelope", exact: true }).click();
    expect(await page.textContent(".can-envelope-summary")).toContain("123.000");
    await forget.click();
    expect(await profiles.locator("option").allTextContents()).not.toContain("Shelf can (saved)");
    expect(await field("overallLength").inputValue()).toBe("123");
    expect(await page.textContent(".can-envelope-summary")).toContain("123.000");
  } finally { await page.close(); }
});

test("explicit target assignments round-trip through the production download and read-only Inspect", async () => {
  const page = await browser.newPage();
  try {
    await page.goto(uniformFixtureUrl(`http://localhost:${applicationServer.port}/index.html#w=600&d=520&h=400&base=flat`, { style: "flat", tiers: 1, lanesWide: 1, length: 240 }));
    await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
    await page.locator("#viewer-inspect > summary").click();
    await page.locator("#viewer-inspect .can-envelope > summary").click();
    const profile = page.locator("#viewer-inspect-can-profile");
    await page.selectOption("#canAssignmentTarget", { label: "Lane 1" });
    for (const label of ["122.5 × 66 mm", "155.8 × 57.5 mm"]) {
      await profile.selectOption({ label });
      await page.click("#canAssign");
    }
    await page.click("#canAssign");
    expect(await page.locator("#canAssignmentList li").count()).toBe(2);
    expect(await page.locator("#viewer-inspect .can-envelope-summary").textContent()).toBe("");
    const bytes = await download(page);
    await page.click("#inspectFileOpen");
    await page.setInputFiles("#inspectionFile", { name: "assigned.3mf", mimeType: "model/3mf", buffer: bytes });
    await page.waitForSelector("#inspectionMeasuredCans:not([hidden])");
    const records = await page.locator("#inspectionMeasuredCans li").allTextContents();
    expect(records).toHaveLength(2);
    expect(records[0]).toContain("Lane 1 · 122.5 × 66 mm");
    expect(records[0]).toContain("body diameter 66 mm");
    expect(records[1]).toContain("body diameter 57.5 mm");
    await page.locator("#inspectionReport summary").click();
    await page.waitForFunction(() => document.getElementById("inspectionFindings")!.textContent!.includes("Assignment 2"));
    const findings = await page.innerText("#inspectionFindings");
    expect(findings).toContain("front entry — no overlap detected");
    expect(findings).toContain("rolling — no overlap detected");
    expect(findings).toContain("can exceeds lane dimensions");
    expect(findings).toContain("0 bed conflicts");

    const stale = unzipSync(bytes);
    const auditPath = "Metadata/can-you-dig-it.audit.json";
    const altered = JSON.parse(new TextDecoder().decode(stale[auditPath]));
    altered.measuredPaths[0][0].roll[0][1] += 5;
    stale[auditPath] = strToU8(JSON.stringify(altered));
    await page.setInputFiles("#inspectionFile", { name: "wrong-lane.3mf", mimeType: "model/3mf", buffer: Buffer.from(zipSync(stale)) });
    await page.waitForFunction(() => document.getElementById("inspectionFileStatus")!.textContent!.includes("Invalid measured path coordinates"));
    const broken = unzipSync(bytes);
    broken["Metadata/can-you-dig-it.audit.json"] = strToU8("{}");
    await page.setInputFiles("#inspectionFile", { name: "broken.3mf", mimeType: "model/3mf", buffer: Buffer.from(zipSync(broken)) });
    await page.waitForSelector("#inspectionFileFallback:not([hidden])");
    expect(await page.locator("#inspectionMeasuredCans li").count()).toBe(0);
    await page.click("#inspectionFileFallback");
    await page.waitForFunction(() => document.getElementById("inspectionFileStatus")!.textContent!.includes("Loaded broken.3mf."));
    expect(await page.locator("#inspectionMeasuredCans").isHidden()).toBe(true);
    await page.click("#fileInspectionClose");
    await page.locator("#canAssignmentList button").first().click();
    expect(await page.locator("#canAssignmentList li").count()).toBe(1);
    await page.getByRole("button", { name: "Clear envelope", exact: true }).click();
    expect(await page.locator("#canAssignmentList li").count()).toBe(1);
    await page.locator("#fitOptions > summary").click();
    await page.locator('input[name="fit"]').press("ArrowRight");
    await page.waitForSelector("#dl3mf:not([disabled])", { timeout: 90000 });
    expect(await page.locator("#canAssignmentList li").count()).toBe(0);
    expect(await page.locator("#canAssignmentStatus").textContent()).toContain("Assign profiles again");
  } finally { await page.close(); }
}, 120000);

test("second-row can uses the raised deck and flush shoe contacts remain visible separately", async () => {
  const page = await browser.newPage();
  try {
    const lane = { canDiameter: 66, canHeight: 122.5, depth: 240, slope: 3, lipGap: 5 };
    const row = { lanes: [lane], repeat: 2, rowHeight: "auto", rowSpan: "auto", alignment: "centre", rearLoad: true };
    const query = new URLSearchParams({ w: "600", d: "500", h: "600", front: "0", base: "flat", v: "5",
      mode: "rows", rows: JSON.stringify([row]), shareWalls: "off", topCover: "on" });
    await page.goto(`http://localhost:${applicationServer.port}/index.html#${query}`);
    await page.waitForSelector("#dl3mf:enabled", { timeout: 90000 });
    const profile = { printable_area: ["0x0", "256x0", "256x256", "0x256"], printable_height: "260" };
    const project = zipSync({ "Metadata/project_settings.config": strToU8(JSON.stringify(profile)) });
    await page.setInputFiles("#profileIn", { name: "comparison.3mf", mimeType: "model/3mf", buffer: Buffer.from(project) });
    await page.waitForFunction(() => document.getElementById("profileNow")!.textContent!.includes("comparison"));
    await page.waitForSelector("#dl3mf:enabled");
    await page.click("#viewer-inspect > summary");
    await page.click("#viewer-inspect .can-envelope > summary");
    await page.selectOption("#canAssignmentTarget", { label: "Row level 2, lane 1" });
    await page.selectOption("#viewer-inspect-can-profile", { label: "122.5 × 66 mm" });
    await page.click("#canAssign");
    const bytes = await download(page);
    const audit = JSON.parse(new TextDecoder().decode(unzipSync(bytes)["Metadata/can-you-dig-it.audit.json"]));
    const upper = audit.build.layout.rows[1].origin[2];
    expect(upper).toBeGreaterThan(66);
    const first = audit.measuredPaths[0][0].roll[0];
    const slope = Math.tan(3 * Math.PI / 180);
    expect(first[2]).toBeCloseTo(upper + 4 + 44 * slope + 33 * Math.hypot(1, slope), 6);
    await page.fill("#form [name=bedX]", "100");
    await page.click("#inspectFileOpen");
    await page.setInputFiles("#inspectionFile", { name: "raised.3mf", mimeType: "model/3mf", buffer: bytes });
    await page.waitForFunction(() => document.getElementById("inspectionFindings")!.textContent!.includes("Assignment 1"));
    const report = await page.textContent("#inspectionFindings");
    expect(report).toContain("File profile · 0 bed conflicts");
    expect(report).toMatch(/Current form · [1-9][0-9]* bed conflicts/);
    expect(report).toContain("0 volumetric overlaps");
    expect(report).toContain("4 additional contacts");
    expect(report).toContain("transition-1-shoe-2");
    expect(report).toContain("rear entry — no overlap detected · rolling — no overlap detected");
  } finally { await page.close(); }
}, 120000);
