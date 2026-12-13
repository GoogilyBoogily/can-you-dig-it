import { expect, test } from "bun:test";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("catalogue generation resolves named templates for printer, process and filament settings", async () => {
  // The generator writes next to its script. Bundle it in the fixture to keep
  // the checked-in catalogue untouched while exercising the real entry point.
  const directory = await mkdtemp(join(tmpdir(), "cyd-preset-catalogue-"));
  const build = await Bun.build({ entrypoints: [join(import.meta.dir, "../profiles.ts")], outdir: directory, target: "bun" });
  expect(build.success).toBe(true);
  const machine = "Printer 0.4 nozzle";
  const inputs = {
    machine: [
      { name: "Printer", default_bed_type: "Test Plate" },
      { name: "machine geometry", printable_area: ["0x0", "80x0", "80x80", "0x80"], printable_height: "80" },
      { name: machine, include: "machine geometry", printer_model: "Printer", nozzle_diameter: ["0.4"], extruder_type: ["Direct Drive"] },
    ],
    process: [
      { name: "process base", wall_loops: "1" },
      { name: "layer template", inherits: "process base", layer_height: "0.2", wall_loops: "2" },
      { name: "wall template", wall_loops: "3" },
      { name: "test process", instantiation: "true", include: ["layer template", "wall template"], compatible_printers: [machine] },
    ],
    filament: [
      { name: "material template", filament_density: ["1.04"], filament_vendor: ["Example"] },
      { name: "Material @ Example", include: "material template", instantiation: "true", compatible_printers: [machine], filament_density: ["1.27"] },
    ],
  };
  for (const [kind, presets] of Object.entries(inputs)) {
    await mkdir(join(directory, kind));
    for (const [index, preset] of presets.entries()) {
      const folder = kind === "filament" && index === 1 ? join(directory, kind, "supplier") : join(directory, kind);
      await Bun.write(join(folder, `${index}.json`), JSON.stringify(preset));
    }
  }
  const run = Bun.spawnSync([process.execPath, build.outputs[0].path], {
    cwd: directory, env: { ...process.env, BAMBU_PROFILES: directory, BAMBU_VERSION: "fixture" },
  });
  expect(run.exitCode, run.stderr.toString()).toBe(0);
  const catalogue = await Bun.file(join(directory, "profiles/index.json")).json();
  expect(catalogue.machines).toHaveLength(1);
  expect(catalogue.machines[0].printableArea).toEqual(inputs.machine[1].printable_area);
  expect(catalogue.processes).toHaveLength(1);
  expect(catalogue.processes[0].estimateSettings).toEqual({ layer_height: "0.2", wall_loops: "3" });
  expect(catalogue.filaments).toHaveLength(1);
  expect(catalogue.filaments[0]).toMatchObject({ printers: [0], vendor: "Example", estimateSettings: { filament_density: ["1.27"] } });
});

test("nested presets resolve across directories and duplicate names and malformed JSON fail", async () => {
  const directory = await mkdtemp(join(tmpdir(), "cyd-nested-presets-"));
  for (const kind of ["machine", "process", "filament"]) await mkdir(join(directory, kind));
  const provider = join(directory, "filament", "supplier");
  await mkdir(join(provider, "process"), { recursive: true });
  await Bun.write(join(directory, "filament", "base.json"), JSON.stringify({ name: "generic", temperature: 220 }));
  await Bun.write(join(provider, "template.json"), JSON.stringify({ name: "vendor template", inherits: "generic", density: 1.25 }));
  await Bun.write(join(provider, "process", "selected.json"), JSON.stringify({ name: "selected", include: "vendor template" }));

  const { loadBambuPresets } = await import("../src/bambu-presets");
  const library = await loadBambuPresets(directory);
  expect(library.resolve("filament", "selected")).toEqual({ name: "selected", temperature: 220, density: 1.25 });
  expect([...library.names("filament")].sort()).toEqual(["generic", "selected", "vendor template"]);
  const other = join(provider, "second.json");
  await Bun.write(other, "{broken JSON");
  await expect(loadBambuPresets(directory)).rejects.toThrow(/cannot read filament preset JSON.*second.json/);
  await Bun.write(other, JSON.stringify({ type: "filament" }));
  await expect(loadBambuPresets(directory)).rejects.toThrow(/invalid filament preset name.*second.json/);
  await Bun.write(other, JSON.stringify({ name: "generic" }));
  await expect(loadBambuPresets(directory)).rejects.toThrow(/duplicate filament preset "generic".*base.json.*second.json/);
});
