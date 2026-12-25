import { expect, test } from 'bun:test';
import { buildJob, splitArguments } from '../src/job.ts';

const file = (name: string) => new File(['x'], name);

test('a full form becomes a zsign command line', () => {
  const form = new FormData();
  form.append('ipa', file('My App.ipa'));
  form.append('key', file('dev.p12'));
  form.append('password', ' pass ');
  form.append('profiles', file('a.mobileprovision'));
  form.append('profiles', file('b.mobileprovision'));
  form.append('bundleId', ' com.example.new ');
  form.append('bundleName', 'New name');
  form.append('dylibs', file('Extra.dylib'));
  form.append('options', '-E -M 16.0');

  const job = buildJob(form);
  expect(job.args.join('|')).toBe(
    '-z|6|-o|/out/signed.ipa|-k|/in/0/dev.p12|-p| pass |-m|/in/1/a.mobileprovision|-m|/in/2/b.mobileprovision' +
      '|-b|com.example.new|-n|New name|-l|/in/3/Extra.dylib|-E|-M|16.0|/in/4/My App.ipa',
  );
  expect(job.files.map((f) => f.data.name)).toEqual(['dev.p12', 'a.mobileprovision', 'b.mobileprovision', 'Extra.dylib']);
});

test('ad-hoc needs only the app, and empty file fields are ignored', () => {
  const form = new FormData();
  form.append('ipa', file('a.ipa'));
  form.append('adhoc', 'on');
  form.append('dylibs', new File([], ''));
  expect(buildJob(form).args).toEqual(['-z', '6', '-o', '/out/signed.ipa', '-a', '/in/0/a.ipa']);
});

test('extra options may be quoted', () => {
  expect(splitArguments(' -r "1 2"  -E ')).toEqual(['-r', '1 2', '-E']);
  expect(splitArguments('')).toEqual([]);
});
