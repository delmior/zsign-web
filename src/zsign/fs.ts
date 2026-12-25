// The file system zsign.wasm sees: an interface for the WASI host and an in-memory implementation.

/** WASI error numbers. */
export const Errno = {
  ACCES: 2,
  BADF: 8,
  EXIST: 20,
  INVAL: 28,
  IO: 29,
  ISDIR: 31,
  NOENT: 44,
  NOSYS: 52,
  NOTDIR: 54,
  NOTEMPTY: 55,
  ROFS: 69,
  SPIPE: 70,
  XDEV: 75,
} as const;
export type Errno = (typeof Errno)[keyof typeof Errno];

export class FsError extends Error {
  readonly errno: Errno;
  constructor(errno: Errno) {
    super(`WASI errno ${errno}`);
    this.errno = errno;
  }
}
export function fail(errno: Errno): never {
  throw new FsError(errno);
}

interface NodeInfo {
  readonly id: number;
  readonly size: number;
  /** Milliseconds since the epoch. */
  readonly mtime: number;
}

export interface File extends NodeInfo {
  readonly kind: 'file';
  /** Fills `target` from `position`; returns fewer bytes only at the end of the file. */
  read(target: Uint8Array, position: number): number;
  write(source: Uint8Array, position: number): void;
  truncate(): void;
  close?(): void;
}

export interface DirectoryEntry {
  readonly name: string;
  readonly kind: Node['kind'];
  readonly id: number;
  /** Grows along the listing; reading resumes after the last one seen. */
  readonly cookie: number;
}

export interface Directory extends NodeInfo {
  readonly kind: 'directory';
  get(name: string): Node | undefined;
  createFile(name: string): File;
  createDirectory(name: string): void;
  removeFile(name: string): void;
  removeDirectory(name: string): void;
  /** Moves an entry, replacing a file that is already there. */
  move(name: string, target: Directory, newName: string): void;
  list(): Iterable<DirectoryEntry>;
}

export type Node = File | Directory;

let nextId = 1;
const CHUNK = 1 << 20;

/** Contents in 1 MB chunks: growing never copies more than the first one. */
export class MemoryFile implements File {
  readonly kind = 'file';
  readonly id = nextId++;
  mtime = Date.now();
  size = 0;
  #chunks: Uint8Array<ArrayBuffer>[] = [];

  static from(data: Uint8Array): MemoryFile {
    const file = new MemoryFile();
    file.write(data, 0);
    return file;
  }

  read(target: Uint8Array, position: number): number {
    const length = Math.max(0, Math.min(target.length, this.size - position));
    for (let done = 0; done < length; ) {
      const offset = (position + done) % CHUNK;
      const n = Math.min(length - done, CHUNK - offset);
      const part = this.#chunks[Math.floor((position + done) / CHUNK)]?.subarray(offset, offset + n);
      if (part) target.set(part, done);
      target.fill(0, done + (part?.length ?? 0), done + n); // never written: a hole
      done += n;
    }
    return length;
  }

  write(source: Uint8Array, position: number): void {
    for (let done = 0; done < source.length; ) {
      const offset = (position + done) % CHUNK;
      const index = Math.floor((position + done) / CHUNK);
      const n = Math.min(source.length - done, CHUNK - offset);
      let chunk = this.#chunks[index];
      if (!chunk || chunk.length < offset + n) {
        const size = index > 0 ? CHUNK : Math.min(CHUNK, Math.max(offset + n, (chunk?.length ?? 0) * 2));
        const bigger = new Uint8Array(size);
        if (chunk) bigger.set(chunk);
        this.#chunks[index] = chunk = bigger;
      }
      chunk.set(source.subarray(done, done + n), offset);
      done += n;
    }
    this.size = Math.max(this.size, position + source.length);
    this.mtime = Date.now();
  }

  truncate(): void {
    this.#chunks = [];
    this.size = 0;
    this.mtime = Date.now();
  }

  /** Contents as Blob parts, without joining them in memory. */
  parts(): Uint8Array<ArrayBuffer>[] {
    return Array.from({ length: Math.ceil(this.size / CHUNK) }, (_, i) => {
      const n = Math.min(CHUNK, this.size - i * CHUNK);
      const chunk = this.#chunks[i] ?? new Uint8Array(n);
      if (chunk.length >= n) return chunk.subarray(0, n);
      const padded = new Uint8Array(n);
      padded.set(chunk);
      return padded;
    });
  }
}

export class MemoryDirectory implements Directory {
  readonly kind = 'directory';
  readonly id = nextId++;
  readonly mtime = Date.now();
  readonly size = 0;
  readonly #entries = new Map<string, { node: Node; cookie: number }>();

  get(name: string): Node | undefined {
    return this.#entries.get(name)?.node;
  }

  set(name: string, node: Node): void {
    // Cookies only grow, so a directory can be read while its entries are being deleted.
    this.#entries.delete(name);
    this.#entries.set(name, { node, cookie: nextId++ });
  }

  createFile(name: string): MemoryFile {
    const file = new MemoryFile();
    this.set(name, file);
    return file;
  }

  createDirectory(name: string): void {
    this.set(name, new MemoryDirectory());
  }

  removeFile(name: string): void {
    this.#entries.delete(name);
  }

  removeDirectory(name: string): void {
    const node = this.get(name);
    if (node?.kind === 'directory' && [...node.list()].length > 0) fail(Errno.NOTEMPTY);
    this.#entries.delete(name);
  }

  move(name: string, target: Directory, newName: string): void {
    const node = this.get(name) ?? fail(Errno.NOENT);
    if (!(target instanceof MemoryDirectory)) fail(Errno.XDEV);
    this.#entries.delete(name);
    target.set(newName, node);
  }

  *list(): Generator<DirectoryEntry> {
    for (const [name, { node, cookie }] of this.#entries) yield { name, kind: node.kind, id: node.id, cookie };
  }

  /** Adds a file by its path from this directory, creating the directories on the way. */
  add(path: string, file: File): void {
    const names = path.split('/').filter(Boolean);
    const last = names.pop() ?? fail(Errno.INVAL);
    let dir: MemoryDirectory = this;
    for (const name of names) {
      const existing = dir.get(name);
      const next = existing instanceof MemoryDirectory ? existing : new MemoryDirectory();
      if (existing !== next) dir.set(name, next);
      dir = next;
    }
    dir.set(last, file);
  }
}
