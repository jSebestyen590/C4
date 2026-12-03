import { GENESIS_HASH, pruefeSchulungsKette, type KettenSchulungsEintrag } from '@c4/shared';
import { describe, expect, it } from 'vitest';
import { eintragErzeugen, zeileZuEintrag } from './schulungKette';

const abschluss = {
  schulung_id: 's1',
  schulung_name: 'Hygiene',
  event_id: 'e1',
  datum: '2027-06-15',
  gueltigkeit_monate: 12,
  gueltig_bis: '2028-06-15',
  teilnehmende: ['b', 'a'],
};

describe('eintragErzeugen', () => {
  it('verkettet Einträge lückenlos und sortiert Teilnehmende', async () => {
    const jetzt = new Date('2027-06-15T18:00:00.123Z');
    const e1 = await eintragErzeugen(
      { wert: 1, letzterHash: GENESIS_HASH },
      { typ: 'abschluss', terminId: 't1', inhalt: abschluss, erstelltVon: 'u1' },
      jetzt,
      'id1',
    );
    const e2 = await eintragErzeugen(
      { wert: 2, letzterHash: e1.hash },
      { typ: 'bestaetigung', terminId: 't1', inhalt: { sub: 'a' }, erstelltVon: 'a' },
      jetzt,
      'id2',
    );
    expect(e1.prevHash).toBe(GENESIS_HASH);
    expect(e1.inhalt).toMatchObject({ teilnehmende: ['a', 'b'] });
    expect(e1.erstelltAm).toBe('2027-06-15T18:00:00.123Z');
    const r = await pruefeSchulungsKette([e1, e2], { wert: 2, letzterHash: e2.hash });
    expect(r.fehler).toEqual([]);
  });

  it('Zeilen aus der Datenbank ergeben dieselbe Kette (Inhalt als JSON-Text, Zeit als Date)', async () => {
    const e = await eintragErzeugen(
      { wert: 1, letzterHash: GENESIS_HASH },
      { typ: 'abschluss', terminId: 't1', inhalt: abschluss, erstelltVon: 'u1' },
      new Date('2027-06-15T18:00:00.123Z'),
      'id1',
    );
    const zeile = {
      seq: e.seq,
      id: e.id,
      typ: e.typ,
      terminId: e.terminId,
      inhalt: JSON.stringify(e.inhalt),
      erstelltVon: e.erstelltVon,
      erstelltAm: new Date(e.erstelltAm),
      prevHash: e.prevHash,
      hash: e.hash,
    };
    const zurueck: KettenSchulungsEintrag = zeileZuEintrag(zeile);
    expect((await pruefeSchulungsKette([zurueck])).fehler).toEqual([]);
  });
});
