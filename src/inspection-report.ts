import { crossesCylinder } from "./cylinder-sweep";
import type { Manifold, ManifoldToplevel } from "manifold-3d";
import type { InspectionArchive, InspectionOccurrence } from "./audit-reader";
import { Geo } from "./kernel";
import { inspectMesh, hitsAny, DEFAULT_PART_GAP, type Rect } from "./export";
import { DEFAULTS, type Vec3 } from "./model";
import { bedFromConfig, keepOutFromConfig, parseConfig } from "./profiles";

export interface ReportInput {
  archive: InspectionArchive;
  bed: number[];
  exclusions: Rect[];
}

const tolerance = 0.0001;
function placed(archive: InspectionArchive, occurrence: InspectionOccurrence, origin = [0, 0]) {
  const source = archive.positions[occurrence.geometry], m = occurrence.matrix;
  const pos = new Float64Array(source.length);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < source.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const value = m[k] * source[i] + m[4+k] * source[i+1] + m[8+k] * source[i+2] + m[12+k] - (origin[k] ?? 0);
      pos[i+k] = value;
      min[k] = Math.min(min[k], value);
      max[k] = Math.max(max[k], value);
    }
  }
  return { name: occurrence.label, pos, idx: archive.meshes[occurrence.geometry].idx, min, max };
}

function printFaces({ pos, idx }: ReturnType<typeof placed>) {
  let contact = 0, steep = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i]*3, b = idx[i+1]*3, c = idx[i+2]*3;
    const x = pos[b]-pos[a], y = pos[b+1]-pos[a+1], z = pos[b+2]-pos[a+2];
    const u = pos[c]-pos[a], v = pos[c+1]-pos[a+1], w = pos[c+2]-pos[a+2];
    const nz = x*v-y*u;
    if (nz >= 0) continue;
    const area = Math.hypot(y*w-z*v,z*u-x*w,nz) / 2;
    if (Math.max(Math.abs(pos[a+2]), Math.abs(pos[b+2]), Math.abs(pos[c+2])) <= tolerance) contact -= nz / 2;
    else if (-nz > (Math.SQRT2 + 1e-5)*area) steep += area;
  }
  return { contact, steep };
}

export function printReport({ archive, bed, exclusions }: ReportInput): string[] {
  const plates = archive.views.slice(1).filter(view => view.kind === "print");
  const { plateOrigins, profileBytes } = archive.audit ?? {};
  const lines: string[] = [];
  const limits = [{ label: "Current form", bed, exclusions, conflicts: 0 }];
  if (profileBytes) {
    try {
      const cfg = parseConfig(profileBytes);
      const setting = (field: unknown) => typeof field === "string" && field.length ? field.slice(0, 120) : "unknown";
      const first = (field: unknown) => setting(Array.isArray(field) ? field[0] : field);
      lines.push(`File settings · ${setting(cfg.printer_settings_id)} · nozzle ${first(cfg.nozzle_diameter)} mm · ${first(cfg.filament_settings_id)} · ${setting(cfg.curr_bed_type)}.`);
      limits.push({ label: "File profile", conflicts: 0, bed: bedFromConfig(profileBytes), exclusions: keepOutFromConfig(profileBytes) });
    } catch (error) {
      lines.push("File printer limits unavailable. Verify the bed and exclusions in the slicer.");
      console.warn("Cannot read inspection printer limits", error);
    }
  } else lines.push("No verified printer settings available.");
  if (!plateOrigins || plateOrigins.length !== plates.length || !plates.length)
    return [...lines, "Plate positions and support screen unavailable without audited plate origins."];
  const margin = DEFAULTS.bedMargin;
  if (!bed.every(Number.isFinite)) lines.push("Current printer limits unavailable. Correct the build volume.");
  let count = 0, steep = 0, defects = 0, contact = 0, crowded = 0;
  const examples = new Map<string, string[]>();
  for (const [i, plate] of plates.entries()) {
    const boxes: Rect[] = [];
    for (const occurrence of plate.occurrences) {
      const part = placed(archive, occurrence, plateOrigins[i]);
      const { min, max } = part;
      const flag = (reason: string) => {
        const group = examples.get(reason) ?? [];
        if (group.length < 5) group.push(`Plate ${i+1} · ${part.name.slice(0, 90)} · ${reason}`);
        examples.set(reason, group);
      };
      const box: Rect = [min[0], min[1], max[0], max[1]];
      for (const limit of limits) {
        if (!limit.bed.every(Number.isFinite)) continue;
        if (min[0] < margin-tolerance || min[1] < margin-tolerance
        || max[0] > limit.bed[0]-margin+tolerance || max[1] > limit.bed[1]-margin+tolerance
        || min[2] < -tolerance || max[2] > limit.bed[2]+tolerance || hitsAny(limit.exclusions, margin, box)) {
          limit.conflicts++;
          flag(limit.label + " · bed edge, height or exclusion");
        }
      }
      if (hitsAny(boxes, DEFAULT_PART_GAP-tolerance, box)) { crowded++; flag("part spacing"); }
      boxes.push(box);
      count++;
      try {
        if (inspectMesh(part, true)) { defects++; flag("degenerate facets"); }
      } catch { defects++; flag("invalid solid"); }
      const faces = printFaces(part);
      if (faces.contact <= 0) { contact++; flag("no bed contact"); }
      if (faces.steep > tolerance) { steep++; flag("downward faces"); }
    }
  }
  for (const limit of limits) if (limit.bed.every(Number.isFinite))
    lines.push(`${limit.label} · ${limit.conflicts} bed conflicts at ${margin} mm margin.`);
  return [...lines, `Placement · ${count} parts · ${crowded} spacing warnings at ${DEFAULT_PART_GAP} mm.`,
    `Print screen · ${defects} mesh warnings · ${contact} without bed contact · ${steep} with downward faces below 45°. Check bridges, including Gridfinity magnet roofs, and actual layers in the slicer.`, ...[...examples.values()].flat()];
}

type Solid = { name: string; body: Manifold; bounds: ReturnType<Manifold["boundingBox"]> };
function overlapVolume(a: Solid, b: Solid, onThinContact?: (volume: number) => void) {
  if (a.bounds.max.some((high, k) => high <= b.bounds.min[k] + tolerance || b.bounds.max[k] <= a.bounds.min[k] + tolerance)) return 0;
  const common = a.body.intersect(b.body);
  try {
    if (common.status() !== "NoError") throw new Error("Solid intersection failed");
    const volume = common.volume();
    // Float32 conversion can turn a large flush bearing into a measurable wafer.
    if (onThinContact && volume > 1e-5) {
      const components = common.decompose();
      try {
        const thin = components.length > 0 && components.every(component => {
          const { min, max } = component.boundingBox();
          return max.some((high, axis) => high - min[axis] <= tolerance);
        });
        if (thin) {
          onThinContact(volume);
          return 0;
        }
      } finally { for (const component of components) component.delete(); }
    }
    return volume;
  } finally { common.delete(); }
}

export function assemblyReport(archive: InspectionArchive, wasm: ManifoldToplevel): string[] {
  const view = archive.views.find(view => view.kind === "assembly");
  if (!archive.audit || !view) return ["Assembly and can paths unavailable for print layout only."];
  const { measuredCans, measuredPaths } = archive.audit;
  const g = new Geo(wasm);
  const solid = (name: string, body: Manifold): Solid => {
    if (body.status() !== "NoError" || body.isEmpty() || !(body.volume() > 0)) throw new Error("Cannot evaluate solid " + name);
    return { name, body, bounds: body.boundingBox() };
  };
  return g.arena(() => {
    const sources = new Map<number, Manifold>();
    const parts = view.occurrences.map(occurrence => {
      const mesh = placed(archive, occurrence);
      let source = sources.get(occurrence.geometry);
      if (!source) {
        const pos = archive.positions[occurrence.geometry];
        inspectMesh({ name: mesh.name, pos, idx: mesh.idx }, true);
        source = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(pos), triVerts: mesh.idx }));
        sources.set(occurrence.geometry, source);
      }
      const matrix = occurrence.matrix as Parameters<Manifold["transform"]>[0];
      return { mesh, ...solid(mesh.name, source.transform(matrix)) };
    });
    let collisions = 0, largest = 0, thinContacts = 0;
    const results: string[] = [];
    for (const [i, part] of parts.entries()) for (let j = 0; j < i; j++) {
      const volume = overlapVolume(part, parts[j], measured => {
        if (++thinContacts <= 5) results.push(`Thin contact ${measured.toPrecision(4)} mm³ · ${part.name.slice(0, 90)} with ${parts[j].name.slice(0, 90)}`);
      });
      if (volume > 1e-5) {
        largest = Math.max(largest, volume);
        if (++collisions <= 5) results.push(`Overlap ${volume.toPrecision(4)} mm³ · ${part.name.slice(0, 90)} with ${parts[j].name.slice(0, 90)}`);
      }
    }
    if (thinContacts) results.unshift(`${thinContacts} additional contacts with each component at most ${tolerance} mm thick. Review mesh rounding at flush surfaces.`);
    results.unshift(`Seated assembly · ${parts.length} parts · ${collisions} volumetric overlaps${collisions ? " (largest " + largest.toPrecision(4) + " mm³). Inspect contacts for rounding at mesh precision" : ""}. Static screen at 0.0001 mm bounds and 0.00001 mm³ volume thresholds.`);
    if (!measuredPaths) return [...results, measuredCans.length ? "No recorded paths. Re-export the design with measured assignments." : "Assign a measured can in the design and export again for path checks."];
    for (const [index, paths] of measuredPaths.entries()) {
      const can = measuredCans[index];
      for (const path of paths) {
        const label = `Assignment ${index+1} · ${can.label.slice(0, 60)} · tier ${path.tier+1}`;
        if (!path.roll || can.overallLength > path.insideWidth) { results.push(label + " · can exceeds lane dimensions"); continue; }
        // Sweeping the shorter can over every permitted sideways shift fills the inside width.
        const check = (points: Vec3[]) => {
          const hits = new Set<string>();
          for (let i = 1; i < points.length; i++) {
            const start = points[i-1], end = points[i];
            const probe = solid("centre probe", g.box(0.1, 0.1, 0.1, ...start));
            for (const part of parts) {
              if (part.mesh.max[1] <= start[1]-path.insideWidth/2-tolerance || part.mesh.min[1] >= start[1]+path.insideWidth/2+tolerance) continue;
              const r = can.maximumDiameter / 2;
              if ([0, 2].some(axis => part.mesh.min[axis] >= Math.max(start[axis], end[axis]) + r
                || part.mesh.max[axis] <= Math.min(start[axis], end[axis]) - r)) continue;
              if (crossesCylinder(part.mesh, start, end, path.insideWidth, can.maximumDiameter, tolerance)
                || overlapVolume(probe, part) > 1e-5) hits.add(part.name.slice(0, 90));
            }
          }
          return hits.size ? "review " + [...hits].slice(0, 3).join(", ") : "no overlap detected";
        };
        results.push(`${label} · ${path.entry} entry — ${check(path.loading)} · rolling — ${check(path.roll)}.`);
      }
    }
    return results;
  });
}
