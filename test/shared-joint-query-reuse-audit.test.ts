import { expect, test } from "bun:test";
import { DEFAULTS, type MixedBuildRequest } from "../src/model";
import { resolveMixedBuild } from "../src/solver";
import { planSharedAssembly } from "../src/shared-walls";

const shelf = { w: 2000, d: 350, h: 1000, front: 0 };
function exhaustedRequest(): MixedBuildRequest {
  return { shared: { ...DEFAULTS, base: "flat", cascade: false, slope: 0, fit: .3 }, shareCompatibleWalls: false,
    stacks: Array.from({ length: 8 }, (_, index) => ({ canDiameter: 150, canHeight: 122.5 + index * .5,
      depth: 350, tiers: 2, cascade: false, slope: 0, lipGap: 5, cover: true, rearLoad: false, stackable: false })) };
}

test("eight varying-width exhausted queries retain exact sources and finish within the editor budget", () => {
  const unshared = resolveMixedBuild(shelf, exhaustedRequest()), before = JSON.stringify(unshared.stacks);
  const started = performance.now(), planned = planSharedAssembly(unshared.stacks, shelf.h);
  expect(performance.now() - started).toBeLessThan(1000);
  expect(planned.boundaries.map(boundary => boundary.kind)).toEqual(Array(7).fill("retained"));
  expect(planned.stacks).toEqual(unshared.stacks);
  expect(JSON.stringify(unshared.stacks)).toBe(before);
  for (let index = 0; index < 7; index++) {
    const pair = planSharedAssembly(unshared.stacks.slice(index, index + 2).map((stack, offset) => ({ ...stack, index: offset })), shelf.h);
    expect(planned.boundaries[index]).toEqual({ ...pair.boundaries[0], firstStackIndex: index, secondStackIndex: index + 1 });
  }
});

for (const variant of ["fit", "margin", "exclusion", "cover", "rear", "tiers", "depth"] as const)
  test(`query reuse respects changed ${variant} constraints and independent invocations`, () => {
    const request = exhaustedRequest();
    if (variant === "fit") request.shared.fit = -.2;
    if (variant === "margin") request.shared.bedMargin = 4;
    if (variant === "exclusion") request.shared.bedKeepOut = [[0, 0, 18, 28]];
    request.stacks = request.stacks.map((stack, index) => ({ ...stack,
      ...(variant === "cover" ? { cover: false } : {}), ...(variant === "rear" ? { rearLoad: true } : {}),
      ...(variant === "tiers" ? { tiers: 3 } : {}), ...(variant === "depth" ? { depth: index < 4 ? 340 : 350 } : {}) }));
    const unshared = resolveMixedBuild(shelf, request), planned = planSharedAssembly(unshared.stacks, shelf.h);
    const intervening = resolveMixedBuild(shelf, exhaustedRequest());
    planSharedAssembly(intervening.stacks, shelf.h);
    expect(planSharedAssembly(unshared.stacks, shelf.h)).toEqual(planned);
    for (let index = 0; index < planned.boundaries.length; index++) {
      const pair = planSharedAssembly(unshared.stacks.slice(index, index + 2).map((stack, offset) => ({ ...stack, index: offset })), shelf.h);
      expect(planned.boundaries[index]).toEqual({ ...pair.boundaries[0], firstStackIndex: index, secondStackIndex: index + 1 });
    }
  });

test("exhausted supersets keep optimal neighboring pairs and a successful prefix's exact schedule", () => {
  const request: MixedBuildRequest = { shared: { ...DEFAULTS, base: "flat", cascade: false, slope: 5, fit: .3, bed: [164, 256, 256] },
    shareCompatibleWalls: false, stacks: [122.5, 122.5, 180, 122.5, 122.5].map(canHeight => ({ canDiameter: 66,
      canHeight, depth: 300, tiers: 2, cascade: false, slope: 5, lipGap: 5, cover: true, rearLoad: false, stackable: false })) };
  const original = resolveMixedBuild(shelf, request), planned = planSharedAssembly(original.stacks, shelf.h);
  expect(planned.boundaries.map(boundary => boundary.kind)).toEqual(["shared", "retained", "retained", "shared"]);
  const pair = planSharedAssembly(original.stacks.slice(0, 2), shelf.h);
  expect(planned.boundaries[0]).toEqual(pair.boundaries[0]);
  expect(planned.stacks.slice(0, 2)).toEqual(pair.stacks);
  const lastPair = planSharedAssembly(original.stacks.slice(3).map((stack, index) => ({ ...stack, index })), shelf.h);
  expect(planned.boundaries[3]).toEqual({ ...lastPair.boundaries[0], firstStackIndex: 3, secondStackIndex: 4 });
  expect(planned.stacks.slice(3).map(stack => stack.derived)).toEqual(lastPair.stacks.map(stack => stack.derived));
});
