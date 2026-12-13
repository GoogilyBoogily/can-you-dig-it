import { expect, test } from "bun:test";
import { strToU8, zipSync } from "fflate";
import { extractProfile } from "../src/export";
import { bedFromConfig, parseConfig } from "../src/profiles";

function forgedProfile(payload: Uint8Array, compression: 0 | 6, changeLocalHeader: boolean) {
  const archive = zipSync({ "Metadata/project_settings.config": payload }, { level: compression });
  const bytes = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  let centralFound = false;
  for (let index = 0; index <= archive.length - 46; index++) if (bytes.getUint32(index, true) === 0x02014b50) {
    bytes.setUint32(index + 24, 100, true); centralFound = true; break;
  }
  if (!centralFound) throw new Error("Fixture is missing its ZIP central directory");
  if (changeLocalHeader) {
    expect(bytes.getUint32(0, true)).toBe(0x04034b50);
    bytes.setUint32(22, 100, true);
  }
  return archive;
}

for (const compression of [0, 6] as const) for (const localHeader of [false, true]) {
  test(`actual profile size is bounded despite forged ZIP sizes: compression${compression},local${localHeader}`, () => {
    const payload = strToU8(JSON.stringify({ notes: " ".repeat(4_010_000) }));
    expect(() => extractProfile(forgedProfile(payload, compression, localHeader))).toThrow("4 MB");
  });
  test(`forged compressed sizes cannot truncate valid profile bytes: compression${compression},local${localHeader}`, () => {
    const payload = strToU8(JSON.stringify({ filament_density: ["1.27"], notes: "abc".repeat(800) }));
    expect(extractProfile(forgedProfile(payload, compression, localHeader))).toEqual(payload);
  });
}

test("profile extraction keeps the strict actual-byte boundary and skips unrelated large members", () => {
  const payload = new Uint8Array(3_999_999).fill(32);
  expect(extractProfile(zipSync({ "Metadata/project_settings.config": payload }, { level: 6 }))).toEqual(payload);
  expect(() => extractProfile(zipSync({ "Metadata/project_settings.config": new Uint8Array(4_000_000) }, { level: 6 }))).toThrow("4 MB");
  const profile = new Uint8Array([239, 187, 191, ...strToU8('{"filament_density":["1.27"]}')]);
  expect(extractProfile(zipSync({ "unrelated.bin": new Uint8Array(5_000_000), "Metadata/project_settings.config": profile }, { level: 6 }))).toEqual(profile);
});

for (const area of [
  ["20x20", "240x20", "240x240", "20x240"],
  ["20x0", "240x0", "240x240", "20x240"],
  ["0x20", "240x20", "240x240", "0x240"],
  ["-20x-20", "240x-20", "240x240", "-20x240"],
]) test(`declared shifted printable regions are rejected at profile validation: ${JSON.stringify(area)}`, () => {
  const profile = strToU8(JSON.stringify({ printable_area: area, printable_height: "256" }));
  expect(() => parseConfig(profile)).toThrow(/origin|shifted|0x0/);
  expect(() => bedFromConfig(profile)).toThrow(/origin|shifted|0x0/);
});

test("partial profile objects and supported origin-zero beds retain their existing behavior", () => {
  expect(parseConfig(strToU8('{"filament_density":["1.27"]}'))).toEqual({ filament_density: ["1.27"] });
  for (const area of [["0x0", "256x0", "256x256", "0x256"], ["256x256", "256x0", "0x0", "0x256", "256x256"]]) {
    const profile = strToU8(JSON.stringify({ printable_area: area, printable_height: "256" }));
    expect(bedFromConfig(profile)).toEqual([256, 256, 256]);
  }
});
