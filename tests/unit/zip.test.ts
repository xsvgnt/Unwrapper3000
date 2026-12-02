import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { unwrap } from '../../src/core/unwrap.ts';
import { statusOf, combinedSource, type SourceResult } from '../../src/shared/results.ts';
import { buildZip } from '../../src/ui/zip.ts';
import { makeWrapped, utf8 } from './helpers/wrap.ts';

async function sourceResult(name: string, wrappedOrPlain: string): Promise<SourceResult> {
  const result = await unwrap(wrappedOrPlain);
  return { name, status: statusOf(result), result };
}

describe('buildZip', () => {
  it('includes unwrapped files at their original paths plus a report', async () => {
    const wrapped = await makeWrapped(utf8('PROCEDURE p IS BEGIN NULL; END;'), {
      objectType: 'PROCEDURE',
      name: 'P',
    });
    const ok = await sourceResult('schema/p.prc', wrapped);
    const err = await sourceResult('notes.sql', 'SELECT 1 FROM dual;');

    const zip = unzipSync(buildZip([ok, err]));
    const paths = Object.keys(zip).sort();

    expect(paths).toContain('schema/p.prc');
    expect(paths).toContain('_unwrap-report.txt');
    // The errored file (no units) has no content entry.
    expect(paths).not.toContain('notes.sql');

    expect(strFromU8(zip['schema/p.prc']!)).toBe(combinedSource(ok.result));

    const report = strFromU8(zip['_unwrap-report.txt']!);
    expect(report).toContain('schema/p.prc');
    expect(report).toContain('notes.sql');
    expect(report).toContain('status: error');
    expect(report).toContain('PROCEDURE P');
  });

  it('disambiguates duplicate file names', async () => {
    const wrapped = await makeWrapped(utf8('PROCEDURE p IS BEGIN NULL; END;'), {
      objectType: 'PROCEDURE',
      name: 'P',
    });
    const a = await sourceResult('dup.sql', wrapped);
    const b = await sourceResult('dup.sql', wrapped);

    const zip = unzipSync(buildZip([a, b]));
    const paths = Object.keys(zip);
    expect(paths).toContain('dup.sql');
    expect(paths).toContain('dup (2).sql');
  });
});
