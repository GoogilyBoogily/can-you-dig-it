import { expect, test } from "bun:test";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DEFAULTS, solve } from "../src/geometry";

async function checkGenerators(headers: (string | null)[]) {
  const directory = await mkdtemp(join(tmpdir(), "cyd-generator-identity-"));
  const options = { ...DEFAULTS, length: 520, slope: 0 };
  const derived = solve(options);
  const interiorPin = (derived.seams[0] + derived.seams[1]) / 2;
  const groups = [
    { part: "lane-deck-section-2", points: [[derived.seams[0] - 5, 0], [derived.seams[0] + 3, 0], [derived.seams[1] - 5, -24], [derived.seams[1] - 5, 24]] },
    { part: "lane-wall-left-closed-section-2", points: [[-interiorPin - 7.2, derived.H - 0.4], [-interiorPin + 7.2, derived.H - 0.4], [-derived.seams[0] - 2, derived.H / 3], [-derived.seams[1] + 2, derived.H / 3]] },
    { part: "seam-key", points: [[3.5, -0.6], [3.5, 0.6], [-5.5, 0], [5.5, 0]] },
  ];
  const placements = headers.flatMap((_, plate) => groups.map(({ part }) => ({ name: `${part}-${plate + 1}`, part, plate, translation: [0, 0, 0], rotation90: false })));
  const evidencePath = join(directory, "evidence.json"), reportPath = join(directory, "nested", "report.json");
  await writeFile(evidencePath, JSON.stringify({ options, placements }));
  const settings = ["enable_support = 0", "layer_height = 0.2", "line_width = 0.5", "sparse_infill_density = 100%", "hot_plate_temp = 60"];
  const strokes = groups.flatMap(group => group.points.flatMap(([x, y]) => [`G0 X${x - 0.05} Y${y} Z0.2`, `G1 X${x + 0.05} E0.01`]));
  for (const [plate, header] of headers.entries())
    await writeFile(join(directory, `plate_${plate + 1}.gcode`), [header ?? "; no generator identity", ...settings.map(setting => `; ${setting}`), "G90", "M83", "; FEATURE: Outer wall", ...strokes].join("\r\n"));
  const child = Bun.spawn([process.execPath, resolve("check-toolpaths.ts"), evidencePath, directory, reportPath], { stdout: "pipe", stderr: "pipe" });
  const [exitCode, standardOutput, standardError] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
  return { exitCode, standardOutput, standardError, reportPath };
}

test("toolpath report records the actual common generator header from every plate", async () => {
  const result = await checkGenerators(["; BambuStudio 02.08.04.61", "; BambuStudio 02.08.04.61"]);
  expect(result.exitCode).toBe(0);
  const report = JSON.parse(await readFile(result.reportPath, "utf8"));
  expect(report.slicer).toBe("BambuStudio 02.08.04.61");
  expect(report.generators).toEqual([{ plate: 1, slicer: report.slicer }, { plate: 2, slicer: report.slicer }]);
  expect(report.report).toHaveLength(6);
  expect(report.report.every((part: { measurements: { nearestCenterline: number }[] }) => part.measurements.every(point => point.nearestCenterline < 1e-6))).toBe(true);
  expect(result.standardError).not.toContain("generator header missing");
});

test("header-free geometric checking explicitly reports unknown identity with plate context", async () => {
  const result = await checkGenerators([null, "; BambuStudio   "]);
  expect(result.exitCode).toBe(0);
  const report = JSON.parse(await readFile(result.reportPath, "utf8"));
  expect(report.slicer).toBe("Unknown (generator header missing)");
  expect(report.generators).toEqual([{ plate: 1, slicer: report.slicer }, { plate: 2, slicer: report.slicer }]);
  expect(report.report).toHaveLength(6);
  expect(result.standardError).toContain("Plate 1: Unknown (generator header missing)");
  expect(result.standardError).toContain("Plate 2: Unknown (generator header missing)");
});

for (const headers of [["; BambuStudio 02.08.04.61", null], [null, "; BambuStudio 02.08.04.61"]])
  test(`one unidentified plate prevents an aggregate known identity: ${JSON.stringify(headers)}`, async () => {
    const result = await checkGenerators(headers);
    expect(result.exitCode).toBe(0);
    const report = JSON.parse(await readFile(result.reportPath, "utf8"));
    expect(report.slicer).toBe("Unknown (generator header missing)");
    expect(report.generators.map((generator: { slicer: string }) => generator.slicer)).toEqual(headers.map(header => header ? "BambuStudio 02.08.04.61" : "Unknown (generator header missing)"));
    expect(report.report).toHaveLength(6);
  });

test("conflicting observed plate generators fail before a misleading report is written", async () => {
  const result = await checkGenerators(["; BambuStudio 02.08.02.61", "; BambuStudio 02.08.04.61"]);
  expect(result.exitCode).not.toBe(0);
  expect(result.standardError).toContain("Plate 2: BambuStudio 02.08.04.61 differs from BambuStudio 02.08.02.61");
  expect(await Bun.file(result.reportPath).exists()).toBe(false);
});
