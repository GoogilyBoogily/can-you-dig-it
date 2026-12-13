import { expect, test } from "bun:test";
import { Zip, ZipDeflate, ZipPassThrough, strToU8, zipSync, unzipSync } from "fflate";
import { extractProfile } from "../src/export";

const profileName = "Metadata/project_settings.config";
const settings = strToU8('{"filament_density":["1.27"]}');

function descriptorArchive(compression: "stored" | "deflate", attachment?: Uint8Array) {
  const chunks: Uint8Array[] = [];
  const archive = new Zip((error, data) => { if (error) throw error; chunks.push(data); });
  if (attachment) {
    const nested = new ZipPassThrough("Auxiliaries/other.3mf");
    archive.add(nested); nested.push(attachment, true);
  }
  const profile = compression === "stored" ? new ZipPassThrough(profileName) : new ZipDeflate(profileName);
  archive.add(profile); profile.push(settings, true); archive.end();
  const bytes = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

test("embedded archives cannot shadow the outer project's selected settings", () => {
  const embedded = zipSync({ [profileName]: strToU8('{"filament_density":["9.99"]}'), "padding.bin": new Uint8Array(4096) }, { level: 0 });
  const archive = descriptorArchive("stored", embedded);
  expect(unzipSync(archive, { filter: file => file.name === profileName })[profileName]).toEqual(settings);
  expect(extractProfile(archive)).toEqual(settings);
});

test("a deflated profile with a data descriptor preserves every original byte", () => {
  const archive = descriptorArchive("deflate");
  expect(new DataView(archive.buffer).getUint16(6, true) & 8).toBe(8);
  expect(extractProfile(archive)).toEqual(settings);
});

test("excessive input after the DEFLATE end is rejected before repeated empty-buffer growth", () => {
  const archive = zipSync({ [profileName]: settings }, { level: 6 });
  const originalHeader = new DataView(archive.buffer);
  const compressedSize = originalHeader.getUint32(18, true);
  const dataStart = 30 + originalHeader.getUint16(26, true) + originalHeader.getUint16(28, true);
  const padding = new Uint8Array(256 * 1024);
  const centralStart = dataStart + compressedSize;
  const padded = new Uint8Array(archive.length + padding.length);
  padded.set(archive.subarray(0, centralStart));
  padded.set(padding, centralStart);
  padded.set(archive.subarray(centralStart), centralStart + padding.length);
  const header = new DataView(padded.buffer);
  header.setUint32(18, compressedSize + padding.length, true);
  header.setUint32(centralStart + padding.length + 20, compressedSize + padding.length, true);
  header.setUint32(padded.length - 22 + 16, centralStart + padding.length, true);
  expect(() => extractProfile(padded)).toThrow(/padding|malformed/);
});

test("duplicate central-directory profiles are rejected as ambiguous", () => {
  const chunks: Uint8Array[] = [];
  const archive = new Zip((error, data) => { if (error) throw error; chunks.push(data); });
  for (const content of [settings, strToU8('{"different":true}')]) {
    const profile = new ZipPassThrough(profileName);
    archive.add(profile); profile.push(content, true);
  }
  archive.end();
  const bytes = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  expect(() => extractProfile(bytes)).toThrow(/ambiguous.*multiple profile entries/);
});

test("invalid DEFLATE errors identify the profile being imported", () => {
  const archive = zipSync({ [profileName]: settings }, { level: 6 });
  const header = new DataView(archive.buffer);
  const dataStart = 30 + header.getUint16(26, true) + header.getUint16(28, true);
  archive[dataStart] = 7; // Reserved DEFLATE block type.
  expect(() => extractProfile(archive)).toThrow(`${profileName} could not be decompressed:`);
});

for (const includeSizes of [false, true]) {
  test(`ZIP64 end records and central local-header offsets preserve raw bytes, sizes=${includeSizes}`, () => {
    const original = zipSync({ [profileName]: settings }, { level: 0 });
    const originalHeader = new DataView(original.buffer);
    const directoryStart = originalHeader.getUint32(original.length - 6, true);
    const originalDirectorySize = original.length - 22 - directoryStart;
    const extraLength = 4 + 8 + (includeSizes ? 16 : 0);
    const directorySize = originalDirectorySize + extraLength;
    const zip64End = directoryStart + directorySize;
    const bytes = new Uint8Array(zip64End + 56 + 20 + 22);
    const header = new DataView(bytes.buffer);
    bytes.set(original.subarray(0, original.length - 22));
    header.setUint16(directoryStart + 30, extraLength, true);
    header.setUint32(directoryStart + 42, 0xffffffff, true);
    const extraStart = directoryStart + originalDirectorySize;
    header.setUint16(extraStart, 1, true);
    header.setUint16(extraStart + 2, extraLength - 4, true);
    let offsetField = extraStart + 4;
    if (includeSizes) {
      header.setUint32(directoryStart + 20, 0xffffffff, true);
      header.setUint32(directoryStart + 24, 0xffffffff, true);
      header.setBigUint64(offsetField, BigInt(settings.length), true);
      header.setBigUint64(offsetField + 8, BigInt(settings.length), true);
      offsetField += 16;
    }
    header.setBigUint64(offsetField, 0n, true);
    header.setUint32(zip64End, 0x06064b50, true);
    header.setBigUint64(zip64End + 4, 44n, true);
    header.setUint16(zip64End + 12, 45, true);
    header.setUint16(zip64End + 14, 45, true);
    header.setBigUint64(zip64End + 24, 1n, true);
    header.setBigUint64(zip64End + 32, 1n, true);
    header.setBigUint64(zip64End + 40, BigInt(directorySize), true);
    header.setBigUint64(zip64End + 48, BigInt(directoryStart), true);
    const locator = zip64End + 56;
    header.setUint32(locator, 0x07064b50, true);
    header.setBigUint64(locator + 8, BigInt(zip64End), true);
    header.setUint32(locator + 16, 1, true);
    const end = locator + 20;
    bytes.set(original.subarray(original.length - 22), end);
    header.setUint16(end + 8, 0xffff, true);
    header.setUint16(end + 10, 0xffff, true);
    header.setUint32(end + 12, 0xffffffff, true);
    header.setUint32(end + 16, 0xffffffff, true);
    expect(unzipSync(bytes)[profileName]).toEqual(settings);
    expect(extractProfile(bytes)).toEqual(settings);
  });
}
