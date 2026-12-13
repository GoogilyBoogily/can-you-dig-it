import { expect, test } from "bun:test";
import { DEFAULTS, K, buildDeck, laneOf, solve, splitDeck } from "../src/geometry";
import { clearanceOf, gangJoint, placeSide, tSlotJoint } from "../src/features/joints";
import { geo } from "./geo";

for (const [fit, canL, length, position] of [[-0.2, 56.1, 285, -23.2], [0, 56.8, 292, -25], [0.3, 58, 292, -25]])
  test(`a safe diagonal socket gap preserves its original joint: fit ${fit}, can length ${canL}`, () => geo.arena(() => {
    const options = { ...DEFAULTS, fit, canL, length };
    const derived = solve(options), lane = laneOf(options, derived, "top"), clearance = clearanceOf(options);
    const splice = tSlotJoint(geo, { neck: K.spliceBase, head: K.spliceTip, clearance, zb: 0, H: lane.H }).female.splitByPlane([1, 0, 0], 0)[1];
    const socket = gangJoint(geo, { run: 1, clearance, through: lane.dhi, wall: options.wall }).female;
    expect(splice.minGap(placeSide(socket, 1, position, -derived.IW / 2, 0), 1000)).toBeGreaterThanOrEqual(K.ligMin - 1e-6);
    expect(lane.tongues).toContain(position);
    for (const section of splitDeck(geo, options, derived, lane, buildDeck(geo, options, derived, lane))) {
      expect(section.status()).toBe("NoError");
      expect(section.decompose()).toHaveLength(1);
    }
  }));
