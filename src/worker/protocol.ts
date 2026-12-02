import type { EncodingOption } from '../core/types.ts';
import type { InputSource, SourceResult } from '../shared/results.ts';

export interface WorkerRequest {
  type: 'process';
  sources: InputSource[];
  encoding: EncodingOption;
}

export type WorkerResponse =
  | { type: 'progress'; done: number; total: number; name: string }
  | { type: 'done'; results: SourceResult[] }
  | { type: 'error'; message: string };
