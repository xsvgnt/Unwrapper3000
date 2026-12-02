import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { unwrap } from '../../src/core/unwrap.ts';

const FIXTURES_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');

/**
 * Normalization for fixture comparison (documented in tests/fixtures/README.md):
 *   1. CRLF and lone CR -> LF
 *   2. trailing whitespace on each line removed
 *   3. trailing blank lines / whitespace at end-of-file removed
 * Nothing else (casing, interior whitespace, body text) is changed.
 */
function normalize(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\s+$/, '');
}

function findPairs(): { name: string; wrapped: string; plain: string }[] {
  if (!existsSync(FIXTURES_DIR)) return [];
  const files = readdirSync(FIXTURES_DIR);
  const pairs: { name: string; wrapped: string; plain: string }[] = [];
  for (const file of files) {
    if (!file.endsWith('.wrapped.sql')) continue;
    const name = file.slice(0, -'.wrapped.sql'.length);
    const plainFile = `${name}.plain.sql`;
    if (files.includes(plainFile)) {
      pairs.push({
        name,
        wrapped: readFileSync(join(FIXTURES_DIR, file), 'utf8'),
        plain: readFileSync(join(FIXTURES_DIR, plainFile), 'utf8'),
      });
    }
  }
  return pairs;
}

const pairs = findPairs();

describe('fixture pairs (user-supplied)', () => {
  if (pairs.length === 0) {
    it('no fixture pairs present yet — add <name>.wrapped.sql + <name>.plain.sql', () => {
      expect(pairs.length).toBe(0);
    });
    return;
  }

  for (const pair of pairs) {
    it(`${pair.name} unwraps to its expected source`, async () => {
      const res = await unwrap(pair.wrapped);
      expect(res.errors).toEqual([]);
      expect(res.units.length).toBeGreaterThan(0);
      const output = res.units.map((u) => u.source).join('\n');
      expect(normalize(output)).toBe(normalize(pair.plain));
    });
  }
});
