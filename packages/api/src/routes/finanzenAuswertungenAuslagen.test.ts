import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeApp, bearer } from '../test/appTestHelfer';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Dto = Record<string, any>;

describe('USt, G+V and EÜR: Auslagen count with the date of the Erstattung', () => {
  afterEach(() => vi.useRealTimers());

  async function setup() {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2029-06-01T10:00:00Z'));
    const t = makeApp();
    t.userAdmin.konten.mockResolvedValue(
      new Map(
        ['a', 'm2'].map((sub) => [
          sub,
          { sub, kontoName: sub, username: `user-${sub}`, aktiviert: true, enabled: true },
        ]),
      ),
    );
    for (const sub of ['a', 'm2'])
      await t.mitglieder.speichern(sub, {
        vorname: 'A',
        nachname: 'B',
        anrede: 'neutral',
        kontaktkanaele: null,
        discordName: null,
        adresse: null,
        telefon: null,
        ueberMich: null,
        profilbildKey: null,
        geburtsdatum: null,
        geburtstagImKalender: null,
        wohnheim: null,
      });

    const anfrage = (method: string, pfad: string, body?: unknown) =>
      t.app.request(`/api/finanzen${pfad}`, {
        method,
        headers: { ...bearer('admin-token'), 'content-type': 'application/json' },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    const ok = async (method: string, pfad: string, body?: unknown) => {
      const res = await anfrage(method, pfad, body);
      expect(res.ok, `${pfad}: ${await res.clone().text()}`).toBe(true);
      return (await res.json()) as Dto;
    };
    const kat = (await ok('POST', '/konten', { name: 'Material', art: 'aufwand' })).id as string;
    const steller = (await ok('POST', '/rechnungssteller', { name: 'Metro' })).id as string;
    await ok('POST', '/buchungen', {
      idempotenzSchluessel: crypto.randomUUID(),
      datum: '2027-01-02',
      text: 'Startguthaben',
      quelleTyp: 'umbuchung',
      zeilen: [
        { kontoId: 'eroeffnung', betragCent: -100000 },
        { kontoId: 'bank', betragCent: 100000 },
      ],
    });

    let dateien = 0;
    /** Books a Beleg of 11,90 EUR (10,00 net + 1,90 Vorsteuer), by default an Auslage of m2. */
    const beleg = async (extra: Dto = {}) => {
      const hash = String(++dateien).repeat(64);
      const { id } = await ok('POST', '/beleg-entwuerfe', {
        daten: {
          rechnungsstellerId: steller,
          belegdatum: '2027-01-05',
          belegsummeCent: 1190,
          posten: [
            {
              kategorieId: kat,
              text: 'Cola',
              anzahlMilli: 1000,
              einzelpreisCent: 1190,
              steuersatz: 1900,
            },
          ],
          zahlweg: 'auslage',
          mitgliedId: 'm2',
          bezahldatum: null,
          datei: {
            sha256: hash,
            schluessel: `belege/${hash}.pdf`,
            typ: 'application/pdf',
            name: 'rechnung.pdf',
          },
          ...extra,
        },
      });
      const { warnungen } = await ok('GET', `/beleg-entwuerfe/${id}`);
      return ok('POST', `/beleg-entwuerfe/${id}/buchen`, {
        idempotenzSchluessel: crypto.randomUUID(),
        bestaetigt: (warnungen as Dto[]).map((w) => w.code),
      });
    };
    const erstatten = (datum: string, ...belege: Dto[]) =>
      ok('POST', '/erstattungen', {
        idempotenzSchluessel: crypto.randomUUID(),
        mitgliedId: 'm2',
        belegIds: belege.map((b) => b.id),
        datum,
        zahlweg: 'bank',
      });
    const storno = (buchungId: string, datum: string) =>
      ok('POST', `/buchungen/${buchungId}/storno`, {
        idempotenzSchluessel: crypto.randomUUID(),
        datum,
        text: 'Falsch',
      });
    /** [Aufwand net, Vorsteuer] of the EÜR of a year. */
    const euer = async (jahr: number) => {
      const dto = await ok('GET', `/auswertungen/euer?jahr=${jahr}`);
      const vorsteuer = dto.zeilen.find((z: Dto) => z.zeile === 'vorsteuer_gezahlt').betragCent;
      return [dto.summeAusgabenCent - vorsteuer, vorsteuer];
    };
    return { ok, kat, beleg, erstatten, storno, euer };
  }

  it('links every settled Beleg in the booking of an Erstattung, also after a storno', async () => {
    const t = await setup();
    const b1 = await t.beleg();
    const b2 = await t.beleg();
    const erstattung = await t.erstatten('2029-05-01', b2, b1);
    const belege = async (id: string) => (await t.ok('GET', `/buchungen/${id}`)).belege;
    const beide = [b1, b2].map((b) => ({ id: b.id, nummer: b.nummer }));
    expect(await belege(erstattung.buchungId)).toEqual(beide);
    expect(await belege(b1.buchungId)).toEqual([]);

    await t.storno(erstattung.buchungId, '2029-05-02');
    expect(await belege(erstattung.buchungId)).toEqual(beide);
  });

  it('is empty until reimbursed, then counts in the year of the Erstattung', async () => {
    const t = await setup();
    const b1 = await t.beleg();
    const b2 = await t.beleg();
    expect(await t.euer(2027)).toEqual([0, 0]);
    expect(await t.euer(2028)).toEqual([0, 0]);
    await t.erstatten('2028-01-10', b1, b2);
    expect(await t.euer(2027)).toEqual([0, 0]);
    expect(await t.euer(2028)).toEqual([2000, 380]);
  });

  it('keeps the year of a reversed Erstattung and counts the Storno negatively', async () => {
    const t = await setup();
    const b = await t.beleg();
    const erstattung = await t.erstatten('2028-01-10', b);
    await t.storno(erstattung.buchungId, '2029-01-10');
    expect(await t.euer(2028)).toEqual([1000, 190]);
    expect(await t.euer(2029)).toEqual([-1000, -190]);
    await t.erstatten('2029-02-01', b);
    expect(await t.euer(2028)).toEqual([1000, 190]);
    expect(await t.euer(2029)).toEqual([0, 0]);
  });

  it('leaves out a reversed Auslage that was never reimbursed', async () => {
    const t = await setup();
    const b = await t.beleg();
    await t.storno(b.buchungId, '2028-01-10');
    expect(await t.euer(2027)).toEqual([0, 0]);
    expect(await t.euer(2028)).toEqual([0, 0]);
  });

  /** G+V Aufwand and USt Vorsteuer (Kz 66) per month of a year. */
  const monate = async (t: Awaited<ReturnType<typeof setup>>, jahr: number) => {
    const zeitraum = `?von=${jahr}-01-01&bis=${jahr}-12-31&intervall=monat`;
    const guv = await t.ok('GET', `/auswertungen/guv${zeitraum}`);
    const ust = await t.ok('GET', `/auswertungen/ust${zeitraum}`);
    return {
      aufwand: guv.summen.aufwandCent as number[],
      vorsteuer: ust.zeitraeume.map((z: Dto) => z.kennzahlen.kz66Cent) as number[],
    };
  };
  const leer = () => Array<number>(12).fill(0);
  const imMonat = (monat: number, cent: number) => leer().map((_, i) => (i === monat ? cent : 0));

  it('leaves Belege paid by bank on the Beleg date', async () => {
    const t = await setup();
    await t.beleg({ zahlweg: 'bank', mitgliedId: null, bezahldatum: '2027-01-06' });
    expect(await t.euer(2027)).toEqual([1000, 190]);
    expect(await monate(t, 2027)).toEqual({
      aufwand: imMonat(0, 1000),
      vorsteuer: imMonat(0, 190),
    });
  });

  it('counts in G+V and USt in the month of the Erstattung, not of the Beleg', async () => {
    const t = await setup();
    const b = await t.beleg();
    await t.erstatten('2028-03-10', b);
    expect(await monate(t, 2027)).toEqual({ aufwand: leer(), vorsteuer: leer() });
    expect(await monate(t, 2028)).toEqual({
      aufwand: imMonat(2, 1000),
      vorsteuer: imMonat(2, 190),
    });
  });

  it('leaves an open Auslage out of G+V and USt', async () => {
    const t = await setup();
    await t.beleg();
    for (const jahr of [2027, 2028])
      expect(await monate(t, jahr)).toEqual({ aufwand: leer(), vorsteuer: leer() });
  });

  it('counts the Storno of an Erstattung negatively in its month', async () => {
    const t = await setup();
    const b = await t.beleg();
    const erstattung = await t.erstatten('2028-01-10', b);
    await t.storno(erstattung.buchungId, '2028-05-10');
    expect(await monate(t, 2028)).toEqual({
      aufwand: imMonat(0, 1000).map((w, i) => (i === 4 ? -1000 : w)),
      vorsteuer: imMonat(0, 190).map((w, i) => (i === 4 ? -190 : w)),
    });
  });

  it('gives the same Aufwand, Vorsteuer and Umsatzsteuer in G+V, USt and EÜR', async () => {
    const t = await setup();
    await t.beleg({ zahlweg: 'bank', mitgliedId: null, bezahldatum: '2027-01-06' });
    const [b1, b2, b3] = [await t.beleg(), await t.beleg(), await t.beleg()];
    await t.beleg(); // stays open
    await t.erstatten('2027-02-10', b1);
    await t.erstatten('2028-02-10', b2);
    const erstattung = await t.erstatten('2028-03-10', b3);
    await t.storno(erstattung.buchungId, '2028-04-10');
    for (const jahr of [2027, 2028]) {
      const zeitraum = `?von=${jahr}-01-01&bis=${jahr}-12-31&intervall=jahr`;
      const euer = await t.ok('GET', `/auswertungen/euer?jahr=${jahr}`);
      const netto = await t.ok('GET', `/auswertungen/guv${zeitraum}&betrag=netto`);
      const brutto = await t.ok('GET', `/auswertungen/guv${zeitraum}&betrag=brutto`);
      const ust = await t.ok('GET', `/auswertungen/ust${zeitraum}`);
      const zeile = (name: string) =>
        euer.zeilen.find((z: Dto) => z.zeile === name)?.betragCent ?? 0;
      const vorsteuer = zeile('vorsteuer_gezahlt') as number;
      const umsatzsteuer = zeile('umsatzsteuer_vereinnahmt') as number;
      const ustZeilen = ust.zeitraeume[0].zeilen as Dto[];
      expect(ustZeilen.reduce((s, z) => s + z.vorsteuerCent, 0)).toBe(vorsteuer);
      expect(ustZeilen.reduce((s, z) => s + z.ustCent, 0)).toBe(umsatzsteuer);
      expect(netto.gesamt.aufwandCent).toBe(euer.summeAusgabenCent - vorsteuer);
      expect(netto.gesamt.erloeseCent).toBe(euer.summeEinnahmenCent - umsatzsteuer);
      expect(netto.gesamt.ergebnisCent).toBe(euer.ueberschussCent - umsatzsteuer + vorsteuer);
      expect(brutto.gesamt.aufwandCent).toBe(netto.gesamt.aufwandCent + vorsteuer);
    }
  });
});
