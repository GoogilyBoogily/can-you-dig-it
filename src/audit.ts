import type { DeckMark } from "./deck-marks";
import type { Derived, Options, Vec3 } from "./model";
import { solve } from "./geometry";
import type { Space, MixedLayout } from "./solver";
import type { IndependentRowsLayout } from "./rows";
import type { Pose } from "./features/pose";
import { partManifest, assemblyPlacements, mixedPartManifest, mixedAssemblyPlacements,
  independentRowsPartManifest, independentRowsAssemblyPlacements,
  type PartSource, type MixedPartSource, type IndependentRowsPartSource, type AssemblyRole } from "./assembly";

/** Versioned source snapshot; derived placements are also recorded, never inferred on import. */
export type AuditBuild =
  | { mode: "uniform"; options: Options; derived: Derived }
  | { mode: "mixed"; layout: MixedLayout }
  | { mode: "rows"; layout: IndependentRowsLayout };

/** Declared measurements for auditing, not a fit assertion. Oversized cans may be recorded. */
export interface AuditMeasuredCan {
  label: string;
  /** Zero-based resolved physical indices; uniform lane 0 is Y=0, increasing toward +Y (left).
   * rowIndex includes expanded repetitions. */
  target: { mode: "uniform"; laneIndex: number } | { mode: "mixed"; stackIndex: number }
    | { mode: "rows"; rowIndex: number; laneIndex: number };
  overallLength: number;
  maximumDiameter: number;
  straightBodyLength: number | null;
  bodyDiameter: number | null;
  frontShoulderLength: number | null;
  rearShoulderLength: number | null;
}

export interface AuditContext {
  shelf: Space | null;
  measuredCans: AuditMeasuredCan[];
  /** Caller-declared provenance, not a signature or proof of origin. Null is unknown. */
  generator: { name: "can-you-dig-it"; sourceDigest: string | null };
}

export interface AuditSource {
  id: string;
  role: AssemblyRole;
  definition: PartSource | MixedPartSource | IndependentRowsPartSource;
  quantity: number;
}

export interface AuditAssembly {
  format: "can-you-dig-it/audit";
  version: 1;
  units: "millimeter";
  coordinates: { front: "-X"; left: "+Y"; up: "+Z" };
  build: AuditBuild;
  context: AuditContext;
  sources: AuditSource[];
  /** Pose acts on original source mesh: world-axis X, then Y, then Z rotations in degrees, then translation.
   * explodePush is a preview-only offset at Pull apart = 1; it is not an insertion path. */
  occurrences: { id: string; sourceId: string; pose: Pose; explodePush: Vec3 }[];
}

export interface AuditDocument extends AuditAssembly {
  /** Generator-owned, job-local base marks; not a cross-job compatibility claim. */
  deckMarks?: DeckMark[];
  measuredPaths?: import("./can-paths").CanPath[][];
  packingBed: Vec3;
  consumerGridBed: Vec3;
  /** packing means no profile was supplied; the recipient slicer may use a different loaded printer. */
  consumerGridSource: "profile" | "packing" | "packing-fallback";
  integrity: { member: string; algorithm: "SHA-256"; digest: string }[];
  /** Serialized vertex = (rotation90 ? rotate90(sourceVertex) : sourceVertex) + translation + [gridOrigin.x, gridOrigin.y, 0].
   * rotate90 maps [x,y,z] to [-y,x,z]. Undo this transform before applying an assembly pose.
   * plateIndex is zero-based; Bambu plater_id = plateIndex + 1. Copies with the same source are interchangeable. */
  printCopies: { id: string; sourceId: string; objectId: number; plateIndex: number;
    rotation90: boolean; translation: Vec3; gridOrigin: [number, number] }[];
}

/** Reuse complete manifests/poses, independently of preview sampling. IDs are per document. */
export function createAuditAssembly(build: AuditBuild, context: AuditContext): AuditAssembly {
  if (build.mode === "uniform") {
    const expected = solve(build.options);
    const keys = new Set([...Object.keys(expected), ...Object.keys(build.derived)] as (keyof Derived)[]);
    for (const key of keys) if (JSON.stringify(expected[key]) !== JSON.stringify(build.derived[key]))
      throw new Error(`Uniform audit dimensions are stale at ${key}; rebuild from current options`);
  }
  const descriptors = build.mode === "uniform" ? partManifest(build.options, build.derived)
    : build.mode === "mixed" ? mixedPartManifest(build.layout) : independentRowsPartManifest(build.layout);
  const placements = build.mode === "uniform" ? assemblyPlacements(build.options, build.derived)
    : build.mode === "mixed" ? mixedAssemblyPlacements(build.layout) : independentRowsAssemblyPlacements(build.layout);
  const sources = descriptors.map(part => ({ id: part.name, role: part.role, definition: part.source, quantity: part.qty }));
  const occurrences = [...placements].map<AuditAssembly["occurrences"][number]>((placement, index) => ({ id: `assembly-${index + 1}`, sourceId: placement.name,
    pose: { rotate: [...placement.pose.rotate], translate: [...placement.pose.translate] }, explodePush: [...placement.push] }));
  return { format: "can-you-dig-it/audit", version: 1, units: "millimeter", coordinates: { front: "-X", left: "+Y", up: "+Z" },
    build, context, sources, occurrences };
}
