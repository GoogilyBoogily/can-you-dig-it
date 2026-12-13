import { deflateSync, strToU8 } from "fflate";

/** Independent small ZIP encoder for reader boundaries the production writer does not emit. */
export function inspectionZip(members: Record<string, Uint8Array>, options: { streaming?: boolean; signature?: boolean; wide?: boolean; stored?: boolean; tail?: Uint8Array; truncate?: boolean; lieAboutSize?: boolean; compressedModel?: Uint8Array } = {}): Uint8Array {
  const local: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  const checksum = (data: Uint8Array) => {
    let value = 0xffffffff;
    for (const byte of data) { value ^= byte; for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1; }
    return (value ^ 0xffffffff) >>> 0;
  };
  const join = (pieces: Uint8Array[]) => { const result = new Uint8Array(pieces.reduce((total,piece) => total + piece.length,0)); let position = 0; for (const piece of pieces) { result.set(piece,position); position += piece.length; } return result; };
  for (const [name, data] of Object.entries(members)) {
    const filename = strToU8(name), flags = 0x800 | (options.streaming ? 8 : 0), check = checksum(data), declared = options.lieAboutSize && name.endsWith(".model") ? 1 : data.length;
    let compressed = name.endsWith(".model") && options.compressedModel ? options.compressedModel : options.stored ? data : deflateSync(data);
    if (options.truncate) compressed = compressed.slice(0,-1);
    if (options.tail) compressed = join([compressed, options.tail]);
    const extraLength = options.wide ? 20 : 0, header = new Uint8Array(30 + filename.length + extraLength), view = new DataView(header.buffer);
    view.setUint32(0,0x04034b50,true); view.setUint16(4,options.wide ? 45 : 20,true); view.setUint16(6,flags,true); view.setUint16(8,options.stored ? 0 : 8,true);
    view.setUint32(14,options.streaming ? 0 : check,true); view.setUint32(18,options.wide ? 0xffffffff : options.streaming ? 0 : compressed.length,true); view.setUint32(22,options.wide ? 0xffffffff : options.streaming ? 0 : declared,true);
    view.setUint16(26,filename.length,true); view.setUint16(28,extraLength,true); header.set(filename,30);
    if (options.wide) { const start = 30 + filename.length; view.setUint16(start,1,true); view.setUint16(start+2,16,true); view.setBigUint64(start+4,BigInt(declared),true); view.setBigUint64(start+12,BigInt(compressed.length),true); }
    const descriptor = new Uint8Array(options.streaming ? (options.wide ? 20 : 12) + (options.signature === false ? 0 : 4) : 0);
    if (options.streaming) {
      const descriptorView = new DataView(descriptor.buffer), start = options.signature === false ? 0 : 4;
      if (start) descriptorView.setUint32(0,0x08074b50,true);
      descriptorView.setUint32(start,check,true);
      if (options.wide) { descriptorView.setBigUint64(start+4,BigInt(compressed.length),true); descriptorView.setBigUint64(start+12,BigInt(declared),true); }
      else { descriptorView.setUint32(start+4,compressed.length,true); descriptorView.setUint32(start+8,declared,true); }
    }
    const directory = new Uint8Array(46 + filename.length + (options.wide ? 28 : 0)), directoryView = new DataView(directory.buffer);
    directoryView.setUint32(0,0x02014b50,true); directoryView.setUint16(4,options.wide ? 45 : 20,true); directoryView.setUint16(6,options.wide ? 45 : 20,true); directoryView.setUint16(8,flags,true); directoryView.setUint16(10,options.stored ? 0 : 8,true);
    directoryView.setUint32(16,check,true); directoryView.setUint32(20,options.wide ? 0xffffffff : compressed.length,true); directoryView.setUint32(24,options.wide ? 0xffffffff : declared,true); directoryView.setUint16(28,filename.length,true); directoryView.setUint16(30,options.wide ? 28 : 0,true); directoryView.setUint32(42,options.wide ? 0xffffffff : offset,true); directory.set(filename,46);
    if (options.wide) { const start = 46 + filename.length; directoryView.setUint16(start,1,true); directoryView.setUint16(start+2,24,true); directoryView.setBigUint64(start+4,BigInt(declared),true); directoryView.setBigUint64(start+12,BigInt(compressed.length),true); directoryView.setBigUint64(start+20,BigInt(offset),true); }
    local.push(header,compressed,descriptor); central.push(directory); offset += header.length + compressed.length + descriptor.length;
  }
  const directory = join(central), count = central.length, ending = new Uint8Array(22), endView = new DataView(ending.buffer);
  endView.setUint32(0,0x06054b50,true); endView.setUint16(8,options.wide ? 65535 : count,true); endView.setUint16(10,options.wide ? 65535 : count,true); endView.setUint32(12,options.wide ? 0xffffffff : directory.length,true); endView.setUint32(16,options.wide ? 0xffffffff : offset,true);
  if (!options.wide) return join([...local,directory,ending]);
  const wideEnd = new Uint8Array(56), wideView = new DataView(wideEnd.buffer), locator = new Uint8Array(20), locatorView = new DataView(locator.buffer);
  wideView.setUint32(0,0x06064b50,true); wideView.setBigUint64(4,44n,true); wideView.setUint16(12,45,true); wideView.setUint16(14,45,true); wideView.setBigUint64(24,BigInt(count),true); wideView.setBigUint64(32,BigInt(count),true); wideView.setBigUint64(40,BigInt(directory.length),true); wideView.setBigUint64(48,BigInt(offset),true);
  locatorView.setUint32(0,0x07064b50,true); locatorView.setBigUint64(8,BigInt(offset+directory.length),true); locatorView.setUint32(16,1,true);
  return join([...local,directory,wideEnd,locator,ending]);
}
