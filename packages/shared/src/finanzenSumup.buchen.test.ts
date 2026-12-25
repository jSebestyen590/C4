import { describe, expect, it } from 'vitest';
import { sumupBuchenSchema } from './finanzenSumup';

describe('sumupBuchenSchema', () => {
  const mit = (n: number) =>
    sumupBuchenSchema.safeParse({
      transaktionIds: Array.from({ length: n }, (_, i) => `t${i}`),
      eventId: null,
      idempotenzSchluessel: crypto.randomUUID(),
    });

  it('accepts 1000 payments at once', () => {
    expect(mit(1000).success).toBe(true);
  });

  it('refuses 1001 payments (DSQL allows 3000 changed rows per transaction)', () => {
    const r = mit(1001);
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error?.issues)).toContain('Höchstens 1000 Zahlungen');
  });
});
