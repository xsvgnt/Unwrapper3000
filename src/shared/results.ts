import type { UnwrapResult } from '../core/types.ts';

/** A named unit of input (pasted text, or one file with its relative path). */
export interface InputSource {
  name: string;
  text: string;
}

export type SourceStatus = 'ok' | 'partial' | 'error';

export interface SourceResult {
  name: string;
  status: SourceStatus;
  result: UnwrapResult;
}

export function statusOf(r: UnwrapResult): SourceStatus {
  if (r.units.length === 0) return 'error';
  if (r.errors.length > 0 || r.warnings.length > 0) return 'partial';
  return 'ok';
}

/** The runnable source for all of a result's units, separated by a blank line. */
export function combinedSource(result: UnwrapResult): string {
  return result.units.map((u) => u.source).join('\n');
}
