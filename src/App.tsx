import type { JSX } from '@solidjs/web';
import { createSignal, omit, onCleanup } from 'solid-js';
import './app.css';
import { Guide, REPOSITORY } from './Guide.tsx';
import { buildJob } from './job.ts';
import { levelColor, LogView, createLog } from './Log.tsx';
import { createOfflineReady } from './offline.ts';
import { signIpa } from './signer.ts';

type Status =
  | { kind: 'idle' }
  | { kind: 'signing' }
  | { kind: 'signed'; url: string; fileName: string; summary: string }
  | { kind: 'failed'; message: string };

const button =
  'cursor-pointer justify-self-start rounded-lg bg-blue-700 px-5 py-2.5 font-semibold text-white hover:bg-blue-800 ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ' +
  'disabled:cursor-default disabled:opacity-55';

export default function App() {
  const [adhoc, setAdhoc] = createSignal(false);
  const [status, setStatus] = createSignal<Status>({ kind: 'idle' });
  const log = createLog();
  const offlineReady = createOfflineReady();

  function releaseDownload() {
    const current = status();
    if (current.kind === 'signed') URL.revokeObjectURL(current.url);
  }
  onCleanup(releaseDownload);

  const sign: JSX.EventHandler<HTMLFormElement, SubmitEvent> = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    releaseDownload();
    log.clear();
    setStatus({ kind: 'signing' });
    const started = performance.now();
    try {
      const job = buildJob(form);
      const ipa = await signIpa(job, log.add);
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      setStatus({
        kind: 'signed',
        url: URL.createObjectURL(ipa),
        fileName: `${job.ipa.data.name.replace(/\.ipa$/i, '')}-signed.ipa`,
        summary: `Signed in ${seconds} s, ${(ipa.size / 2 ** 20).toFixed(1)} MB`,
      });
    } catch (error) {
      setStatus({ kind: 'failed', message: error instanceof Error ? error.message : String(error) });
    }
  };

  return (
    <main class="mx-auto max-w-2xl px-4 pt-8 pb-16">
      <header class="mb-6 flex items-center justify-between">
        <div class="flex flex-wrap items-baseline gap-x-3">
          <p class="font-semibold text-blue-700 dark:text-blue-400">zsign web</p>
          <p role="status" class="text-sm text-zinc-600 dark:text-zinc-400">
            {offlineReady() && 'Ready to work offline'}
          </p>
        </div>
        <a
          href={REPOSITORY}
          class="flex items-center gap-2 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true" class="size-4 fill-current">
            <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
          </svg>
          GitHub
        </a>
      </header>
      <h1 class="text-3xl font-bold">Sign IPA files in your browser</h1>
      <p class="mt-2 mb-6 text-zinc-600 dark:text-zinc-400">
        A free online tool that signs iOS apps with your own certificate, without a Mac. zsign runs right in the page,
        so your certificate, password and app are not uploaded anywhere.
      </p>

      <form
        onSubmit={sign}
        class="grid gap-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <Field label="App (.ipa)" type="file" name="ipa" accept=".ipa" required />
        <label class="flex items-center gap-2">
          <input
            type="checkbox"
            name="adhoc"
            class="size-4 accent-blue-600"
            checked={adhoc()}
            onChange={(e) => setAdhoc(e.currentTarget.checked)}
          />
          Ad-hoc, without a certificate
        </label>
        <fieldset hidden={adhoc()} disabled={adhoc()} class="grid min-w-0 gap-4">
          <Field label="Certificate (.p12)" type="file" name="key" accept=".p12,.pfx,.pem,.key" required />
          <Field label="Certificate password" type="password" name="password" autocomplete="off" />
          <Field
            label="Provisioning profiles (.mobileprovision)"
            type="file"
            name="profiles"
            accept=".mobileprovision"
            multiple
            required
          />
        </fieldset>
        <details>
          <summary class="cursor-pointer text-blue-700 dark:text-blue-400">Change the app</summary>
          <div class="mt-3 grid gap-4">
            <Field label="New bundle ID" name="bundleId" autocomplete="off" spellcheck="false" />
            <Field label="New name" name="bundleName" autocomplete="off" />
            <Field label="Inject dylibs" type="file" name="dylibs" accept=".dylib" multiple />
            <Field
              label="Other zsign options"
              name="options"
              autocomplete="off"
              spellcheck="false"
              placeholder="-E -W -M 16.0"
            />
          </div>
        </details>
        <button disabled={status().kind === 'signing'} class={button}>
          Sign
        </button>
      </form>

      <section aria-live="polite" class="mt-4 grid gap-4">
        {statusView(status())}
      </section>
      <LogView lines={log.lines()} />
      <Guide />
    </main>
  );
}

function Field(props: { label: string } & JSX.IntrinsicElements['input']) {
  const input = omit(props, 'label');
  return (
    <label class="grid gap-1 font-medium">
      {props.label}
      <input
        {...input}
        class="w-full min-w-0 rounded-lg border border-zinc-300 bg-zinc-50 px-2.5 py-2 font-normal file:mr-3 file:cursor-pointer file:rounded-md file:bg-zinc-200 file:px-2.5 file:py-0.5 focus-visible:outline-2 focus-visible:outline-blue-500 dark:border-zinc-700 dark:bg-zinc-950 dark:file:bg-zinc-700"
      />
    </label>
  );
}

function statusView(status: Status) {
  switch (status.kind) {
    case 'idle':
      return null;
    case 'signing':
      return <p>Signing…</p>;
    case 'signed':
      return (
        <>
          <p class={levelColor.success}>{status.summary}</p>
          <a class={button} href={status.url} download={status.fileName}>
            Download signed IPA
          </a>
        </>
      );
    case 'failed':
      return <p class={levelColor.error}>Signing failed: {status.message}</p>;
    default:
      return status satisfies never;
  }
}
