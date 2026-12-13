// Explicit v6 fixtures for tests of settings/builds; legacy migration is tested separately.
import defaults from "../test/fixtures/legacy-uniform/baseline-form-defaults.json";
import type { UniformArrangement } from "../src/model";
export function uniformFixtureUrl(address: string, arrangement: UniformArrangement): string {
  const url = new URL(address);
  const original = new URLSearchParams(url.hash.slice(1));
  const parameters = new URLSearchParams();
  for (const field of defaults.fields) parameters.set(field.key, field.type === "checkbox" ? (field.checked ? "on" : "off") : field.value);
  for (const [key, value] of original) parameters.set(key, value);
  parameters.delete("layout"); parameters.set("v", "6"); parameters.set("mode", "uniform");
  parameters.set("arrangement", JSON.stringify([arrangement.style, arrangement.tiers, arrangement.lanesWide, arrangement.length]));
  url.hash = parameters.toString(); return url.href;
}
