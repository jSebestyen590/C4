import { describe, expect, it, vi } from 'vitest';
import { meldeUeberlassung, ueberlassungText } from './rechteUeberlassungBenachrichtigung';

const basis = {
  empfaengerSub: 'x',
  vonName: 'anna',
  postenBezeichnung: 'Lagerwart',
  rechte: ['waren:verwalten', 'inventar:verwalten'] as const,
  start: '2026-06-01',
  ende: null,
  heute: '2026-06-15',
};

describe('ueberlassungText', () => {
  it('names the Posten and lists the rights', () => {
    expect(ueberlassungText(basis)).toBe(
      'anna hat dir als Lagerwart folgende Rechte überlassen: Waren verwalten, Inventar verwalten.',
    );
  });

  it('leaves out the Posten for a direct grant and shows the period', () => {
    expect(ueberlassungText({ ...basis, postenBezeichnung: null, ende: '2026-12-31' })).toBe(
      'anna hat dir folgende Rechte überlassen: Waren verwalten, Inventar verwalten (bis 31.12.2026).',
    );
    expect(ueberlassungText({ ...basis, start: '2026-07-01', ende: '2026-12-31' })).toContain(
      '(ab 01.07.2026, bis 31.12.2026)',
    );
  });
});

describe('meldeUeberlassung', () => {
  it('sends to the recipient and opens the profile', async () => {
    const senden = vi.fn(async () => 1);
    await meldeUeberlassung({ senden }, basis);
    expect(senden).toHaveBeenCalledWith(
      expect.objectContaining({
        subs: ['x'],
        art: 'rechte.ueberlassen',
        titel: 'Rechte überlassen',
        url: '/app/profil',
      }),
    );
  });
});
