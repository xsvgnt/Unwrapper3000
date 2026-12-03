// Generates src/core/substitution-table.ts verbatim from Teusink's public-domain
// unwrap.py (the `charmap` array). Run with: node gen-table.mjs <unwrap.py> <out.ts>
import { readFileSync, writeFileSync } from 'node:fs';

const [, , srcPath, outPath] = process.argv;
const py = readFileSync(srcPath, 'utf8');

const m = py.match(/charmap\s*=\s*\[([^\]]*)\]/);
if (!m) throw new Error('charmap not found');
const nums = m[1]
  .split(',')
  .map((s) => s.trim())
  .filter((s) => s.length > 0)
  .map((s) => {
    const v = Number.parseInt(s, 16);
    if (!Number.isInteger(v) || v < 0 || v > 255) throw new Error('bad byte: ' + s);
    return v;
  });

if (nums.length !== 256) throw new Error('expected 256 entries, got ' + nums.length);

// Sanity: must be a bijection (permutation of 0..255) for the inverse to exist.
const seen = new Set(nums);
if (seen.size !== 256) throw new Error('table is not a permutation of 0..255');

const rows = [];
for (let i = 0; i < 256; i += 16) {
  const row = nums
    .slice(i, i + 16)
    .map((v) => '0x' + v.toString(16).padStart(2, '0'))
    .join(', ');
  rows.push('  ' + row + ',');
}

const header = `// AUTO-GENERATED. Do not edit by hand.
//
// Oracle 10g+ wrap substitution table, copied VERBATIM (programmatically) from
// Niels Teusink's public-domain unwrap.py (2010):
//   http://blog.teusink.net/2010/04/unwrapping-oracle-plsql-with-unwrappy.html
//   mirror: https://github.com/DarkAngelStrike/UnwrapperPLSQL
// Released into the public domain by its author. See NOTICE.
//
// Regenerate with scripts/gen-table (reads the original source) — never retype
// these values from memory.

/**
 * Maps each payload byte (after the 20-byte header prefix) to its de-substituted
 * value. The result is a raw zlib stream. This is Oracle's own fixed byte
 * permutation and is identical across every known implementation.
 */
export const SUBSTITUTION_TABLE: Uint8Array = new Uint8Array([
${rows.join('\n')}
]);
`;

writeFileSync(outPath, header);
console.log('wrote', outPath, 'with', nums.length, 'entries (valid permutation)');
