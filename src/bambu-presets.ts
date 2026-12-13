// Internal Bun tooling shared by the catalogue generator and both real slicers.
import { readdirSync } from "node:fs";
import { join } from "node:path";

type Preset = Record<string, any>;

export async function loadBambuPresets(directory: string) {
  const presets = new Map<string, Map<string, { preset: Preset; file: string }>>();
  for (const kind of ["machine", "process", "filament"]) {
    const named = new Map<string, { preset: Preset; file: string }>();
    const files = readdirSync(join(directory, kind), { recursive: true, withFileTypes: true })
      .filter(entry => !entry.isDirectory() && entry.name.endsWith(".json"))
      .map(entry => join(entry.parentPath, entry.name)).sort();
    for (const file of files) {
      const preset = await Bun.file(file).json().catch(cause => {
        throw new Error(`cannot read ${kind} preset JSON in ${file}`, { cause });
      });
      // The catalogue also contains unnamed filament ID, colour and support maps.
      if (preset && typeof preset === "object" && !("name" in preset) && !("type" in preset)) continue;
      if (typeof preset?.name !== "string" || !preset.name) throw new Error(`invalid ${kind} preset name in ${file}`);
      const previous = named.get(preset.name);
      if (previous) throw new Error(`duplicate ${kind} preset "${preset.name}" in ${previous.file} and ${file}`);
      named.set(preset.name, { preset, file });
    }
    presets.set(kind, named);
  }

  function resolve(kind: string, name: string, ancestors: string[] = []): Preset {
    const preset = presets.get(kind)?.get(name)?.preset;
    if (!preset) throw new Error(`no ${kind} preset named ${name} in ${directory}`);
    if (ancestors.includes(name)) throw new Error(`cyclic ${kind} preset reference: ${[...ancestors, name].join(" -> ")}`);

    const { inherits, include = [], ...own } = preset;
    const templates = typeof include === "string" ? [include] : include;
    if (!Array.isArray(templates) || templates.some(template => typeof template !== "string" || !template))
      throw new Error(`invalid include templates in ${kind} preset ${name}`);

    const branch = [...ancestors, name];
    let resolved = inherits ? resolve(kind, inherits, branch) : {};
    // P2S macros are named templates. Later templates and then the preset's
    // own settings take precedence over the inherited values.
    for (const template of templates) resolved = { ...resolved, ...resolve(kind, template, branch) };
    return { ...resolved, ...own };
  }

  return {
    names: (kind: "machine" | "process" | "filament") => presets.get(kind)!.keys(),
    resolve: (kind: "machine" | "process" | "filament", name: string) => resolve(kind, name),
  };
}
