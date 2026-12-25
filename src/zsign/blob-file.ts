import { Errno, fail, type File } from './fs.ts';

const READ_AHEAD = 1 << 20;

/** Read-only file backed by a Blob; only the requested ranges are loaded. Web workers only. */
export class BlobFile implements File {
  readonly kind = 'file';
  readonly id = 0;
  readonly mtime = Date.now();
  readonly size: number;
  readonly #blob: Blob;
  readonly #reader = new FileReaderSync();
  #start = 0;
  #cache = new Uint8Array(0);

  constructor(blob: Blob) {
    this.#blob = blob;
    this.size = blob.size;
  }

  read(target: Uint8Array, position: number): number {
    const end = Math.min(position + target.length, this.size);
    if (position >= end) return 0;
    if (position < this.#start || end > this.#start + this.#cache.length) {
      const cacheEnd = Math.max(end, Math.min(position + READ_AHEAD, this.size));
      this.#cache = new Uint8Array(this.#reader.readAsArrayBuffer(this.#blob.slice(position, cacheEnd)));
      this.#start = position;
    }
    target.set(this.#cache.subarray(position - this.#start, end - this.#start));
    return end - position;
  }

  write(): never {
    return fail(Errno.ROFS);
  }

  truncate(): never {
    return fail(Errno.ROFS);
  }
}
