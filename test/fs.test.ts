import { expect, test } from 'bun:test';
import { MemoryDirectory, MemoryFile } from '../src/zsign/fs.ts';

const MB = 1 << 20;

test('a file keeps data written across chunks and out of order', async () => {
  const data = crypto.getRandomValues(new Uint8Array(5000));
  const file = new MemoryFile();
  file.write(data, 2 * MB - 1000);
  file.write(data.subarray(0, 10), 5);

  const back = new Uint8Array(6000);
  expect(file.read(back, 2 * MB - 1000)).toBe(5000);
  expect(back.subarray(0, 5000)).toEqual(data);

  const start = new Uint8Array(20).fill(1); // everything never written reads as zero
  expect(file.read(start, 0)).toBe(20);
  expect(start).toEqual(new Uint8Array([0, 0, 0, 0, 0, ...data.subarray(0, 10), 0, 0, 0, 0, 0]));

  const blob = new Uint8Array(await new Blob(file.parts()).arrayBuffer());
  expect(blob.length).toBe(file.size);
  expect(blob.subarray(-5000)).toEqual(data);
});

test('a directory can be emptied while it is being listed', () => {
  const dir = new MemoryDirectory();
  const names = Array.from({ length: 10 }, (_, i) => `file${i}`);
  for (const name of names) dir.createFile(name);
  const seen: string[] = [];
  for (const { name } of dir.list()) {
    seen.push(name);
    dir.removeFile(name);
  }
  expect(seen).toEqual(names);
  expect([...dir.list()]).toEqual([]);
});
