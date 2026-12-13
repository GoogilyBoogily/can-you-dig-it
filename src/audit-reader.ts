import type { CanPath } from "./can-paths";
import type { AuditMeasuredCan } from "./audit";
import type { DeckMark } from "./deck-marks";
import { Matrix4, Vector3, Euler } from "three";
import { plateOrigin, type MeshData } from "./export";

export const INSPECTION_AUDIT_ERROR = "InspectionAuditError";

const CORE = "http://schemas.microsoft.com/3dmanufacturing/core/2015/02";
const PRODUCTION = "http://schemas.microsoft.com/3dmanufacturing/production/2015/06";
const RELATIONSHIPS = "http://schemas.openxmlformats.org/package/2006/relationships";
const MODEL_RELATIONSHIP = "http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel";
const AUDIT_MEMBER = "Metadata/can-you-dig-it.audit.json";
const MODEL_MEMBER = "3D/3dmodel.model";
const SETTINGS_MEMBER = "Metadata/model_settings.config";
const PROFILE_MEMBER = "Metadata/project_settings.config";
const LIMIT = { archive: 64e6, model: 16e6, total: 64e6, metadata: 8e6, settings: 4e6, entries: 4096,
  vertices: 2e6, triangles: 4e6, occurrences: 50000, expandedVertices: 4e6 };

export interface InspectionOccurrence {
  geometry: number;
  /** Column-major affine matrix mapping preserved geometry coordinates into millimetres. */
  matrix: number[];
  label: string;
  push: [number, number, number];
}
export interface InspectionView {
  label: string;
  kind: "assembly" | "print";
  occurrences: InspectionOccurrence[];
  bounds: [number, number, number, number, number, number];
}
export interface InspectionAudit {
  measuredCans: AuditMeasuredCan[];
  measuredPaths?: CanPath[][];
  profileBytes?: Uint8Array;
  plateOrigins?: [number, number][];
  deckMarks?: DeckMark[];
  version: 1;
  sourceCount: number;
  sourceIds: string[];
  /** Archived build parameters are retained as data, not asserted as current solver types. */
  declaredDocument: unknown;
  copyMaximumDeviation: number;
}
export interface InspectionArchive {
  audit: InspectionAudit | null;
  notice: string;
  /** Double-precision coordinates are retained separately from the WebGL display projection. */
  positions: Float64Array[];
  meshes: MeshData[];
  views: InspectionView[];
  buildObjects: number;
  nonPrintableObjects: number;
  storedVertices: number;
  storedTriangles: number;
  repeatedIndexTriangles: number;
}

interface ArchiveEntry { name: string; offset: number; size: number; originalSize: number; compression: number; flags: number; checksum: number; dataStart: number; rangeEnd: number; zip64: boolean }
const checksumTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function checksumOf(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) value = checksumTable[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}
function partPath(target: string, owner = ""): string {
  if (!target || /[\\\u0000?#]/.test(target) || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//"))
    throw new Error(`Unsupported external or malformed package path: ${target}`);
  let decoded: string;
  try { decoded = decodeURIComponent(target); } catch (error) { throw new Error(`Invalid encoded package path ${target}: ${String(error)}`); }
  if (/[\\\u0000?#]/.test(decoded) || /^[a-z][a-z0-9+.-]*:/i.test(decoded) || decoded.startsWith("//"))
    throw new Error(`Unsupported encoded package path: ${target}`);
  const segments = decoded.startsWith("/") ? [] : owner.split("/").slice(0, -1);
  for (const segment of decoded.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") { if (!segments.length) throw new Error(`Package path escapes its root: ${target}`); segments.pop(); }
    else segments.push(segment);
  }
  if (!segments.length) throw new Error(`Empty package part path: ${target}`);
  return segments.join("/");
}
const keyOf = (name: string) => name.toLowerCase();
function decode(bytes: Uint8Array, name: string): string {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch (error) { throw new Error(`${name} is not valid UTF-8: ${String(error)}`); }
}

let strictDecompression: Promise<void> | undefined;
async function verifyDecompressionBoundaries(): Promise<void> {
  // A browser must reject both deliberately invalid streams, not just support the format name.
  for (const invalid of [new Uint8Array([3]), new Uint8Array([3,0,0])]) {
    let decompressor: DecompressionStream;
    try { decompressor = new DecompressionStream("deflate-raw"); }
    catch (cause) { throw new Error("This browser does not support raw-deflate inspection", { cause }); }
    const rejected = await new Response(new Blob([invalid]).stream().pipeThrough(decompressor)).arrayBuffer().then(
      () => false,
      error => { if (!(error instanceof TypeError)) throw new Error("Unexpected raw-deflate capability failure", { cause: error }); return true; });
    if (!rejected) throw new Error("This browser does not enforce strict raw-deflate boundaries");
  }
}

/** Bounded selective extraction, matching extractProfile's ownership; native streams also verify exact deflate end. */
function openArchive(input: Uint8Array, signal?: AbortSignal) {
  if (input.length < 22 || input.length > LIMIT.archive) throw new Error("3MF inspection supports files up to 64 MB");
  const bytes = input.slice(), view = new DataView(bytes.buffer);
  const wide = (offset: number, boundary: number) => {
    if (offset < 0 || offset + 8 > boundary) throw new Error("Incomplete ZIP64 field");
    const value = Number(view.getBigUint64(offset, true));
    if (!Number.isSafeInteger(value)) throw new Error("ZIP64 value exceeds supported size limits");
    return value;
  };
  const extraValues = (start: number, length: number, needs: boolean[]) => {
    const end = start + length;
    if (end > bytes.length) throw new Error("Incomplete ZIP extra fields");
    for (let offset = start; offset + 4 <= end;) {
      const identifier = view.getUint16(offset, true), size = view.getUint16(offset + 2, true), next = offset + 4 + size;
      if (next > end) throw new Error("Incomplete ZIP extra field");
      if (identifier === 1) {
        let position = offset + 4;
        return needs.map(needed => { if (!needed) return undefined; const value = wide(position, next); position += 8; return value; });
      }
      offset = next;
    }
    if (needs.some(Boolean)) throw new Error("Missing ZIP64 extra field");
    return needs.map(() => undefined);
  };
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65558)) {
    if (view.getUint32(end, true) === 0x06054b50 && end + 22 + view.getUint16(end + 20, true) === bytes.length) break;
    end--;
  }
  if (end < Math.max(0, bytes.length - 65558)) throw new Error("Invalid ZIP directory");
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) throw new Error("Multi-disk ZIP inspection is not supported");
  let count = view.getUint16(end + 10, true), directorySize = view.getUint32(end + 12, true), offset = view.getUint32(end + 16, true), directoryEnd = end;
  if (end >= 20 && view.getUint32(end - 20, true) === 0x07064b50) {
    if (view.getUint32(end - 16, true) || view.getUint32(end - 4, true) !== 1) throw new Error("Multi-disk ZIP64 is not supported");
    const record = wide(end - 12, end - 4);
    if (record + 56 > end - 20 || view.getUint32(record, true) !== 0x06064b50 || record + 12 + wide(record + 4, end - 20) !== end - 20)
      throw new Error("Invalid ZIP64 end record");
    if (view.getUint32(record + 16, true) || view.getUint32(record + 20, true) || wide(record + 24, end - 20) !== wide(record + 32, end - 20))
      throw new Error("Invalid ZIP64 disk counts");
    count = wide(record + 32, end - 20); directorySize = wide(record + 40, end - 20); offset = wide(record + 48, end - 20); directoryEnd = record;
  } else if (count === 65535 || offset === 0xffffffff || directorySize === 0xffffffff || view.getUint16(end + 8, true) !== count)
    throw new Error("Missing or invalid ZIP64 directory");
  if (count > LIMIT.entries || offset + directorySize !== directoryEnd) throw new Error("Invalid or oversized ZIP directory");
  const directoryStart = offset, entries = new Map<string, ArchiveEntry>(), allEntries: ArchiveEntry[] = [];
  const partNames = new Set<string>();
  for (let index = 0; index < count; index++) {
    if (offset + 46 > directoryEnd || view.getUint32(offset, true) !== 0x02014b50) throw new Error("Invalid ZIP directory entry");
    const nameLength = view.getUint16(offset + 28, true), extraLength = view.getUint16(offset + 30, true), commentLength = view.getUint16(offset + 32, true);
    const next = offset + 46 + nameLength + extraLength + commentLength;
    if (next > directoryEnd) throw new Error("Incomplete ZIP directory entry");
    const rawName = decode(bytes.subarray(offset + 46, offset + 46 + nameLength), "ZIP part name");
    const segments = rawName.replace(/\/$/, "").split("/");
    if (rawName.startsWith("/") || rawName.includes("%") || segments.some(segment => !segment || segment === "." || segment === ".."))
      throw new Error("Unsupported noncanonical or encoded ZIP member name");
    const name = partPath(rawName), key = keyOf(name);
    if (partNames.has(key)) throw new Error(`Duplicate or aliased ZIP member: ${name}`);
    partNames.add(key);
    const original = view.getUint32(offset + 24, true), compressed = view.getUint32(offset + 20, true), local = view.getUint32(offset + 42, true);
    if (view.getUint16(offset + 34, true)) throw new Error("Multi-disk ZIP entries are not supported");
    const values = extraValues(offset + 46 + nameLength, extraLength, [original === 0xffffffff, compressed === 0xffffffff, local === 0xffffffff]);
    const entry: ArchiveEntry = { name, offset: values[2] ?? local, size: values[1] ?? compressed, originalSize: values[0] ?? original,
      compression: view.getUint16(offset + 10, true), flags: view.getUint16(offset + 8, true), checksum: view.getUint32(offset + 16, true), dataStart: 0, rangeEnd: 0,
      zip64: original === 0xffffffff || compressed === 0xffffffff };
    if (entry.flags & 0x41) throw new Error(`Encrypted ZIP member: ${name}`);
    if (![0,8].includes(entry.compression)) throw new Error(`Unsupported ZIP compression in ${name}`);
    if (!rawName.endsWith("/")) entries.set(key, entry);
    allEntries.push(entry); offset = next;
  }
  if (offset !== directoryEnd) throw new Error("ZIP directory size disagrees with its entries");
  let previousEnd = 0;
  for (const entry of allEntries.sort((first, second) => first.offset - second.offset)) {
    const start = entry.offset;
    if (start < previousEnd || start + 30 > directoryStart || view.getUint32(start, true) !== 0x04034b50) throw new Error("Overlapping or invalid local ZIP entries");
    const flags = view.getUint16(start + 6, true), compression = view.getUint16(start + 8, true);
    const nameLength = view.getUint16(start + 26, true), extraLength = view.getUint16(start + 28, true), dataStart = start + 30 + nameLength + extraLength;
    if (flags !== entry.flags || compression !== entry.compression || dataStart > directoryStart || dataStart + entry.size > directoryStart
      || keyOf(partPath(decode(bytes.subarray(start + 30, start + 30 + nameLength), "local ZIP name"))) !== keyOf(entry.name))
      throw new Error(`${entry.name} has inconsistent local ZIP metadata`);
    const original = view.getUint32(start + 22, true), compressed = view.getUint32(start + 18, true);
    const values = extraValues(start + 30 + nameLength, extraLength, [original === 0xffffffff, compressed === 0xffffffff]);
    entry.zip64 ||= original === 0xffffffff || compressed === 0xffffffff;
    let rangeEnd = dataStart + entry.size;
    if (!(flags & 8)) {
      if (view.getUint32(start + 14, true) !== entry.checksum || (values[1] ?? compressed) !== entry.size || (values[0] ?? original) !== entry.originalSize)
        throw new Error(`${entry.name} has inconsistent ZIP sizes or checksum`);
    } else {
      const descriptorStart = rangeEnd, candidates = [descriptorStart];
      if (descriptorStart + 4 <= directoryStart && view.getUint32(descriptorStart, true) === 0x08074b50) candidates.unshift(descriptorStart + 4);
      const descriptorLength = entry.zip64 ? 20 : 12;
      const match = candidates.find(candidate => candidate + descriptorLength <= directoryStart && view.getUint32(candidate, true) === entry.checksum
        && (entry.zip64 ? wide(candidate + 4, directoryStart) : view.getUint32(candidate + 4, true)) === entry.size
        && (entry.zip64 ? wide(candidate + 12, directoryStart) : view.getUint32(candidate + 8, true)) === entry.originalSize);
      if (match === undefined) throw new Error(`${entry.name} has an invalid streaming data descriptor`);
      rangeEnd = match + descriptorLength;
    }
    entry.dataStart = dataStart; entry.rangeEnd = rangeEnd; previousEnd = rangeEnd;
  }
  const cache = new Map<string, Uint8Array>(); let total = 0;
  async function read(name: string, maximum = LIMIT.model): Promise<Uint8Array> {
    signal?.throwIfAborted();
    const key = keyOf(partPath(name)), cached = cache.get(key);
    if (cached) { if (cached.length > maximum) throw new Error(`${name} exceeds its inspection size limit`); return cached; }
    const entry = entries.get(key);
    if (!entry) throw new Error(`Missing package part: ${name}`);
    if (entry.originalSize > maximum || total + entry.originalSize > LIMIT.total) throw new Error(`${name} exceeds its inspection size limit`);
    let result: Uint8Array;
    if (entry.compression === 0) {
      if (entry.size > maximum || total + entry.size > LIMIT.total) throw new Error(`${name} exceeds its actual inspection size limit`);
      result = bytes.slice(entry.dataStart, entry.dataStart + entry.size);
    } else {
      await (strictDecompression ??= verifyDecompressionBoundaries()); signal?.throwIfAborted();
      let decompressor: DecompressionStream;
      try { decompressor = new DecompressionStream("deflate-raw"); }
      catch (error) { throw new Error(`Strict 3MF inspection needs raw-deflate decompression support: ${String(error)}`); }
      let consumed = 0;
      // Bound native expansion before each output check; Blob.stream() chooses its own chunk size.
      const compressed = new ReadableStream<BufferSource>({ pull(controller) {
        signal?.throwIfAborted();
        if (consumed === entry.size) { controller.close(); return; }
        const size = Math.min(1024, entry.size - consumed);
        controller.enqueue(bytes.subarray(entry.dataStart + consumed, entry.dataStart + consumed + size)); consumed += size;
      } }, { highWaterMark: 0 });
      const reader = compressed.pipeThrough(decompressor).getReader();
      const chunks: Uint8Array[] = []; let length = 0;
      try {
        for (;;) {
          signal?.throwIfAborted();
          const chunk = await reader.read(); signal?.throwIfAborted();
          if (chunk.done) break;
          length += chunk.value.length;
          if (length > maximum || total + length > LIMIT.total) throw new Error(`${name} exceeds its actual inspection size limit`);
          chunks.push(chunk.value);
        }
      } catch (error) {
        try { await reader.cancel(error); } catch (cancelError) { console.warn(`Could not cancel decompression of ${name}`, cancelError); }
        signal?.throwIfAborted();
        throw new Error(`${name} has an invalid, truncated or trailing deflate stream: ${error instanceof Error ? error.message : String(error)}`);
      } finally { reader.releaseLock(); }
      result = new Uint8Array(length); let position = 0;
      for (const chunk of chunks) { result.set(chunk, position); position += chunk.length; }
    }
    if (result.length > maximum || total + result.length > LIMIT.total || result.length !== entry.originalSize || checksumOf(result) !== entry.checksum)
      throw new Error(`${name} has invalid decompressed size or checksum`);
    total += result.length; cache.set(key, result); return result;
  }
  return { read, has: (name: string) => entries.has(keyOf(partPath(name))), names: [...entries.values()].map(entry => entry.name) };
}

function xml(bytes: Uint8Array, name: string): Element {
  const text = decode(bytes, name);
  const encoding = text.match(/^\s*<\?xml\s[^?]*encoding\s*=\s*["']([^"']+)["']/i)?.[1];
  if (encoding && encoding.toLowerCase() !== "utf-8") throw new Error(`${name} declares unsupported XML encoding`);
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error(`${name} contains a forbidden DTD or entity declaration`);
  const document = new DOMParser().parseFromString(text, "application/xml");
  if (document.getElementsByTagName("parsererror").length) throw new Error(`${name} contains invalid XML`);
  return document.documentElement;
}
function children(parent: Element, name: string, namespace = CORE): Element[] {
  return [...parent.children].filter(child => child.localName === name && (child.namespaceURI ?? "") === namespace);
}
function one(parent: Element, name: string, namespace = CORE): Element {
  const matches = children(parent, name, namespace);
  if (matches.length !== 1) throw new Error(`Expected one ${name} element`);
  return matches[0];
}
function number(value: string | null, label: string): number {
  if (value === null || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim()) || !Number.isFinite(Number(value)))
    throw new Error(`Invalid numeric ${label}`);
  return Number(value);
}
function integer(value: unknown, label: string, minimum = 0): number {
  if (typeof value === "string" && /^\d+$/.test(value)) value = Number(value);
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum || value > 0xffffffff) throw new Error(`Invalid integer ${label}`);
  return value;
}
function matrix(value: string | null, factor: number): Matrix4 {
  if (value === null) return new Matrix4();
  const fields = value.trim().split(/\s+/).map(field => number(field, "transform"));
  if (fields.length !== 12) throw new Error("A 3MF transform must have twelve values");
  const result = new Matrix4().fromArray([fields[0],fields[1],fields[2],0,fields[3],fields[4],fields[5],0,fields[6],fields[7],fields[8],0,fields[9]*factor,fields[10]*factor,fields[11]*factor,1]);
  if (!Number.isFinite(result.determinant()) || Math.abs(result.determinant()) < 1e-12) throw new Error("Singular or unsupported nearly singular transform");
  return result;
}
function metadata(parent: Element, key: string): string | undefined {
  const found = children(parent, "metadata", "").filter(item => item.getAttribute("key") === key);
  if (found.length > 1) throw new Error(`Duplicate ${key} metadata`);
  return found[0]?.getAttribute("value") ?? undefined;
}
function relationPart(owner: string): string {
  if (!owner) return "_rels/.rels";
  const pieces = owner.split("/"), name = pieces.pop()!;
  return [...pieces, "_rels", `${name}.rels`].join("/");
}

/** Reads a bounded supported 3MF subset; never regenerates archived poses using current solvers. */
export async function readInspectionArchive(bytes: Uint8Array, options: { printLayoutOnly?: boolean; signal?: AbortSignal } = {}): Promise<InspectionArchive> {
  const archive = openArchive(bytes, options.signal);
  const relationships = new Map<string, string[]>();
  async function modelTargets(owner: string): Promise<string[]> {
    if (relationships.has(owner)) return relationships.get(owner)!;
    const name = relationPart(owner), targets: string[] = [];
    if (!archive.has(name)) { relationships.set(owner, targets); return targets; }
    const root = xml(await archive.read(name, LIMIT.settings), name);
    if (root.localName !== "Relationships" || root.namespaceURI !== RELATIONSHIPS) throw new Error("Invalid package relationships");
    for (const relation of children(root, "Relationship", RELATIONSHIPS)) if (relation.getAttribute("Type") === MODEL_RELATIONSHIP) {
      if (relation.getAttribute("TargetMode") === "External") throw new Error("External model relationships are not supported");
      targets.push(partPath(relation.getAttribute("Target") ?? "", owner));
    }
    relationships.set(owner, targets); return targets;
  }
  const roots = await modelTargets("");
  if (roots.length !== 1) throw new Error("The package must identify exactly one root model");
  const rootPath = roots[0];
  const meshes: MeshData[] = [], positions: Float64Array[] = [];
  const models = new Map<string, { root: Element; objects: Map<number, Element>; factor: number }>();
  const meshIndices = new Map<string, number>();
  let vertices = 0, triangles = 0, expandedVertices = 0, expandedOccurrences = 0, repeatedIndexTriangles = 0;
  let rootFactor: number | undefined;
  async function loadModel(path: string) {
    const key = keyOf(path), cached = models.get(key); if (cached) return cached;
    if (models.size >= 256) throw new Error("Too many referenced model files");
    const root = xml(await archive.read(path), path);
    if (root.localName !== "model" || root.namespaceURI !== CORE) throw new Error(`Invalid 3MF model ${path}`);
    const unit = root.getAttribute("unit") ?? "millimeter";
    const factor = ({ micron: .001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 } as Record<string, number>)[unit];
    if (!factor) throw new Error(`Unsupported model unit ${unit}`);
    if (rootFactor !== undefined && factor !== rootFactor) throw new Error("Model parts with differing units are not supported");
    rootFactor ??= factor;
    for (const attribute of ["requiredextensions", "recommendedextensions"]) for (const prefix of (root.getAttribute(attribute) ?? "").split(/\s+/).filter(Boolean))
      if (![CORE,PRODUCTION].includes(root.lookupNamespaceURI(prefix) ?? "")) throw new Error(`Unsupported ${attribute} namespace ${prefix}`);
    const objects = new Map<number, Element>();
    for (const object of children(one(root, "resources"), "object")) {
      const identifier = integer(object.getAttribute("id"), "resource ID", 1);
      if (objects.has(identifier)) throw new Error(`Duplicate object ${identifier} in ${path}`);
      objects.set(identifier, object);
    }
    if (objects.size > LIMIT.occurrences) throw new Error("Too many object resources");
    const model = { root, objects, factor }; models.set(key, model); return model;
  }
  function addGeometry(name: string, exact: Float64Array, indices: Uint32Array): number {
    const display = Float32Array.from(exact);
    if (!display.every(Number.isFinite)) throw new Error("Mesh coordinates exceed the display range");
    const bounds: MeshData["bbox"] = [Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
    for (let index = 0; index < exact.length; index++) {
      const axis = index % 3; bounds[axis] = Math.min(bounds[axis], exact[index]); bounds[axis + 3] = Math.max(bounds[axis + 3], exact[index]);
    }
    positions.push(exact); meshes.push({ name, pos: display, idx: indices, bbox: bounds }); return meshes.length - 1;
  }
  function geometryOf(path: string, identifier: number, mesh: Element, factor: number): number {
    const key = `${keyOf(path)}#${identifier}`, previous = meshIndices.get(key); if (previous !== undefined) return previous;
    const points = children(one(mesh, "vertices"), "vertex"), facets = children(one(mesh, "triangles"), "triangle");
    vertices += points.length; triangles += facets.length;
    if (!points.length || !facets.length || vertices > LIMIT.vertices || triangles > LIMIT.triangles) throw new Error("Empty or oversized mesh geometry");
    const exact = new Float64Array(points.length * 3), indices = new Uint32Array(facets.length * 3);
    points.forEach((point, index) => ["x","y","z"].forEach((axis, axisIndex) => {
      const value = number(point.getAttribute(axis), axis) * factor;
      if (!Number.isFinite(value)) throw new Error("Non-finite converted vertex"); exact[index * 3 + axisIndex] = value;
    }));
    facets.forEach((facet, index) => ["v1","v2","v3"].forEach((attribute, axis) => {
      const vertex = integer(facet.getAttribute(attribute), "triangle vertex");
      if (vertex >= points.length) throw new Error("Triangle references a missing vertex"); indices[index * 3 + axis] = vertex;
    }));
    for (let index = 0; index < indices.length; index += 3)
      if (indices[index] === indices[index + 1] || indices[index] === indices[index + 2] || indices[index + 1] === indices[index + 2]) repeatedIndexTriangles++;
    const result = addGeometry(`import-geometry-${meshes.length + 1}`, exact, indices); meshIndices.set(key, result); return result;
  }
  interface BuildItem { objectId: number; printable: boolean; occurrences: InspectionOccurrence[]; direct: boolean }
  async function visit(path: string, identifier: number, transform: Matrix4, label: string, ancestors: Set<string>, output: InspectionOccurrence[]) {
    const key = `${keyOf(path)}#${identifier}`;
    if (ancestors.size >= 64 || ancestors.has(key)) throw new Error("Cyclic or excessive component depth");
    const model = await loadModel(path), object = model.objects.get(identifier);
    if (!object) throw new Error(`Missing object ${identifier} in ${path}`);
    if (object.getAttribute("type") && object.getAttribute("type") !== "model") throw new Error("Unsupported non-model build object");
    const meshElements = children(object, "mesh"), componentElements = children(object, "components");
    if (meshElements.length + componentElements.length !== 1) throw new Error("An object must contain exactly one mesh or component group");
    ancestors.add(key);
    if (meshElements.length) {
      let geometry = geometryOf(path, identifier, meshElements[0], model.factor), placement = transform;
      expandedVertices += positions[geometry].length / 3; expandedOccurrences++;
      if (expandedVertices > LIMIT.expandedVertices || expandedOccurrences > LIMIT.occurrences) throw new Error("Expanded model exceeds inspection limits");
      if (transform.determinant() < 0) {
        const exact = positions[geometry].slice(), point = new Vector3(), indices = meshes[geometry].idx.slice();
        for (let index = 0; index < exact.length; index += 3) { point.fromArray(exact, index).applyMatrix4(transform); exact.set(point.toArray(), index); }
        for (let index = 0; index < indices.length; index += 3) [indices[index + 1], indices[index + 2]] = [indices[index + 2], indices[index + 1]];
        geometry = addGeometry(`import-reflection-${meshes.length + 1}`, exact, indices); placement = new Matrix4();
      }
      output.push({ geometry, matrix: placement.toArray(), label, push: [0,0,0] });
    } else {
      const components = children(componentElements[0], "component"); if (!components.length) throw new Error("Empty component object");
      for (const component of components) {
        const reference = component.getAttributeNS(PRODUCTION, "path");
        if (reference && keyOf(path) !== keyOf(rootPath)) throw new Error("External components are supported only in the root model");
        const target = reference ? partPath(reference, path) : path;
        if (reference && !(await modelTargets(path)).some(item => keyOf(item) === keyOf(target))) throw new Error(`Missing model relationship for ${target}`);
        await visit(target, integer(component.getAttribute("objectid"), "component object", 1), transform.clone().multiply(matrix(component.getAttribute("transform"), model.factor)), label, ancestors, output);
      }
    }
    ancestors.delete(key);
  }
  const root = await loadModel(rootPath), items: BuildItem[] = [];
  const itemElements = children(one(root.root, "build"), "item");
  if (!itemElements.length || itemElements.length > LIMIT.occurrences) throw new Error("Empty or oversized build list");
  for (const [index, item] of itemElements.entries()) {
    const identifier = integer(item.getAttribute("objectid"), "build object", 1), reference = item.getAttributeNS(PRODUCTION, "path");
    const target = reference ? partPath(reference, rootPath) : rootPath;
    if (reference && !(await modelTargets(rootPath)).some(path => keyOf(path) === keyOf(target))) throw new Error("Missing build model relationship");
    const printable = item.getAttribute("printable") ?? "1";
    if (!["0","1","false","true"].includes(printable)) throw new Error("Invalid printable flag");
    const occurrences: InspectionOccurrence[] = [];
    const object = (await loadModel(target)).objects.get(identifier);
    await visit(target, identifier, matrix(item.getAttribute("transform"), root.factor), `${object?.getAttribute("name") || "Mesh"} · object ${identifier} · build ${index + 1}`, new Set(), occurrences);
    items.push({ objectId: identifier, printable: printable === "1" || printable === "true", occurrences,
      direct: !reference && !!object && children(object, "mesh").length === 1 && matrix(item.getAttribute("transform"), root.factor).equals(new Matrix4()) });
  }
  const views: InspectionView[] = [];
  function addView(label: string, kind: InspectionView["kind"], occurrences: InspectionOccurrence[]) {
    const bounds: InspectionView["bounds"] = [Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity];
    const point = new Vector3(); let count = 0;
    for (const occurrence of occurrences) {
      const exact = positions[occurrence.geometry], transform = new Matrix4().fromArray(occurrence.matrix); count += exact.length / 3;
      if (count > LIMIT.expandedVertices) throw new Error("View exceeds expanded coordinate limits");
      for (let index = 0; index < exact.length; index += 3) {
        point.fromArray(exact, index).applyMatrix4(transform);
        for (const [axis, value] of point.toArray().entries()) {
          if (!Number.isFinite(Math.fround(value))) throw new Error("Transformed coordinates exceed the display range");
          bounds[axis] = Math.min(bounds[axis], value); bounds[axis + 3] = Math.max(bounds[axis + 3], value);
        }
      }
    }
    views.push({ label, kind, occurrences, bounds });
  }
  addView("Print layout · file coordinates", "print", items.flatMap(item => item.occurrences));
  let notice = "Print layout only. This file has no verified assembly metadata; assembled relationships are not checked.";
  const itemByObject = new Map(items.map(item => [item.objectId, item]));
  const plateAssignments = new Map<number, number>();
  const objectNames = new Map<number, string>();
  let completePlates = itemByObject.size === items.length;
  try {
    if (archive.has(SETTINGS_MEMBER)) {
      const settings = xml(await archive.read(SETTINGS_MEMBER, LIMIT.settings), SETTINGS_MEMBER);
      if (settings.localName !== "config" || settings.namespaceURI) throw new Error("Unsupported object/plate settings format");
      for (const object of children(settings, "object", "")) {
        const identifier = integer(object.getAttribute("id"), "settings object", 1), name = metadata(object, "name");
        if (objectNames.has(identifier)) throw new Error("Duplicate object settings");
        objectNames.set(identifier, name ?? `Object ${identifier}`);
      }
      const plateIdentifiers = new Set<number>();
      for (const plate of children(settings, "plate", "")) {
        const identifier = integer(metadata(plate, "plater_id"), "plate", 1) - 1;
        if (plateIdentifiers.has(identifier) || identifier >= LIMIT.occurrences) throw new Error("Duplicate or oversized plate index");
        plateIdentifiers.add(identifier);
        for (const instance of children(plate, "model_instance", "")) {
          const object = integer(metadata(instance, "object_id"), "plate object", 1);
          if (plateAssignments.has(object) || !itemByObject.has(object) || metadata(instance, "instance_id") !== "0") completePlates = false;
          plateAssignments.set(object, identifier);
        }
      }
      completePlates &&= plateAssignments.size === items.length;
    } else completePlates = false;
  } catch (error) {
    options.signal?.throwIfAborted();
    if (archive.has(AUDIT_MEMBER) && !options.printLayoutOnly) throw assemblyError(error);
    console.warn("3MF plate grouping is unavailable; showing complete build coordinates", error);
    completePlates = false; plateAssignments.clear();
    notice += ` Plate grouping could not be read: ${error instanceof Error ? error.message : String(error)}.`;
  }
  for (const [itemIndex,item] of items.entries()) if (objectNames.has(item.objectId)) for (const occurrence of item.occurrences) occurrence.label = `${objectNames.get(item.objectId)} · object ${item.objectId} · build ${itemIndex + 1}`;
  let audit: InspectionAudit | null = null;
  if (archive.has(AUDIT_MEMBER) && !options.printLayoutOnly) {
    try {
      if (models.size !== 1 || root.objects.size !== items.length || root.root.hasAttribute("requiredextensions")
        || archive.names.filter(name => name.toLowerCase().endsWith(".model")).length !== 1 || (await modelTargets(rootPath)).length)
        throw new Error("Version-1 audited files require the writer's single direct-mesh model structure");
      for (let identifier = 1; identifier <= items.length; identifier++) if (!root.objects.has(identifier)) throw new Error("Audited object IDs must be contiguous from 1");
      audit = await verifyAudit(archive, rootPath, root.factor, items, plateAssignments, completePlates, positions, meshes, addGeometry, addView);
    } catch (error) { options.signal?.throwIfAborted(); throw assemblyError(error); }
    notice = "Assembly metadata and archive member hashes verified. Poses are read from this file, not regenerated. Hashes do not prove authorship or printed fit.";
    // checkContext has validated these fields. They describe the file, never the live form.
    const context = record(record(audit.declaredDocument, "audit").context, "context");
    const digest = record(context.generator, "generator").sourceDigest;
    if (context.shelf === null) notice += " Original shelf unavailable.";
    else {
      const shelf = record(context.shelf, "shelf");
      notice += ` Original shelf (W × D × H) ${shelf.w} × ${shelf.d} × ${shelf.h} mm with ${shelf.front} mm front gap.`;
    }
    notice += digest === null ? " Generator fingerprint unavailable." : ` Recorded generator SHA-256 ${digest}.`;
  }
  if (options.printLayoutOnly && archive.has(AUDIT_MEMBER)) notice = "Print-layout-only inspection was explicitly requested. Saved assembly metadata is not accepted and no assembly is shown.";
  if (completePlates) {
    const grouped = new Map<number, InspectionOccurrence[]>();
    for (const item of items) {
      const plate = plateAssignments.get(item.objectId)!, occurrences = grouped.get(plate) ?? [];
      occurrences.push(...item.occurrences); grouped.set(plate, occurrences);
    }
    for (const [plate, occurrences] of [...grouped].sort(([first],[second]) => first-second)) addView(`Plate ${plate + 1} · file coordinates`, "print", occurrences);
  } else notice += " Per-plate assignments are unavailable or ambiguous; the complete file build is shown.";
  const nonPrintableObjects = items.filter(item => !item.printable).length;
  if (nonPrintableObjects) notice += ` ${nonPrintableObjects} non-printable build items are included for inspection.`;
  notice += " No can models are added; display measurements use rendered mesh precision. Double-precision coordinates are retained for analysis.";
  options.signal?.throwIfAborted();
  return { audit, notice, positions, meshes, views, buildObjects: items.length, nonPrintableObjects, storedVertices: vertices, storedTriangles: triangles, repeatedIndexTriangles };
}

function assemblyError(cause: unknown): Error {
  const error = new Error(`Assembly data could not be verified: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
  error.name = INSPECTION_AUDIT_ERROR; return error;
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`Invalid ${label} record`);
  return value as Record<string, unknown>;
}
function list(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value) || value.length > LIMIT.occurrences) throw new Error(`Invalid or oversized ${label} list`);
  return value;
}
function text(value: unknown, label: string): string {
  if (typeof value !== "string" || !value || value.length > 2000) throw new Error(`Invalid ${label}`);
  return value;
}
function finite(value: unknown, label: string, minimum = -Infinity): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < minimum) throw new Error(`Invalid ${label}`);
  return value;
}
function vector(value: unknown, label: string, length = 3): number[] {
  const values = list(value, label); if (values.length !== length) throw new Error(`Invalid ${label} vector`);
  return values.map(item => finite(item, label));
}
function checkJson(value: unknown, depth = 0): void {
  if (depth > 64) throw new Error("Excessive audit JSON depth");
  if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Non-finite audit JSON number");
  if (value && typeof value === "object") for (const child of Object.values(value)) checkJson(child, depth + 1);
}
function readPaths(value: unknown, cans: AuditMeasuredCan[], build: Record<string, unknown>): CanPath[][] {
  const groups = list(value, "measured paths");
  if (groups.length !== cans.length) throw new Error("Path assignments disagree with measured cans");
  return groups.map((group, assignment) => {
    const can = cans[assignment], target = can.target;
    let lane = build, origin = [0, 0, 0];
    if (target.mode !== "uniform") {
      const layout = record(build.layout, "layout");
      if (target.mode === "mixed") {
        lane = record(list(layout.stacks, "stacks")[target.stackIndex], "stack");
        origin = vector(lane.origin, "stack origin");
      } else {
        const row = record(list(layout.rows, "rows")[target.rowIndex], "row");
        lane = record(list(row.lanes, "row lanes")[target.laneIndex], "row lane");
        const offset = vector(row.origin, "row origin");
        origin = vector(lane.origin, "lane origin").map((v, i) => v + offset[i]);
      }
    }
    const o = record(lane.options, "lane options"), d = record(lane.derived, "lane dimensions");
    if (target.mode === "uniform") origin[1] = target.laneIndex * finite(d.gangPitch, "lane pitch", 0);
    const tiers = list(group, "tier paths"), width = finite(d.IW, "inside width", 0), length = finite(d.L, "depth", 0);
    if (tiers.length !== integer(o.tiers, "tier count", 1) || typeof o.cascade !== "boolean")
      throw new Error("Measured paths disagree with tier count or feed mode");
    const height = finite(d.H, "tier height", 0), bottom = o.cascade ? finite(d.Hb, "bottom height", 0) : height;
    const diameter = finite(o.canD, "lane diameter", 0), wall = finite(o.wall, "wall thickness", 0);
    const slope = finite(d.tan, "slope", 0), radius = can.maximumDiameter/2;
    const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6;
    for (const [index, raw] of tiers.entries()) {
      const path = record(raw, "can path");
      if (path.tier !== index || !["front", "top", "rear", "chute"].includes(text(path.entry, "entry"))
        || path.insideWidth !== width || width <= 0) throw new Error("Invalid measured path tier");
      const roll = path.roll === null ? [] : list(path.roll, "rolling segment");
      const loading = list(path.loading, "loading segments");
      if (path.roll === null ? loading.length !== 0 : roll.length !== 2 || loading.length !== (path.entry === "top" ? 2 : 3))
        throw new Error("Invalid measured path endpoints");
      const points = [...roll, ...loading].map(point => vector(point, "can path"));
      if (points.some(point => point[1] !== origin[1] || point.some(axis => Math.abs(axis) > 1e6)))
        throw new Error("Invalid measured path coordinates");
      // Version 1 dimensions refer to the recorded frame, independently of the current solver.
      const reversed = o.cascade && index % 2 === 1;
      const chute = o.cascade && index > 0;
      const start = -length/2 + (chute ? diameter + 6 + wall : 0);
      const first = start + (chute ? 0.5 : 11) + radius, last = length/2 - wall - 3.5 - radius;
      const z = origin[2] + (index ? bottom + (index-1)*height : 0);
      const expected = index === tiers.length-1 && o.rearLoad === true && !reversed && !(o.cascade && o.stackable)
        ? "rear" : !o.cascade ? "front" : index === tiers.length-1 ? "top" : "chute";
      const oversized = can.overallLength > width || last < first;
      if (expected !== path.entry || (path.roll === null) !== oversized)
        throw new Error("Measured path disagrees with its lane");
      if (path.roll === null) continue;
      const xAt = (x: number) => origin[0] + (reversed ? -x : x);
      const zAt = (x: number) => z + 4 + (x-start)*slope + radius*Math.hypot(1, slope);
      for (const [i, x] of [first, last].entries()) {
        if (!near(points[i][0], xAt(x)) || !near(points[i][2], zAt(x))) throw new Error("Rolling segment disagrees with its lane");
      }
      const at = (i: number, x: number, h: number) => near(points[i][0], xAt(x)) && near(points[i][2], h);
      let matches: boolean;
      if (expected === "front" || expected === "rear") {
        const rear = expected === "rear", x = rear ? last : first;
        const top = rear ? zAt(length/2) + 0.5 : z + 24 + 8*slope + radius + finite(o.lipGap, "lip gap", 0)/2;
        matches = at(2, (rear ? 1 : -1)*(length/2 + radius + 1), top) && at(3, x, top) && at(4, x, zAt(x));
      } else if (expected === "top") {
        const x = length/2 - wall - 3 - (diameter + 8)/2;
        matches = at(2, x, z + (index ? height : bottom) + radius + 30) && at(3, x, zAt(x));
      } else {
        const edge = length/2 - diameter - 6 - wall, x = (edge + length/2 - wall - 3)/2;
        const top = z + (index ? height : bottom) + 4 + (radius + 0.5)*slope + radius*Math.hypot(1, slope);
        matches = at(2, edge - radius - 0.5, top) && at(3, x, top) && at(4, x, zAt(x));
      }
      if (!matches) throw new Error("Loading segment disagrees with its lane");
    }
    return tiers as CanPath[];
  });
}

function checkContext(value: unknown, build: Record<string, unknown>): AuditMeasuredCan[] {
  const context = record(value, "context"), generator = record(context.generator, "generator");
  if (generator.name !== "can-you-dig-it" || !(generator.sourceDigest === null || typeof generator.sourceDigest === "string" && /^[a-f0-9]{64}$/.test(generator.sourceDigest)))
    throw new Error("Invalid declared generator provenance");
  if (context.shelf !== null) {
    const shelf = record(context.shelf, "shelf");
    for (const field of ["w","d","h"]) if (finite(shelf[field], `shelf ${field}`, 0) === 0) throw new Error("Empty shelf dimension");
    finite(shelf.front, "shelf front", 0);
  }
  const mode = build.mode;
  if (!["uniform","mixed","rows"].includes(String(mode))) throw new Error("Unknown recorded build mode");
  const measuredCans = list(context.measuredCans, "measured cans");
  for (const value of measuredCans) {
    const can = record(value, "measured can"), target = record(can.target, "can target");
    text(can.label, "can label");
    const overall = finite(can.overallLength, "can length", 0), diameter = finite(can.maximumDiameter, "can diameter", 0);
    if (!overall || !diameter || target.mode !== mode) throw new Error("Invalid measured can envelope or target mode");
    for (const field of ["straightBodyLength","bodyDiameter","frontShoulderLength","rearShoulderLength"]) if (can[field] !== null) finite(can[field], field, 0);
    if ((can.straightBodyLength as number ?? 0) + (can.frontShoulderLength as number ?? 0) + (can.rearShoulderLength as number ?? 0) > overall + 1e-6
      || (can.bodyDiameter !== null && (can.bodyDiameter as number) > diameter)) throw new Error("Measured can dimensions exceed their envelope");
    const validIndex = (index: unknown, count: number) => integer(index, "can target") < count;
    let valid = false;
    if (mode === "uniform") valid = validIndex(target.laneIndex, integer(record(build.options, "uniform options").lanesWide, "lane count", 1));
    else {
      const layout = record(build.layout, "recorded layout");
      if (mode === "mixed") valid = validIndex(target.stackIndex, list(layout.stacks, "recorded stacks").length);
      else {
        const rows = list(layout.rows, "recorded rows"), index = integer(target.rowIndex, "row target");
        valid = index < rows.length && validIndex(target.laneIndex, list(record(rows[index], "row").lanes, "row lanes").length);
      }
    }
    if (!valid) throw new Error("Measured can profile targets an unknown lane");
  }
  // Only the checked v1 measurement records get a type. The archived build stays unknown.
  return measuredCans as AuditMeasuredCan[];
}

async function verifyAudit(archive: ReturnType<typeof openArchive>, rootPath: string, factor: number,
  items: { objectId: number; printable: boolean; occurrences: InspectionOccurrence[]; direct: boolean }[],
  plateAssignments: Map<number, number>, completePlates: boolean, positions: Float64Array[], meshes: MeshData[],
  addGeometry: (name: string, positions: Float64Array, indices: Uint32Array) => number,
  addView: (label: string, kind: InspectionView["kind"], occurrences: InspectionOccurrence[]) => void): Promise<InspectionAudit> {
  const document: unknown = JSON.parse(decode(await archive.read(AUDIT_MEMBER, LIMIT.metadata), AUDIT_MEMBER));
  checkJson(document);
  const audit = record(document, "audit"), coordinates = record(audit.coordinates, "coordinate frame");
  if (audit.format !== "can-you-dig-it/audit" || audit.version !== 1 || audit.units !== "millimeter"
    || coordinates.front !== "-X" || coordinates.left !== "+Y" || coordinates.up !== "+Z" || factor !== 1 || keyOf(rootPath) !== keyOf(MODEL_MEMBER))
    throw new Error("Unsupported audit format, version, units or coordinate frame");
  const build = record(audit.build, "recorded build");
  const measuredCans = checkContext(audit.context, build);
  const measuredPaths = audit.measuredPaths === undefined ? undefined : readPaths(audit.measuredPaths, measuredCans, build);
  let profileBytes: Uint8Array | undefined;
  const packingBed = vector(audit.packingBed, "packing bed"), consumerBed = vector(audit.consumerGridBed, "consumer grid bed");
  if ([...packingBed,...consumerBed].some(value => value <= 0) || !["packing","profile","packing-fallback"].includes(String(audit.consumerGridSource)))
    throw new Error("Invalid audit bed or grid provenance");
  const profilePresent = archive.has(PROFILE_MEMBER);
  if ((audit.consumerGridSource === "packing") === profilePresent) throw new Error("Audit grid provenance disagrees with profile presence");
  const expectedMembers = [MODEL_MEMBER, SETTINGS_MEMBER, ...(profilePresent ? [PROFILE_MEMBER] : [])];
  const hashes = list(audit.integrity, "integrity"), seenHashes = new Set<string>();
  if (hashes.length !== expectedMembers.length) throw new Error("Incomplete audit integrity members");
  if (!globalThis.crypto?.subtle) throw new Error("Verifying audit hashes needs localhost or HTTPS");
  for (const value of hashes) {
    const entry = record(value, "integrity entry"), member = text(entry.member, "hash member");
    if (!expectedMembers.includes(member) || seenHashes.has(member) || entry.algorithm !== "SHA-256"
      || typeof entry.digest !== "string" || !/^[a-f0-9]{64}$/.test(entry.digest)) throw new Error("Invalid or duplicate integrity entry");
    seenHashes.add(member);
    const contents = await archive.read(member, member === MODEL_MEMBER ? LIMIT.model : LIMIT.settings);
    if (member === PROFILE_MEMBER) profileBytes = contents;
    const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(contents).buffer);
    const actual = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2,"0")).join("");
    if (actual !== entry.digest) throw new Error(`Audit hash mismatch for ${member}; the file changed after its audit metadata was written`);
  }
  const contentTypes = xml(await archive.read("[Content_Types].xml", LIMIT.settings), "[Content_Types].xml");
  if (contentTypes.localName !== "Types" || contentTypes.namespaceURI !== "http://schemas.openxmlformats.org/package/2006/content-types") throw new Error("Invalid package content types");
  const overrides = children(contentTypes, "Override", "http://schemas.openxmlformats.org/package/2006/content-types").filter(child => child.getAttribute("PartName") === `/${AUDIT_MEMBER}`);
  if (overrides.length !== 1 || overrides[0].getAttribute("ContentType") !== "application/json") throw new Error("Invalid audit content type declaration");
  if (!completePlates || items.some(item => !item.printable || !item.direct || item.occurrences.length !== 1))
    throw new Error("Version-1 audited inspection needs complete plate mappings and direct printable mesh objects");
  const sources = new Map<string, { quantity: number; printed: number; assembled: number; geometry?: number }>();
  const allowedKinds: Record<string, string[]> = { uniform: ["lane","grid","lip","riser","cover","key"], mixed: ["stack","spline","shared-divider","shared-key"], rows: ["row-part","row-transition"] };
  for (const value of list(audit.sources, "sources")) {
    const source = record(value, "source"), identifier = text(source.id, "source ID"), definition = record(source.definition, "source definition");
    if (sources.has(identifier) || !["lane","lip","riser","cover"].includes(String(source.role))
      || !allowedKinds[String(build.mode)].includes(String(definition.kind))) throw new Error("Unknown or duplicate audit source");
    sources.set(identifier, { quantity: integer(source.quantity, "source quantity", 1), printed: 0, assembled: 0 });
  }
  if (!sources.size) throw new Error("Empty audit sources");
  const copies = list(audit.printCopies, "print copies"), objects = new Map(items.map(item => [item.objectId, item]));
  if (objects.size !== items.length || copies.length !== items.length) throw new Error("Audit copies disagree with build objects");
  const copyIds = new Set<string>(), objectIds = new Set<number>(), gridOrigins = new Map<number, number[]>();
  let maximumDeviation = 0;
  for (const value of copies) {
    const copy = record(value, "print copy"), identifier = text(copy.id, "print ID"), sourceId = text(copy.sourceId, "copy source");
    const source = sources.get(sourceId), objectId = integer(copy.objectId, "copy object", 1), item = objects.get(objectId);
    if (!source || !item || copyIds.has(identifier) || objectIds.has(objectId)) throw new Error("Unknown or duplicate print copy reference");
    copyIds.add(identifier); objectIds.add(objectId); source.printed++;
    if (typeof copy.rotation90 !== "boolean" || integer(copy.plateIndex, "copy plate") !== plateAssignments.get(objectId)) throw new Error("Audit print plate or rotation mismatch");
    const translation = vector(copy.translation, "print translation"), origin = vector(copy.gridOrigin, "grid origin", 2);
    const plate = integer(copy.plateIndex, "copy plate"), previousOrigin = gridOrigins.get(plate);
    if (previousOrigin && origin.some((value,index) => Math.abs(value - previousOrigin[index]) > 1e-6)) throw new Error("Copies disagree on their plate grid origin");
    gridOrigins.set(plate, origin);
    const transform = new Matrix4().makeRotationZ(copy.rotation90 ? Math.PI / 2 : 0).setPosition(translation[0] + origin[0], translation[1] + origin[1], translation[2]);
    const inverse = transform.clone().invert(), geometry = item.occurrences[0].geometry;
    const exact = positions[geometry].slice(), point = new Vector3();
    for (let index = 0; index < exact.length; index += 3) { point.fromArray(exact, index).applyMatrix4(inverse); exact.set(point.toArray(), index); }
    if (source.geometry === undefined) source.geometry = addGeometry(`import-source-${sourceId}`, exact, meshes[geometry].idx.slice());
    else {
      const expected = positions[source.geometry], expectedIndices = meshes[source.geometry].idx, indices = meshes[geometry].idx;
      if (exact.length === expected.length) for (let index = 0; index < exact.length; index++) maximumDeviation = Math.max(maximumDeviation, Math.abs(exact[index] - expected[index]));
      if (exact.length !== expected.length || indices.length !== expectedIndices.length || maximumDeviation > 1e-6
        || indices.some((value,index) => value !== expectedIndices[index])) throw new Error(`Printed copies disagree on source geometry ${sourceId}`);
    }
  }
  const occurrences: InspectionOccurrence[] = [], identifiers = new Set<string>();
  for (const value of list(audit.occurrences, "assembly occurrences")) {
    const occurrence = record(value, "assembly occurrence"), identifier = text(occurrence.id, "assembly ID"), sourceId = text(occurrence.sourceId, "assembly source");
    const source = sources.get(sourceId), pose = record(occurrence.pose, "pose");
    if (!source || source.geometry === undefined || identifiers.has(identifier)) throw new Error("Unknown or duplicate assembly reference");
    identifiers.add(identifier); source.assembled++;
    const rotation = vector(pose.rotate, "pose rotation"), translation = vector(pose.translate, "pose translation"), push = vector(occurrence.explodePush, "preview offset") as [number,number,number];
    if (!push.every(value => Number.isFinite(Math.fround(value)))) throw new Error("Preview offset exceeds display range");
    const transform = new Matrix4().makeRotationFromEuler(new Euler(rotation[0] % 360 * Math.PI / 180, rotation[1] % 360 * Math.PI / 180, rotation[2] % 360 * Math.PI / 180, "ZYX")).setPosition(translation[0],translation[1],translation[2]);
    occurrences.push({ geometry: source.geometry, matrix: transform.toArray(), label: `${sourceId} · ${identifier}`, push });
  }
  for (const [identifier, source] of sources) if (source.quantity > LIMIT.occurrences || source.printed !== source.quantity || source.assembled !== source.quantity)
    throw new Error(`Audit quantity mismatch for ${identifier}`);
  const deckMarks: DeckMark[] = [];
  if (audit.deckMarks !== undefined) {
    const markedSources = new Set<string>();
    const codes = new Map<string, number>();
    for (const value of list(audit.deckMarks, "base marks")) {
      const mark = record(value, "base mark"), sourceId = text(mark.sourceId, "mark source"), code = text(mark.code, "base code");
      const source = sources.get(sourceId);
      if (!source || source.geometry === undefined || markedSources.has(sourceId) || code.length > 16 || !/^[1-9]\d*\.[1-9]\d*$/.test(code))
        throw new Error("Unknown, duplicate or invalid base mark");
      markedSources.add(sourceId);
      const uses = list(mark.uses, "base mark uses").map(value => text(value, "base mark use"));
      if (!uses.length || uses.length > 128) throw new Error("Invalid base mark uses");
      const previous = codes.get(code);
      if (previous !== undefined) {
        const first = positions[previous], second = positions[source.geometry];
        if (first.length !== second.length || first.some((coordinate,index) => Math.abs(coordinate-second[index]) > 1e-6)
          || meshes[previous].idx.length !== meshes[source.geometry].idx.length
          || meshes[previous].idx.some((vertex,index) => vertex !== meshes[source.geometry!].idx[index]))
          throw new Error(`Base mark ${code} is assigned to different printed geometry`);
      }
      codes.set(code, source.geometry);
      if (mark.site === null) {
        deckMarks.push({sourceId,code,uses,site:null,reason:text(mark.reason,"unmarked reason")});
      } else {
        const site = record(mark.site,"base mark site"), centre = vector(site.centre,"base mark centre",2) as [number,number];
        if (site.rotation !== 0 && site.rotation !== 90 || typeof site.depth !== "number" || !Number.isFinite(site.depth) || site.depth <= 0)
          throw new Error("Invalid base mark site");
        deckMarks.push({sourceId,code,uses,site:{centre,rotation:site.rotation,depth:site.depth}});
      }
    }
  }
  addView("Recorded assembly", "assembly", occurrences);
  const plateOrigins = [...gridOrigins].sort(([a], [b]) => a - b).map(([plate, origin], index) => {
    const expected = plateOrigin(index, gridOrigins.size, consumerBed as [number, number, number]);
    if (plate !== index || expected.some((value, axis) => Math.abs(value - origin[axis]) > 1e-6))
      throw new Error("Audit grid origin disagrees with plate number or bed");
    return origin as [number, number];
  });
  return { version: 1, measuredCans, measuredPaths, profileBytes, plateOrigins, ...(deckMarks.length ? {deckMarks} : {}), sourceCount: sources.size, sourceIds: [...sources.keys()], declaredDocument: document, copyMaximumDeviation: maximumDeviation };
}
