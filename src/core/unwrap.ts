import { unzlibSync } from 'fflate';
import { SUBSTITUTION_TABLE } from './substitution-table.ts';
import type {
  Encoding,
  EncodingOption,
  HashCoverage,
  HashStatus,
  UnwrappedUnit,
  UnwrapError,
  UnwrapOptions,
  UnwrapResult,
} from './types.ts';

export type {
  Encoding,
  EncodingOption,
  HashCoverage,
  HashStatus,
  UnwrappedUnit,
  UnwrapError,
  UnwrapOptions,
  UnwrapResult,
};

// ---------------------------------------------------------------------------
// Header detection
// ---------------------------------------------------------------------------

/**
 * Matches a wrapped-unit header:
 *   CREATE [OR REPLACE] [ [NON]EDITIONABLE ] <type> [schema.]<name> wrapped
 * case-insensitive, allowing newlines between tokens and quoted identifiers.
 * Longer object types are listed first so "PACKAGE BODY" wins over "PACKAGE".
 */
const UNIT_HEADER =
  /\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:(?:NON)?EDITIONABLE\s+)?(PACKAGE\s+BODY|TYPE\s+BODY|PACKAGE|TYPE|FUNCTION|PROCEDURE)\s+("[^"]+"|[A-Za-z0-9_$#]+)(?:\s*\.\s*("[^"]+"|[A-Za-z0-9_$#]+))?\s+WRAPPED\b/gi;

export interface DetectedHeader {
  objectType: string;
  name: string;
  /** Index in the input where the whole `CREATE ... wrapped` match begins. */
  matchStart: number;
  /** Index in the input just after the `wrapped` keyword. */
  matchEnd: number;
}

/** Finds every wrapped-unit header in the input, in order. DOM-free, pure. */
export function detectUnitHeaders(input: string): DetectedHeader[] {
  const headers: DetectedHeader[] = [];
  UNIT_HEADER.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = UNIT_HEADER.exec(input)) !== null) {
    const objectType = m[1]!.replace(/\s+/g, ' ').toUpperCase();
    const schemaOrName = m[2]!;
    const maybeName = m[3];
    const name = maybeName ? `${schemaOrName}.${maybeName}` : schemaOrName;
    headers.push({
      objectType,
      name,
      matchStart: m.index,
      matchEnd: m.index + m[0].length,
    });
  }
  return headers;
}

// ---------------------------------------------------------------------------
// LOB extraction (the Base64 payload)
// ---------------------------------------------------------------------------

const A000000_LINE = /^[ \t]*a0{6}[ \t]*$/i;
const LENGTHS_LINE = /^[ \t]*[0-9a-f]+[ \t]+[0-9a-f]+[ \t]*$/i;
const BASE64_LINE = /^[A-Za-z0-9+/]+={0,2}$/;

interface LobExtract {
  base64: string;
  /** Lines of this unit's region that followed the Base64 payload. */
  trailing: string;
}

type LobResult =
  | { ok: true; lob: LobExtract }
  | { ok: false; kind: 'unsupported-9i' | 'parse-failed'; message: string };

/**
 * Given the text of a unit's region (everything after `wrapped` up to the next
 * header or end of input), locate the Base64 payload. The 10g+ format has an
 * `a000000` marker, then a line with two hex lengths, then the Base64 lines.
 */
export function extractLob(region: string): LobResult {
  const lines = region.split(/\r?\n/);

  let aIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (A000000_LINE.test(lines[i]!)) {
      aIdx = i;
      break;
    }
  }
  if (aIdx === -1) {
    return {
      ok: false,
      kind: 'unsupported-9i',
      message:
        'No "a000000" marker found. This looks like the Oracle 9i (or older) ' +
        'wrap format, which is not supported.',
    };
  }

  let lenIdx = -1;
  for (let i = aIdx + 1; i < lines.length; i++) {
    if (LENGTHS_LINE.test(lines[i]!)) {
      lenIdx = i;
      break;
    }
  }
  if (lenIdx === -1) {
    return {
      ok: false,
      kind: 'parse-failed',
      message: 'Could not find the hex length line that precedes the Base64 payload.',
    };
  }

  const parts: string[] = [];
  let stopIdx = lines.length;
  for (let i = lenIdx + 1; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line === '' || line === '/' || !BASE64_LINE.test(line)) {
      stopIdx = i;
      break;
    }
    parts.push(line);
  }

  if (parts.length === 0) {
    return {
      ok: false,
      kind: 'parse-failed',
      message: 'No Base64 payload found after the length line.',
    };
  }

  return {
    ok: true,
    lob: { base64: parts.join(''), trailing: lines.slice(stopIdx).join('\n') },
  };
}

// ---------------------------------------------------------------------------
// Base64 / substitution / inflate primitives
// ---------------------------------------------------------------------------

const B64_LOOKUP = (() => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const table = new Int16Array(256).fill(-1);
  for (let i = 0; i < alphabet.length; i++) table[alphabet.charCodeAt(i)] = i;
  return table;
})();

/** Decodes Base64, ignoring any whitespace or other non-alphabet characters. */
export function decodeBase64(input: string): Uint8Array {
  const out = new Uint8Array(((input.length * 3) >> 2) + 3);
  let o = 0;
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    if (c === 0x3d /* = */) break;
    if (c > 255) continue;
    const v = B64_LOOKUP[c]!;
    if (v < 0) continue;
    buffer = (buffer << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (buffer >> bits) & 0xff;
    }
  }
  return out.subarray(0, o);
}

/** Maps each byte through the substitution table, yielding the zlib stream. */
export function applySubstitution(payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(payload.length);
  for (let i = 0; i < payload.length; i++) {
    out[i] = SUBSTITUTION_TABLE[payload[i]!]!;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Hashing (integrity check)
// ---------------------------------------------------------------------------

async function sha1(bytes: Uint8Array): Promise<Uint8Array> {
  // Copy into a standalone ArrayBuffer so subarray views hash correctly.
  const copy = bytes.slice();
  const digest = await crypto.subtle.digest('SHA-1', copy);
  return new Uint8Array(digest);
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/**
 * Determines which byte sequence the stored 20-byte SHA-1 prefix covers.
 * The exact variant is not documented; this checks every plausible candidate
 * (the de-substituted zlib stream, the raw pre-substitution payload, and the
 * inflated source) so the check is correct whichever Oracle used.
 */
async function checkHash(
  storedHash: Uint8Array,
  substituted: Uint8Array,
  rawPayload: Uint8Array,
  inflated: Uint8Array,
): Promise<HashCoverage> {
  const [hSub, hRaw, hInf] = await Promise.all([
    sha1(substituted),
    sha1(rawPayload),
    sha1(inflated),
  ]);
  if (bytesEqual(storedHash, hSub)) return 'substituted';
  if (bytesEqual(storedHash, hRaw)) return 'unsubstituted';
  if (bytesEqual(storedHash, hInf)) return 'inflated';
  return null;
}

// ---------------------------------------------------------------------------
// Text decoding
// ---------------------------------------------------------------------------

interface DecodeResult {
  text: string;
  encodingUsed: Encoding;
  warning?: string;
}

/** Strips trailing NUL bytes that Oracle pads the inflated source with. */
function stripTrailingNul(bytes: Uint8Array): Uint8Array {
  let end = bytes.length;
  while (end > 0 && bytes[end - 1] === 0) end--;
  return bytes.subarray(0, end);
}

function decodeText(bytesIn: Uint8Array, option: EncodingOption): DecodeResult {
  const bytes = stripTrailingNul(bytesIn);

  if (option === 'auto') {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      return { text, encodingUsed: 'utf-8' };
    } catch {
      const text = new TextDecoder('windows-1252').decode(bytes);
      return {
        text,
        encodingUsed: 'windows-1252',
        warning:
          'Text was not valid UTF-8; decoded as windows-1252 instead. Use the ' +
          'encoding override if the result looks wrong.',
      };
    }
  }

  // Explicit encoding: decode leniently (never throw) so the user always sees output.
  const text = new TextDecoder(option).decode(bytes);
  return { text, encodingUsed: option };
}

// ---------------------------------------------------------------------------
// Per-unit unwrap
// ---------------------------------------------------------------------------

type UnitResult =
  | { ok: true; unit: Omit<UnwrappedUnit, 'index'>; warning?: string }
  | { ok: false; error: Omit<UnwrapError, 'unitIndex'> };

async function unwrapLob(
  header: DetectedHeader,
  base64: string,
  option: EncodingOption,
): Promise<UnitResult> {
  const decoded = decodeBase64(base64);
  if (decoded.length < 21) {
    return {
      ok: false,
      error: {
        kind: 'bad-base64',
        message:
          'The Base64 payload is too short or corrupt (fewer than 21 bytes after decoding).',
      },
    };
  }

  const storedHash = decoded.subarray(0, 20);
  const rawPayload = decoded.subarray(20);
  const substituted = applySubstitution(rawPayload);

  let inflated: Uint8Array;
  try {
    inflated = unzlibSync(substituted);
  } catch {
    return {
      ok: false,
      error: {
        kind: 'inflate-failed',
        message:
          'Decompression (zlib inflate) failed. The payload is corrupt or not a ' +
          'supported wrap format.',
      },
    };
  }

  const coverage = await checkHash(storedHash, substituted, rawPayload, inflated);
  const hashStatus: HashStatus = coverage ? 'valid' : 'mismatch';

  const { text, encodingUsed, warning } = decodeText(inflated, option);
  const body = text.replace(/\s+$/, '');
  const source = `CREATE OR REPLACE ${body}\n/\n`;

  const unit: Omit<UnwrappedUnit, 'index'> = {
    objectType: header.objectType,
    name: header.name,
    source,
    hashStatus,
    hashCoverage: coverage,
    encodingUsed,
  };
  return warning ? { ok: true, unit, warning } : { ok: true, unit };
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

function hasMeaningfulContent(text: string): boolean {
  // Ignore whitespace and lone "/" statement terminators.
  return text.replace(/^[ \t]*\/[ \t]*$/gm, '').trim().length > 0;
}

/**
 * Unwraps every wrapped unit found in `input`, in original order. Pure and
 * DOM-free: safe to call from a Web Worker, Node or the main thread.
 */
export async function unwrap(input: string, options: UnwrapOptions = {}): Promise<UnwrapResult> {
  const encoding: EncodingOption = options.encoding ?? 'auto';
  const units: UnwrappedUnit[] = [];
  const warnings: string[] = [];
  const errors: UnwrapError[] = [];

  if (input.trim().length === 0) {
    errors.push({ kind: 'empty-input', message: 'The input is empty.' });
    return { units, warnings, errors, wrappedUnitsFound: 0, droppedNonWrapped: false };
  }

  const headers = detectUnitHeaders(input);
  if (headers.length === 0) {
    errors.push({
      kind: 'no-wrapped-unit',
      message: 'No wrapped PL/SQL unit was found in this input.',
    });
    return { units, warnings, errors, wrappedUnitsFound: 0, droppedNonWrapped: false };
  }

  let droppedNonWrapped = false;
  // Any non-whitespace content before the first wrapped header counts as dropped.
  if (hasMeaningfulContent(input.slice(0, headers[0]!.matchStart))) {
    droppedNonWrapped = true;
  }

  for (let i = 0; i < headers.length; i++) {
    const header = headers[i]!;
    const regionEnd = i + 1 < headers.length ? headers[i + 1]!.matchStart : input.length;
    const region = input.slice(header.matchEnd, regionEnd);

    const lob = extractLob(region);
    if (!lob.ok) {
      errors.push({ kind: lob.kind, message: lob.message, unitIndex: i });
      continue;
    }

    if (hasMeaningfulContent(lob.lob.trailing)) {
      droppedNonWrapped = true;
    }

    const res = await unwrapLob(header, lob.lob.base64, encoding);
    if (!res.ok) {
      errors.push({ ...res.error, unitIndex: i });
      continue;
    }

    const unit: UnwrappedUnit = { index: units.length, ...res.unit };
    units.push(unit);
    if (res.warning) warnings.push(`${unit.objectType} ${unit.name}: ${res.warning}`);
    if (unit.hashStatus === 'mismatch') {
      warnings.push(
        `${unit.objectType} ${unit.name}: SHA-1 integrity check did not match. ` +
          'The output is shown but may be incorrect.',
      );
    }
  }

  if (droppedNonWrapped) {
    const n = units.length;
    warnings.push(
      `${n} wrapped unit${n === 1 ? '' : 's'} unwrapped; non-wrapped content was not included.`,
    );
  }

  return {
    units,
    warnings,
    errors,
    wrappedUnitsFound: headers.length,
    droppedNonWrapped,
  };
}
