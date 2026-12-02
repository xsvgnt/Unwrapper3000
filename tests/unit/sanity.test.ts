import { describe, it, expect } from 'vitest';

// Minimal sanity test so the scaffold's test command is meaningful before the
// core module lands in milestone 2. Replaced/augmented by real tests there.
describe('scaffold sanity', () => {
  it('runs vitest', () => {
    expect(1 + 1).toBe(2);
  });

  it('has WebCrypto and TextDecoder available (needed by the core)', () => {
    expect(typeof crypto.subtle.digest).toBe('function');
    expect(typeof TextDecoder).toBe('function');
  });
});
