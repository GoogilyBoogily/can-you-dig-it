import { expect, test } from "bun:test";
import { crossesCylinder } from "../src/cylinder-sweep";
import { measuredPaths } from "../src/can-paths";
import { DEFAULTS, solve } from "../src/geometry";
import { K, type Vec3 } from "../src/model";
import { CAN_CLEARANCE, chuteInset, queueFrontAllowance } from "../src/queue";
import type { AuditMeasuredCan } from "../src/audit";

const hits = (a: Vec3, b: Vec3, c: Vec3, end: Vec3 = [10, 0, 0]) =>
  crossesCylinder({ pos: Float64Array.from([...a, ...b, ...c]), idx: new Uint32Array([0, 1, 2]) },
    [0, 0, 0], end, 6, 4, 0.0001);

test("continuous cylinder detects mid-stroke contact, both circular ends and edges across the lane", () => {
  expect(hits([5, -5, -8], [5, 5, -8], [5, 0, 8])).toBe(true);
  expect(hits([-1.9, 0, 0], [-2, 0, -3], [-3, 0, 1])).toBe(true);
  expect(hits([11.9, 0, 0], [12, 0, -3], [13, 0, 1])).toBe(true);
  expect(hits([5, 2.999, 0], [6, 3.5, 1], [7, 3.5, 0])).toBe(true);
  expect(hits([0, 0, 4], [0, 0, 6], [1, 0, 4], [0, 0, 10])).toBe(true);
  expect(hits([0, 0, 0], [0, 0, 1], [1, 0, 0], [0, 0, 0])).toBe(true);
});

test("tangent deck, projected corner, and triangles outside axial play stay clear", () => {
  expect(hits([0, -9, -2], [14, -9, -2], [5, 9, -2])).toBe(false);
  expect(hits([-1.9, 0, 1.9], [-1.8, 0, 2.5], [-3, 0, 1])).toBe(false);
  expect(hits([5, 3, 0], [6, 3, 1], [7, 3, 0])).toBe(false);
  expect(hits([5, 4, 0], [6, 0, 12], [7, 0, 12])).toBe(false);
});

test("measured can paths preserve chute geometry, tier direction, lane pitch and rear entry", () => {
  const can: AuditMeasuredCan = { target: { mode: "uniform", laneIndex: 1 }, overallLength: 122.5,
    maximumDiameter: 66, label: "short", straightBodyLength: 100, bodyDiameter: 66,
    frontShoulderLength: null, rearShoulderLength: null };
  const options = { ...DEFAULTS, canD: 79, tiers: 3, rearLoad: true };
  const derived = solve(options), build = { mode: "uniform" as const, options, derived };
  const paths = measuredPaths(build, can);
  expect(paths.map(p => p.entry)).toEqual(["chute","chute","rear"]);
  expect(paths[1].roll![0][0]).toBeGreaterThan(paths[1].roll![1][0]);
  expect(paths[0].loading[0]).toEqual(paths[1].roll![0]);
  expect(paths[2].loading[0][0]).toBeGreaterThan(derived.L/2);
  expect(paths.every(p => p.loading.every(point => point[1] === derived.gangPitch))).toBe(true);
  expect(measuredPaths(build, { ...can, overallLength: 155.8 }).every(p => p.roll === null)).toBe(true);
});

test("version 1 archived path dimensions remain compatible with the independent reader", () => {
  const lane = { ...DEFAULTS, canD: 66, wall: 6, cascade: true };
  expect([K.deckLo, K.lipInset, K.lipTabT, K.lipH, K.post, CAN_CLEARANCE]).toEqual([4, 8, 5, 20, 3, 0.5]);
  expect(chuteInset(lane)).toBe(78);
  expect(queueFrontAllowance(lane, true)).toBe(11);
  expect(queueFrontAllowance(lane, false)).toBe(0.5);
});
