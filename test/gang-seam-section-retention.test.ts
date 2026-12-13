import { expect, test } from "bun:test";
import { DEFAULTS, buildAll, check, laneOf, partList } from "../src/geometry";
import { resolveUniformArrangement } from "../src/solver";
import { assemblyPlacements, partManifest } from "../src/assembly";
import { stand } from "../src/features/pose";
import { geo } from "./geo";
import { meshDataOf, packPlan } from "../src/export";

// The approved A05 plan permits omitting an infeasible direct gang key. A
// complete lane must still locate the unkeyed front through its keyed rear.
for (const fit of [-0.2, 0, 0.3])
  test(`an unkeyed front stays located through its splice and keyed rear: fit ${fit}`, () => geo.arena(() => {
    const seed = { ...DEFAULTS, canL: 40, fit };
    const layout = resolveUniformArrangement({ w: 180, d: 285, h: 400, front: 0 }, seed,
      { style: "cascade", tiers: 3, lanesWide: 2, length: 285 }, { cascade: true });
    const { options, derived } = layout;
    expect(derived.seams).toEqual([0]);
    expect(check(options, derived)).toEqual([]);
    for (const role of ["bottom", "mid", "top"] as const) {
      const tongues = laneOf(options, derived, role).tongues;
      expect(tongues.length).toBeGreaterThan(0);
      expect(tongues.every(position => position > 0)).toBe(true);
    }
    const parts = partList(buildAll(geo, options, derived), options);
    const catalogue = new Map(parts.map(part => [part.name, part.mesh]));
    const descriptors = new Map(partManifest(options, derived).map(part => [part.name, part]));
    for (const part of parts) {
      expect(part.mesh.status(), part.name).toBe("NoError");
      expect(part.mesh.decompose(), part.name).toHaveLength(1);
    }
    expect(packPlan(parts.map(part => ({ mesh: meshDataOf(part.name, part.mesh.getMesh()), qty: part.qty })), options.bed, options.bedMargin).placements)
      .toHaveLength(parts.reduce((total, part) => total + part.qty, 0));
    const placed = [...assemblyPlacements(options, derived)].map(placement => ({ ...placement, mesh: stand(catalogue.get(placement.name)!, placement.pose) }));
    for (let tier = 0; tier < options.tiers; tier++) {
      const height = tier === 0 ? 0 : derived.Hb + (tier - 1) * derived.H;
      const decks = placed.filter(placement => descriptors.get(placement.name)!.source.plate?.startsWith("deck") && placement.pose.translate[2] === height);
      const rear = decks.filter(placement => descriptors.get(placement.name)!.source.half === "rear")
        .sort((first, second) => first.pose.translate[1] - second.pose.translate[1]);
      expect(rear).toHaveLength(2);
      expect(geo.isect(rear[0].mesh, rear[1].mesh).volume()).toBeLessThan(1e-6);
      expect(geo.isect(rear[0].mesh, rear[1].mesh.translate([0, 1, 0])).volume()).toBeGreaterThan(0);
      for (const back of rear) {
        const front = decks.find(placement => descriptors.get(placement.name)!.source.half === "front" && placement.pose.translate[1] === back.pose.translate[1])!;
        expect(front).toBeDefined();
        expect(geo.isect(front.mesh, back.mesh).volume()).toBeLessThan(1e-6);
        for (const direction of [-1, 1])
          expect(geo.isect(back.mesh, front.mesh.translate([0, direction, 0])).volume()).toBeGreaterThan(0);
      }
    }
  }));
