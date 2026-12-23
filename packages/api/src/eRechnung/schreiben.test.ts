import { describe, expect, it } from 'vitest';
import { eRechnungSchreiben } from '../../../shared/src/eRechnung/eRechnungSchreiben';
import { rechnungQuellen } from '../../../shared/src/eRechnung/fixtures/rechnungQuellen';
import { schematronPruefen } from './schematron';

/** Rules that guard the calculation of the written invoice: none of them may fire. */
const RECHENREGELN = [
  'BR-CO-10',
  'BR-CO-13',
  'BR-CO-14',
  'BR-CO-15',
  'BR-CO-16',
  'BR-CO-17',
  'BR-S-08',
];

describe('eRechnungSchreiben gegen das EN-16931-Schematron', () => {
  for (const [name, quelle] of Object.entries(rechnungQuellen)) {
    it(`${name}: keine Schematron-Funde`, async () => {
      const funde = (await schematronPruefen(eRechnungSchreiben(quelle), 'cii')).filter(
        (m) => m.quelle === 'schematron' || m.code === 'C4-SCHEMATRON',
      );
      expect(funde).toEqual([]);
    });
  }

  it('Rechen- und Positionsregeln treten nicht auf', async () => {
    for (const quelle of Object.values(rechnungQuellen)) {
      const codes = (await schematronPruefen(eRechnungSchreiben(quelle), 'cii')).map((m) => m.code);
      for (const regel of [...RECHENREGELN, 'BR-24', 'BR-25', 'BR-26', 'BR-CO-04'])
        expect(codes).not.toContain(regel);
    }
  });

  it('Negativtest: eine manipulierte Gesamtsumme meldet BR-CO-15', async () => {
    const xml = eRechnungSchreiben(rechnungQuellen.zweiSaetze!).replace(
      /<ram:GrandTotalAmount>[\d.]+</,
      '<ram:GrandTotalAmount>1.00<',
    );
    const codes = (await schematronPruefen(xml, 'cii')).map((m) => m.code);
    expect(codes).toContain('BR-CO-15');
  });
});
