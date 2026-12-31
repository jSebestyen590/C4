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
