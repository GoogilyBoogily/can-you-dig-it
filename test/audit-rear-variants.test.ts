import { expect, test } from "bun:test";
import { DEFAULTS, buildAll, partList, solve } from "../src/geometry";
import { assemblyPlacements } from "../src/assembly";
import { stand } from "../src/features/pose";
import { fitSpace } from "../src/solver";
import { queueGeometry } from "../src/queue";
import { geo } from "./geo";

for (const slope of [0, 10]) test(`rear horizontal entry clears a two-lane stackable flat top at slope${slope}`, () => geo.arena(() => {
  const options = { ...DEFAULTS, slope, cascade: false, rearLoad: true, stackable: true, lanesWide: 2, tiers: 3, cover: false };
  const derived = solve(options), parts = partList(buildAll(geo, options, derived), options);
  const catalogue = new Map(parts.map(part => [part.name, part.mesh]));
  const placed = [...assemblyPlacements(options, derived)].map(placement => {
    const source = catalogue.get(placement.name);
    if (!source) throw new Error(`Missing ${placement.name}`);
    return { name: placement.name, pose: placement.pose, mesh: stand(source, placement.pose) };
  });
  const tierOrigin = 2 * derived.H;
  const deckHeight = Math.max(...placed.filter(part => part.name.includes("deck") && part.pose.translate[2] === tierOrigin)
    .map(part => part.mesh.boundingBox().max[2]));
  const centreHeight = (deckHeight + tierOrigin + derived.H) / 2;
  const outside = Math.max(...placed.map(part => part.mesh.boundingBox().max[0])) + options.canD;
  const segments = 360;
  const cylinder = geo.cyl(options.canD / 2 / Math.cos(Math.PI / segments), options.canL, 0, 0, -options.canL / 2, segments)
    .rotate([0, 0, 180 / segments]).rotate([90, 0, 0]);
  const play = derived.IW - options.canL;
  for (const lane of [0, 1]) {
    const sweep = geo.hull([-play / 2, play / 2].flatMap(axial => [queueGeometry(options, derived.L).last, outside]
      .map(along => cylinder.translate([along, lane * derived.gangPitch + axial, centreHeight]))));
    for (const part of placed) expect(geo.isect(sweep, part.mesh).volume(), `lane${lane}/${part.name}`).toBeLessThan(1e-5);
  }
}));

test("an actual rear-loading recommendation builds the intended open assembly", () => geo.arena(() => {
  const options = { ...DEFAULTS, rearLoad: true };
  const layout = fitSpace({ w: 300, d: 520, h: 350, front: 40 }, options, { cascade: true }).find(layout => layout.style === "cascade");
  if (!layout) throw new Error("Expected a supported rear-loading cascade recommendation");
  expect(layout.options.tiers % 2).toBe(1);
  const parts = partList(buildAll(geo, layout.options, layout.derived), layout.options);
  expect(parts.some(part => part.name.includes("lane-top-end-wall"))).toBe(false);
  expect(parts.some(part => part.name.includes("-open"))).toBe(true);
  for (const part of parts) {
    expect(part.mesh.status(), part.name).toBe("NoError");
    expect(part.mesh.decompose().length, part.name).toBe(1);
  }
}));
