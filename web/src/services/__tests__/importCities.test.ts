// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs used by the import script, no types
import { downloadFile, readZipEntry } from '../../../../scripts/geonames-zip.mjs';

const script = new URL('../../../../scripts/import-cities.mjs', import.meta.url).pathname;
const NAME = 'cities1000.txt';
const geoNamesRow = ['1', 'São Paulo', 'Sao Paulo', '', '-23.5475', '-46.63611', 'P', 'PPLA', 'BR', '', '27', '', '', '', '12400232', '', '769', 'America/Sao_Paulo', '2024-01-01'].join('\t');

// A one-file ZIP. Like many ZIP writers, it leaves the sizes in the front header at 0 and puts them in the central directory.
function makeZip(text: string, { method = 8, name = NAME } = {}) {
  const data = Buffer.from(text);
  const stored = method === 8 ? deflateRawSync(data) : data;
  const nameBytes = Buffer.from(name);

  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(8, 6);
  header.writeUInt16LE(method, 8);
  header.writeUInt16LE(nameBytes.length, 26);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(crc32(data), 16);
  central.writeUInt32LE(stored.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + nameBytes.length, 12);
  end.writeUInt32LE(header.length + nameBytes.length + stored.length, 16);

  return Buffer.concat([header, nameBytes, stored, central, nameBytes, end]);
}

let tmp: string;
beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'import-cities-'));
});
afterEach(() => {
  rmSync(tmp, { recursive: true, force: true });
});

describe('readZipEntry', () => {
  it.each([[8, 'deflated'], [0, 'stored']])('reads a file with compression method %i (%s)', (method) => {
    expect(readZipEntry(makeZip(geoNamesRow, { method }), NAME).toString()).toBe(geoNamesRow);
  });

  it('rejects damaged, incomplete and wrong files', () => {
    const damaged = makeZip(geoNamesRow, { method: 0 });
    damaged[50] ^= 1;
    expect(() => readZipEntry(damaged, NAME)).toThrow('damaged');
    expect(() => readZipEntry(makeZip(geoNamesRow).subarray(0, 60), NAME)).toThrow('Not a complete ZIP');
    expect(() => readZipEntry(Buffer.from('<html>Error</html>'), NAME)).toThrow('Not a complete ZIP');
    expect(() => readZipEntry(makeZip(geoNamesRow, { name: 'other.txt' }), NAME)).toThrow('Could not find');
  });
});

describe('downloadFile', () => {
  async function download(status: number, cutOff = false) {
    const server = createServer((_, res) => {
      if (!cutOff) return res.writeHead(status).end('body');
      res.writeHead(status, { 'Content-Length': '1000' });
      res.write('body', () => res.destroy());
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      await downloadFile(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, join(tmp, 'out.zip'));
    } finally {
      server.close();
    }
  }

  it('saves a successful download', async () => {
    await download(200);
    expect(readFileSync(join(tmp, 'out.zip'), 'utf8')).toBe('body');
  });

  it('fails on an HTTP error or a cut-off download, and leaves no file behind', async () => {
    await expect(download(503)).rejects.toThrow('HTTP 503');
    await expect(download(200, true)).rejects.toThrow();
    expect(existsSync(join(tmp, 'out.zip'))).toBe(false);
  });
});

describe('import-cities without unzip', () => {
  // An empty PATH hides unzip; a ZIP that is already there skips the download.
  const run = (zip: Buffer) => {
    writeFileSync(join(tmp, 'cities1000.zip'), zip);
    return spawnSync(process.execPath, [script], { cwd: tmp, env: { PATH: '' }, encoding: 'utf8' });
  };

  it('writes the SQL and prints the next steps in order', () => {
    const result = run(makeZip(geoNamesRow));
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(readFileSync(join(tmp, 'data/cities-import.sql'), 'utf8')).toContain("('São Paulo', 'BR', 12400232, -23.5475, -46.63611)");
    expect(result.stdout).toMatch(/fetch:sitelinks[\s\S]*generate:local-cities/);
  });

  it('stops on a bad ZIP without writing anything', () => {
    const result = run(Buffer.from('<html>Error</html>'));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Delete it and run again');
    expect(existsSync(join(tmp, 'data'))).toBe(false);
    expect(existsSync(join(tmp, NAME))).toBe(false);
  });
});
