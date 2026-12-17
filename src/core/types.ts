/** Supported text encodings for decoding the inflated source bytes. */
export type Encoding = 'utf-8' | 'windows-1252' | 'iso-8859-15';

/** Encoding selection: a fixed encoding, or 'auto' (UTF-8 then windows-1252). */
export type EncodingOption = Encoding | 'auto';

export interface UnwrappedUnit {
  /** 0-based position of this unit within its input, in original order. */
  index: number;
  /** Object kind as written in the header, e.g. "PACKAGE BODY", "FUNCTION". */
  objectType: string;
  /** Object name as written in the header (may be schema-qualified / quoted). */
  name: string;
  /**
   * Runnable statement: the decoded source plus a trailing "/". A header that
   * began with CREATE is rebuilt as "CREATE OR REPLACE " + source; a bare
   * `wrap`-utility header (no CREATE) is kept bare, without the prefix.
   */
  source: string;
  /**
   * The 20-byte prefix that precedes the payload, as a 40-char hex string.
   * Oracle stores it (it is SHA-1-sized), but testing against real wrapped
   * output shows it is NOT a SHA-1 of the payload, the zlib stream, or the
   * inflated source. Its exact construction is undocumented and unverified, so
   * it is surfaced for diagnostics only and is NEVER used to validate output.
   * Integrity is instead established by successful zlib inflation + decoding:
   * a corrupt payload cannot inflate and is reported as an error.
   */
  prefixHex: string;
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
  /** Non-fatal warnings (encoding fallback, dropped non-wrapped content...). */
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
