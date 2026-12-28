// Downloading and unzipping the GeoNames dump, used by import-cities.
import fs from 'node:fs';
import zlib from 'node:zlib';

// Writes dest only after the whole file arrived, so a failed download never leaves a file that the next run would reuse.
export async function downloadFile(url, dest) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download of ${url} failed: HTTP ${response.status}`);
  fs.writeFileSync(dest, Buffer.from(await response.arrayBuffer()));
}

// Returns the contents of one file in a ZIP. Sizes come from the central directory at the end of the ZIP, because the
// header in front of each file may leave them at 0.
export function readZipEntry(zip, name) {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end === -1 || end + 22 > zip.length) throw new Error('Not a complete ZIP file');

  const entryCount = zip.readUInt16LE(end + 10);
  let entry = zip.readUInt32LE(end + 16);
  for (let i = 0; i < entryCount; i++) {
    const nameLength = zip.readUInt16LE(entry + 28);
    if (zip.toString('utf8', entry + 46, entry + 46 + nameLength) !== name) {
      entry += 46 + nameLength + zip.readUInt16LE(entry + 30) + zip.readUInt16LE(entry + 32);
      continue;
    }

    const method = zip.readUInt16LE(entry + 10);
    const crc = zip.readUInt32LE(entry + 16);
    const compressedSize = zip.readUInt32LE(entry + 20);
    const header = zip.readUInt32LE(entry + 42);
    const start = header + 30 + zip.readUInt16LE(header + 26) + zip.readUInt16LE(header + 28);
    const stored = zip.subarray(start, start + compressedSize);

    if (method !== 0 && method !== 8) throw new Error(`Unsupported compression method: ${method}`);
    // ZIP files hold raw deflate data, without the zlib header that inflateSync expects.
    const data = method === 8 ? zlib.inflateRawSync(stored) : stored;
    if (zlib.crc32(data) !== crc) throw new Error(`${name} is damaged in the ZIP file`);
    return data;
  }
  throw new Error(`Could not find ${name} in the ZIP file`);
}
