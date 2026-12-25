// The computer's own files behind the same interface as the in-memory file system.
import fs from 'node:fs';
import path from 'node:path';
import { Errno, fail, FsError, type Directory, type DirectoryEntry, type File, type Node } from '../src/zsign/fs.ts';

const ERRNO: Readonly<Record<string, Errno>> = {
  EACCES: Errno.ACCES,
  EPERM: Errno.ACCES,
  EEXIST: Errno.EXIST,
  EISDIR: Errno.ISDIR,
  ENOENT: Errno.NOENT,
  ENOTDIR: Errno.NOTDIR,
  ENOTEMPTY: Errno.NOTEMPTY,
  EROFS: Errno.ROFS,
  EXDEV: Errno.XDEV,
};

/** Runs a node:fs call, turning its error into the one WASI reports. */
function host<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error)) throw error;
    throw new FsError(ERRNO[String(error.code)] ?? Errno.IO);
  }
}

abstract class HostNode {
  protected readonly path: string;
  constructor(path: string) {
    this.path = path;
  }
  get #stat() {
    return host(() => fs.statSync(this.path));
  }
  get id() {
    return this.#stat.ino;
  }
  get size() {
    return this.#stat.size;
  }
  get mtime() {
    return this.#stat.mtimeMs;
  }
}

class HostFile extends HostNode implements File {
  readonly kind = 'file';
  // Opened on first use, and for writing only when something is written: inputs may be read-only.
  #open: { fd: number; writable: boolean } | undefined;

  #descriptor(writable: boolean): number {
    if (!this.#open || (writable && !this.#open.writable)) {
      this.close();
      this.#open = { fd: host(() => fs.openSync(this.path, writable ? 'r+' : 'r')), writable };
    }
    return this.#open.fd;
  }

  read(target: Uint8Array, position: number): number {
    const fd = this.#descriptor(false);
    let done = 0;
    while (done < target.length) {
      const n = host(() => fs.readSync(fd, target, done, target.length - done, position + done));
      if (n === 0) break;
      done += n;
    }
    return done;
  }

  write(source: Uint8Array, position: number): void {
    const fd = this.#descriptor(true);
    for (let done = 0; done < source.length; ) {
      done += host(() => fs.writeSync(fd, source, done, source.length - done, position + done));
    }
  }

  truncate(): void {
    host(() => fs.truncateSync(this.path));
  }

  close(): void {
    const open = this.#open;
    this.#open = undefined;
    if (open) host(() => fs.closeSync(open.fd));
  }
}

export class HostDirectory extends HostNode implements Directory {
  readonly kind = 'directory';
  // Kept while the directory is open, so deleting entries doesn't shift the ones still to be read.
  #listing: DirectoryEntry[] | undefined;

  get(name: string): Node | undefined {
    const target = this.#join(name);
    const stat = host(() => fs.statSync(target, { throwIfNoEntry: false }));
    if (!stat) return undefined;
    return stat.isDirectory() ? new HostDirectory(target) : new HostFile(target);
  }

  createFile(name: string): File {
    const target = this.#join(name);
    host(() => fs.writeFileSync(target, '', { flag: 'wx' }));
    return new HostFile(target);
  }

  createDirectory(name: string): void {
    host(() => fs.mkdirSync(this.#join(name)));
  }

  removeFile(name: string): void {
    host(() => fs.unlinkSync(this.#join(name)));
  }

  removeDirectory(name: string): void {
    host(() => fs.rmdirSync(this.#join(name)));
  }

  move(name: string, target: Directory, newName: string): void {
    if (!(target instanceof HostDirectory)) fail(Errno.XDEV);
    host(() => fs.renameSync(this.#join(name), target.#join(newName)));
  }

  list(): DirectoryEntry[] {
    this.#listing ??= host(() => fs.readdirSync(this.path)).flatMap((name, i) => {
      const node = this.get(name);
      return node ? [{ name, kind: node.kind, id: node.id, cookie: i + 1 }] : []; // a dangling link leads nowhere
    });
    return this.#listing;
  }

  #join(name: string): string {
    return path.join(this.path, name);
  }
}
