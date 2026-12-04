import { describe, expect, it } from 'vitest';
import { temporaeresPasswort } from './admin';

describe('temporaeresPasswort', () => {
  it('meets the pool policy and uses only easy-to-type characters', () => {
    for (let i = 0; i < 200; i++) {
      const pw = temporaeresPasswort();
      expect(pw).toHaveLength(14);
      expect(pw).toMatch(/[A-Z]/);
      expect(pw).toMatch(/[a-z]/);
      expect(pw).toMatch(/[0-9]/);
      expect(pw).toMatch(/^[A-HJ-NP-Za-km-z2-9]+$/);
    }
  });
});
