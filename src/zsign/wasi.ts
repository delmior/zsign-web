// Minimal WASI preview 1 host: exactly the functions zsign.wasm imports.
import { Errno, fail, FsError, type Directory, type File, type Node } from './fs.ts';

const SUCCESS = 0;
const FILE_TYPE = { terminal: 2, directory: 3, file: 4 } as const;
const OPEN = { create: 1, directory: 2, exclusive: 4, truncate: 8 } as const;
const APPEND = 1;
const ROOT_FD = 3;

interface Terminal {
  readonly kind: 'terminal';
  readonly id: 0;
  readonly size: 0;
  readonly mtime: 0;
}
const terminal: Terminal = { kind: 'terminal', id: 0, size: 0, mtime: 0 };

interface Descriptor<T extends Node | Terminal = Node | Terminal> {
  readonly node: T;
  position: number;
  flags: number;
}

class Exit extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}

export interface WasiOptions {
  /** Command line, starting with the program name. */
  args: readonly string[];
  env?: Readonly<Record<string, string>>;
  /** Becomes "/". */
  root: Directory;
  /** Receives stdout (1) and stderr (2). The bytes are only valid during the call. */
  onOutput: (bytes: Uint8Array, fd: number) => void;
}

/** Runs a WASI command to its end and returns the exit code. */
export async function runWasi(module: WebAssembly.Module, options: WasiOptions): Promise<number> {
  let memory: WebAssembly.Memory | undefined;
  const instance = await WebAssembly.instantiate(module, {
    wasi_snapshot_preview1: createImports(options, () => (memory ?? fail(Errno.INVAL)).buffer),
  });
  const { memory: exported, _start: start } = instance.exports;
  if (!(exported instanceof WebAssembly.Memory) || typeof start !== 'function') throw new Error('Not a WASI command');
  memory = exported;
  try {
    start();
    return 0;
  } catch (error) {
    if (error instanceof Exit) return error.code;
    throw error;
  }
}

function createImports({ args, env = {}, root, onOutput }: WasiOptions, buffer: () => ArrayBuffer) {
  const open = (node: Node | Terminal, flags = 0): Descriptor => ({ node, position: 0, flags });
  const fds: (Descriptor | undefined)[] = [open(terminal), open(terminal), open(terminal), open(root)];

  // Memory can grow (and detach its buffer) between calls, so views are made on demand.
  const view = () => new DataView(buffer());
  const bytes = (ptr: number, len: number) => new Uint8Array(buffer(), ptr >>> 0, len >>> 0);
  const u32 = (ptr: number, value: number) => view().setUint32(ptr >>> 0, value, true);
  const u64 = (ptr: number, value: number | bigint) => view().setBigUint64(ptr >>> 0, BigInt(value), true);
  const text = (ptr: number, len: number) => new TextDecoder().decode(bytes(ptr, len));

  const descriptor = (fd: number) => fds[fd] ?? fail(Errno.BADF);
  const directory = (fd: number): Directory => {
    const { node } = descriptor(fd);
    return node.kind === 'directory' ? node : fail(Errno.NOTDIR);
  };
  const file = (fd: number): File => {
    const { node } = descriptor(fd);
    if (node.kind === 'directory') fail(Errno.ISDIR);
    return node.kind === 'file' ? node : fail(Errno.SPIPE);
  };

  /** The directory a path leads to and the last name in it, which is "" for the starting directory itself. */
  const locate = (fd: number, ptr: number, len: number): [Directory, string] => {
    const names: string[] = [];
    for (const part of text(ptr, len).split('/')) {
      if (part === '..') names.pop();
      else if (part && part !== '.') names.push(part);
    }
    const last = names.pop() ?? '';
    let dir = directory(fd);
    for (const name of names) {
      const next = dir.get(name) ?? fail(Errno.NOENT);
      dir = next.kind === 'directory' ? next : fail(Errno.NOTDIR);
    }
    return [dir, last];
  };
  const find = (fd: number, ptr: number, len: number): Node => {
    const [dir, name] = locate(fd, ptr, len);
    return name ? (dir.get(name) ?? fail(Errno.NOENT)) : dir;
  };

  const vectors = (ptr: number, count: number) =>
    Array.from({ length: count }, (_, i) => {
      const at = (ptr >>> 0) + i * 8;
      return bytes(view().getUint32(at, true), view().getUint32(at + 4, true));
    });
  const read = (source: File, iovs: number, count: number, position: number) => {
    let total = 0;
    for (const target of vectors(iovs, count)) {
      const n = source.read(target, position + total);
      total += n;
      if (n < target.length) break;
    }
    return total;
  };
  const write = (target: File, iovs: number, count: number, position: number) => {
    let total = 0;
    for (const source of vectors(iovs, count)) {
      target.write(source, position + total);
      total += source.length;
    }
    return total;
  };

  const strings = (list: readonly string[]) => {
    const encoded = list.map((s) => new TextEncoder().encode(`${s}\0`));
    return {
      sizes(countPtr: number, sizePtr: number) {
        u32(countPtr, encoded.length);
        u32(sizePtr, encoded.reduce((total, s) => total + s.length, 0));
      },
      get(pointers: number, target: number) {
        for (const [i, s] of encoded.entries()) {
          u32(pointers + i * 4, target);
          bytes(target, s.length).set(s);
          target += s.length;
        }
      },
    };
  };
  const argv = strings(args);
  const environ = strings(Object.entries(env).map(([name, value]) => `${name}=${value}`));

  const writeStat = (node: Node | Terminal, ptr: number) => {
    bytes(ptr, 64).fill(0);
    u64(ptr + 8, node.id);
    view().setUint8(ptr + 16, FILE_TYPE[node.kind]);
    u64(ptr + 24, 1);
    u64(ptr + 32, node.size);
    for (const at of [40, 48, 56]) u64(ptr + at, BigInt(Math.floor(node.mtime)) * 1_000_000n);
  };

  return {
    args_sizes_get: call(argv.sizes),
    args_get: call(argv.get),
    environ_sizes_get: call(environ.sizes),
    environ_get: call(environ.get),
    clock_time_get: call((id: number, _precision: bigint, out: number) => {
      u64(out, id === 0 ? BigInt(Date.now()) * 1_000_000n : BigInt(Math.round(performance.now() * 1e6)));
    }),
    random_get: call((ptr: number, len: number) => {
      // getRandomValues gives at most 64 KB at a time.
      for (let at = 0; at < len; at += 65536) crypto.getRandomValues(bytes(ptr + at, Math.min(65536, len - at)));
    }),
    proc_exit: (code: number) => {
      throw new Exit(code);
    },
    poll_oneoff: () => Errno.NOSYS,
    sock_recv: () => Errno.NOSYS,
    sock_send: () => Errno.NOSYS,

    fd_prestat_get: call((fd: number, out: number) => {
      if (fd !== ROOT_FD) return Errno.BADF;
      u32(out, 0);
      u32(out + 4, 1);
    }),
    fd_prestat_dir_name: call((fd: number, ptr: number) => {
      if (fd !== ROOT_FD) return Errno.BADF;
      bytes(ptr, 1).set([0x2f]); // "/"
    }),
    fd_close: call((fd: number) => {
      const { node } = descriptor(fd);
      fds[fd] = undefined;
      if (node.kind === 'file') node.close?.();
    }),
    fd_fdstat_get: call((fd: number, out: number) => {
      const { node, flags } = descriptor(fd);
      bytes(out, 24).fill(0);
      view().setUint8(out, FILE_TYPE[node.kind]);
      view().setUint16(out + 2, flags, true);
      // A character device that can't seek is a terminal: output is flushed line by line.
      const rights = node.kind === 'terminal' ? 0xff_ffffn & ~0x24n : 0x3fff_ffffn;
      u64(out + 8, rights);
      u64(out + 16, rights);
    }),
    fd_fdstat_set_flags: call((fd: number, flags: number) => {
      descriptor(fd).flags = flags;
    }),
    fd_filestat_get: call((fd: number, out: number) => writeStat(descriptor(fd).node, out)),
    fd_seek: call((fd: number, offset: bigint, whence: number, out: number) => {
      const { size } = file(fd);
      const d = descriptor(fd);
      const start = [0, d.position, size][whence] ?? fail(Errno.INVAL);
      const position = start + Number(offset);
      if (position < 0) return Errno.INVAL;
      d.position = position;
      u64(out, position);
    }),
    fd_read: call((fd: number, iovs: number, count: number, out: number) => {
      const d = descriptor(fd);
      const n = d.node.kind === 'terminal' ? 0 : read(file(fd), iovs, count, d.position);
      d.position += n;
      u32(out, n);
    }),
    fd_pread: call((fd: number, iovs: number, count: number, offset: bigint, out: number) => {
      u32(out, read(file(fd), iovs, count, Number(offset)));
    }),
    fd_write: call((fd: number, iovs: number, count: number, out: number) => {
      const d = descriptor(fd);
      if (d.node.kind === 'terminal') {
        const parts = vectors(iovs, count).filter((part) => part.length > 0);
        for (const part of parts) onOutput(part, fd);
        u32(out, parts.reduce((total, part) => total + part.length, 0));
        return;
      }
      if (d.flags & APPEND) d.position = d.node.size;
      const n = write(file(fd), iovs, count, d.position);
      d.position += n;
      u32(out, n);
    }),
    fd_pwrite: call((fd: number, iovs: number, count: number, offset: bigint, out: number) => {
      u32(out, write(file(fd), iovs, count, Number(offset)));
    }),
    fd_readdir: call((fd: number, ptr: number, len: number, cookie: bigint, out: number) => {
      let used = 0;
      for (const entry of directory(fd).list()) {
        if (BigInt(entry.cookie) <= cookie) continue;
        const name = new TextEncoder().encode(entry.name);
        const record = new Uint8Array(24 + name.length);
        const header = new DataView(record.buffer);
        header.setBigUint64(0, BigInt(entry.cookie), true);
        header.setBigUint64(8, BigInt(entry.id), true);
        header.setUint32(16, name.length, true);
        header.setUint8(20, FILE_TYPE[entry.kind]);
        record.set(name, 24);
        const n = Math.min(record.length, len - used);
        bytes(ptr + used, n).set(record.subarray(0, n));
        used += n;
        if (used === len) break; // a cut-off record tells the caller to ask again
      }
      u32(out, used);
    }),

    path_open: call(
      (
        dirfd: number,
        _lookup: number,
        ptr: number,
        len: number,
        options: number,
        _rights: bigint,
        _inheriting: bigint,
        flags: number,
        out: number,
      ) => {
        const [dir, name] = locate(dirfd, ptr, len);
        let node = name ? dir.get(name) : dir;
        if (node && options & OPEN.create && options & OPEN.exclusive) return Errno.EXIST;
        if (!node) {
          if (!(options & OPEN.create)) return Errno.NOENT;
          node = dir.createFile(name);
        }
        if (options & OPEN.directory && node.kind !== 'directory') return Errno.NOTDIR;
        if (options & OPEN.truncate) {
          if (node.kind === 'directory') return Errno.ISDIR;
          node.truncate();
        }
        const free = fds.findIndex((d) => !d);
        const fd = free < 0 ? fds.length : free;
        fds[fd] = open(node, flags);
        u32(out, fd);
      },
    ),
    path_filestat_get: call((dirfd: number, _lookup: number, ptr: number, len: number, out: number) =>
      writeStat(find(dirfd, ptr, len), out),
    ),
    path_readlink: call((dirfd: number, ptr: number, len: number) => {
      find(dirfd, ptr, len);
      return Errno.INVAL; // symbolic links are followed by the host or don't exist
    }),
    path_create_directory: call((dirfd: number, ptr: number, len: number) => {
      const [dir, name] = locate(dirfd, ptr, len);
      if (!name || dir.get(name)) return Errno.EXIST;
      dir.createDirectory(name);
    }),
    path_remove_directory: call((dirfd: number, ptr: number, len: number) => {
      const [dir, name] = locate(dirfd, ptr, len);
      if (!name) return Errno.INVAL;
      const node = dir.get(name) ?? fail(Errno.NOENT);
      if (node.kind !== 'directory') return Errno.NOTDIR;
      dir.removeDirectory(name);
    }),
    path_unlink_file: call((dirfd: number, ptr: number, len: number) => {
      const [dir, name] = locate(dirfd, ptr, len);
      if (!name) return Errno.ISDIR;
      const node = dir.get(name) ?? fail(Errno.NOENT);
      if (node.kind === 'directory') return Errno.ISDIR;
      dir.removeFile(name);
    }),
    path_rename: call((fromFd: number, fromPtr: number, fromLen: number, toFd: number, toPtr: number, toLen: number) => {
      const [from, name] = locate(fromFd, fromPtr, fromLen);
      const [to, newName] = locate(toFd, toPtr, toLen);
      if (!name || !newName) return Errno.INVAL;
      // zsign only replaces files; replacing a directory would need its emptiness checked.
      if (to.get(newName)?.kind === 'directory') return Errno.ISDIR;
      from.move(name, to, newName);
    }),
  };
}

/** Turns "nothing returned" into success and file system errors into their number. */
function call<A extends unknown[]>(run: (...args: A) => number | void): (...args: A) => number {
  return (...args) => {
    try {
      const result = run(...args);
      return typeof result === 'number' ? result : SUCCESS;
    } catch (error) {
      if (error instanceof FsError) return error.errno;
      throw error;
    }
  };
}
