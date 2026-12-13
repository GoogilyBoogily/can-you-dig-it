import { expect, test } from "bun:test";
import { DEFAULTS, buildAll, check, partList, solve, type Options } from "../src/geometry";
import { meshDataOf, packPlan } from "../src/export";
import { geo, overhangArea } from "./geo";

// Deferred C3 cases, checked after correcting the narrow gang/splice schedule.
for (const fit of [-0.2, 0, 0.3]) for (const variant of ["small-can", "rear-terminal", "minimal-grid-magnets"] as const)
  test(`extended flat-pack support matrix: ${variant}, fit ${fit}`, () => geo.arena(() => {
    const options: Options = { ...DEFAULTS, canD: 53, canL: 100, wall: 4, tiers: 3, fit,
      ...(variant === "rear-terminal" ? { rearLoad: true, cover: false } : {}),
      ...(variant === "minimal-grid-magnets" ? { design: "minimal", base: "gridfinity", magnets: true, length: 410, shelfCells: [10, 7] } : {}) };
    const derived = solve(options);
    expect(check(options, derived).filter(message => message.startsWith("FAIL"))).toEqual([]);
    const parts = partList(buildAll(geo, options, derived), options);
    for (const part of parts) {
      expect(part.mesh.status(), part.name).toBe("NoError");
      expect(part.mesh.decompose(), part.name).toHaveLength(1);
      expect(overhangArea(part.mesh, options.magnets), part.name).toBeLessThan(1e-6);
    }
    const printable = parts.map(part => ({ mesh: meshDataOf(part.name, part.mesh.getMesh()), qty: part.qty }));
    expect(packPlan(printable, options.bed, options.bedMargin).placements).toHaveLength(parts.reduce((total, part) => total + part.qty, 0));
  }));
