import { describe, expect, it } from 'vitest';
import {
  rechteUeberlassungAendernSchema,
  rechteUeberlassungDatenSchema,
  ueberlassungEnde,
  ueberlassungWirksam,
} from './rechteUeberlassung';

const heute = '2026-06-15';
const direkt = { rechte: ['waren:verwalten'], start: '2026-06-01', ende: null, besetzungId: null };
const vomPosten = { ...direkt, besetzungId: 'b1' };
const besetzung = { startDatum: '2026-01-01', endDatum: null, postenArchiviert: false };

describe('ueberlassungWirksam', () => {
  it('applies a direct grant within its period, both ends inclusive', () => {
    expect(ueberlassungWirksam(direkt, heute)).toEqual({
      wirksameRechte: ['waren:verwalten'],
      hinweis: null,
    });
    expect(ueberlassungWirksam({ ...direkt, start: heute, ende: heute }, heute).hinweis).toBeNull();
  });

  it('reports a Überlassung that has not started or has ended', () => {
    expect(ueberlassungWirksam({ ...direkt, start: '2026-06-16' }, heute)).toEqual({
      wirksameRechte: [],
      hinweis: 'beginnt',
    });
    expect(ueberlassungWirksam({ ...direkt, ende: '2026-06-14' }, heute)).toEqual({
      wirksameRechte: [],
      hinweis: 'abgelaufen',
    });
  });

  it('needs a Besetzung with active rights for a Überlassung from a Posten', () => {
    const rechte = ['waren:verwalten'];
    expect(ueberlassungWirksam(vomPosten, heute, besetzung, rechte).wirksameRechte).toEqual(rechte);
    expect(ueberlassungWirksam(vomPosten, heute, undefined, rechte).hinweis).toBe(
      'posten_abgegeben',
    );
  });

  it('keeps applying through the transition month after the Besetzung ended', () => {
    const rechte = ['waren:verwalten'];
    const beendet = { ...besetzung, endDatum: '2026-05-15' };
    expect(ueberlassungWirksam(vomPosten, heute, beendet, rechte).hinweis).toBeNull();
    const laenger = { ...besetzung, endDatum: '2026-05-14' };
    expect(ueberlassungWirksam(vomPosten, heute, laenger, rechte)).toEqual({
      wirksameRechte: [],
      hinweis: 'posten_abgegeben',
    });
  });

  it('does not apply a Besetzung whose rights start in the future', () => {
    const spaeter = { ...besetzung, startDatum: '2026-08-01' };
    expect(ueberlassungWirksam(vomPosten, heute, spaeter, ['waren:verwalten']).hinweis).toBe(
      'posten_abgegeben',
    );
  });

  it('ends with an archived Posten', () => {
    const archiv = { ...besetzung, postenArchiviert: true };
    expect(ueberlassungWirksam(vomPosten, heute, archiv, ['waren:verwalten'])).toEqual({
      wirksameRechte: [],
      hinweis: 'posten_archiviert',
    });
  });

  it('only counts rights the Posten still grants', () => {
    const zwei = { ...vomPosten, rechte: ['waren:verwalten', 'inventar:verwalten'] };
    expect(ueberlassungWirksam(zwei, heute, besetzung, ['inventar:verwalten'])).toEqual({
      wirksameRechte: ['inventar:verwalten'],
      hinweis: 'recht_entfernt',
    });
    expect(ueberlassungWirksam(zwei, heute, besetzung, [])).toEqual({
      wirksameRechte: [],
      hinweis: 'recht_entfernt',
    });
  });

  it('ignores unknown stored rights', () => {
    expect(
      ueberlassungWirksam({ ...direkt, rechte: ['gibt:es:nicht'] }, heute).wirksameRechte,
    ).toEqual([]);
  });
});

describe('rechteUeberlassungDatenSchema', () => {
  const ok = { empfaengerSub: 'x', rechte: ['waren:verwalten'] };

  it('defaults start to today, no end and no Posten', () => {
    const daten = rechteUeberlassungDatenSchema.parse(ok);
    expect(daten.ende).toBeNull();
    expect(daten.postenId).toBeNull();
    expect(daten.start).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('removes duplicate rights and needs at least one', () => {
    expect(
      rechteUeberlassungDatenSchema.parse({ ...ok, rechte: ['waren:verwalten', 'waren:verwalten'] })
        .rechte,
    ).toEqual(['waren:verwalten']);
    expect(rechteUeberlassungDatenSchema.safeParse({ ...ok, rechte: [] }).success).toBe(false);
  });

  it('rejects unknown rights, a missing recipient and an end before the start', () => {
    expect(
      rechteUeberlassungDatenSchema.safeParse({ ...ok, rechte: ['content:read'] }).success,
    ).toBe(false);
    expect(rechteUeberlassungDatenSchema.safeParse({ ...ok, empfaengerSub: '' }).success).toBe(
      false,
    );
    expect(
      rechteUeberlassungDatenSchema.safeParse({ ...ok, start: '2026-06-10', ende: '2026-06-09' })
        .success,
    ).toBe(false);
  });

  it('accepts rechte:vergeben', () => {
    expect(
      rechteUeberlassungDatenSchema.safeParse({ ...ok, rechte: ['rechte:vergeben'] }).success,
    ).toBe(true);
  });
});

describe('rechteUeberlassungAendernSchema', () => {
  it('needs a start and checks the period', () => {
    const rechte = ['waren:verwalten'];
    expect(rechteUeberlassungAendernSchema.safeParse({ rechte }).success).toBe(false);
    expect(
      rechteUeberlassungAendernSchema.safeParse({ rechte, start: '2026-01-02', ende: '2026-01-01' })
        .success,
    ).toBe(false);
    expect(rechteUeberlassungAendernSchema.safeParse({ rechte, start: '2026-01-01' }).success).toBe(
      true,
    );
  });
});

describe('ueberlassungEnde', () => {
  const b = { startDatum: '2026-12-01', endDatum: '2026-12-01' };
  it('uses the end of the Posten rights (plus transition month) for open Überlassungen', () => {
    expect(ueberlassungEnde({ ende: null, besetzungId: 'b' }, b)).toEqual({
      ende: '2027-01-01',
      ausPosten: true,
    });
  });
  it('keeps an earlier own end', () => {
    expect(ueberlassungEnde({ ende: '2026-12-15', besetzungId: 'b' }, b)).toEqual({
      ende: '2026-12-15',
      ausPosten: false,
    });
  });
  it('stays open for an open Besetzung and for direct grants', () => {
    const offen = { startDatum: '2026-12-01', endDatum: null };
    expect(ueberlassungEnde({ ende: null, besetzungId: 'b' }, offen)).toEqual({
      ende: null,
      ausPosten: false,
    });
    expect(ueberlassungEnde({ ende: null, besetzungId: null })).toEqual({
      ende: null,
      ausPosten: false,
    });
  });
});
