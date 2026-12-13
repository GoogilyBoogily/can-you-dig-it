import { expect, test } from "bun:test";
import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from "fflate";
import { extractProfile } from "../src/export";
import { composeProfile, defaultPicks, parseConfig, type ProfileIndex } from "../src/profiles";

test("streaming ZIP descriptors and a large preceding model preserve exact profile bytes", () => {
  const chunks: Uint8Array[] = [];
  const archive = new Zip((error, data) => {
    if (error) throw error;
    chunks.push(data);
  });
  const model = new ZipDeflate("3D/3dmodel.model", { level: 6 });
  archive.add(model);
  for (let index = 0; index < 128; index++) model.push(strToU8(`<triangle id="${index}">${"model geometry".repeat(512)}</triangle>`), index === 127);
  const payload = new Uint8Array([239, 187, 191, ...strToU8('{"filament_density":["1.27"]}')]);
  const profile = new ZipPassThrough("Metadata/project_settings.config");
  archive.add(profile); profile.push(payload, true); archive.end();
  const bytes = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  expect(new DataView(bytes.buffer).getUint16(6, true) & 8).toBe(8);
  expect(extractProfile(bytes)).toEqual(payload);
});

test("every offered catalogue machine keeps an accepted origin-zero profile", async () => {
  const catalogue: ProfileIndex = await Bun.file("profiles/index.json").json();
  for (const machine of catalogue.machines) {
    const profile = composeProfile(catalogue, defaultPicks(catalogue, machine.name));
    expect(() => parseConfig(profile), machine.name).not.toThrow();
  }
});
