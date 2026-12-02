import { describe, it, expect } from 'vitest';
import { SUBSTITUTION_TABLE } from '../../src/core/substitution-table.ts';

describe('substitution table', () => {
  it('has exactly 256 entries', () => {
    expect(SUBSTITUTION_TABLE.length).toBe(256);
  });

  it('is a bijection (a permutation of 0..255)', () => {
    const seen = new Set(SUBSTITUTION_TABLE);
    expect(seen.size).toBe(256);
    for (let i = 0; i < 256; i++) expect(seen.has(i)).toBe(true);
  });

  it('matches known anchor values from the public-domain source', () => {
    // Guards against an accidental bad regeneration.
    expect(SUBSTITUTION_TABLE[0]).toBe(0x3d);
    expect(SUBSTITUTION_TABLE[1]).toBe(0x65);
    expect(SUBSTITUTION_TABLE[255]).toBe(0xce);
    expect(SUBSTITUTION_TABLE[166]).toBe(0x00);
  });
});
