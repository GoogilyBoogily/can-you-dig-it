import { expect, test } from "bun:test";
import { unzipSync, strFromU8 } from "fflate";
import { auditedThreeMf, threeMf, packPlan, type MeshData } from "../src/export";
import { createAuditAssembly, type AuditBuild, type AuditDocument, type AuditContext } from "../src/audit";
import { DEFAULTS, solve } from "../src/geometry";
import { resolveMixedBuild } from "../src/solver";
import { resolveIndependentRows } from "../src/rows";

const emptyContext: AuditContext = { shelf: null, measuredCans: [], generator: { name: "can-you-dig-it", sourceDigest: null } };
const cube: MeshData = {
  name: "cube", pos: new Float32Array([0,0,0,10,0,0,10,20,0,0,20,0,0,0,30,10,0,30,10,20,30,0,20,30]),
  idx: new Uint32Array([0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]), bbox: [0,0,0,10,20,30],
};
const profile = new TextEncoder().encode(JSON.stringify({ printable_area: ["0x0", "256x0", "256x256", "0x256"], printable_height: "256" }));
function fixture(build?: AuditBuild, bed: [number,number,number] = [256,256,256]) {
  const options = { ...DEFAULTS, length: 200, tiers: 1, lanesWide: 1, cascade: false, cover: false, slope: 0 };
  build ??= { mode: "uniform", options, derived: solve(options) };
  const context = structuredClone(emptyContext);
  const assembly = createAuditAssembly(build, context);
  const plan = packPlan(assembly.sources.map(source => ({ mesh: { ...cube, name: source.id, pos: cube.pos.slice() }, qty: source.quantity })), bed, 1);
  return { build, context, assembly, plan, bed };
}
function documentOf(files: Record<string, Uint8Array>): AuditDocument {
  return JSON.parse(strFromU8(files["Metadata/can-you-dig-it.audit.json"]));
}

test("audited project preserves ordinary mesh/settings and binds actual member bytes", async () => {
  const { build, context, plan, bed } = fixture();
  const ordinary = unzipSync(threeMf(plan, bed, { profile }));
  const audited = unzipSync(await auditedThreeMf(plan, bed, build, context, { profile }));
  for (const name of Object.keys(ordinary)) if (name !== "[Content_Types].xml") expect(audited[name]).toEqual(ordinary[name]);
  expect(Object.keys(audited).length).toBe(Object.keys(ordinary).length + 1);
  const auditContentType = '<Override PartName="/Metadata/can-you-dig-it.audit.json" ContentType="application/json"/>';
  expect(strFromU8(audited["[Content_Types].xml"])).toBe(strFromU8(ordinary["[Content_Types].xml"]).replace("</Types>", `${auditContentType}</Types>`));
  const document = documentOf(audited);
  expect(document.version).toBe(1);
  expect(document.context.generator.sourceDigest).toBeNull();
  expect(document.context.measuredCans).toEqual([]);
  expect(document.context.shelf).toBeNull();
  expect(document.consumerGridSource).toBe("profile");
  expect(document.printCopies.length).toBe(plan.placements.length);
  expect(document.occurrences.length).toBe(plan.placements.length);
  for (const entry of document.integrity) {
    const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(audited[entry.member]).buffer);
    expect(entry.digest).toBe([...new Uint8Array(digest)].map(value => value.toString(16).padStart(2,"0")).join(""));
  }
  for (const source of document.sources) {
    expect(document.occurrences.filter(entry => entry.sourceId === source.id).length).toBe(source.quantity);
    expect(document.printCopies.filter(entry => entry.sourceId === source.id).length).toBe(source.quantity);
  }
});

test("export captures build, context, job geometry, transforms, bed and profile before asynchronous hashing", async () => {
  const { build, context, plan, bed } = fixture();
  const settings = profile.slice();
  const originalTranslation: [number, number, number] = [...plan.placements[0].translation];
  const pending = auditedThreeMf(plan, bed, build, context, { profile: settings });
  settings.fill(0); bed[0] = 1; context.generator.sourceDigest = "changed after export began";
  plan.placements[0].translation[0]++; plan.geometries[0].pos.fill(999);
  if (build.mode === "uniform") build.options.canL = 500;
  const files = unzipSync(await pending), document = documentOf(files);
  expect(files["Metadata/project_settings.config"]).toEqual(profile);
  expect(document.packingBed).toEqual([256,256,256]);
  expect(document.context.generator.sourceDigest).toBeNull();
  for (let axis = 0; axis < 3; axis++) expect(document.printCopies[0].translation[axis]).toBeCloseTo(originalTranslation[axis], 12);
  expect(document.build.mode === "uniform" && document.build.options.canL).toBe(122.5);
  expect(strFromU8(files["3D/3dmodel.model"])).not.toContain('x="999"');
});

for (const problem of ["wrong print source", "wrong quantity", "nonfinite context", "cyclic context", "invalid measured target", "impossible measured shoulders"])
  test(`audit writer refuses ${problem}`, async () => {
    const { build, context, plan, bed } = fixture();
    if (problem === "wrong print source") plan.placements[0].part = "unrecorded";
    if (problem === "wrong quantity") plan.placements.pop();
    if (problem === "nonfinite context") context.shelf = { w: Infinity, d: 300, h: 300, front: 0 };
    if (problem === "cyclic context") (context as unknown as Record<string, unknown>).self = context;
    if (problem.startsWith("invalid measured") || problem.startsWith("impossible measured")) context.measuredCans.push({
      label: "measured can", target: { mode: "uniform", laneIndex: problem.startsWith("invalid") ? 99 : 0 },
      overallLength: 122.5, maximumDiameter: 66, straightBodyLength: 100, bodyDiameter: null, frontShoulderLength: problem.startsWith("invalid") ? null : 20, rearShoulderLength: problem.startsWith("invalid") ? null : 20,
    });
    await expect(auditedThreeMf(plan, bed, build, context)).rejects.toThrow(problem === "invalid measured target" ? "unknown lane"
      : problem === "impossible measured shoulders" ? "body and shoulders" : problem === "cyclic context" ? "cycle"
      : problem === "nonfinite context" ? "non-finite" : problem === "wrong quantity" ? "counts disagree" : "matching audit source");
  });

for (const mode of ["mixed", "rows"] as const) test(`complete ${mode} layout exports assembly ownership and measured targeting`, async () => {
  const space = { w: 600, d: 520, h: 400, front: 0 };
  const build = mode === "mixed"
    ? { mode, layout: resolveMixedBuild(space, { shared: { ...DEFAULTS, base: "flat", cascade: false }, shareCompatibleWalls: true,
      stacks: [{ canDiameter: 66, canHeight: 122.5, depth: 240, tiers: 2 }, { canDiameter: 66, canHeight: 170, depth: 240, tiers: 2 }] }) }
    : { mode, layout: resolveIndependentRows(space, { shared: { ...DEFAULTS, base: "flat" }, shareCompatibleWalls: false, topCover: true,
      rows: [{ lanes: [{ canDiameter: 66, canHeight: 122.5, depth: 240, slope: 3, lipGap: 5 }], repeat: 2, rowHeight: "auto", rowSpan: "auto", alignment: "centre", rearLoad: false }] }) };
  const { context, assembly, plan, bed } = fixture(build);
  context.measuredCans.push({ label: "owner shorter can", target: mode === "mixed" ? { mode, stackIndex: 0 } : { mode, rowIndex: 1, laneIndex: 0 },
    overallLength: 122.5, maximumDiameter: 66, straightBodyLength: 100, bodyDiameter: null, frontShoulderLength: null, rearShoulderLength: null });
  const document = documentOf(unzipSync(await auditedThreeMf(plan, bed, build, context)));
  expect(document.sources).toEqual(assembly.sources);
  expect(document.occurrences).toEqual(assembly.occurrences);
  expect(document.context.measuredCans).toEqual(context.measuredCans);
  expect(document.printCopies.length).toBe(assembly.sources.reduce((count, source) => count + source.quantity, 0));
  expect(document.consumerGridSource).toBe("packing");
  expect(new Set(document.occurrences.map(entry => entry.id)).size).toBe(document.occurrences.length);
  expect(document.sources.some(source => source.definition.kind === (mode === "mixed" ? "shared-divider" : "row-transition"))).toBe(true);
});

test("measured profiles preserve unknowns and allow recording a can that fails fit", async () => {
  const { build, context, plan, bed } = fixture();
  context.measuredCans.push({ label: "oversized test can", target: { mode: "uniform", laneIndex: 0 }, overallLength: 200, maximumDiameter: 90,
    straightBodyLength: 100, bodyDiameter: null, frontShoulderLength: null, rearShoulderLength: null });
  const document = documentOf(unzipSync(await auditedThreeMf(plan, bed, build, context)));
  expect(document.context.measuredCans).toEqual(context.measuredCans);
});

test("copy transforms reproduce serialized vertices and plate membership across rotated multi-plate profile grids", async () => {
  const { build, context, plan, bed } = fixture(undefined, [22,14,32]);
  const files = unzipSync(await auditedThreeMf(plan, bed, build, context, { profile }));
  const document = documentOf(files), model = strFromU8(files["3D/3dmodel.model"]), settings = strFromU8(files["Metadata/model_settings.config"]);
  expect(new Set(document.printCopies.map(copy => copy.plateIndex)).size).toBeGreaterThan(1);
  expect(document.printCopies.some(copy => copy.rotation90)).toBe(true);
  expect(document.consumerGridBed).toEqual([256,256,256]);
  expect(document.packingBed).toEqual([22,14,32]);
  for (const copy of document.printCopies) {
    const placement = plan.placements[copy.objectId - 1], geometry = plan.geometries[placement.geometry];
    const object = model.match(new RegExp(`<object id="${copy.objectId}"[^>]*>([\\s\\S]*?)</object>`))![1];
    const vertices = [...object.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)].map(match => match.slice(1).map(Number));
    expect(vertices.length).toBe(geometry.pos.length / 3);
    for (let index = 0; index < vertices.length; index++) {
      const [x,y,z] = geometry.pos.slice(index * 3, index * 3 + 3);
      const expected = [copy.rotation90 ? -y : x, copy.rotation90 ? x : y, z].map((value, axis) => value + copy.translation[axis] + (axis < 2 ? copy.gridOrigin[axis] : 0));
      for (let axis = 0; axis < 3; axis++) expect(vertices[index][axis]).toBeCloseTo(expected[axis], 6);
    }
    const plate = [...settings.matchAll(/<plate>([\s\S]*?)<\/plate>/g)].find(match => match[1].includes(`key="plater_id" value="${copy.plateIndex + 1}"`));
    expect(plate?.[1]).toContain(`key="object_id" value="${copy.objectId}"`);
  }
});

test("unsupported profile grid fallback is logged and recorded explicitly", async () => {
  const { build, context, plan, bed } = fixture();
  const warnings: unknown[][] = [], originalWarning = console.warn;
  console.warn = (...values: unknown[]) => { warnings.push(values); };
  try {
    const document = documentOf(unzipSync(await auditedThreeMf(plan, bed, build, context, { profile: new TextEncoder().encode("{}") })));
    expect(document.consumerGridSource).toBe("packing-fallback");
    expect(document.consumerGridBed).toEqual(bed);
    expect(warnings.length).toBe(1);
    expect(String(warnings[0][0])).toContain("Cannot determine the consumer plate grid");
  } finally { console.warn = originalWarning; }
});

test("assembly factory does not expose shared constant poses to caller mutation during hashing", async () => {
  const options = { ...DEFAULTS, length: 200, tiers: 1, lanesWide: 1, cascade: false, cover: false, base: "feet" as const };
  const { build, context, plan, bed, assembly } = fixture({ mode: "uniform", options, derived: solve(options) });
  const source = assembly.sources.find(source => source.role === "riser")!;
  const occurrence = assembly.occurrences.find(occurrence => occurrence.sourceId === source.id)!;
  const expectedRotation: [number, number, number] = [...occurrence.pose.rotate];
  const pending = auditedThreeMf(plan, bed, build, context);
  try {
    occurrence.pose.rotate[0] += 33;
    const document = documentOf(unzipSync(await pending));
    expect(document.occurrences.find(entry => entry.sourceId === source.id)!.pose.rotate).toEqual(expectedRotation);
  } finally { occurrence.pose.rotate[0] = expectedRotation[0]; }
});


test("partial known body and shoulder measurements cannot exceed the envelope", async () => {
  for (const lengths of [[100,50,null], [null,200,null]] as const) {
    const { build, context, plan, bed } = fixture();
    context.measuredCans.push({ label: "partial measurement", target: { mode: "uniform", laneIndex: 0 }, overallLength: 122.5,
      maximumDiameter: 66, straightBodyLength: lengths[0], frontShoulderLength: lengths[1], rearShoulderLength: lengths[2], bodyDiameter: null });
    await expect(auditedThreeMf(plan, bed, build, context)).rejects.toThrow("body and shoulders");
  }
});

test("stale uniform derived dimensions are rejected even when part counts stay the same", async () => {
  const { build, context, plan, bed } = fixture();
  if (build.mode !== "uniform") throw new Error("Uniform fixture expected");
  build.derived.H++;
  await expect(auditedThreeMf(plan, bed, build, context)).rejects.toThrow("stale at H");
});

test("split uniform cascade exports seam keys, mirrored decks and covers", async () => {
  const options = { ...DEFAULTS, length: 480, lanesWide: 2, tiers: 2, cascade: true, cover: true };
  const { build, context, plan, bed } = fixture({ mode: "uniform", options, derived: solve(options) });
  const document = documentOf(unzipSync(await auditedThreeMf(plan, bed, build, context)));
  expect(document.sources.some(source => source.id === "seam-key")).toBe(true);
  expect(document.sources.some(source => source.id.includes("mirrored") && source.id.endsWith("front"))).toBe(true);
  expect(document.sources.some(source => source.role === "cover")).toBe(true);
  expect(document.printCopies.length).toBe(document.sources.reduce((count, source) => count + source.quantity, 0));
});


test("decimal body and shoulder sums accept rounding noise and reject a real excess", async () => {
  const { build, context, plan, bed } = fixture();
  const measured = { label: "decimal measurements", target: { mode: "uniform" as const, laneIndex: 0 }, overallLength: 122.5,
    maximumDiameter: 66, straightBodyLength: 100.2, frontShoulderLength: 6.4, rearShoulderLength: 15.9, bodyDiameter: null };
  context.measuredCans.push(measured);
  expect(documentOf(unzipSync(await auditedThreeMf(plan, bed, build, context))).context.measuredCans).toEqual([measured]);
  measured.frontShoulderLength += 0.001;
  await expect(auditedThreeMf(plan, bed, build, context)).rejects.toThrow("body and shoulders");
});
