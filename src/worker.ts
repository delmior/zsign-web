import { OUTPUT_PATH, type SignJob, type WorkerMessage } from './job.ts';
import { BlobFile } from './zsign/blob-file.ts';
import { MemoryDirectory, MemoryFile } from './zsign/fs.ts';
import { LogParser } from './zsign/log.ts';
import { runWasi } from './zsign/wasi.ts';

const post = (message: WorkerMessage) => self.postMessage(message);

self.onmessage = async ({ data: job }: MessageEvent<SignJob>) => {
  try {
    post(await sign(job));
  } catch (error) {
    post({ type: 'crashed', message: error instanceof Error ? error.message : String(error) });
  }
};

async function sign({ args, ipa, files }: SignJob): Promise<WorkerMessage> {
  const module = await WebAssembly.compileStreaming(fetch(new URL('./zsign/zsign.wasm', import.meta.url)));
  const root = new MemoryDirectory();
  root.createDirectory('tmp');
  root.createDirectory('out');
  // The IPA stays on disk and is read in pieces. zsign opens Mach-O files for writing, so the rest is copied in.
  root.add(ipa.path, new BlobFile(ipa.data));
  for (const { path, data } of files) root.add(path, MemoryFile.from(new Uint8Array(await data.arrayBuffer())));

  const log = new LogParser((line) => post({ type: 'log', line }));
  const code = await runWasi(module, { args: ['zsign', ...args], root, onOutput: (bytes) => log.push(bytes) });
  log.end();

  const out = root.get('out');
  const signed = out instanceof MemoryDirectory ? out.get(OUTPUT_PATH.replace('/out/', '')) : undefined;
  if (code !== 0 || !(signed instanceof MemoryFile)) return { type: 'exited', code };
  return { type: 'signed', ipa: new Blob(signed.parts(), { type: 'application/octet-stream' }) };
}
