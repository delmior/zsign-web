import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js';
import type { LogLevel, LogLine } from './zsign/log.ts';

const FLUSH_MS = 100;

export const levelColor: Record<LogLevel, string> = {
  info: '',
  success: 'text-green-700 dark:text-green-400',
  warning: 'text-amber-700 dark:text-amber-400',
  error: 'text-red-700 dark:text-red-400',
};

/** Log lines, rendered in batches: a large app prints thousands of them in a moment. */
export function createLog() {
  const [lines, setLines] = createSignal<readonly LogLine[]>([]);
  let pending: LogLine[] = [];
  let timer: number | undefined;

  function add(line: LogLine) {
    pending.push(line);
    if (timer !== undefined) return;
    timer = window.setTimeout(() => {
      timer = undefined;
      setLines((shown) => [...shown, ...pending]);
      pending = [];
    }, FLUSH_MS);
  }

  function clear() {
    clearTimeout(timer);
    timer = undefined;
    pending = [];
    setLines([]);
  }

  onCleanup(() => clearTimeout(timer));
  return { lines, add, clear };
}

export function LogView(props: { lines: readonly LogLine[] }) {
  let box: HTMLDivElement | undefined;
  createEffect(
    () => props.lines.length,
    (length) => {
      if (length) box?.scrollTo(0, box.scrollHeight);
    },
  );

  return (
    <Show when={props.lines.length}>
      <div
        ref={box}
        role="log"
        aria-label="zsign log"
        class="mt-5 max-h-80 overflow-auto rounded-xl border border-zinc-200 bg-white p-3 font-mono text-[13px]/relaxed wrap-anywhere dark:border-zinc-800 dark:bg-zinc-900"
      >
        <For each={props.lines}>{(line) => <div class={levelColor[line.level]}>{line.text}</div>}</For>
      </div>
    </Show>
  );
}
