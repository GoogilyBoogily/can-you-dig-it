import { expect, spyOn, test } from "bun:test";
import { unzipSync } from "fflate";
import { bboxOf, materializePlacement, packPlan, threeMf, type MeshData } from "../src/export";
import { composeProfile, defaultPicks, type ProfileIndex } from "../src/profiles";
import { solidFixture } from "./solid-fixture";

const catalogue: ProfileIndex = await Bun.file("profiles/index.json").json();
const ownerProfile = composeProfile(catalogue, defaultPicks(catalogue, "Bambu Lab P2S 0.4 nozzle"));
function rectangle(width: number, depth: number, height = 256) {
  return { printable_area: ["0x0", `${width}x0`, `${width}x${depth}`, `0x${depth}`], printable_height: String(height) };
}
function encode(value: unknown) { return new TextEncoder().encode(JSON.stringify(value)); }
function meshFor(width: number, depth: number): MeshData {
  const mesh = solidFixture("consumer-grid-witness");
  mesh.pos[3] = width; mesh.pos[7] = depth; mesh.pos[11] = 1;
  mesh.bbox = bboxOf(mesh.pos);
  return mesh;
}

for (const scenario of [
  { name: "smaller custom square", bed: [240, 240, 240], consumer: [256, 256], profile: ownerProfile, width: 234, depth: 234 },
  { name: "larger deliberate override", bed: [300, 300, 240], consumer: [256, 256], profile: ownerProfile, width: 294, depth: 294 },
  { name: "matching owner volume", bed: [256, 256, 256], consumer: [256, 256], profile: ownerProfile, width: 250, depth: 250 },
  { name: "non-square consumer with rotated copies", bed: [240, 200, 240], consumer: [256, 320], profile: encode(rectangle(256, 320)), width: 174, depth: 234 },
]) for (const baked of [false, true]) {
  test(`${scenario.name}: ${baked ? "compatibility placements" : "compact plan"} use the profile grid across rows and columns`, () => {
    const bed = scenario.bed as [number, number, number];
    const mesh = meshFor(scenario.width, scenario.depth);
    const plan = packPlan([{ mesh, qty: 5 }], bed, 3);
    expect(new Set(plan.placements.map(placement => placement.plate)).size).toBe(5);
    if (scenario.width < scenario.depth) expect(plan.placements.every(placement => placement.rotation90)).toBe(true);
    const job = baked ? plan.placements.map(placement => materializePlacement(mesh, placement)) : plan;
    const files = unzipSync(threeMf(job, bed, { profile: scenario.profile }));
    expect(files["Metadata/project_settings.config"]).toEqual(new Uint8Array(scenario.profile));
    const model = new TextDecoder().decode(files["3D/3dmodel.model"]);
    const metadata = new TextDecoder().decode(files["Metadata/model_settings.config"]);
    const objects = [...model.matchAll(/<object id="(\d+)"[\s\S]*?<\/object>/g)];
    expect(objects).toHaveLength(5);
    // Independent consumer reconstruction, without plateOrigin or materializePlacement.
    const columns = Math.ceil(Math.sqrt(5));
    for (const [index, object] of objects.entries()) {
      const placement = plan.placements[index];
      const origin = [(placement.plate % columns) * scenario.consumer[0] * 6 / 5,
        -Math.floor(placement.plate / columns) * scenario.consumer[1] * 6 / 5, 0];
      const vertices = [...object[0].matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)].map(match => match.slice(1).map(Number));
      for (const [vertexIndex, vertex] of vertices.entries()) for (let axis = 0; axis < 3; axis++) {
        const offset = vertexIndex * 3;
        const rotated = placement.rotation90 && axis < 2 ? (axis === 0 ? -mesh.pos[offset + 1] : mesh.pos[offset]) : mesh.pos[offset + axis];
        const expected = baked ? (job as ReturnType<typeof materializePlacement>[])[index].pos[offset + axis] : rotated + placement.translation[axis];
        expect(vertex[axis] - origin[axis]).toBeCloseTo(expected, 7);
      }
      const plate = [...metadata.matchAll(/<plate>[\s\S]*?<\/plate>/g)].find(match => match[0].includes(`key="plater_id" value="${placement.plate + 1}"`));
      expect(plate?.[0]).toContain(`key="object_id" value="${index + 1}"`);
    }
    // A deliberately larger packing volume remains exportable; origins don't make its parts fit the profile.
    if (scenario.bed[0] > scenario.consumer[0]) expect(plan.placements[0].bbox[3]).toBeGreaterThan(scenario.consumer[0]);
  });
}

for (const area of [["256x256", "256x0", "0x0", "0x256"], ["0x0", "256x0", "256x256", "0x256", "0x0"]]) {
  test(`recognized rectangle order ${JSON.stringify(area)} retains exact BOM profile bytes`, () => {
    const profile = new Uint8Array([239, 187, 191, ...encode({ ...rectangle(256, 256), printable_area: area })]);
    const plan = packPlan([{ mesh: meshFor(234, 234), qty: 2 }], [240, 240, 240], 3);
    const files = unzipSync(threeMf(plan, [240, 240, 240], { profile }));
    const normal = unzipSync(threeMf(plan, [240, 240, 240], { profile: ownerProfile }));
    expect(files["3D/3dmodel.model"]).toEqual(normal["3D/3dmodel.model"]);
    expect(files["Metadata/project_settings.config"]).toEqual(profile);
  });
}

for (const profile of [new Uint8Array([255, 0, 128]), encode(null), encode({}),
  encode({ ...rectangle(256, 256), printable_area: ["20x20", "256x20", "256x256", "20x256"] }),
  encode({ ...rectangle(256, 256), printable_area: ["0x0", "256x256", "256x0", "0x256"] }),
  encode(rectangle(256, 256, 0))]) {
  test(`unknown consumer uses a disclosed configured-grid fallback and preserves bytes ${Buffer.from(profile).toString("base64")}`, () => {
    const plan = packPlan([{ mesh: meshFor(234, 234), qty: 2 }], [240, 240, 240], 3);
    const expected = unzipSync(threeMf(plan, [240, 240, 240]));
    const warning = spyOn(console, "warn").mockImplementation(() => {});
    try {
      const actual = unzipSync(threeMf(plan, [240, 240, 240], { profile }));
      expect(actual["Metadata/project_settings.config"]).toEqual(profile);
      expect(actual["3D/3dmodel.model"]).toEqual(expected["3D/3dmodel.model"]);
      expect(actual["Metadata/model_settings.config"]).toEqual(expected["Metadata/model_settings.config"]);
      expect(warning).toHaveBeenCalledTimes(1);
      expect(String(warning.mock.calls[0][0])).toContain("using configured packing dimensions");
    } finally { warning.mockRestore(); }
  });
}

test("matching consumer and configured grids retain all existing geometry and plate metadata bytes", () => {
  const bed: [number, number, number] = [256, 256, 256];
  const plan = packPlan([{ mesh: meshFor(250, 250), qty: 5 }], bed, 3);
  const expected = unzipSync(threeMf(plan, bed));
  const actual = unzipSync(threeMf(plan, bed, { profile: ownerProfile }));
  for (const [name, bytes] of Object.entries(expected)) expect(actual[name]).toEqual(bytes);
});
