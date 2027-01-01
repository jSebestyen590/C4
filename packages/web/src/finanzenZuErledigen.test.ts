import { describe, expect, it } from 'vitest';
import { aufgaben } from './finanzenZuErledigen';

describe('aufgaben', () => {
  it('leaves out zero and unloaded counts', () => {
    expect(
      aufgaben({
        posteingang: 0,
        auslagen: { anzahl: 0, summeCent: 0 },
        festschreiben: null,
      }),
    ).toEqual([]);
  });

  it('uses singular and plural', () => {
    expect(aufgaben({ eingereicht: 1, zaehlungen: 2 }).map((a) => `${a.anzahl} ${a.text}`)).toEqual(
      ['1 eingereichter Beleg', '2 offene Zählungen'],
    );
  });

  const buch = (erstelltAm: string | null, heute = '2026-12-28') =>
    aufgaben({ buchAbrechnung: { erstelltAm, heute } });

  it('asks for a Buch Abrechnung from the eighth day on, by Berlin calendar days', () => {
    expect(buch('2026-12-21T08:00:00Z')).toEqual([]);
    expect(buch('2026-12-20T08:00:00Z')).toEqual([
      {
        to: '/finanzen/buch/abrechnen',
        anzahl: 1,
        text: 'Buch abrechnen (zuletzt am 20.12.2026)',
      },
    ]);
    // 23:30 UTC is already the next day in Berlin.
    expect(buch('2026-12-20T23:30:00Z')).toEqual([]);
  });

  it('asks for a first Abrechnung, but not without the right', () => {
    expect(buch(null).map((a) => a.text)).toEqual(['Buch abrechnen (noch keine Abrechnung)']);
    expect(aufgaben({})).toEqual([]);
  });

  it('highlights a due Festschreibung', () => {
    expect(aufgaben({ festschreiben: { monat: '2026-11-01', faellig: true } })).toEqual([
      {
        to: '/finanzen/festschreibung',
        anzahl: 1,
        text: 'Monat 11/2026 festschreiben (fällig)',
        hervorheben: true,
      },
    ]);
  });
});
