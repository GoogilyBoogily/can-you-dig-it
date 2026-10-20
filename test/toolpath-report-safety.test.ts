import { expect, test } from "bun:test";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DEFAULTS, solve } from "../src/geometry";

const checker = resolve("check-toolpaths.ts");

async function runChecker(argumentsList: string[]) {
  const workingDirectory = await mkdtemp(join(tmpdir(), "cyd-toolpath-checker-working-"));
  const processHandle = Bun.spawn([process.execPath, checker, ...argumentsList], { cwd: workingDirectory, stdout: "pipe", stderr: "pipe" });
  const [exitCode, standardOutput, standardError] = await Promise.all([
    processHandle.exited, new Response(processHandle.stdout).text(), new Response(processHandle.stderr).text(),
  ]);
  return { exitCode, standardOutput, standardError, workingDirectory };
}

async function validEvidence() {
  const directory = await mkdtemp(join(tmpdir(), "cyd-toolpath-report-safety-"));
  const options = { ...DEFAULTS, length: 520, slope: 0 };
  const derived = solve(options);
  const interiorPin = (derived.seams[0] + derived.seams[1]) / 2;
  const groups = [
    { part: "lane-deck-section-2", points: [[derived.seams[0] - 5, 0], [derived.seams[0] + 3, 0], [derived.seams[1] - 5, -24], [derived.seams[1] - 5, 24]] },
    { part: "lane-wall-left-closed-section-2", points: [[-interiorPin - 7.2, derived.H - 0.4], [-interiorPin + 7.2, derived.H - 0.4], [-derived.seams[0] - 2, derived.H / 3], [-derived.seams[1] + 2, derived.H / 3]] },
    { part: "seam-key", points: [[3.5, -0.6], [3.5, 0.6], [-5.5, 0], [5.5, 0]] },
  ];
  const evidencePath = join(directory, "evidence.json"), reportPath = join(directory, "report.json");
  await writeFile(evidencePath, JSON.stringify({ options, placements: groups.map(({ part }) => ({ name: part, part, plate: 0, translation: [0, 0, 0], rotation90: false })) }));
  const settings = ["enable_support = 0", "layer_height = 0.2", "line_width = 0.5", "sparse_infill_density = 100%", "hot_plate_temp = 60"];
  const strokes = groups.flatMap(group => group.points.flatMap(([x, y]) => [`G0 X${x - 0.05} Y${y} Z0.2`, `G1 X${x + 0.05} E0.01`]));
  await writeFile(join(directory, "plate_1.gcode"), [...settings.map(setting => `; ${setting}`), "G90", "M83", "; FEATURE: Outer wall", ...strokes].join("\n"));
  return { argumentsList: [evidencePath, directory, reportPath], reportPath };
}

for (const argumentsList of [[], ["one", "two"], ["one", "two", "three", "four"], ["", "two", "three"]]) {
  test(`report checker rejects invalid arguments before opening evidence: ${JSON.stringify(argumentsList)}`, async () => {
    const result = await runChecker(argumentsList);
    expect(result.exitCode).not.toBe(0);
    expect(result.standardError).toContain("Usage: bun check-toolpaths.ts <evidence.json> <sliced-directory> <new-report.json>");
    expect(await readdir(result.workingDirectory)).toEqual([]);
  });
}

test("a valid toolpath check preserves a preexisting report byte for byte", async () => {
  const fixture = await validEvidence();
  const original = new Uint8Array([0, 255, 10, 123, 125]);
  await writeFile(fixture.reportPath, original);
  const result = await runChecker(fixture.argumentsList);
  expect(result.exitCode).not.toBe(0);
  expect(result.standardError).toContain("EEXIST");
  expect(new Uint8Array(await readFile(fixture.reportPath))).toEqual(original);
});

test("concurrent checks cannot replace the first completed report", async () => {
  const fixture = await validEvidence();
  const results = await Promise.all([runChecker(fixture.argumentsList), runChecker(fixture.argumentsList)]);
  expect(results.map(result => result.exitCode).sort()).toEqual([0, 1]);
  expect(results.find(result => result.exitCode !== 0)!.standardError).toContain("EEXIST");
  expect(JSON.parse(await readFile(fixture.reportPath, "utf8")).report).toHaveLength(3);
});

test("a fresh report still creates missing parent directories", async () => {
  const fixture = await validEvidence();
  const reportPath = join(dirname(fixture.reportPath), "nested", "reports", "report.json");
  const result = await runChecker([fixture.argumentsList[0], fixture.argumentsList[1], reportPath]);
  expect(result.exitCode).toBe(0);
  expect(JSON.parse(await readFile(reportPath, "utf8")).report).toHaveLength(3);
});
