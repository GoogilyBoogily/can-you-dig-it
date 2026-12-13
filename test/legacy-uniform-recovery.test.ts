import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { recoverUniform, type LegacyReplayInput, type LegacyRecovery } from "../src/legacy-uniform";
import { LEGACY_UNIFORM_FIELDS } from "../src/legacy-uniform-fields";
import recovery from "./fixtures/legacy-uniform/form-recovery.json";
import defaults from "./fixtures/legacy-uniform/baseline-form-defaults.json";
import provenance from "./fixtures/legacy-uniform/extraction-provenance.json";

for (const value of recovery.cases) test(`frozen form parsing and recovery: ${value.name || "defaults"}`, () => {
  const input: LegacyReplayInput = { fields: value.fields, bed: value.bed as LegacyReplayInput["bed"], bedKeepOut: value.bedKeepOut as LegacyReplayInput["bedKeepOut"] };
  const before = structuredClone(input);
  if ("error" in value) {
    const actual = recoverUniform(input);
    expect(actual.kind).toBe("invalid");
    if (actual.kind !== "invalid") throw new Error("Expected an invalid-input explanation");
    expect(actual.reason).toContain(value.error!);
  }
  else {
    const actual = recoverUniform(input);
    if (value.expected.kind === "unrecoverable") expect(actual.kind).toBe("unrecoverable");
    else {
      const expected = value.expected as Extract<LegacyRecovery, { kind: "recovered" }>;
      if (actual.kind !== "recovered") throw new Error("Expected a recovered arrangement");
      expect(actual.arrangement).toEqual(expected.arrangement);
      // JSON represents -0 as 0; both address the same baseline array element.
      expect(actual.effectiveIndex === expected.effectiveIndex).toBe(true);
      expect(actual.usedBaselineFallback).toBe(expected.usedBaselineFallback);
    }
  }
  expect(input).toEqual(before);
});

test("every frozen definition retains its pinned source hash", async () => {
  const source = await Bun.file("src/legacy-uniform.ts").text();
  const blocks = source.split("// Frozen from ").slice(1);
  expect(blocks).toHaveLength(provenance.definitions.length);
  for (const entry of provenance.definitions) {
    const heading = `${entry.file}: ${entry.names.join(", ")}\n`;
    const block = blocks.find(value => value.startsWith(heading));
    if (!block) throw new Error(`Missing frozen definition ${heading}`);
    const text = block.slice(heading.length).split("\n\nexport { fitSpace")[0].trimEnd();
    const hashes = [text, `export ${text}`].map(value => createHash("sha256").update(value).digest("hex"));
    expect(hashes, heading).toContain(entry.sha256);
  }
});

test("the frozen replay module has no imports or dependency re-exports", async () => {
  const source = await Bun.file("src/legacy-uniform.ts").text();
  expect(source).not.toMatch(/^\s*import\b/m);
  expect(source).not.toMatch(/\bimport\s*\(/);
  expect(source).not.toMatch(/^\s*export\s+(\*|\{).*\bfrom\b/m);
});

test("native metadata matches its historical control fixture and stays immutable", () => {
  const expected = defaults.fields.map(field => Object.fromEntries(Object.entries(field).filter(([key, value]) =>
    ["key", "type", "value", "checked", "min", "max", "step", "options"].includes(key) && value !== null && !(key === "checked" && field.type !== "checkbox"))));
  expect(LEGACY_UNIFORM_FIELDS).toEqual(expected as typeof LEGACY_UNIFORM_FIELDS);
  expect(Object.isFrozen(LEGACY_UNIFORM_FIELDS)).toBe(true);
  expect(LEGACY_UNIFORM_FIELDS.every(field => Object.isFrozen(field) && (!field.options || Object.isFrozen(field.options)))).toBe(true);
});
