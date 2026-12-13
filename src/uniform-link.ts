import type { UniformArrangement } from "./model";
import { optionsFrom, LIMITS } from "./validate";
import { LEGACY_UNIFORM_FIELDS } from "./legacy-uniform-fields";

export const UNIFORM_KEYS = ["w", "d", "h", "front", "canD", "canL", "bedX", "bedY", "bedZ", "cascade", "cover", "rearLoad", "stackable", "left", "right", "solid", "design", "pattern", "base", "magnets", "across", "along", "hexR", "hexAuto", "slope", "lipGap", "fit"];
const CHECKBOX_KEYS = ["cascade", "cover", "rearLoad", "stackable", "solid", "magnets", "hexAuto"];

/** Preserve existing mixed/custom-row routing, including malformed mode pairs. */
export function ownsUniformLink(parameters: URLSearchParams): boolean {
  return parameters.get("mode") === "uniform" || (!parameters.has("mode")
    && (parameters.has("arrangement") || parameters.get("v") === "6"));
}

export function isLegacyUniformLink(parameters: URLSearchParams): boolean {
  return !parameters.has("mode") && !parameters.has("v") && !parameters.has("arrangement")
    && (parameters.has("layout") || UNIFORM_KEYS.some(key => parameters.has(key)));
}

export function uniformArrangementFrom(value: unknown): UniformArrangement {
  if (!Array.isArray(value) || value.length !== 4) throw new Error("Arrangement needs exactly style, tiers, lane count and length");
  const [style, tiers, lanesWide, length] = value;
  if (style !== "flat" && style !== "cascade") throw new Error("Arrangement style must be flat or cascade");
  if (!Number.isSafeInteger(tiers) || tiers < 1 || !Number.isSafeInteger(lanesWide) || lanesWide < 1)
    throw new Error("Arrangement tiers and lane count must be positive whole numbers");
  if (typeof length !== "number" || !Number.isFinite(length) || length <= 0) throw new Error("Arrangement length must be a positive finite number");
  return { style, tiers, lanesWide, length };
}

/** Validate before assigning controls: native ranges would otherwise silently clamp. */
export function readUniformLink(parameters: URLSearchParams): UniformArrangement {
  if (parameters.getAll("v").length !== 1 || parameters.get("v") !== "6"
    || parameters.getAll("mode").length !== 1 || parameters.get("mode") !== "uniform")
    throw new Error("This uniform link has an unsupported or duplicate version/mode");
  if (parameters.has("layout")) throw new Error("A version-6 arrangement cannot also contain a ranked layout index");
  if (parameters.getAll("arrangement").length !== 1) throw new Error("A version-6 link needs exactly one arrangement");
  for (const key of UNIFORM_KEYS) {
    if (parameters.getAll(key).length !== 1) throw new Error(`A version-6 link needs exactly one ${key} field`);
    if (CHECKBOX_KEYS.includes(key) && !["on", "off"].includes(parameters.get(key)!)) throw new Error(`${key} must be explicitly on or off`);
    if (Object.hasOwn(LIMITS, key)) {
      const raw = parameters.get(key)!;
      if (!/^-?(\d+(\.\d+)?|\.\d+)([eE][-+]?\d+)?$/.test(raw) || !Number.isFinite(Number(raw)))
        throw new Error(`${key} needs a number in the form's supported format`);
      const step = key === "fit" ? 0.05 : key === "lipGap" ? 1 : undefined;
      if (step !== undefined) {
        const steps = (Number(raw) - LIMITS[key].min) / step;
        if (Math.abs(steps - Math.round(steps)) > 1e-9) throw new Error(`${key} must use ${step} mm control increments`);
      }
    }
  }
  // Disabled grid joins intentionally parse as none, but their serialized values
  // must still be valid side selections rather than unknown hidden data.
  for (const key of ["left", "right"]) if (!["none", "tongue", "socket"].includes(parameters.get(key)!)) throw new Error(`${key} side is invalid`);
  optionsFrom(name => parameters.get("base") === "gridfinity" && ["left", "right"].includes(name) ? null : parameters.get(name));
  let arrangement: unknown;
  try { arrangement = JSON.parse(parameters.get("arrangement")!); }
  catch (error) { throw new Error("The arrangement JSON is unreadable; open a complete version-6 link or start a new design", { cause: error }); }
  return uniformArrangementFrom(arrangement);
}

export function writeUniformArrangement(parameters: URLSearchParams, arrangement: UniformArrangement): void {
  uniformArrangementFrom([arrangement.style, arrangement.tiers, arrangement.lanesWide, arrangement.length]);
  parameters.delete("layout");
  parameters.set("v", "6"); parameters.set("mode", "uniform");
  parameters.set("arrangement", JSON.stringify([arrangement.style, arrangement.tiers, arrangement.lanesWide, arrangement.length]));
}

/** Native controls reproduce the frozen browser's number/select/range semantics. */
export function legacyUniformFieldsFrom(parameters: URLSearchParams): Record<string, string | null> {
  const legacyForm = legacyUniformFormFrom(parameters);
  const fields = new FormData(legacyForm);
  return Object.fromEntries([...UNIFORM_KEYS, "layout"].map(key => [key, key === "layout" ? parameters.get(key) : fields.has(key) ? String(fields.get(key)) : null]));
}

/** Keep disabled side choices for editing and upgrade; replay uses FormData above. */
export function legacyUniformControlValuesFrom(parameters: URLSearchParams): Record<string, string> {
  const legacyForm = legacyUniformFormFrom(parameters);
  return Object.fromEntries(UNIFORM_KEYS.map(key => {
    const control = legacyForm.elements.namedItem(key) as HTMLInputElement;
    return [key, control.type === "checkbox" ? control.checked ? "on" : "off" : control.value];
  }));
}

function legacyUniformFormFrom(parameters: URLSearchParams): HTMLFormElement {
  const legacyForm = document.createElement("form");
  for (const metadata of LEGACY_UNIFORM_FIELDS) {
    const control = metadata.type === "select-one" ? document.createElement("select") : document.createElement("input");
    control.name = metadata.key;
    if (control instanceof HTMLSelectElement) {
      for (const value of metadata.options ?? []) control.add(new Option(value, value));
    } else {
      control.type = metadata.type;
      for (const key of ["min", "max", "step"] as const) if (metadata[key] !== undefined) control.setAttribute(key, metadata[key]);
    }
    control.value = metadata.value;
    if (control instanceof HTMLInputElement && control.type === "checkbox") control.checked = metadata.checked ?? false;
    if (parameters.has(metadata.key)) {
      if (control instanceof HTMLInputElement && control.type === "checkbox") control.checked = parameters.get(metadata.key) === "on";
      else control.value = parameters.get(metadata.key)!;
    }
    legacyForm.append(control);
  }
  if ((legacyForm.elements.namedItem("base") as HTMLSelectElement).value === "gridfinity")
    for (const side of ["left", "right"]) (legacyForm.elements.namedItem(side) as HTMLSelectElement).disabled = true;
  return legacyForm;
}
