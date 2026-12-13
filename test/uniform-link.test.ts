import { expect, test } from "bun:test";
import { UNIFORM_KEYS, ownsUniformLink, isLegacyUniformLink, readUniformLink, writeUniformArrangement } from "../src/uniform-link";
import defaults from "./fixtures/legacy-uniform/baseline-form-defaults.json";

function parameters(): URLSearchParams {
  const result = new URLSearchParams();
  for (const field of defaults.fields) result.set(field.key, field.type === "checkbox" ? (field.checked ? "on" : "off") : field.value);
  writeUniformArrangement(result, { style: "flat", tiers: 2, lanesWide: 1, length: 240.000000001 });
  return result;
}

test("complete uniform identity round trips without quantization or a positional index", () => {
  const value = parameters();
  expect(readUniformLink(new URLSearchParams(value.toString()))).toEqual({ style: "flat", tiers: 2, lanesWide: 1, length: 240.000000001 });
  expect(value.has("layout")).toBe(false);
});

for (const key of UNIFORM_KEYS) test(`v6 requires one explicit ${key} field`, () => {
  const missing = parameters(); missing.delete(key);
  expect(() => readUniformLink(missing)).toThrow();
  const duplicate = parameters(); duplicate.append(key, duplicate.get(key)!);
  expect(() => readUniformLink(duplicate)).toThrow();
});

for (const [key, value] of [["fit", "9"], ["fit", "oops"], ["fit", "0.07"], ["lipGap", "0b1"], ["lipGap", "+5"], ["lipGap", "5."], ["lipGap", " 5"], ["lipGap", "5.5"], ["canD", "+66"], ["canD", "66garbage"], ["canD", ""], ["cascade", "yes"], ["stackable", "junk"], ["left", "unknown"], ["design", "unknown"], ["layout", "0"], ["v", "7"]])
  test(`reject invalid serialized ${key}=${value} before native controls can sanitize it`, () => {
    const input = parameters(); input.set(key, value); const before = input.toString();
    expect(() => readUniformLink(input)).toThrow(); expect(input.toString()).toBe(before);
  });

for (const value of [null, {}, [], ["flat", 1, 1], ["flat", 1, 1, 240, 5], ["other", 1, 1, 240], ["flat", "2", 1, 240], ["flat", 0, 1, 240], ["flat", 1, 1, -1], ["flat", 1.2, 1, 240]])
  test(`reject invalid arrangement ${JSON.stringify(value)}`, () => {
    const input = parameters(); input.set("arrangement", JSON.stringify(value)); expect(() => readUniformLink(input)).toThrow();
  });

test("explicit existing nonuniform modes retain their own parser, including accepted mixed duplicates", () => {
  for (const query of ["v=4&mode=mixed&mode=uniform", "v=6&mode=mixed", "v=5&mode=mixed", "mode=rows", "v=2", "v=5&v=6", "v=4&mode=mixed&arrangement=[]"])
    expect(ownsUniformLink(new URLSearchParams(query))).toBe(false);
  for (const query of ["v=6&mode=uniform", "arrangement=[]", "v=6", "v=6&mode=uniform&mode=mixed"])
    expect(ownsUniformLink(new URLSearchParams(query))).toBe(true);
  expect(isLegacyUniformLink(new URLSearchParams("layout=0"))).toBe(true);
  expect(isLegacyUniformLink(new URLSearchParams("w=160"))).toBe(true);
  expect(isLegacyUniformLink(new URLSearchParams("machine=printer"))).toBe(false);
  expect(isLegacyUniformLink(new URLSearchParams())).toBe(false);
});

test("unreadable arrangement JSON names recovery instead of exposing a parser error", () => {
  const input = parameters(); input.set("arrangement", "not-json");
  expect(() => readUniformLink(input)).toThrow("open a complete version-6 link or start a new design");
});
