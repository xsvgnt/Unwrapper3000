import { zlibSync } from 'fflate';
import { SUBSTITUTION_TABLE } from '../../../src/core/substitution-table.ts';

/**
 * Test-only "wrapper": the inverse of the unwrap pipeline, used to synthesize
 * wrapped units without an Oracle database. This validates that the core is
 * self-consistent (wrap -> unwrap round-trips). It does NOT prove byte-accuracy
 * against real Oracle output — that is what the user-supplied fixture pairs in
 * tests/fixtures/ are for.
 */

// Inverse of the substitution table: INV[SUBSTITUTION_TABLE[x]] = x.
const INVERSE = (() => {
  const inv = new Uint8Array(256);
  for (let x = 0; x < 256; x++) inv[SUBSTITUTION_TABLE[x]!] = x;
  return inv;
})();

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  // btoa is available in Node 26 and browsers.
  return btoa(bin);
}

function chunk(s: string, width = 64): string {
  const lines: string[] = [];
  for (let i = 0; i < s.length; i += width) lines.push(s.slice(i, i + width));
  return lines.join('\n');
}

export interface MakeWrappedOptions {
  objectType?: string;
  name?: string;
  /** Omit the a000000 marker to simulate the unsupported 9i format. */
  includeA000000?: boolean;
  /** Corrupt the Base64 so it fails to decode/inflate. */
  corrupt?: boolean;
}

/**
 * Builds a wrapped-unit string whose inflated body equals `bodyBytes`.
 * `bodyBytes` is the text Oracle stores (from the object-type keyword onward),
 * e.g. the bytes of "PACKAGE BODY foo IS ... END;".
 */
export async function makeWrapped(
  bodyBytes: Uint8Array,
  options: MakeWrappedOptions = {},
): Promise<string> {
  const {
    objectType = 'PACKAGE BODY',
    name = 'FOO',
    includeA000000 = true,
    corrupt = false,
  } = options;

  const compressed = zlibSync(bodyBytes); // the de-substituted zlib stream
  const rawPayload = new Uint8Array(compressed.length);
  for (let i = 0; i < compressed.length; i++) rawPayload[i] = INVERSE[compressed[i]!]!;

  // The real 20-byte prefix is an undocumented, unverified value (it is NOT a
  // SHA-1 of the payload). Any 20 bytes round-trip, so use a fixed filler.
  const prefix = new Uint8Array(20).fill(0xab);

  const stored = new Uint8Array(20 + rawPayload.length);
  stored.set(prefix, 0);
  stored.set(rawPayload, 20);

  let b64 = toBase64(stored);
  if (corrupt) b64 = b64.slice(0, Math.max(1, b64.length - 10)) + '!!!!bad!!!!';

  const header = `CREATE OR REPLACE ${objectType} ${name} wrapped`;
  const lob = includeA000000
    ? ['a000000', '354', 'abcd', `b2 ${b64.length.toString(16)}`, chunk(b64)].join('\n')
    : // 9i-style: no a000000 marker
      ['0', '7', chunk(b64)].join('\n');

  return `${header}\n${lob}\n/\n`;
}

export function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}
