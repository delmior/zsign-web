import { useEffect, useRef, useState } from 'react';
import type { LogLevel, LogLine } from './zsign/log.ts';

const FLUSH_MS = 100;

export const levelColor: Record<LogLevel, string> = {
  info: '',
  success: 'text-green-700 dark:text-green-400',
  warning: 'text-amber-700 dark:text-amber-400',
  error: 'text-red-700 dark:text-red-400',
};

/** Log lines, rendered in batches: a large app prints thousands of them in a moment. */
export function useLog() {
  const [lines, setLines] = useState<readonly LogLine[]>([]);
  const pending = useRef<LogLine[]>([]);

  const add = (line: LogLine) => {
    pending.current.push(line);
    if (pending.current.length > 1) return; // a flush is already scheduled
    setTimeout(() => {
      const batch = pending.current;
      pending.current = [];
      setLines((shown) => [...shown, ...batch]);
    }, FLUSH_MS);
  };
  const clear = () => {
    pending.current = [];
    setLines([]);
  };
  return { lines, add, clear };
}

export function LogView({ lines }: { lines: readonly LogLine[] }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo(0, box.current.scrollHeight);
  }, [lines]);

  if (lines.length === 0) return null;
  return (
    <div
      ref={box}
      role="log"
      aria-label="zsign log"
      className="mt-5 max-h-80 overflow-auto rounded-xl border border-zinc-200 bg-white p-3 font-mono text-[13px]/relaxed wrap-anywhere dark:border-zinc-800 dark:bg-zinc-900"
    >
      {lines.map((line, i) => (
        <Line key={i} line={line} />
      ))}
    </div>
  );
}

function Line({ line }: { line: LogLine }) {
  return <div className={levelColor[line.level]}>{line.text}</div>;
}
