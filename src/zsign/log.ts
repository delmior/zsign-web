export type LogLevel = 'info' | 'success' | 'warning' | 'error';
export interface LogLine {
  level: LogLevel;
  text: string;
}

// zsign marks the level of a line only by its terminal colour.
const COLORS: Readonly<Record<string, LogLevel>> = { 1: 'error', 2: 'success', 3: 'warning' };

/** Splits zsign's output into lines. */
export class LogParser {
  readonly #decoder = new TextDecoder();
  readonly #onLine: (line: LogLine) => void;
  #pending = '';

  constructor(onLine: (line: LogLine) => void) {
    this.#onLine = onLine;
  }

  push(bytes: Uint8Array): void {
    const lines = (this.#pending + this.#decoder.decode(bytes, { stream: true })).split('\n');
    this.#pending = lines.pop() ?? '';
    for (const line of lines) this.#emit(line);
  }

  /** Emits an unfinished last line. */
  end(): void {
    if (plain(this.#pending)) this.#emit(this.#pending);
    this.#pending = '';
  }

  #emit(raw: string): void {
    const color = /^(?:\x1b\[0m)*\x1b\[3(\d)m/.exec(raw)?.[1] ?? '';
    this.#onLine({ level: COLORS[color] ?? 'info', text: plain(raw) });
  }
}

const plain = (text: string) => text.replace(/\x1b\[\d*m/g, '');
