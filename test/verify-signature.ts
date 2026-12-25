// Checks an app's code signature without Apple's tools: hashes of the code and resources, and the certificate's signature.
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { $ } from 'bun';

const MACHO_64 = 0xfeedfacf;
const UNIVERSAL = 0xcafebabe;
const LC_CODE_SIGNATURE = 0x1d;
const SUPER_BLOB = 0xfade0cc0;
const CODE_DIRECTORY = 0xfade0c02;
const SHA256 = 2;
// Blob types, and the special slots of a code directory that hash the blob or file.
const BLOB = { codeDirectory: 0, requirements: 2, entitlements: 5, derEntitlements: 7, cms: 0x10000 } as const;
const SLOT = { infoPlist: 1, codeResources: 3 } as const;

const sha256 = (data: Uint8Array) => createHash('sha256').update(data).digest('hex');
const read = (file: string) => Bun.file(file).bytes();

const dataView = (data: Uint8Array) => new DataView(data.buffer, data.byteOffset, data.byteLength);

/** The Mach-O files inside a universal binary, or the binary itself. */
function architectures(binary: Uint8Array): Uint8Array[] {
  const view = dataView(binary);
  if (view.getUint32(0) !== UNIVERSAL) return [binary];
  return Array.from({ length: view.getUint32(4) }, (_, i) => {
    const start = view.getUint32(16 + i * 20);
    return binary.subarray(start, start + view.getUint32(20 + i * 20));
  });
}

function readSignature(binary: Uint8Array) {
  const view = dataView(binary);
  if (view.getUint32(0, true) !== MACHO_64) throw new Error('Not a 64-bit Mach-O');
  let command = 32;
  for (let i = view.getUint32(16, true); i > 0; i--, command += view.getUint32(command + 4, true)) {
    if (view.getUint32(command, true) !== LC_CODE_SIGNATURE) continue;
    const start = view.getUint32(command + 8, true);
    if (view.getUint32(start) !== SUPER_BLOB) throw new Error('No signature blob');
    const blobs = new Map<number, Uint8Array>();
    for (let n = 0; n < view.getUint32(start + 8); n++) {
      const at = start + view.getUint32(start + 16 + n * 8);
      blobs.set(view.getUint32(start + 12 + n * 8), binary.subarray(at, at + view.getUint32(at + 4)));
    }
    return blobs;
  }
  throw new Error('Not signed');
}

/** Verifies every architecture of a binary and returns its identifier and team. */
export async function verifyBinary(file: string, caFile: string, bundle?: string) {
  const [signer, ...others] = await Promise.all(
    architectures(await read(file)).map((binary, i) => verifyArchitecture(binary, `${file}.${i}`, caFile, bundle)),
  );
  if (!signer || !others.every((other) => Bun.deepEquals(other, signer))) throw new Error(`${file}: signed differently`);
  return signer;
}

/** `file` names the binary in errors and the temporary files next to it. */
async function verifyArchitecture(binary: Uint8Array, file: string, caFile: string, bundle?: string) {
  const blobs = readSignature(binary);
  const directory = blobs.get(BLOB.codeDirectory);
  const cms = blobs.get(BLOB.cms);
  if (!directory || !cms) throw new Error(`${file}: incomplete signature`);

  const view = dataView(directory);
  if (view.getUint32(0) !== CODE_DIRECTORY || directory[37] !== SHA256) throw new Error(`${file}: unknown code directory`);
  const hashes = view.getUint32(16);
  const slot = (n: number) => Buffer.from(directory.subarray(hashes + n * 32, hashes + (n + 1) * 32)).toString('hex');
  const text = (at: number) => new TextDecoder().decode(directory.subarray(at, directory.indexOf(0, at)));

  // Every page of the code
  const codeLimit = view.getUint32(32);
  const pageSize = 1 << (directory[39] ?? 0);
  const pages = view.getUint32(28);
  if (pages !== Math.ceil(codeLimit / pageSize)) throw new Error(`${file}: wrong number of pages`);
  for (let n = 0; n < pages; n++) {
    const page = binary.subarray(n * pageSize, Math.min((n + 1) * pageSize, codeLimit));
    if (sha256(page) !== slot(n)) throw new Error(`${file}: page ${n} was changed`);
  }

  // Entitlements and the like, and for a bundle its Info.plist and resource list
  const sealed: [number, Uint8Array | undefined][] = [
    [BLOB.requirements, blobs.get(BLOB.requirements)],
    [BLOB.entitlements, blobs.get(BLOB.entitlements)],
    [BLOB.derEntitlements, blobs.get(BLOB.derEntitlements)],
  ];
  if (bundle) {
    sealed.push([SLOT.infoPlist, await read(`${bundle}/Info.plist`)]);
    sealed.push([SLOT.codeResources, await read(`${bundle}/_CodeSignature/CodeResources`)]);
  }
  for (const [n, data] of sealed) {
    if (!data) continue;
    if (n > view.getUint32(24) || sha256(data) !== slot(-n)) throw new Error(`${file}: slot ${n} does not match`);
  }

  // The certificate's signature over the code directory. The blob has an 8-byte header.
  await Bun.write(`${file}.cms`, cms.slice(8));
  await Bun.write(`${file}.cd`, directory.slice());
  const { exitCode, stderr } =
    await $`openssl cms -verify -binary -inform DER -in ${file}.cms -content ${file}.cd -CAfile ${caFile} -purpose any -out /dev/null`
      .nothrow()
      .quiet();
  await $`rm ${file}.cms ${file}.cd`;
  if (exitCode !== 0) throw new Error(`${file}: ${stderr.toString()}`);

  const team = view.getUint32(48);
  return { identifier: text(view.getUint32(20)), team: team ? text(team) : '' };
}

/** Verifies a bundle: its executable, and that CodeResources lists every file with the right hash. */
export async function verifyBundle(bundle: string, executable: string, caFile: string) {
  const signer = await verifyBinary(path.join(bundle, executable), caFile, bundle);

  const resources = await Bun.file(`${bundle}/_CodeSignature/CodeResources`).text();
  const listed = new Map<string, string>();
  for (const [, name, hash] of resources.matchAll(
    /<key>([^<]+)<\/key>\s*<dict>(?:(?!<\/?dict>)[\s\S])*?<key>hash2<\/key>\s*<data>([^<]+)<\/data>/g,
  )) {
    if (name && hash) listed.set(name, Buffer.from(hash, 'base64').toString('hex'));
  }
  const unlisted = new Set([executable, 'Info.plist', 'PkgInfo', '_CodeSignature/CodeResources']); // sealed elsewhere or optional
  for (const entry of await readdir(bundle, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const name = path.relative(bundle, path.join(entry.parentPath, entry.name));
    const hash = sha256(await read(path.join(bundle, name)));
    if (listed.has(name) ? listed.get(name) !== hash : !unlisted.has(name)) throw new Error(`${name} is not sealed`);
    listed.delete(name);
  }
  if (listed.size > 0) throw new Error(`Missing files: ${[...listed.keys()].join(', ')}`);
  return signer;
}
