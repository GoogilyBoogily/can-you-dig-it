import { expect, test } from "bun:test";
import { mkdtemp, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { DEFAULTS, solve } from "../src/geometry";
import { resolveMixedBuild } from "../src/solver";
import { resolveIndependentRows } from "../src/rows";
import { threeMf } from "../src/export";
import type { AuditDocument } from "../src/audit";
import type { Req, Res } from "../src/worker";

const uniform = { ...DEFAULTS, base: "flat" as const, cascade: false, lanesWide: 1, tiers: 1, length: 240, cover: false };
const profile = new TextEncoder().encode(JSON.stringify({ printable_area: ["0x0","256x0","256x256","0x256"], printable_height: "256", custom_owner_setting: "preserve exactly" }));

async function startWorker(holdHash = false, unavailableCrypto = false) {
  const directory = await mkdtemp(join(tmpdir(), "cyd-audit-worker-"));
  const bundle = await Bun.build({ entrypoints: [resolve("src/worker.ts")], outdir: directory, target: "browser", format: "esm",
    banner: holdHash ? `
const originalAuditDigest = crypto.subtle.digest.bind(crypto.subtle);
let holdAuditDigest = true;
const releaseAuditDigests = [];
self.addEventListener("message", event => {
  if (event.data.type !== "test-release-audit-hash") return;
  event.stopImmediatePropagation();
  holdAuditDigest = false;
  for (const release of releaseAuditDigests) release();
});
crypto.subtle.digest = async (...arguments_) => {
  if (holdAuditDigest) {
    self.postMessage({ type: "test-audit-hash-started" });
    await new Promise(resolve => releaseAuditDigests.push(resolve));
  }
  return originalAuditDigest(...arguments_);
};` : unavailableCrypto ? 'Object.defineProperty(crypto, "subtle", { value: undefined, configurable: true });' : undefined,
  });
  expect(bundle.success).toBe(true);
  await copyFile("node_modules/manifold-3d/manifold.wasm", join(directory, "manifold.wasm"));
  const worker = new Worker(new URL(`file://${join(directory,"worker.js")}`), { type: "module" });
  const responses: Res[] = [];
  const waiting = new Map<number, { resolve: (response: Res) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  let reportHashStarted: () => void;
  const hashStarted = new Promise<void>(resolve => { reportHashStarted = resolve; });
  worker.onmessage = (event: MessageEvent<Res | { type: "test-audit-hash-started" }>) => {
    if (event.data.type === "test-audit-hash-started") { reportHashStarted(); return; }
    responses.push(event.data);
    const pending = waiting.get(event.data.id);
    if (pending) { clearTimeout(pending.timer); waiting.delete(event.data.id); pending.resolve(event.data); }
  };
  worker.onerror = event => {
    for (const pending of waiting.values()) { clearTimeout(pending.timer); pending.reject(new Error(`Audit worker failed: ${event.message}`)); }
    waiting.clear();
  };
  return { worker, responses, hashStarted,
    releaseHash: () => worker.postMessage({ type: "test-release-audit-hash" }),
    send: (request: Req) => new Promise<Res>((resolve, reject) => {
      const timer = setTimeout(() => { waiting.delete(request.id); reject(new Error(`Audit worker request ${request.id} timed out`)); }, 30000);
      waiting.set(request.id, { resolve, reject, timer }); worker.postMessage(request);
    }),
  };
}

for (const mode of ["uniform", "mixed", "rows"] as const) test(`real ${mode} worker exports complete audit metadata and unchanged manufacturing members`, async () => {
  const space = { w: 600, d: 520, h: 400, front: 0 };
  const request: Req = mode === "uniform" ? { type: "build", id: 1, options: uniform, keepOut: [] }
    : mode === "mixed" ? { type: "build-mixed", id: 1, keepOut: [], layout: resolveMixedBuild(space, {
      shared: { ...DEFAULTS, base: "flat", cascade: false }, shareCompatibleWalls: true,
      stacks: [{ canDiameter: 66, canHeight: 122.5, depth: 240, tiers: 2 }, { canDiameter: 66, canHeight: 170, depth: 240, tiers: 2 }],
    }) } : { type: "build-rows", id: 1, keepOut: [], layout: resolveIndependentRows(space, {
      shared: { ...DEFAULTS, base: "flat" }, shareCompatibleWalls: false, topCover: true,
      rows: [{ lanes: [{ canDiameter: 66, canHeight: 122.5, depth: 240, slope: 3, lipGap: 5 }], repeat: 2, rowHeight: "auto", rowSpan: "auto", alignment: "centre", rearLoad: false }],
    }) };
  const instance = await startWorker();
  try {
    const built = await instance.send(request);
    if (built.type !== "built") throw new Error(`Audit fixture build failed: ${JSON.stringify(built)}`);
    const expectedBuild = request.type === "build" ? { mode: "uniform", options: request.options, derived: solve(request.options) }
      : request.type === "build-mixed" ? { mode: "mixed", layout: request.layout }
      : request.type === "build-rows" ? { mode: "rows", layout: request.layout } : null;
    const exported = await instance.send({ type: "export", id: 2, buildId: 1, format: "3mf", profile });
    if (exported.type !== "file") throw new Error(`Audit fixture export failed: ${JSON.stringify(exported)}`);
    const files = unzipSync(exported.bytes);
    expect(files["Metadata/can-you-dig-it.audit.json"]).toBeDefined();
    const document = JSON.parse(strFromU8(files["Metadata/can-you-dig-it.audit.json"])) as AuditDocument;
    expect(document.build.mode).toBe(mode);
    expect(document.build).toEqual(JSON.parse(JSON.stringify(expectedBuild)));
    expect(document.context).toEqual({ shelf: null, measuredCans: [], generator: { name: "can-you-dig-it", sourceDigest: null } });
    expect(document.deckMarks).toEqual(built.parts.flatMap(part => part.baseMark ? [part.baseMark] : []));
    if (document.build.mode === "uniform") expect(document.build.derived).toEqual(JSON.parse(JSON.stringify(solve(uniform))));
    expect(document.sources.map(source => ({ name: source.id, qty: source.quantity })))
      .toEqual(built.parts.map(part => ({ name: part.name, qty: part.qty })));
    expect(document.occurrences.length).toBe(built.parts.reduce((count, part) => count + part.qty, 0));
    expect(document.printCopies.length).toBe(built.plan.placements.length);
    const bed = request.type === "build" ? request.options.bed : request.type === "build-mixed" || request.type === "build-rows" ? request.layout.request.shared.bed : uniform.bed;
    const ordinary = unzipSync(threeMf(built.plan, bed, { profile }));
    for (const member of Object.keys(ordinary)) if (member !== "[Content_Types].xml") expect(files[member]).toEqual(ordinary[member]);
    expect(document.integrity.map(entry => entry.member)).toEqual(["3D/3dmodel.model", "Metadata/model_settings.config", "Metadata/project_settings.config"]);
    expect(Object.keys(files).sort()).toEqual([...Object.keys(ordinary), "Metadata/can-you-dig-it.audit.json"].sort());
    for (const source of document.sources) {
      expect(document.occurrences.filter(copy => copy.sourceId === source.id).length).toBe(source.quantity);
      expect(document.printCopies.filter(copy => copy.sourceId === source.id).length).toBe(source.quantity);
    }
    for (const entry of document.integrity) {
      expect(entry.algorithm).toBe("SHA-256");
      const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(files[entry.member]).buffer);
      expect(entry.digest).toBe([...new Uint8Array(digest)].map(value => value.toString(16).padStart(2,"0")).join(""));
    }
    const override = '<Override PartName="/Metadata/can-you-dig-it.audit.json" ContentType="application/json"/>';
    expect(strFromU8(files["[Content_Types].xml"])).toBe(strFromU8(ordinary["[Content_Types].xml"]).replace("</Types>", `${override}</Types>`));
    const noProfile = await instance.send({ type: "export", id: 3, buildId: 1, format: "3mf" });
    if (noProfile.type !== "file") throw new Error(`No-profile export failed: ${JSON.stringify(noProfile)}`);
    const noProfileFiles = unzipSync(noProfile.bytes), noProfileOrdinary = unzipSync(threeMf(built.plan, bed));
    for (const member of Object.keys(noProfileOrdinary)) if (member !== "[Content_Types].xml") expect(noProfileFiles[member]).toEqual(noProfileOrdinary[member]);
    expect(strFromU8(noProfileFiles["[Content_Types].xml"])).toBe(strFromU8(noProfileOrdinary["[Content_Types].xml"]).replace("</Types>", `${override}</Types>`));
    expect(Object.keys(noProfileFiles).sort()).toEqual([...Object.keys(noProfileOrdinary), "Metadata/can-you-dig-it.audit.json"].sort());
    const noProfileDocument = JSON.parse(strFromU8(noProfileFiles["Metadata/can-you-dig-it.audit.json"])) as AuditDocument;
    expect(noProfileDocument.integrity.map(entry => entry.member)).toEqual(["3D/3dmodel.model", "Metadata/model_settings.config"]);
    for (const entry of noProfileDocument.integrity) {
      expect(entry.algorithm).toBe("SHA-256");
      const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(noProfileFiles[entry.member]).buffer);
      expect(entry.digest).toBe([...new Uint8Array(digest)].map(value => value.toString(16).padStart(2,"0")).join(""));
    }
    const stl = await instance.send({ type: "export", id: 4, buildId: 1, format: "stl" });
    if (stl.type !== "file") throw new Error(`STL after audit failed: ${JSON.stringify(stl)}`);
    const stlMembers = unzipSync(stl.bytes);
    expect(Object.keys(stlMembers).filter(name => name.endsWith(".stl")).sort()).toEqual(built.parts.map(part => `${part.name}.stl`).sort());
    expect(Object.keys(stlMembers).filter(name => !name.endsWith(".stl"))).toEqual(["base-marks.txt"]);
    for (const mark of document.deckMarks ?? []) expect(strFromU8(stlMembers["base-marks.txt"])).toContain(`${mark.sourceId}.stl: ${mark.code}`);
  } finally { instance.worker.terminate(); }
}, 60000);

for (const replacementFails of [false, true]) test(`an audited export waiting for hashes cannot publish after a ${replacementFails ? "failed" : "successful"} replacement build`, async () => {
  const instance = await startWorker(true);
  try {
    expect((await instance.send({ type: "build", id: 1, options: uniform, keepOut: [] })).type).toBe("built");
    const pending = instance.send({ type: "export", id: 2, buildId: 1, format: "3mf", profile });
    await Promise.race([instance.hashStarted, pending.then(() => { throw new Error("Expected audited export to enter hashing before completion"); })]);
    const replacement = await instance.send({ type: "build", id: 3, options: replacementFails ? { ...uniform, bed: [1,1,1] } : { ...uniform, length: 250 }, keepOut: [] });
    expect(replacement.type).toBe(replacementFails ? "error" : "built");
    instance.releaseHash();
    const retired = await pending;
    expect(retired.type).toBe("error");
    if (retired.type === "error") { expect(retired.buildId).toBe(1); expect(retired.message).toContain("obsolete"); }
    expect(instance.responses.some(response => response.type === "file" && response.id === 2)).toBe(false);
    if (replacementFails) expect((await instance.send({ type: "build", id: 4, options: uniform, keepOut: [] })).type).toBe("built");
    const recovered = await instance.send({ type: "export", id: 5, buildId: replacementFails ? 4 : 3, format: "3mf" });
    expect(recovered.type).toBe("file");
    if (recovered.type === "file") expect(recovered.buildId).toBe(replacementFails ? 4 : 3);
  } finally { instance.worker.terminate(); }
}, 60000);


test("a parked audited export completes after release without a replacement build", async () => {
  const instance = await startWorker(true);
  try {
    expect((await instance.send({ type: "build", id: 1, options: uniform, keepOut: [] })).type).toBe("built");
    const pending = instance.send({ type: "export", id: 2, buildId: 1, format: "3mf" });
    await Promise.race([instance.hashStarted, pending.then(() => { throw new Error("Expected hashing barrier"); })]);
    expect(instance.responses.some(response => response.type === "file")).toBe(false);
    instance.releaseHash();
    const exported = await pending;
    if (exported.type !== "file") throw new Error(`Released audit failed: ${JSON.stringify(exported)}`);
    expect(unzipSync(exported.bytes)["Metadata/can-you-dig-it.audit.json"]).toBeDefined();
  } finally { instance.worker.terminate(); }
}, 60000);

test("missing Web Crypto fails the audited download but leaves STL and estimates usable", async () => {
  const instance = await startWorker(false, true);
  try {
    const built = await instance.send({ type: "build", id: 1, options: uniform, keepOut: [] });
    if (built.type !== "built") throw new Error(`No-crypto fixture build failed: ${JSON.stringify(built)}`);
    const exported = await instance.send({ type: "export", id: 2, buildId: 1, format: "3mf" });
    expect(exported.type).toBe("error");
    if (exported.type === "error") {
      expect(exported.of).toBe("export"); expect(exported.buildId).toBe(1); expect(exported.fatal).toBe(false);
      expect(exported.message).toContain("localhost or HTTPS"); expect(exported.message).toContain("STL export remains available");
    }
    const stl = await instance.send({ type: "export", id: 3, buildId: 1, format: "stl" });
    expect(stl.type).toBe("file");
    const estimate = await instance.send({ type: "estimate", id: 4, buildId: 1,
      settings: { shell: 1.26, infill: 1, density: 1.27, topSkin: 1, bottomSkin: 1, assumptions: [] } });
    expect(estimate.type).toBe("estimated");
    if (estimate.type === "estimated") expect(Object.keys(estimate.grams).sort()).toEqual(built.parts.map(part => part.name).sort());
    expect(instance.responses.some(response => response.type === "file" && response.id === 2)).toBe(false);
  } finally { instance.worker.terminate(); }
}, 60000);

test("a real worker preserves multiple explicit measured cans on one target and rejects an obsolete lane", async () => {
  const instance = await startWorker();
  try {
    const record = { label: "Owner's can", target: { mode: "uniform" as const, laneIndex: 0 }, overallLength: 122.5,
      maximumDiameter: 66, straightBodyLength: 100, bodyDiameter: 66, frontShoulderLength: null, rearShoulderLength: null };
    const measuredCans = [record, { ...record, label: "Custom can", overallLength: 124, bodyDiameter: null }];
    expect((await instance.send({ type: "build", id: 1, options: uniform, keepOut: [] })).type).toBe("built");
    const file = await instance.send({ type: "export", id: 2, buildId: 1, format: "3mf", measuredCans });
    if (file.type !== "file") throw new Error(JSON.stringify(file));
    const artifact = JSON.parse(strFromU8(unzipSync(file.bytes)["Metadata/can-you-dig-it.audit.json"])) as AuditDocument;
    expect(artifact.context.measuredCans).toEqual(measuredCans);
    const invalid = await instance.send({ type: "export", id: 3, buildId: 1, format: "3mf",
      measuredCans: [{ ...record, target: { mode: "uniform", laneIndex: 1 } }] });
    expect(invalid.type).toBe("error");
    if (invalid.type === "error") expect(invalid.message).toContain("unknown lane");
    const unassigned = await instance.send({ type: "export", id: 4, buildId: 1, format: "3mf" });
    if (unassigned.type !== "file") throw new Error(JSON.stringify(unassigned));
    const plain = JSON.parse(strFromU8(unzipSync(unassigned.bytes)["Metadata/can-you-dig-it.audit.json"])) as AuditDocument;
    expect(plain.context.measuredCans).toEqual([]);
  } finally { instance.worker.terminate(); }
});
