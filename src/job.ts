import type { LogLine } from './zsign/log.ts';

export const OUTPUT_PATH = '/out/signed.ipa';

export interface InputFile {
  /** Where zsign finds the file. */
  path: string;
  data: File;
}
/** Sent to the worker. */
export interface SignJob {
  args: string[];
  ipa: InputFile;
  files: InputFile[];
}
/** Sent back by the worker; everything but a log line ends the run. */
export type WorkerMessage =
  | { type: 'log'; line: LogLine }
  | { type: 'signed'; ipa: Blob }
  | { type: 'exited'; code: number }
  | { type: 'crashed'; message: string };

/** Collects the form into zsign arguments and input files. */
export function buildJob(form: FormData): SignJob {
  const files: InputFile[] = [];
  let count = 0;
  // Each file gets a directory of its own: names are kept (a dylib's name ends up in the app) and never clash.
  const place = (data: File): InputFile => ({ path: `/in/${count++}/${data.name}`, data });
  const add = (data: File) => {
    const file = place(data);
    files.push(file);
    return file.path;
  };
  // An empty file field is submitted as a file without a name.
  const uploads = (name: string) => form.getAll(name).filter((v): v is File => v instanceof File && v.name !== '');
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value : '';
  };

  const args = ['-z', '6', '-o', OUTPUT_PATH];
  if (form.has('adhoc')) {
    args.push('-a');
  } else {
    for (const file of uploads('key')) args.push('-k', add(file));
    if (text('password')) args.push('-p', text('password'));
    for (const file of uploads('profiles')) args.push('-m', add(file));
  }
  if (text('bundleId').trim()) args.push('-b', text('bundleId').trim());
  if (text('bundleName').trim()) args.push('-n', text('bundleName').trim());
  for (const file of uploads('dylibs')) args.push('-l', add(file));
  args.push(...splitArguments(text('options')));

  const [app] = uploads('ipa');
  if (!app) throw new Error('Choose an IPA file');
  const ipa = place(app);
  return { args: [...args, ipa.path], ipa, files };
}

/** Splits on spaces, except inside double quotes. */
export function splitArguments(text: string): string[] {
  return (text.match(/"[^"]*"|\S+/g) ?? []).map((arg) => arg.replace(/^"(.*)"$/, '$1'));
}
