/** Supported text encodings for decoding the inflated source bytes. */
export type Encoding = 'utf-8' | 'windows-1252' | 'iso-8859-15';

/** Encoding selection: a fixed encoding, or 'auto' (UTF-8 then windows-1252). */
export type EncodingOption = Encoding | 'auto';

/**
 * Result of the SHA-1 integrity check for a unit.
 * - 'valid'     the stored hash matched the recomputed hash
 * - 'mismatch'  a hash was present but did not match (output still shown)
 * - 'unchecked' the check could not run (e.g. too few bytes)
 */
export type HashStatus = 'valid' | 'mismatch' | 'unchecked';

/** Which byte sequence the stored SHA-1 hash was found to cover (diagnostics). */
export type HashCoverage = 'substituted' | 'unsubstituted' | 'inflated' | null;

export interface UnwrappedUnit {
  /** 0-based position of this unit within its input, in original order. */
  index: number;
  /** Object kind as written in the header, e.g. "PACKAGE BODY", "FUNCTION". */
  objectType: string;
  /** Object name as written in the header (may be schema-qualified / quoted). */
  name: string;
  /** Runnable statement: "CREATE OR REPLACE " + decoded source + a trailing "/". */
  source: string;
  /** SHA-1 integrity status for this unit. */
  hashStatus: HashStatus;
  /** Which bytes the stored hash matched, when it did (for diagnostics/tests). */
  hashCoverage: HashCoverage;
  /** Encoding actually used to decode this unit's text. */
  encodingUsed: Encoding;
}

export type UnwrapErrorKind =
  | 'empty-input'
  | 'no-wrapped-unit'
  | 'unsupported-9i'
  | 'bad-base64'
  | 'inflate-failed'
  | 'decode-failed'
  | 'parse-failed';

export interface UnwrapError {
  kind: UnwrapErrorKind;
  message: string;
  /** Set when the error is specific to one detected unit (0-based). */
  unitIndex?: number;
}

export interface UnwrapResult {
  /** Successfully unwrapped units, in original order. */
  units: UnwrappedUnit[];
  /** Non-fatal warnings (hash mismatch, encoding fallback, dropped content...). */
  warnings: string[];
  /** Errors; one bad unit never aborts the others. */
  errors: UnwrapError[];
  /** Count of wrapped-unit headers detected (including ones that failed). */
  wrappedUnitsFound: number;
  /** True when the input also contained non-wrapped text that was omitted. */
  droppedNonWrapped: boolean;
}

export interface UnwrapOptions {
  /** Encoding to use. Default 'auto' (UTF-8 fatal, then windows-1252). */
  encoding?: EncodingOption;
}
