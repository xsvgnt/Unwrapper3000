import { zipSync, strToU8 } from 'fflate';
import { combinedSource, type SourceResult } from '../shared/results.ts';

function buildReport(results: SourceResult[]): string {
  const lines: string[] = [];
  lines.push('PL/SQL Unwrapper report');
  lines.push('All processing was done locally in the browser.');
  lines.push('');

  const total = results.length;
  const ok = results.filter((r) => r.status === 'ok').length;
  const partial = results.filter((r) => r.status === 'partial').length;
  const errored = results.filter((r) => r.status === 'error').length;
  lines.push(`Files: ${total}   OK: ${ok}   Partial: ${partial}   Error: ${errored}`);
  lines.push('='.repeat(60));
  lines.push('');

  for (const r of results) {
    lines.push(`${r.name}`);
    lines.push(`  status: ${r.status}`);
    lines.push(`  units:  ${r.result.units.length}`);
    for (const u of r.result.units) {
      lines.push(`    - ${u.objectType} ${u.name}  [hash: ${u.hashStatus}, ${u.encodingUsed}]`);
    }
    for (const w of r.result.warnings) lines.push(`  warning: ${w}`);
    for (const e of r.result.errors) lines.push(`  error:   ${e.message}`);
    lines.push('');
  }
  return lines.join('\n');
}

/**
 * Builds a ZIP containing each successfully-unwrapped file at its original
 * relative path, plus `_unwrap-report.txt`. Files that produced no units are
 * noted in the report but have no content entry.
 */
export function buildZip(results: SourceResult[]): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const used = new Set<string>();

  for (const r of results) {
    if (r.result.units.length === 0) continue;
    let path = r.name;
    // Avoid collisions if two inputs share a name.
    if (used.has(path)) {
      let i = 2;
      const dot = path.lastIndexOf('.');
      const base = dot > 0 ? path.slice(0, dot) : path;
      const ext = dot > 0 ? path.slice(dot) : '';
      while (used.has(`${base} (${i})${ext}`)) i++;
      path = `${base} (${i})${ext}`;
    }
    used.add(path);
    files[path] = strToU8(combinedSource(r.result));
  }

  files['_unwrap-report.txt'] = strToU8(buildReport(results));
  return zipSync(files, { level: 6 });
}
