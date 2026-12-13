import type { AuditBuild, AuditMeasuredCan } from "./audit";
import { tierHeight } from "./assembly";
import { laneXe, rearTier } from "./layout";
import { K, type Vec3 } from "./model";
import { CAN_CLEARANCE, queueFrontAllowance, queueGeometry } from "./queue";

export interface CanPath {
  tier: number;
  insideWidth: number;
  roll: [Vec3, Vec3] | null;
  entry: "front" | "rear" | "top" | "chute";
  loading: Vec3[];
}

/** Capture nominal centre lines while the live build and its placement rules are available. */
export function measuredPaths(build: AuditBuild, can: AuditMeasuredCan): CanPath[] {
  const target = can.target;
  const row = build.mode === "rows" && target.mode === "rows" ? build.layout.rows[target.rowIndex] : undefined;
  const stack = build.mode === "mixed" && target.mode === "mixed" ? build.layout.stacks[target.stackIndex]
    : target.mode === "rows" ? row?.layout.stacks[target.laneIndex] : undefined;
  const lane = build.mode === "uniform" ? build : stack;
  if (!lane) throw new Error("Missing measured can target");
  const { options: o, derived: d } = lane;
  const [ox, oy, oz] = stack ? stack.origin.map((v, i) => v + (row?.origin[i] ?? 0))
    : [0, target.mode === "uniform" ? target.laneIndex * d.gangPitch : 0, 0];
  const r = can.maximumDiameter / 2;
  return Array.from({ length: o.tiers }, (_, tier): CanPath => {
    const bottom = o.cascade && tier === 0;
    const sign = o.cascade && tier % 2 ? -1 : 1;
    const z = oz + tierHeight(o, d, tier);
    const entry = tier === rearTier(o) ? "rear" : !o.cascade ? "front" : tier === o.tiers - 1 ? "top" : "chute";
    // The chute and deck still belong to the designed diameter when a smaller can is assigned.
    const q = queueGeometry(o, d.L, bottom);
    const first = q.deckStart + queueFrontAllowance(o, bottom) + r;
    const last = laneXe(o, d) - CAN_CLEARANCE - r;
    const centre = (x: number): Vec3 => [ox + sign * x, oy, z + K.deckLo + (x - q.deckStart) * d.tan + r * Math.hypot(1, d.tan)];
    const path: CanPath = { tier, entry, insideWidth: d.IW, roll: null, loading: [] };
    if (last < first || can.overallLength > d.IW) return path;
    path.roll = [centre(first), centre(last)];
    if (entry === "top") {
      const rest = centre(laneXe(o, d) - (o.canD + 8) / 2);
      path.loading = [[rest[0], oy, z + (bottom ? d.Hb : d.H) + r + 30], rest];
    } else if (entry === "chute") {
      const above = queueGeometry(o, d.L);
      const edge = -above.deckStart;
      const x = (edge + laneXe(o, d)) / 2;
      const start: Vec3 = [ox + sign * (edge - r - 0.5), oy, oz + tierHeight(o, d, tier + 1)
        + K.deckLo + (r + 0.5) * d.tan + r * Math.hypot(1, d.tan)];
      path.loading = [start, [ox + sign * x, oy, start[2]], centre(x)];
    } else {
      const rear = entry === "rear", rest = path.roll[rear ? 1 : 0];
      const clearanceZ = rear ? centre(d.L / 2)[2] + 0.5 : z + K.deckLo + K.lipInset * d.tan + K.lipH + r + o.lipGap / 2;
      path.loading = [[ox + sign * (rear ? 1 : -1) * (d.L / 2 + r + 1), oy, clearanceZ], [rest[0], oy, clearanceZ], rest];
    }
    return path;
  });
}
