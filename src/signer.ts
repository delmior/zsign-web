import type { SignJob, WorkerMessage } from './job.ts';
import type { LogLine } from './zsign/log.ts';

/** Signs in a worker of its own: the key and password disappear together with it. */
export function signIpa(job: SignJob, onLog: (line: LogLine) => void): Promise<Blob> {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  return new Promise<Blob>((resolve, reject) => {
    worker.onerror = (event) => reject(new Error(event.message || 'The worker did not start'));
    worker.onmessage = ({ data: message }: MessageEvent<WorkerMessage>) => {
      switch (message.type) {
        case 'log':
          return onLog(message.line);
        case 'signed':
          return resolve(message.ipa);
        case 'exited':
          return reject(new Error(`zsign exited with code ${message.code}, see the log for the reason`));
        case 'crashed':
          return reject(new Error(message.message));
        default:
          return message satisfies never;
      }
    };
    worker.postMessage(job);
  }).finally(() => worker.terminate());
}
