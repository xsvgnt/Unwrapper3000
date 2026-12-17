import { describe, it, expect } from 'vitest';
import {
  unwrap,
  decodeBase64,
  applySubstitution,
  detectUnitHeaders,
} from '../../src/core/unwrap.ts';
import { SUBSTITUTION_TABLE } from '../../src/core/substitution-table.ts';
import { makeWrapped, utf8 } from './helpers/wrap.ts';

describe('decodeBase64', () => {
  it('decodes a known vector and ignores whitespace', () => {
    // "Man" -> "TWFu"
    expect([...decodeBase64('TWFu')]).toEqual([0x4d, 0x61, 0x6e]);
    expect([...decodeBase64('T W\nF\tu')]).toEqual([0x4d, 0x61, 0x6e]);
  });

  it('handles padding and stops at it', () => {
    expect([...decodeBase64('TQ==')]).toEqual([0x4d]);
    expect([...decodeBase64('TWE=')]).toEqual([0x4d, 0x61]);
  });
});

describe('applySubstitution', () => {
  it('maps bytes through the table', () => {
    expect([...applySubstitution(new Uint8Array([0, 1, 255]))]).toEqual([
      SUBSTITUTION_TABLE[0],
      SUBSTITUTION_TABLE[1],
      SUBSTITUTION_TABLE[255],
    ]);
  });
});

describe('detectUnitHeaders', () => {
  it('parses type, name and schema-qualified / quoted names', () => {
    const h = detectUnitHeaders(
      'create or replace package body my_schema.foo wrapped\n' +
        'CREATE FUNCTION "My Fn" WRAPPED\n' +
        'create noneditionable type body bar wrapped\n' +
        'package \n  r#stest# wrapped\n',
    );
    expect(h.map((x) => `${x.objectType} ${x.name}`)).toEqual([
      'PACKAGE BODY my_schema.foo',
      'FUNCTION "My Fn"',
      'TYPE BODY bar',
      'PACKAGE r#stest#',
    ]);
    // Only the bare `package ... wrapped` header lacks CREATE.
    expect(h.map((x) => x.hasCreate)).toEqual([true, true, true, false]);
  });
});

describe('unwrap — synthetic round trip', () => {
  it('unwraps a single unit and rebuilds a runnable statement', async () => {
    const body = 'PACKAGE BODY foo IS\n  x NUMBER := 1;\nEND foo;';
    const wrapped = await makeWrapped(utf8(body), { objectType: 'PACKAGE BODY', name: 'FOO' });

    const res = await unwrap(wrapped);
    expect(res.errors).toEqual([]);
    expect(res.units).toHaveLength(1);
    const u = res.units[0]!;
    expect(u.objectType).toBe('PACKAGE BODY');
    expect(u.name).toBe('FOO');
    expect(u.source).toBe(`CREATE OR REPLACE ${body}\n/\n`);
    // Integrity comes from inflate succeeding; the 20-byte prefix is surfaced
    // only as a diagnostic hex string and is not used to validate output.
    expect(u.prefixHex).toMatch(/^[0-9a-f]{40}$/);
    expect(u.encodingUsed).toBe('utf-8');
  });

  it('ignores comment lines between the header and the payload', async () => {
    const body = 'PROCEDURE p IS BEGIN NULL; END;';
    const wrapped = await makeWrapped(utf8(body), { objectType: 'PROCEDURE', name: 'P' });
    // Inject SQL comment lines right after the `wrapped` keyword, before a000000.
    const commented = wrapped.replace(
      /wrapped\n/i,
      'wrapped\n-- this is a comment\n/* and a block comment */\n',
    );

    const plainRes = await unwrap(wrapped);
    const commentedRes = await unwrap(commented);

    expect(commentedRes.errors).toEqual([]);
    expect(commentedRes.units.map((u) => u.source)).toEqual(plainRes.units.map((u) => u.source));
    // The comments must not be mistaken for dropped non-wrapped content.
    expect(commentedRes.droppedNonWrapped).toBe(false);
    expect(commentedRes.warnings).toEqual([]);
  });

  it('ignores comments INSIDE the header (between CREATE, the type and the name)', async () => {
    const body = 'PROCEDURE p IS BEGIN NULL; END;';
    const wrapped = await makeWrapped(utf8(body), { objectType: 'PROCEDURE', name: 'P' });
    // Break the header across several line comments and a block comment, exactly
    // the way Oracle permits (the comments sit between the tokens of the header).
    const commented = wrapped.replace(
      /PROCEDURE P wrapped/i,
      'PROCEDURE\n--\n-- info\n-- test\n/* block\n   comment */\n  P wrapped',
    );

    const plainRes = await unwrap(wrapped);
    const commentedRes = await unwrap(commented);

    expect(commentedRes.errors).toEqual([]);
    expect(commentedRes.units).toHaveLength(1);
    expect(commentedRes.units[0]!.objectType).toBe('PROCEDURE');
    expect(commentedRes.units[0]!.name).toBe('P');
    expect(commentedRes.units[0]!.source).toBe(plainRes.units[0]!.source);
    expect(commentedRes.droppedNonWrapped).toBe(false);
    expect(commentedRes.warnings).toEqual([]);
  });

  it('unwraps a bare header with no CREATE OR REPLACE and keeps it bare', async () => {
    // Oracle's `wrap` utility emits `package <name> wrapped` with no CREATE,
    // often lowercased and split across lines, with #/$ in the name.
    const body = 'PACKAGE r#stest# IS\n  x NUMBER := 1;\nEND r#stest#;';
    const wrapped = (await makeWrapped(utf8(body), { objectType: 'PACKAGE', name: 'r#stest#' })).replace(
      /^CREATE OR REPLACE PACKAGE r#stest# wrapped/i,
      'package \n  r#stest# wrapped',
    );

    const res = await unwrap(wrapped);
    expect(res.errors).toEqual([]);
    expect(res.units).toHaveLength(1);
    expect(res.units[0]!.objectType).toBe('PACKAGE');
    expect(res.units[0]!.name).toBe('r#stest#');
    // No CREATE in the header => no CREATE OR REPLACE prepended to the output.
    expect(res.units[0]!.source).toBe(`${body}\n/\n`);
  });

  it('keeps CREATE OR REPLACE when the header has CREATE', async () => {
    const body = 'PACKAGE foo IS\n  x NUMBER := 1;\nEND foo;';
    const wrapped = await makeWrapped(utf8(body), { objectType: 'PACKAGE', name: 'FOO' });
    const res = await unwrap(wrapped);
    expect(res.units[0]!.source).toBe(`CREATE OR REPLACE ${body}\n/\n`);
  });

  it('unwraps multiple units in original order', async () => {
    const a = await makeWrapped(utf8('PACKAGE a IS END;'), { name: 'A', objectType: 'PACKAGE' });
    const b = await makeWrapped(utf8('PACKAGE BODY a IS END;'), { name: 'A', objectType: 'PACKAGE BODY' });
    const res = await unwrap(`${a}\n${b}`);
    expect(res.errors).toEqual([]);
    expect(res.units.map((u) => `${u.objectType} ${u.name}`)).toEqual([
      'PACKAGE A',
      'PACKAGE BODY A',
    ]);
    expect(res.units[0]!.index).toBe(0);
    expect(res.units[1]!.index).toBe(1);
  });
});

describe('unwrap — dropped non-wrapped content', () => {
  it('flags and reports non-wrapped text, without breaking the unit', async () => {
    const wrapped = await makeWrapped(utf8('PROCEDURE p IS BEGIN NULL; END;'), {
      objectType: 'PROCEDURE',
      name: 'P',
    });
    const input = `-- a leading comment\nPROMPT hello\n\n${wrapped}\nSHOW ERRORS\n`;
    const res = await unwrap(input);
    expect(res.units).toHaveLength(1);
    expect(res.droppedNonWrapped).toBe(true);
    expect(res.warnings.some((w) => /non-wrapped content was not included/.test(w))).toBe(true);
  });

  it('does NOT flag the trailing "/" terminator as dropped content', async () => {
    const wrapped = await makeWrapped(utf8('PROCEDURE p IS BEGIN NULL; END;'), {
      objectType: 'PROCEDURE',
      name: 'P',
    });
    const res = await unwrap(wrapped);
    expect(res.droppedNonWrapped).toBe(false);
  });
});

describe('unwrap — error paths', () => {
  it('reports empty input', async () => {
    const res = await unwrap('   \n  ');
    expect(res.errors[0]!.kind).toBe('empty-input');
    expect(res.units).toEqual([]);
  });

  it('reports no wrapped unit', async () => {
    const res = await unwrap('CREATE TABLE t (id NUMBER);\nSELECT * FROM dual;');
    expect(res.errors[0]!.kind).toBe('no-wrapped-unit');
  });

  it('detects the unsupported 9i format', async () => {
    const wrapped = await makeWrapped(utf8('PROCEDURE p IS BEGIN NULL; END;'), {
      objectType: 'PROCEDURE',
      name: 'P',
      includeA000000: false,
    });
    const res = await unwrap(wrapped);
    expect(res.units).toEqual([]);
    expect(res.errors[0]!.kind).toBe('unsupported-9i');
    expect(res.errors[0]!.unitIndex).toBe(0);
  });

  it('reports corrupt Base64 / failed inflate', async () => {
    const wrapped = await makeWrapped(utf8('PROCEDURE p IS BEGIN NULL; END;'), {
      objectType: 'PROCEDURE',
      name: 'P',
      corrupt: true,
    });
    const res = await unwrap(wrapped);
    expect(res.units).toEqual([]);
    expect(['bad-base64', 'inflate-failed']).toContain(res.errors[0]!.kind);
  });

  it('one bad unit does not abort the rest of a batch', async () => {
    const good = await makeWrapped(utf8('PROCEDURE good IS BEGIN NULL; END;'), {
      objectType: 'PROCEDURE',
      name: 'GOOD',
    });
    const bad = await makeWrapped(utf8('PROCEDURE bad IS BEGIN NULL; END;'), {
      objectType: 'PROCEDURE',
      name: 'BAD',
      includeA000000: false,
    });
    const res = await unwrap(`${bad}\n${good}`);
    expect(res.units.map((u) => u.name)).toEqual(['GOOD']);
    expect(res.errors.map((e) => e.kind)).toContain('unsupported-9i');
  });
});

describe('unwrap — encoding', () => {
  it('falls back to windows-1252 for non-UTF-8 bytes and warns', async () => {
    // 0xE9 alone is invalid UTF-8; it is "é" in windows-1252 / ISO-8859-15.
    const bytes = new Uint8Array([
      ...utf8('PROCEDURE p IS BEGIN NULL; -- '),
      0xe9,
      ...utf8(' END;'),
    ]);
    const wrapped = await makeWrapped(bytes, { objectType: 'PROCEDURE', name: 'P' });

    const res = await unwrap(wrapped);
    expect(res.units[0]!.encodingUsed).toBe('windows-1252');
    expect(res.units[0]!.source).toContain('é');
    expect(res.warnings.some((w) => /windows-1252/.test(w))).toBe(true);
  });

  it('honours an explicit encoding override', async () => {
    const bytes = new Uint8Array([...utf8('PROCEDURE p IS -- '), 0xe9, ...utf8(' END;')]);
    const wrapped = await makeWrapped(bytes, { objectType: 'PROCEDURE', name: 'P' });

    const res = await unwrap(wrapped, { encoding: 'iso-8859-15' });
    expect(res.units[0]!.encodingUsed).toBe('iso-8859-15');
    expect(res.units[0]!.source).toContain('é');
  });
});
