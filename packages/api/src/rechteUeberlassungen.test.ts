import { describe, expect, it } from 'vitest';
import { wirkung, type UeberlassungDetail } from './rechteUeberlassungen';

const heute = '2026-06-15';

const vomPosten = (ueber: Partial<UeberlassungDetail> = {}): UeberlassungDetail => ({
  id: 'u1',
  empfaengerSub: 'x',
  besetzungId: 'b1',
  start: '2026-06-01',
  ende: null,
  erstelltVonSub: 'v',
  erstelltAm: new Date('2026-06-01T10:00:00Z'),
  rechte: ['waren:verwalten', 'inventar:verwalten'],
  besetzung: { mitgliedSub: 'v', startDatum: '2026-01-01', endDatum: null },
  posten: {
    id: 'p1',
    name: 'Lager',
    bezeichnungMaennlich: null,
    bezeichnungWeiblich: null,
    bezeichnungNeutral: null,
    archiviert: false,
    rechte: ['waren:verwalten', 'inventar:verwalten'],
  },
  ...ueber,
});

describe('wirkung', () => {
  it('applies the rights of a Überlassung from an active Besetzung', () => {
    expect(wirkung(vomPosten(), heute)).toEqual({
      wirksameRechte: ['waren:verwalten', 'inventar:verwalten'],
      hinweis: null,
    });
  });

  it('ends with the rights period of the Besetzung, also when others still hold the Posten', () => {
    const beendet = vomPosten({
      besetzung: { mitgliedSub: 'v', startDatum: '2026-01-01', endDatum: '2026-04-30' },
    });
    expect(wirkung(beendet, heute)).toEqual({ wirksameRechte: [], hinweis: 'posten_abgegeben' });
    expect(wirkung({ ...beendet, start: '2026-05-01' }, '2026-05-30').hinweis).toBeNull();
  });

  it('follows the rights the Posten grants today', () => {
    const u = vomPosten();
    const ohne = {
      ...u,
      posten: u.posten && { ...u.posten, rechte: ['waren:verwalten' as const] },
    };
    expect(wirkung(ohne, heute)).toEqual({
      wirksameRechte: ['waren:verwalten'],
      hinweis: 'recht_entfernt',
    });
  });

  it('applies a direct grant by its period alone', () => {
    const direkt = vomPosten({ besetzungId: null, besetzung: null, posten: null });
    expect(wirkung(direkt, heute).wirksameRechte).toHaveLength(2);
    expect(wirkung({ ...direkt, ende: '2026-06-14' }, heute).hinweis).toBe('abgelaufen');
    expect(wirkung({ ...direkt, start: '2026-07-01' }, heute).hinweis).toBe('beginnt');
  });

  it('treats a Überlassung whose Besetzung is gone as given up', () => {
    expect(wirkung(vomPosten({ besetzung: null, posten: null }), heute).hinweis).toBe(
      'posten_abgegeben',
    );
  });
});
