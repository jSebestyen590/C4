import { describe, expect, it } from 'vitest';
import type { UstZeitraumDto } from '@c4/shared';
import { istLeererUstZeitraum, kz83Text } from './ustLogik';

const leer: UstZeitraumDto = {
  schluessel: '2027-Q2',
  label: '2. Quartal 2027',
  zeilen: [],
  kennzahlen: {
    kz81Cent: 0,
    kz81UstCent: 0,
    kz86Cent: 0,
    kz86UstCent: 0,
    kz66Cent: 0,
    kz83Cent: 0,
  },
  vorauszahlungCent: 0,
};

describe('ustLogik', () => {
  it('treats only periods without any amount as empty', () => {
    expect(istLeererUstZeitraum(leer)).toBe(true);
    expect(istLeererUstZeitraum({ ...leer, vorauszahlungCent: 100 })).toBe(false);
    // Lines that cancel out to zero still are turnover.
    expect(
      istLeererUstZeitraum({
        ...leer,
        zeilen: [
          {
            satz: 1900,
            art: 'regel',
            bemessungCent: 0,
            ustCent: 0,
            vorsteuerCent: 0,
            zahllastCent: 0,
          },
        ],
      }),
    ).toBe(false);
  });

  it('calls a negative Kz 83 a refund', () => {
    expect(kz83Text(-1)).toBe('Erstattung');
    expect(kz83Text(0)).toBe('Verbleibende Umsatzsteuer');
  });
});
