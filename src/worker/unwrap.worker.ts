import { unwrap } from '../core/unwrap.ts';
import { statusOf, type SourceResult } from '../shared/results.ts';
import type { WorkerRequest, WorkerResponse } from './protocol.ts';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function post(message: WorkerResponse): void {
  ctx.postMessage(message);
}

ctx.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const data = event.data;
  if (data.type !== 'process') return;
  void run(data);
});

async function run(req: WorkerRequest): Promise<void> {
  try {
    const results: SourceResult[] = [];
    for (let i = 0; i < req.sources.length; i++) {
      const source = req.sources[i]!;
      const result = await unwrap(source.text, { encoding: req.encoding });
      results.push({ name: source.name, status: statusOf(result), result });
      post({ type: 'progress', done: i + 1, total: req.sources.length, name: source.name });
    }
    post({ type: 'done', results });
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
}
