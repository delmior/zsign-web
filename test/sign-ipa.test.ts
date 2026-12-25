// Signs a real IPA with `bun cli/zsign.ts`, as a user would, and verifies the result.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { $ } from 'bun';
import { verifyBinary, verifyBundle } from './verify-signature.ts';

const project = path.join(import.meta.dir, '..');
const demo = path.join(import.meta.dir, 'fixtures/demo.ipa');
const dylib = path.join(import.meta.dir, 'fixtures/Inject.dylib');
let dir = '';
let ca = '';

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'zsign-wasm-'));
  ca = path.join(dir, 'ca.pem');
  await $`${project}/scripts/test-identity.sh ${dir}`.quiet();
});
afterAll(() => rm(dir, { recursive: true }));

async function zsign(...args: string[]) {
  const { exitCode, stdout } = await $`bun ${project}/cli/zsign.ts ${args}`.cwd(dir).nothrow().quiet();
  return { exitCode, output: stdout.toString() };
}
const credentials = (password: string) => ['-k', 'dev.p12', '-p', password, '-m', 'dev.mobileprovision'];

describe('signing an IPA', () => {
  test('with a certificate, a new ID and name, and an injected dylib', async () => {
    const { exitCode, output } = await zsign(
      ...credentials('123456'),
      ...['-b', 'com.example.new', '-n', 'New Name', '-l', dylib, '-z', '6', '-o', 'signed.ipa', demo],
    );
    expect(output).toContain('Signed OK!');
    expect(exitCode).toBe(0);

    await $`unzip -q signed.ipa -d signed`.cwd(dir);
    const app = path.join(dir, 'signed/Payload/Demo.app');
    const team = 'TESTTEAM01';
    expect(await verifyBundle(app, 'Demo', ca)).toEqual({ identifier: 'com.example.new', team });
    expect(await verifyBundle(`${app}/PlugIns/Ext.appex`, 'Ext', ca)).toEqual({ identifier: 'com.example.new.ext', team });
    expect(await verifyBundle(`${app}/Frameworks/Foo.framework`, 'Foo', ca)).toEqual({ identifier: 'com.example.foo', team });
    expect(await verifyBinary(`${app}/Inject.dylib`, ca)).toEqual({ identifier: 'Inject.dylib', team });

    const profile = await Bun.file(`${app}/embedded.mobileprovision`).bytes();
    expect(profile).toEqual(await Bun.file(`${dir}/dev.mobileprovision`).bytes());
    const demoBinary = Buffer.from(await Bun.file(`${app}/Demo`).bytes());
    expect(demoBinary.includes('@executable_path/Inject.dylib')).toBe(true);
    if (process.platform === 'darwin') await $`codesign --verify --deep --strict ${app}`.quiet();

    // The checks above mean something only if they notice changes.
    await Bun.write(`${app}/readme.txt`, 'changed');
    await expect(verifyBundle(app, 'Demo', ca)).rejects.toThrow('readme.txt is not sealed');
    demoBinary.writeUInt8(demoBinary.readUInt8(5000) ^ 1, 5000);
    await Bun.write(`${app}/Demo`, demoBinary);
    await expect(verifyBinary(`${app}/Demo`, ca)).rejects.toThrow('page 1 was changed');
  });

  test('is refused with a wrong password', async () => {
    const { exitCode, output } = await zsign(...credentials('wrong'), '-o', 'refused.ipa', demo);
    expect(output).toContain('correct file and password');
    expect(exitCode).not.toBe(0);
    expect(await Bun.file(`${dir}/refused.ipa`).exists()).toBe(false);
  });
});
