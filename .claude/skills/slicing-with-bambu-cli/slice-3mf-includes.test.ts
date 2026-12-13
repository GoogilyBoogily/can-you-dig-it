// Regression for real P2S macro templates omitted by inheritance-only flattening.
import { expect, test } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { zipSync, strToU8 } from 'fflate';

function fixture(include:unknown, projectSettings: Record<string, unknown> = {}){
  const directory=mkdtempSync(join(tmpdir(),'cyd-slice-includes-'));
  const application=join(directory,'app'),presets=join(application,'Resources/profiles/BBL');
  mkdirSync(join(application,'MacOS'),{recursive:true});
  for(const kind of ['machine','process','filament']){
    mkdirSync(join(presets,kind),{recursive:true});
    writeFileSync(join(presets,kind,'base.json'),JSON.stringify({name:`${kind}-base`,type:kind,baseline:'inherited',
      ...(kind==='machine'?{machine_start_gcode:'generic start',machine_end_gcode:'generic end'}:{})}));
    writeFileSync(join(presets,kind,'selected.json'),JSON.stringify({name:`${kind}-selected`,type:kind,inherits:`${kind}-base`,
      ...(kind==='machine'?{include,machine_end_gcode:'selected end'}:{}),
      ...(kind==='filament'?{include:'filament heat template'}:{})}));
  }
  // Filenames intentionally differ from internal names, like Bambu's catalogue.
  writeFileSync(join(presets,'machine','template-start.json'),JSON.stringify({name:'machine start template',instantiation:'false',machine_start_gcode:'P2S start',machine_end_gcode:'template end'}));
  writeFileSync(join(presets,'machine','template-layer.json'),JSON.stringify({name:'machine layer template',instantiation:'false',layer_change_gcode:'P2S layer'}));
  writeFileSync(join(presets,'filament','template-heat.json'),JSON.stringify({name:'filament heat template',instantiation:'false',nozzle_temperature:['245']}));
  writeFileSync(join(presets,'filament','other-material.json'),JSON.stringify({name:'other-material',inherits:'filament-selected'}));
  const executable=join(application,'MacOS/BambuStudio');
  writeFileSync(executable,`#!${process.execPath}
const directory=process.argv[process.argv.indexOf('--outputdir')+1];
await Bun.write(directory+'/consumer-ran','yes');
await Bun.write(directory+'/result.json',JSON.stringify({return_code:0}));
await Bun.write(directory+'/plate_1.gcode','; total estimated time: 1m 2s\\n; total filament weight [g] : 1.25\\nG1 X10 Y10 E1\\n');
`);chmodSync(executable,0o755);
  const profile={printer_settings_id:'machine-selected',print_settings_id:'process-selected',filament_settings_id:['filament-selected'],
    different_settings_to_system:['','nozzle_temperature',''],nozzle_temperature:['250'],...projectSettings};
  const input=join(directory,'coupon.3mf');
  writeFileSync(input,zipSync({'Metadata/project_settings.config':strToU8(JSON.stringify(profile)),
    'Metadata/model_settings.config':strToU8('<config><plate></plate></config>')}));
  const run=Bun.spawnSync([process.execPath,join(import.meta.dir,'slice-3mf.ts'),input],{
    cwd:resolve(import.meta.dir,'../../..'),env:{...process.env,BAMBU_APP:application,BAMBU_PROFILES:presets}});
  const output=new TextDecoder().decode(run.stdout)+new TextDecoder().decode(run.stderr);
  return{exitCode:run.exitCode,output,artifacts:output.match(/Slice artifacts: ([^\r\n]+)/)?.[1]};
}

test('named include templates replace generic macros while selected and modified values win',async()=>{
  const run=fixture(['machine start template','machine layer template']);
  expect(run.exitCode,run.output).toBe(0);
  const machine=await Bun.file(join(run.artifacts!,'machine.json')).json();
  expect(machine.machine_start_gcode).toBe('P2S start');
  expect(machine.layer_change_gcode).toBe('P2S layer');
  expect(machine.machine_end_gcode).toBe('selected end');
  expect(machine.baseline).toBe('inherited');
  expect(machine.name).toBe('machine-selected');
  expect(Object.hasOwn(machine,'include')).toBe(false);
  const filament=await Bun.file(join(run.artifacts!,'filament-1.json')).json();
  expect(filament.nozzle_temperature).toEqual(['250']);
});

test('single-string include is resolved by its internal preset name',async()=>{
  const run=fixture('machine start template');
  expect(run.exitCode,run.output).toBe(0);
  expect((await Bun.file(join(run.artifacts!,'machine.json')).json()).machine_start_gcode).toBe('P2S start');
});

test('missing or malformed include fails before a consumer is launched',async()=>{
  for(const include of [['missing P2S macro'],[42]]){
    const run=fixture(include);
    expect(run.exitCode,run.output).not.toBe(0);
    expect(run.output).toMatch(/missing P2S macro|invalid include templates in machine preset machine-selected/);
    expect(await Bun.file(join(run.artifacts!,'input.3mf')).exists()).toBe(true);
    expect(await Bun.file(join(run.artifacts!,'consumer-ran')).exists()).toBe(false);
  }
});

test("two filaments receive their own modified values and retain unmodified or shared settings", async () => {
  const run = fixture("machine start template", {
    filament_settings_id: ["filament-selected", "other-material"],
    filament_self_index: ["1", "2"], filament_extruder_variant: ["Standard", "Standard"],
    different_settings_to_system: ["", "nozzle_temperature;fan_min_speed", "nozzle_temperature;fan_min_speed;filament_density", ""],
    nozzle_temperature: ["210", "250"], fan_min_speed: ["30"], filament_density: ["1.24", "1.27"],
  });
  expect(run.exitCode, run.output).toBe(0);
  const first = await Bun.file(join(run.artifacts!, "filament-1.json")).json();
  const second = await Bun.file(join(run.artifacts!, "filament-2.json")).json();
  expect(first.nozzle_temperature).toEqual(["210"]);
  expect(second.nozzle_temperature).toEqual(["250"]);
  expect(first.fan_min_speed).toEqual(["30"]);
  expect(second.fan_min_speed).toEqual(["30"]);
  expect(first.filament_density).toBeUndefined();
  expect(second.filament_density).toEqual(["1.27"]);
});

test("unmapped filament variants stop before the consumer receives guessed settings", async () => {
  for (const temperatures of [["210", "215", "250", "255"], ["210", "250"]]) {
    const run = fixture("machine start template", {
      filament_settings_id: ["filament-selected", "other-material"],
      different_settings_to_system: ["", "nozzle_temperature", "nozzle_temperature", ""],
      nozzle_temperature: temperatures,
      extruder_variant_list: ["Direct Drive Standard", "Direct Drive High Flow"],
      filament_self_index: ["1", "1", "2", "2"],
      filament_extruder_variant: ["Standard", "High Flow", "Standard", "High Flow"],
    });
    expect(run.exitCode, run.output).not.toBe(0);
    expect(run.output).toContain(`cannot map nozzle_temperature (${temperatures.length} values) unambiguously to 2 filament presets`);
    expect(await Bun.file(join(run.artifacts!, "consumer-ran")).exists()).toBe(false);
  }
});
