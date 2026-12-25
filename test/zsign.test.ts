// Runs the real zsign.wasm on the in-memory file system the page uses. Needs `bun run build:wasm`.
import { describe, expect, test } from 'bun:test';
import { MemoryDirectory, MemoryFile } from '../src/zsign/fs.ts';
import { LogParser, type LogLine } from '../src/zsign/log.ts';
import { runWasi } from '../src/zsign/wasi.ts';

const read = (path: string) => Bun.file(new URL(path, import.meta.url)).bytes();
const module = await WebAssembly.compile(await read('../src/zsign/zsign.wasm'));
const machO = await read('../zsign/test/dylib/bin/demo1.dylib');
const dylib = await read('../zsign/test/dylib/bin/demo2.dylib');

async function zsign(args: string[], files: Record<string, Uint8Array | string>) {
  const root = new MemoryDirectory();
  root.createDirectory('tmp');
  root.createDirectory('out');
  for (const [path, data] of Object.entries(files)) {
    root.add(path, MemoryFile.from(typeof data === 'string' ? new TextEncoder().encode(data) : data));
  }
  const lines: LogLine[] = [];
  const log = new LogParser((line) => lines.push(line));
  const code = await runWasi(module, { args: ['zsign', ...args], root, onOutput: (bytes) => log.push(bytes) });
  log.end();

  const out = root.get('out');
  const signed = out instanceof MemoryDirectory ? out.get('signed.ipa') : undefined;
  const ipa = signed instanceof MemoryFile ? new Uint8Array(await new Blob(signed.parts()).arrayBuffer()) : undefined;
  return { code, lines, text: lines.map((line) => line.text).join('\n'), ipa };
}

const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>com.example.demo</string>
<key>CFBundleExecutable</key><string>Demo</string>
<key>CFBundleName</key><string>Demo</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
</dict></plist>`;
const app = {
  '/in/Payload/Demo.app/Info.plist': infoPlist,
  '/in/Payload/Demo.app/Demo': machO,
  '/in/Payload/Demo.app/big.bin': new Uint8Array(3_000_000).fill(7), // spans several memory chunks
};

describe('zsign.wasm', () => {
  test('prints its version', async () => {
    const { code, text } = await zsign(['-v'], {});
    expect(code).toBe(0);
    expect(text).toMatch(/^version: \w+-wasi$/);
  });

  test('packs an app and signs the resulting IPA again with changes', async () => {
    const first = await zsign(['-a', '-o', '/out/signed.ipa', '/in'], app);
    expect(first.text).toContain('Signed OK!');
    expect(first.code).toBe(0);
    if (!first.ipa) throw new Error('No IPA');
    expect(first.ipa.length).toBeGreaterThan(3_000_000); // not compressed by default

    const second = await zsign(
      ['-a', '-z', '6', '-b', 'com.example.new', '-n', 'Приложение', '-l', '/dylib/Extra.dylib', '-o', '/out/signed.ipa', '/app.ipa'],
      { '/app.ipa': first.ipa, '/dylib/Extra.dylib': dylib },
    );
    expect(second.text).toContain('com.example.demo -> com.example.new');
    expect(second.text).toContain('Demo -> Приложение');
    expect(second.text).toContain('InjectDylib');
    expect(second.lines.at(-1)?.text).toContain('Done.');
    expect(second.code).toBe(0);
    if (!second.ipa) throw new Error('No IPA');
    expect(second.ipa.length).toBeLessThan(first.ipa.length);
  });

  test('refuses a broken key and writes nothing', async () => {
    const { code, lines, ipa } = await zsign(
      ['-k', '/key.p12', '-p', 'secret', '-m', '/a.mobileprovision', '-o', '/out/signed.ipa', '/in'],
      { ...app, '/key.p12': 'not a key', '/a.mobileprovision': 'not a profile' },
    );
    expect(code).not.toBe(0);
    expect(ipa).toBeUndefined();
    expect(lines.some((line) => line.level === 'error')).toBe(true);
  });
});
