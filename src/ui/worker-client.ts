import type { EncodingOption } from '../core/types.ts';
import type { InputSource, SourceResult } from '../shared/results.ts';
import type { WorkerRequest, WorkerResponse } from '../worker/protocol.ts';

export type ProgressFn = (done: number, total: number, name: string) => void;

/** Thin client over the unwrap Web Worker. One job in flight at a time. */
export class UnwrapWorker {
  private readonly worker: Worker;
  private busy = false;

  constructor() {
    this.worker = new Worker(new URL('../worker/unwrap.worker.ts', import.meta.url), {
      type: 'module',
    });
  }

  get isBusy(): boolean {
    return this.busy;
  }

  run(
    sources: InputSource[],
    encoding: EncodingOption,
    onProgress?: ProgressFn,
  ): Promise<SourceResult[]> {
    if (this.busy) return Promise.reject(new Error('The unwrapper is already running.'));
    this.busy = true;

    return new Promise<SourceResult[]>((resolve, reject) => {
      const onMessage = (event: MessageEvent<WorkerResponse>): void => {
        const msg = event.data;
        if (msg.type === 'progress') {
          onProgress?.(msg.done, msg.total, msg.name);
        } else if (msg.type === 'done') {
          cleanup();
          resolve(msg.results);
        } else {
          cleanup();
          reject(new Error(msg.message));
        }
      };
      const onError = (event: ErrorEvent): void => {
        cleanup();
        reject(new Error(event.message || 'Worker error'));
      };
      const cleanup = (): void => {
        this.busy = false;
        this.worker.removeEventListener('message', onMessage);
        this.worker.removeEventListener('error', onError);
      };

      this.worker.addEventListener('message', onMessage);
      this.worker.addEventListener('error', onError);
      const request: WorkerRequest = { type: 'process', sources, encoding };
      this.worker.postMessage(request);
    });
  }
}
