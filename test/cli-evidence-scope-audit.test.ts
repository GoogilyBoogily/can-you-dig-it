import { expect, test } from "bun:test";
import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

async function runTool(script: string, argumentsList: string[]) {
  const child = Bun.spawn([process.execPath, resolve(script), ...argumentsList], { cwd: resolve("."), stdout: "pipe", stderr: "pipe" });
  const [exitCode, standardOutput, standardError] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()]);
  return { exitCode, standardOutput, standardError };
}

test("the fixed-window coupon rejects a selected bed needing three sections before writing an archive", async () => {
  const directory = await mkdtemp(join(tmpdir(), "cyd-coupon-scope-"));
  const output = join(directory, "unsupported-mini.3mf");
  const result = await runTool("coupon.ts", ["Bambu Lab A1 mini 0.4 nozzle", output]);
  expect(result.exitCode).not.toBe(0);
  expect(result.standardError).toContain("Unsupported coupon scope for Bambu Lab A1 mini 0.4 nozzle, bed 180 × 180 × 180 mm");
  expect(result.standardError).toContain("fixed windows require exactly two sections with one seam at 0 mm");
  expect(result.standardError).toContain("actual plan has 3 sections");
  expect(await Bun.file(output).exists()).toBe(false);
  expect(await readdir(directory)).toEqual([]);
});

for (const script of ["prototypes/export-mixed-wall-spline.ts", "prototypes/qualify-grid-row-transfer.ts"])
  test(`${script} refuses an existing evidence leaf without changing its contents`, async () => {
    const directory = await mkdtemp(join(tmpdir(), "cyd-prototype-existing-evidence-"));
    const marker = join(directory, "retained-evidence.bin"), original = new Uint8Array([0, 255, 10, 123, 125]);
    await writeFile(marker, original);
    const result = await runTool(script, [directory]);
    expect(result.exitCode).not.toBe(0);
    expect(result.standardError).toContain("EEXIST");
    expect(new Uint8Array(await readFile(marker))).toEqual(original);
    expect(await readdir(directory)).toEqual(["retained-evidence.bin"]);
  });
