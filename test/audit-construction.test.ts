import { expect, test } from "bun:test";
import { unzipSync } from "fflate";
import type { Manifold } from "manifold-3d";
import { DEFAULTS, buildAll, partList } from "../src/geometry";
import { fitSpace } from "../src/solver";
import { assemblyCans, assemblyPlacements } from "../src/assembly";
import { stand } from "../src/features/pose";
import { meshDataOf, packPlan, stlZip, threeMf } from "../src/export";
import { geo, overhangArea } from "./geo";

function contact(first: Manifold, second: Manifold) {
  const a = first.boundingBox(), b = second.boundingBox();
  if ([0, 1, 2].some(axis => Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]) <= 1e-7)) return 0;
  return geo.isect(first, second).volume();
}

for (const scenario of [
  { name: "fractional six-can candidate", canD: 66.1, canL: 122.5, slope: 9.78, cover: false, width: 150, depth: 220, height: 220, copies: 10 },
  { name: "lower lane family on wider shelf", canD: 66, canL: 230, slope: 3, cover: true, width: 600, depth: 240, height: 210, copies: 11 },
]) test(`${scenario.name}: actual offered solids, can clearance, footprint and serialized quantities`, () => geo.arena(() => {
  const options = { ...DEFAULTS, canD: scenario.canD, canL: scenario.canL, slope: scenario.slope, cover: scenario.cover,
    cascade: false, stackable: false, left: "none" as const, right: "none" as const };
  const layout = fitSpace({ w: scenario.width, d: scenario.depth, h: scenario.height, front: 0 }, options, { cascade: false })[0];
  expect(layout.cans).toBe(6);
  expect(layout.options.tiers).toBe(2);
  expect(layout.options.lanesWide).toBe(1);
  const parts = partList(buildAll(geo, layout.options, layout.derived), layout.options);
  const catalogue = new Map(parts.map(part => [part.name, part.mesh]));
  for (const part of parts) {
    expect(part.mesh.status(), part.name).toBe("NoError");
    expect(part.mesh.decompose().length, part.name).toBe(1);
    expect(overhangArea(part.mesh), part.name).toBeLessThan(1e-6);
  }
  const standing = [...assemblyPlacements(layout.options, layout.derived)].map(placement => {
    const source = catalogue.get(placement.name);
    if (!source) throw new Error(`Missing ${placement.name}`);
    return { name: placement.name, mesh: stand(source, placement.pose) };
  });
  expect(standing).toHaveLength(scenario.copies);
  for (let first = 0; first < standing.length; first++) for (let second = first + 1; second < standing.length; second++)
    expect(contact(standing[first].mesh, standing[second].mesh), `${standing[first].name}/${standing[second].name}`).toBeLessThan(1e-5);
  const cans = [...assemblyCans(layout.options, layout.derived)];
  expect(cans).toHaveLength(6);
  const segments = 360;
  // Enclose the true circle, with one tangent face aligned to the intended
  // sloping-deck contact instead of introducing polygon overlap at that contact.
  const cylinder = geo.cyl(options.canD / 2 / Math.cos(Math.PI / segments), options.canL, 0, 0, -options.canL / 2, segments)
    .rotate([0, 0, 180 / segments + options.slope]).rotate([90, 0, 0]);
  const play = layout.derived.IW - options.canL;
  for (const placement of cans) for (const axial of [-play / 2, 0, play / 2]) {
    const can = stand(cylinder, placement.pose).translate([0, axial, 0]);
    for (const part of standing) expect(contact(can, part.mesh), part.name).toBeLessThan(1e-5);
  }
  const bounds = {
    min: [0, 1, 2].map(axis => Math.min(...standing.map(part => part.mesh.boundingBox().min[axis]))),
    max: [0, 1, 2].map(axis => Math.max(...standing.map(part => part.mesh.boundingBox().max[axis]))),
  };
  for (const [index, axis] of [1, 0, 2].entries()) expect(bounds.max[axis] - bounds.min[axis]).toBeCloseTo(layout.footprint[index], 6);
  const printable = parts.map(part => ({ mesh: meshDataOf(part.name, part.mesh.getMesh()), qty: part.qty }));
  const plan = packPlan(printable, options.bed, options.bedMargin);
  const project = unzipSync(threeMf(plan, options.bed));
  expect([...new TextDecoder().decode(project["3D/3dmodel.model"]).matchAll(/<item objectid=/g)]).toHaveLength(scenario.copies);
  const uniqueFiles = unzipSync(stlZip(printable.map(part => part.mesh)));
  expect(Object.keys(uniqueFiles)).toHaveLength(parts.length);
}));
