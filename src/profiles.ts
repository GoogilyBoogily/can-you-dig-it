// Built-in print settings for every Bambu Lab printer, without saving a project from
// the slicer first. profiles/index.json (bun run profiles) is the catalogue of Bambu's
// own presets; composeProfile turns a choice of four into a project_settings.config.
//
// The config mostly names presets. Bambu Studio replaces every value in it with the named
// system preset's and then selects that preset, except the keys listed in
// different_settings_to_system (one ";"-joined list per preset: process, filament, printer),
// which survive and open the preset as "(modified)". That is how the translucent option
// rides along, and how Bambu's own demo 3MFs carry their settings. What it reads first:
// printer_model (must be a BBL machine), nozzle_diameter and a matching extruder_type, and
// filament_colour, whose length is the filament count.

export interface Machine {
  name: string;            // "Bambu Lab P2S 0.4 nozzle", the printer_settings_id
  printer: string;         // "Bambu Lab P2S", the printer_model
  nozzle: string;          // "0.4"
  nozzleDiameters: string[];
  extruderTypes?: string[];
  printableArea: string[]; // Bambu's "256x256" corner strings
  excludeArea?: string[];  // bed_exclude_area, the same strings: the X1 and P1 wipe corner
  printableHeight: string;
  bedType: string;
}
// extruderVariants: Bambu's per-nozzle-type slots ("Direct Drive Standard", "... High Flow");
// per-variant values are arrays of that length, and a process pairs each with an extruder id.
interface Process { estimateSettings?: Record<string, unknown>; name: string; layerHeight: number; printers: number[]; extruderVariants: string[]; extruderIds: string[] }
export interface Filament { estimateSettings?: Record<string, unknown>; name: string; label: string; vendor: string; colour: string; printers: number[] }
export interface ProfileIndex { version: string; machines: Machine[]; processes: Process[]; filaments: Filament[] }

export interface Picks { machine: string; process: string; filament: string; translucent?: boolean }

export const INDEX_URL = "profiles/index.json";

export const printersOf = (index: ProfileIndex) => [...new Set(index.machines.map((m) => m.printer))];
export const machinesFor = (index: ProfileIndex, printer: string) => index.machines.filter((m) => m.printer === printer);

const forMachine = <T extends { printers: number[] }>(index: ProfileIndex, machine: string, list: T[]) => {
  const at = index.machines.findIndex((m) => m.name === machine);
  return list.filter((item) => item.printers.includes(at));
};
export const processesFor = (index: ProfileIndex, machine: string) =>
  forMachine(index, machine, index.processes).sort((a, b) => a.layerHeight - b.layerHeight || a.name.localeCompare(b.name));
export const filamentsFor = (index: ProfileIndex, machine: string) => forMachine(index, machine, index.filaments);

/** Vendors in the order the list should read: Bambu first, Generic second, the rest alphabetically. */
export function vendorsOf(filaments: Filament[]): string[] {
  const front = ["Bambu Lab", "Generic"];
  const rest = [...new Set(filaments.map((f) => f.vendor))].filter((v) => !front.includes(v)).sort();
  return [...front.filter((v) => filaments.some((f) => f.vendor === v)), ...rest];
}

/** A sensible starting point for a machine: 0.20mm Standard and Bambu PLA Basic when they exist. */
export function defaultPicks(index: ProfileIndex, machine: string): Picks {
  const processes = processesFor(index, machine), filaments = filamentsFor(index, machine);
  return {
    machine,
    process: (processes.find((p) => p.name.startsWith("0.20mm Standard")) ?? processes[0]).name,
    filament: (filaments.find((f) => f.label === "Bambu PLA Basic") ?? filaments[0]).name,
  };
}

export const describePicks = (index: ProfileIndex, picks: Picks) => {
  const machine = index.machines.find((m) => m.name === picks.machine)!;
  const filament = index.filaments.find((f) => f.name === picks.filament)!;
  return `${machine.printer} · ${machine.nozzle} nozzle · ${filament.label} · ${picks.process.replace(/ @.*$/, "")}${picks.translucent ? " · translucent" : ""}`;
};

// The values in Bambu's translucent-PETG demo 3MFs (wiki.bambulab.com/en/knowledge-sharing/
// transparent-petg): one wall, no shells, 100 % aligned infill in one direction, everything
// at 20 mm/s, fan off, more flow, short retractions. Lines are 0.5 mm on a 0.4 nozzle and
// nozzle + 0.02 above that, as in the demos. Layers are 0.2 mm on every nozzle: the 0.4
// demo prints 0.1, but at 20 mm/s that is 1 mm³/s and a default shelf runs four weeks;
// 0.2 halves it and is what the 0.6 and 0.8 demos print. No demo for 0.2 nozzles. The
// first layer keeps the preset's 0.2: a 0.1 first layer on textured PEI varies by half
// its height. Lines run at 45° so no tab has them parallel to its root (0° put
// every wall tab's lines along the root); a flat plate looks the same at any one angle.
// Every plate prints flat and overhang-free, so fan off costs nothing here, and the
// overhang fan stays off too: there is no downward face left for it to find.
// 270 °C is PETG's number and would cook PLA, so it is gated on the filament label, and so
// is a 60 °C bed (the preset's 70 less 10), from the MakerWorld "Clear as glass PETG" file:
// cooler means less elephant foot on the bed face, which every tab is flush with. Cool and
// SuperTack plates keep the preset's.
//
// Speeds are per extruder variant (Standard, High Flow, ...), one slot per entry of the
// process's print_extruder_variant. Bambu Studio restores a listed value only into slots
// whose variant and extruder id it finds in the file's own list, and a scalar fills slot 0
// alone: on an H2D that is extruder 1 while the filament prints from extruder 2, at system
// speed. So the config names every slot and fills every one. Flow and temperature are
// per variant too, but a 3MF's filament_extruder_variant is the per-filament list and
// must match filament_self_index (PresetBundle.cpp, load_config_file_config), so those
// stay in slot 0: the Standard nozzle. A High Flow nozzle keeps the preset's own.
const TRANSLUCENT_LAYER = 0.2, TRANSLUCENT_SPEED = 20;
const translucentLineWidth = (nozzle: number) => nozzle === 0.4 ? 0.5 : nozzle + 0.02;

function translucentOverrides(machine: Machine, process: Process, filament: Filament) {
  const nozzle = Number(machine.nozzle);
  const lineWidth = translucentLineWidth(nozzle).toFixed(2).replace(/0$/, "");
  const layerHeight = String(TRANSLUCENT_LAYER);
  const perSlot = (value: string) => process.extruderVariants.map(() => value);
  const speed = String(TRANSLUCENT_SPEED);
  const processValues: Record<string, string | string[]> = {
    wall_loops: "1", top_shell_layers: "0", bottom_shell_layers: "0",
    sparse_infill_density: "100%", sparse_infill_pattern: "alignedrectilinear", infill_direction: "45",
    enable_overhang_speed: perSlot("0"),
    outer_wall_speed: perSlot(speed), inner_wall_speed: perSlot(speed), sparse_infill_speed: perSlot(speed), internal_solid_infill_speed: perSlot(speed),
    initial_layer_speed: perSlot(speed), initial_layer_infill_speed: perSlot(speed), gap_infill_speed: perSlot(speed), bridge_speed: perSlot(speed),
    layer_height: layerHeight,
    line_width: lineWidth, outer_wall_line_width: lineWidth, inner_wall_line_width: lineWidth, sparse_infill_line_width: lineWidth, internal_solid_infill_line_width: lineWidth,
  };
  const filamentValues: Record<string, string[]> = {
    fan_min_speed: ["0"], fan_max_speed: ["0"], enable_overhang_bridge_fan: ["0"], filament_flow_ratio: ["1.01"], filament_retraction_length: ["0.3"],
    ...(/PETG/.test(filament.label) && {
      nozzle_temperature: ["270"], nozzle_temperature_initial_layer: ["270"],
      hot_plate_temp: ["60"], hot_plate_temp_initial_layer: ["60"], textured_plate_temp: ["60"],
      textured_plate_temp_initial_layer: ["60"], eng_plate_temp: ["60"], eng_plate_temp_initial_layer: ["60"],
    }),
  };
  return {
    print_extruder_variant: process.extruderVariants, print_extruder_id: process.extruderIds,
    ...processValues, ...filamentValues,
    different_settings_to_system: [Object.keys(processValues).join(";"), Object.keys(filamentValues).join(";"), ""],
  };
}

export function composeProfile(index: ProfileIndex, picks: Picks): Uint8Array {
  const machine = index.machines.find((m) => m.name === picks.machine);
  const process = index.processes.find((p) => p.name === picks.process);
  const filament = index.filaments.find((f) => f.name === picks.filament);
  if (!machine || !process || !filament) throw new Error(`unknown preset in ${JSON.stringify(picks)}`);
  if (!processesFor(index, machine.name).includes(process))
    throw new Error(`process ${process.name} is incompatible with ${machine.name}`);
  if (!filamentsFor(index, machine.name).includes(filament))
    throw new Error(`filament ${filament.name} is incompatible with ${machine.name}`);
  if (picks.translucent && machine.nozzle === "0.2")
    throw new Error("translucent mode is unavailable for a 0.2 mm nozzle");
  const config = {
    version: index.version,
    printer_technology: "FFF",
    printer_model: machine.printer,
    printer_settings_id: machine.name,
    print_settings_id: picks.process,
    filament_settings_id: [filament.name],
    filament_colour: [filament.colour],
    nozzle_diameter: machine.nozzleDiameters,
    ...(machine.extruderTypes && { extruder_type: machine.extruderTypes }),
    printable_area: machine.printableArea,
    ...(machine.excludeArea && { bed_exclude_area: machine.excludeArea }),
    printable_height: machine.printableHeight,
    curr_bed_type: machine.bedType,
    ...(picks.translucent && translucentOverrides(machine, process, filament)),
  };
  return new TextEncoder().encode(JSON.stringify(config, null, 2));
}

/** A project_settings.config as an object. Bambu Studio and Orca both write JSON; anything
 *  else is not a slicer profile, and saying so beats treating it as one that matched nothing. */
export function parseConfig(config: Uint8Array): any {
  let parsed: any;
  try {
    parsed = JSON.parse(new TextDecoder().decode(config));
  } catch (err) {
    throw new Error(`its settings aren't JSON (${err instanceof Error ? err.message : err}) - save a project from Bambu Studio or Orca`);
  }
  if (Array.isArray(parsed?.printable_area) && parsed.printable_area.length) {
    // Unreadable bed fields keep their existing missing-bed recovery path.
    const points: number[][] = parsed.printable_area.map((corner: unknown) => String(corner).split("x").map(Number));
    if (points.every(point => point.length === 2 && point.every(Number.isFinite))
      && (Math.min(...points.map(point => point[0])) !== 0 || Math.min(...points.map(point => point[1])) !== 0))
      throw new Error("Shifted printable regions are not supported; printable_area must have its origin at 0x0. Import settings for an origin-zero printer bed.");
  }
  return parsed;
}

/** Bambu writes bed points as "XxY" strings. */
function cornersOf(label: string, corners: string[]): [number, number][] {
  const points = corners.map((corner) => String(corner).split("x").map(Number));
  if (points.some((point) => point.length !== 2 || !point.every(Number.isFinite)))
    throw new Error(`profile has an unreadable ${label}: ${JSON.stringify(corners)}`);
  return points as [number, number][];
}

/** The picks a stored config was composed from, or null when it came from somewhere else. */
export function picksFromConfig(index: ProfileIndex, config: Uint8Array): Picks | null {
  const parsed = parseConfig(config);
  const picks: Picks = { machine: parsed?.printer_settings_id, process: parsed?.print_settings_id, filament: parsed?.filament_settings_id?.[0] };
  // Any project Bambu Studio saved carries different_settings_to_system too, so look for
  // the override itself rather than the list.
  if (parsed?.sparse_infill_pattern === "alignedrectilinear" && parsed?.fan_max_speed?.[0] === "0") picks.translucent = true;
  const machine = index.machines.find((candidate) => candidate.name === picks.machine);
  const supported = machine
    && processesFor(index, machine.name).some((process) => process.name === picks.process)
    && filamentsFor(index, machine.name).some((filament) => filament.name === picks.filament)
    && !(picks.translucent && machine.nozzle === "0.2");
  return supported ? picks : null;
}

/** The keep-out rectangle of a project_settings.config's bed_exclude_area, or none. Bambu
 *  gives a polygon; its bounding box is what the packer keeps clear, which is exact for
 *  every printer that has one (a rectangle in a corner).
 *  ponytail: one box; split the polygon if a printer ever ships an L-shaped area. */
export function keepOutFromConfig(config: Uint8Array): [number, number, number, number][] {
  const corners = parseConfig(config).bed_exclude_area;
  if (!Array.isArray(corners) || !corners.length) return [];
  const points = cornersOf("bed_exclude_area", corners);
  const xs = points.map((point) => point[0]), ys = points.map((point) => point[1]);
  const box: [number, number, number, number] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return box[2] > box[0] && box[3] > box[1] ? [box] : [];
}

/** Bed X, Y, Z from a project_settings.config: the far corner of printable_area and printable_height. */
export function bedFromConfig(config: Uint8Array): [number, number, number] {
  const parsed = parseConfig(config);
  const corners: string[] = parsed.printable_area;
  const height = Number(parsed.printable_height);
  if (!Array.isArray(corners) || !corners.length || !Number.isFinite(height)) throw new Error("profile has no printable_area or printable_height");
  const points = cornersOf("printable_area", corners);
  return [Math.max(...points.map((point) => point[0])), Math.max(...points.map((point) => point[1])), height];
}
