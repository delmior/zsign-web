// zsign.wasm as a command line tool: bun cli/zsign.ts [zsign options]
import { writeSync } from 'node:fs';
import { MemoryDirectory, type Node } from '../src/zsign/fs.ts';
import { runWasi } from '../src/zsign/wasi.ts';
import { HostDirectory } from './host-fs.ts';

const TEMP = '.zsign-memory';

/** The computer's files, plus a directory in memory for unpacking, like the browser has. */
class Root extends HostDirectory {
  readonly #temp = new MemoryDirectory();
  override get(name: string): Node | undefined {
    return name === TEMP ? this.#temp : super.get(name);
  }
}

const wasm = Bun.file(new URL('../src/zsign/zsign.wasm', import.meta.url));
if (!(await wasm.exists())) {
  console.error('zsign.wasm is not built yet, run: bun run build:wasm');
  process.exit(1);
}
const code = await runWasi(await WebAssembly.compile(await wasm.arrayBuffer()), {
  // An explicit -t comes later and wins.
  args: ['zsign', '-t', `/${TEMP}`, ...process.argv.slice(2)],
  env: { PWD: process.cwd() },
  root: new Root('/'),
  onOutput(bytes, fd) {
    for (let done = 0; done < bytes.length; ) done += writeSync(fd, bytes, done);
  },
});
process.exitCode = code & 0xff;
