import { randomUUID } from 'node:crypto';
import {
  archivierenFehler,
  buchungsBetragCent,
  anzahlenAus,
  berechneZaehlung,
  buchungsdatumFuer,
  festgeschriebenBis,
  kontoHatEuerZeile,
  monatAnzeigen,
  naechsterFestschreibbarerMonat,
  type FestschreibungHinweisDto,
  GENESIS_HASH,
  kassenabrechnungBuchungstext,
  kasseKontenFehler,
  KASSENZAEHLUNG_FRIST_FEHLER,
  KASSENZAEHLUNG_SPAETER_FEHLER,
  gesperrteKassen,
  kassenzaehlungOffen,
  stueckelungSumme,
  type KassenabrechnungDetailEintrag,
  type KassenabrechnungListeEintrag,
  type KassenKonto,
  type KassenzaehlungEintrag,
  pruefeBestand,
  pruefeBuchung,
  pruefeGruppenregel,
  saldoGesamt,
  SAFE_KONTO_ID,
  stornoZeilen,
  stueckelungVollstaendig,
  zaehlungBuchungstext,
  type BestandKonto,
  type PruefKonto,
  type ZaehlungDetailEintrag,
  type ZaehlungListeEintrag,
  type BuchungDetailEintrag,
  type BuchungListeEintrag,
  type JournalEintrag,
  type BuchungRichtungDto,
  type KettenBuchung,
  type KontoDto,
  STEUERSATZ_ZEITRAEUME_SEED,
  SUMUP_ERLOES_KONTO_ID,
} from '@c4/shared';
import {
  baueEventKassen,
  baueKasseDto,
  eventTitelAnzeige,
  kasseNutzbarFehler,
  letzteAbrechnung,
  neuesteJeEvent,
  planeKassenabrechnung,
  type AbrechnungKurz,
} from './finanzenKassen';
import {
  bargeldUebersicht,
  BuchungUngueltig,
  buchungErzeugen,
  entwurfZeilen,
  EUER_ART_FEHLER,
  euerZeileNach,
  FestschreibungKonflikt,
  type DatenexportEintrag,
  type FestschreibungEintrag,
  KontoKonflikt,
  KontoUngueltig,
  ohnePos,
  StornoKonflikt,
  stornoText,
  zaehlungKontoFehler,
  type FinanzenStore,
} from './finanzen';
import { datumBerlin } from './finanzenBelege';
import { createFakeBelegeStore, createFakeLager } from './finanzenBelege.fake';
import { erstattungStornoMeldung } from './finanzenBelege';
import { createFakeRechnungenStore } from './finanzenRechnungen.fake';
import { createFakeAuswertungenStore } from './finanzenAuswertungen.fake';
import { createFakeSumupStore } from './finanzenSumup.fake';

/** Master data of a Kasse in the fake (like `fin_kassen` and `fin_kassen_grundbestand`). */
interface FakeKasse {
  erloesId: string;
  zielId: string;
  grundbestand: Map<number, number>;
  kategorieIds: Set<string>;
}

/** An event as the fake knows it (the real store reads the `events` table). */
export interface FakeEvent {
  /** Default `kat`. */
  kategorieId?: string;
  titel: string | null;
  kategorie: string;
  /** ISO timestamp. */
  beginn: string;
  /** ISO timestamp; default `beginn` + 4 h. */
  ende?: string;
  abgesagt: boolean;
}

/** Map-backed Finanzen store for tests; seeded like migrations 0148 and 0149. */
export function createFakeFinanzenStore() {
  const konten = new Map<string, Omit<KontoDto, 'saldoCent' | 'saldoGesamtCent'>>();
  for (const k of [
    { id: 'safe', name: 'Safe', art: 'bargeld', stueckelung: false },
    { id: 'bank', name: 'Bank (Fyrst)', art: 'bank', stueckelung: false },
    { id: 'geldtransit', name: 'Geldtransit', art: 'durchlauf', stueckelung: false },
    { id: 'eroeffnung', name: 'Eröffnung / Saldovortrag', art: 'neutral', stueckelung: false },
    { id: 'kassendifferenz', name: 'Kassendifferenz', art: 'neutral', stueckelung: false },
    { id: 'auslagen', name: 'Auslagen Mitglieder', art: 'durchlauf', stueckelung: false },
    {
      id: 'forderungen_mitglieder',
      name: 'Forderungen an Mitglieder',
      art: 'durchlauf',
      stueckelung: false,
    },
    { id: 'pfand', name: 'Pfand/Leergut', art: 'durchlauf', stueckelung: false },
    { id: 'forderungen', name: 'Forderungen aus Rechnungen', art: 'durchlauf', stueckelung: false },
    {
      id: 'erloese_offen',
      name: 'Erlöse aus offenen Rechnungen',
      art: 'durchlauf',
      stueckelung: false,
    },
    { id: 'sumup', name: 'SumUp-Guthaben', art: 'durchlauf', stueckelung: false },
    { id: 'sumup-gebuehren', name: 'SumUp-Gebühren', art: 'aufwand', stueckelung: false },
    { id: 'ust-finanzamt', name: 'Umsatzsteuer Finanzamt', art: 'neutral', stueckelung: false },
  ] as const) {
    konten.set(k.id, {
      ...k,
      parentId: null,
      steuersatzArt: null,
      euerZeile: k.id === 'sumup-gebuehren' ? 'sonstige_ausgaben' : null,
      archiviert: false,
    });
  }
  // Like migration 0272: card revenue at 19 %.
  konten.set('kartenerloese', {
    id: 'kartenerloese',
    name: 'Kartenerlöse',
    art: 'erloes',
    stueckelung: false,
    parentId: null,
    steuersatzArt: 'regel',
    euerZeile: 'umsatz',
    archiviert: false,
  });
  /** Ordered by seq. */
  const buchungen: KettenBuchung[] = [];
  const belegDateien: { sha256: string; schluessel: string }[] = [];
  const zaehler = { wert: 0, letzterHash: GENESIS_HASH };
  const exporte: {
    datum: string;
    vonSeq: number;
    bisSeq: number;
    kopfHash: string;
    schluessel: string;
    erstelltAm: Date;
  }[] = [];
  /** Zählungen in insertion order; the idempotency key is unique like the index. */
  const zaehlungenListe: (ZaehlungDetailEintrag & { schluessel: string })[] = [];
  /** Idempotency key -> booking, like the unique index. */
  const schluessel = new Map<string, { id: string; seq: number }>();
  /** Events the Kassen code looks up; tests seed them. */
  const events = new Map<string, FakeEvent>();
  const kassen = new Map<string, FakeKasse>();
  /** Event id -> explicitly set Kassen (absent = the Kategorie default applies). */
  const eventKassenListe = new Map<string, Set<string>>();
  /** An event without end lasts 4 hours here. */
  const eventFristOffen = (e: { beginn: string; ende?: string }) =>
    kassenzaehlungOffen(e.ende ?? new Date(Date.parse(e.beginn) + 4 * 3_600_000), Date.now());
  /** Known event Kategorien. */
  const kategorien = new Set<string>(['kat']);
  const kategorienPruefen = (ids: readonly string[]) => {
    if (ids.some((k) => !kategorien.has(k)))
      throw new KontoUngueltig('Eine Event-Kategorie gibt es nicht.');
  };
  /** Dienst-Zählungen in insertion order (newest last). */
  const kassenzaehlungenListe: (KassenzaehlungEintrag & { schluessel: string })[] = [];
  const abrechnungenListe: (KassenabrechnungDetailEintrag & {
    schluessel: string;
    ereignisse: number;
  })[] = [];

  const saldo = (id: string) =>
    buchungen.reduce(
      (s, b) => s + b.zeilen.filter((z) => z.kontoId === id).reduce((t, z) => t + z.betragCent, 0),
      0,
    );
  const hatZeilen = (id: string) => buchungen.some((b) => b.zeilen.some((z) => z.kontoId === id));
  const hatUnterkonten = (id: string) => [...konten.values()].some((k) => k.parentId === id);
  const pruefKonten = (): PruefKonto[] =>
    [...konten.values()].map((k) => ({ ...k, hatUnterkonten: hatUnterkonten(k.id) }));
  const bestandKonto = (id: string): BestandKonto | undefined => {
    const k = konten.get(id);
    if (!k) return undefined;
    const anzahl = new Map<number, number>();
    for (const b of buchungen)
      for (const z of b.zeilen)
        if (z.kontoId === id)
          for (const s of z.stueckelung)
            anzahl.set(s.nennwertCent, (anzahl.get(s.nennwertCent) ?? 0) + s.anzahl);
    return {
      id,
      name: k.name,
      art: k.art,
      stueckelung: k.stueckelung,
      saldoCent: saldo(id),
      anzahl,
    };
  };
  const alleBestand = () => [...konten.keys()].flatMap((id) => bestandKonto(id) ?? []);
  const bestimmeParent = (id: string | null, parentId: string) => {
    if (id !== null && parentId === id)
      throw new KontoUngueltig('Ein Konto kann nicht sein eigenes Unterkonto sein.');
    if (!konten.has(parentId)) throw new KontoUngueltig('Das übergeordnete Konto gibt es nicht.');
    for (let p: string | null | undefined = parentId; p; p = konten.get(p)?.parentId) {
      if (id !== null && p === id)
        throw new KontoUngueltig('Das übergeordnete Konto liegt selbst unter diesem Konto.');
    }
    const bisher = id === null ? null : (konten.get(id)?.parentId ?? null);
    if (parentId !== bisher && hatZeilen(parentId))
      throw new KontoKonflikt(
        `Das Konto „${konten.get(parentId)!.name}“ hat schon Buchungen und kann keine Unterkonten bekommen.`,
      );
  };

  const eintrag = (b: KettenBuchung): BuchungListeEintrag => {
    const original = b.stornoVon ? buchungen.find((x) => x.id === b.stornoVon) : undefined;
    const durch = buchungen.find((x) => x.stornoVon === b.id);
    return {
      id: b.id,
      seq: b.seq,
      datum: b.datum,
      text: b.text,
      quelleTyp: b.quelleTyp,
      eventId: b.eventId,
      stornoVon: original ? { id: original.id, seq: original.seq } : null,
      storniertDurch: durch ? { id: durch.id, seq: durch.seq } : null,
      betragCent: buchungsBetragCent(
        b.zeilen.map((z) => ({ betragCent: z.betragCent, art: konten.get(z.kontoId)!.art })),
      ),
      gesamtCent: b.zeilen.reduce((s, z) => s + Math.max(z.betragCent, 0), 0),
      erstelltVon: b.erstelltVon,
      erstelltAm: new Date(b.erstelltAm).toISOString(),
    };
  };

  const vorhandene = (key: string) => {
    const b = schluessel.get(key);
    return b ? { ...b, wiederholt: true } : undefined;
  };

  /** Closed months; tests may push into it. */
  const festschreibungenListe: FestschreibungEintrag[] = [];
  /** Written Datenexporte (ZIPs). */
  const datenexporteListe: DatenexportEintrag[] = [];
  /** Hints `festschreibungHinweise` returns; tests may fill it. */
  const hinweise: FestschreibungHinweisDto[] = [];

  const anhaengen = async (urspruenglich: Parameters<typeof buchungErzeugen>[0]) => {
    const datumErgebnis = buchungsdatumFuer(
      urspruenglich.datum,
      festgeschriebenBis(festschreibungenListe.map((f) => f.monat)),
      urspruenglich.datumVerschiebbar ?? false,
    );
    if (datumErgebnis.fehler !== undefined) throw new BuchungUngueltig([datumErgebnis.fehler]);
    const entwurf = { ...urspruenglich, datum: datumErgebnis.datum };
    const { buchung } = await buchungErzeugen(
      entwurf,
      zaehler.wert + 1,
      zaehler.letzterHash,
      new Date(),
    );
    buchungen.push(buchung);
    zaehler.wert = buchung.seq;
    zaehler.letzterHash = buchung.hash;
    if (entwurf.idempotenzSchluessel)
      schluessel.set(entwurf.idempotenzSchluessel, { id: buchung.id, seq: buchung.seq });
    return { id: buchung.id, seq: buchung.seq, datum: buchung.datum };
  };

  const stornoAnhaengen = async (
    id: string,
    e: {
      datum: string;
      text: (original: { seq: number }) => string;
      sub: string;
      idempotenzSchluessel?: string;
      rechnungErlaubt?: boolean;
    },
  ) => {
    const original = buchungen.find((b) => b.id === id);
    if (!original) throw new BuchungUngueltig(['Die Buchung gibt es nicht.']);
    if (original.quelleTyp === 'rechnung' && !e.rechnungErlaubt)
      throw new StornoKonflikt(
        'Eine gestellte Rechnung stornierst du über eine Stornorechnung auf der Rechnungsseite.',
      );
    if (original.stornoVon !== null)
      throw new StornoKonflikt('Ein Storno kann nicht storniert werden.');
    if (original.quelleTyp === 'beleg') {
      const seq = belege.aktiveErstattungSeq(original.id);
      if (seq !== null) throw new StornoKonflikt(erstattungStornoMeldung(seq));
    }
    if (buchungen.some((b) => b.stornoVon === id))
      throw new StornoKonflikt('Die Buchung ist bereits storniert.');
    const zeilen = stornoZeilen(structuredClone(original.zeilen));
    const fehler = [
      ...pruefeGruppenregel(zeilen, pruefKonten()),
      ...pruefeBestand(zeilen, alleBestand()),
    ];
    if (fehler.length > 0) throw new BuchungUngueltig(fehler);
    return anhaengen({
      datum: e.datum,
      text: e.text(original),
      quelleTyp: 'storno',
      quelleId: original.id,
      eventId: original.eventId,
      stornoVon: original.id,
      erstelltVon: e.sub,
      idempotenzSchluessel: e.idempotenzSchluessel,
      zeilen: zeilen.map(ohnePos),
    });
  };

  const kassenKonten = (): KassenKonto[] =>
    [...konten.values()].map((k) => ({ ...k, hatUnterkonten: hatUnterkonten(k.id) }));
  const kontoName = (id: string) => konten.get(id)?.name ?? id;
  const storniertIds = () => new Set(buchungen.flatMap((b) => (b.stornoVon ? [b.stornoVon] : [])));
  const abrechnungenKurz = (kontoId: string): AbrechnungKurz[] => {
    const storniert = storniertIds();
    return abrechnungenListe
      .filter((a) => a.kontoId === kontoId)
      .map((a) => ({
        id: a.id,
        datum: a.datum,
        buchung: a.buchung,
        erstelltAm: a.erstelltAm,
        storniert: a.buchung !== null && storniert.has(a.buchung.id),
      }));
  };
  const kasseDto = (kontoId: string) => {
    const kasse = kassen.get(kontoId);
    const konto = konten.get(kontoId);
    const bestand = bestandKonto(kontoId);
    if (!kasse || !konto || !bestand) return undefined;
    const abrechnungen = abrechnungenKurz(kontoId);
    const dto = baueKasseDto({
      konto,
      bestand,
      grundbestand: [...kasse.grundbestand].map(([nennwertCent, anzahl]) => ({
        nennwertCent,
        anzahl,
      })),
      erloesKonto: { id: kasse.erloesId, name: kontoName(kasse.erloesId) },
      zielFach: { id: kasse.zielId, name: kontoName(kasse.zielId) },
      standardKategorieIds: [...kasse.kategorieIds],
      abrechnungen,
      zaehlungen: kassenzaehlungenListe.filter((z) => z.kontoId === kontoId),
    });
    return { dto, seit: letzteAbrechnung(abrechnungen)?.erstelltAm ?? null };
  };
  const kassenKontenPruefen = (erloesId: string, zielId: string, kasseId: string | null) => {
    const k = kassenKonten();
    const fehler = kasseKontenFehler(
      k.find((x) => x.id === erloesId),
      k.find((x) => x.id === zielId),
      kasseId,
    );
    if (fehler.length > 0) throw new KontoUngueltig(fehler.join(' '));
  };
  const grundbestandMap = (g: readonly { nennwertCent: number; anzahl: number }[]) =>
    new Map(
      g.filter((x) => x.anzahl > 0).map((x) => [x.nennwertCent, x.anzahl] as [number, number]),
    );

  const lager = createFakeLager();
  const belege = createFakeBelegeStore({
    lager,
    konten,
    buchungen,
    pruefKonten: () => pruefKonten().map((k) => ({ ...k, art: konten.get(k.id)!.art })),
    alleBestand,
    anhaengen,
  });

  /** Holders of the Vorstandsposten used on invoices (tests may empty or change it). */
  const vorstand: { postenName: string; vorname: string; nachname: string }[] = [
    { postenName: 'Vorstandsvorsitz', vorname: 'Vera', nachname: 'Vorstand' },
  ];
  const rechnungen = createFakeRechnungenStore({
    vorstand,
    lager,
    konten,
    buchungen,
    pruefKonten: () => pruefKonten().map((k) => ({ ...k, art: konten.get(k.id)!.art })),
    alleBestand,
    anhaengen,
    stornoAnhaengen,
  });
  const sumup = createFakeSumupStore({
    buchungen,
    events,
    pruefKonten,
    anhaengen,
    vorhandene,
  });

  const store: FinanzenStore = {
    ...belege,
    ...rechnungen,
    ...sumup,
    ...createFakeAuswertungenStore({ buchungen, konten, events }),
    async konten(mitArchiv) {
      const gesamt = saldoGesamt(
        [...konten.values()].map((k) => ({ ...k, saldoCent: saldo(k.id) })),
      );
      return [...konten.values()]
        .filter((k) => mitArchiv || !k.archiviert)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((k) => ({ ...k, saldoCent: saldo(k.id), saldoGesamtCent: gesamt.get(k.id) ?? 0 }));
    },
    async kontenOhneSalden(mitArchiv) {
      return [...konten.values()]
        .filter((k) => mitArchiv || !k.archiviert)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((k) => ({
          id: k.id,
          name: k.name,
          art: k.art,
          parentId: k.parentId,
          stueckelung: k.stueckelung,
          steuersatzArt: k.steuersatzArt,
          euerZeile: k.euerZeile,
          archiviert: k.archiviert,
        }));
    },
    async kontoAnlegen(daten) {
      if (daten.parentId) bestimmeParent(null, daten.parentId);
      if (daten.euerZeile && !kontoHatEuerZeile(daten.art))
        throw new KontoUngueltig(EUER_ART_FEHLER);
      const id = randomUUID();
      konten.set(id, { id, ...daten, archiviert: false });
      return id;
    },
    async kontoAendern(id, daten) {
      const k = konten.get(id);
      if (!k) return false;
      const strukturAendert =
        (daten.art !== undefined && daten.art !== k.art) ||
        (daten.stueckelung !== undefined && daten.stueckelung !== k.stueckelung) ||
        (daten.parentId !== undefined && daten.parentId !== k.parentId);
      if (strukturAendert && hatZeilen(id)) {
        throw new KontoKonflikt(
          'Art, Stückelung und übergeordnetes Konto lassen sich nicht mehr ändern, sobald auf dem Konto gebucht wurde.',
        );
      }
      if (daten.parentId) bestimmeParent(id, daten.parentId);
      const euerNeu = euerZeileNach(k.art, k.euerZeile, daten);
      Object.assign(k, daten, { euerZeile: euerNeu });
      return true;
    },
    async kontoArchivieren(id, archiviert) {
      const k = konten.get(id);
      if (!k) return false;
      if (archiviert && !k.archiviert) {
        const bestand = alleBestand().find((b) => b.id === id);
        const fehler = archivierenFehler(
          bestand ?? { id, name: k.name, saldoCent: 0, anzahl: new Map() },
        );
        if (fehler) throw new KontoKonflikt(fehler);
      }
      k.archiviert = archiviert;
      return true;
    },
    async buchen(eingabe, sub) {
      const schon = vorhandene(eingabe.idempotenzSchluessel);
      if (schon) return schon;
      const fehler = [
        ...pruefeBuchung(eingabe, pruefKonten()),
        ...pruefeBestand(eingabe.zeilen, alleBestand()),
      ];
      if (fehler.length > 0) throw new BuchungUngueltig(fehler);
      return anhaengen({
        datum: eingabe.datum,
        text: eingabe.text,
        quelleTyp: eingabe.quelleTyp,
        quelleId: null,
        eventId: eingabe.eventId,
        stornoVon: null,
        erstelltVon: sub,
        idempotenzSchluessel: eingabe.idempotenzSchluessel,
        zeilen: entwurfZeilen(eingabe),
      });
    },
    async stornieren(id, eingabe, sub) {
      const schon = vorhandene(eingabe.idempotenzSchluessel);
      if (schon) return schon;
      if (!buchungen.some((b) => b.id === id)) return undefined;
      return stornoAnhaengen(id, {
        datum: eingabe.datum,
        text: (original) => stornoText(original, eingabe.text),
        sub,
        idempotenzSchluessel: eingabe.idempotenzSchluessel,
      });
    },
    async journal({ von, bis, kontoId, storno, limit }) {
      const seite = [...buchungen]
        .reverse()
        .filter(
          (b) =>
            (!von || b.datum >= von) &&
            (!bis || b.datum <= bis) &&
            (!kontoId || b.zeilen.some((z) => z.kontoId === kontoId)) &&
            (!storno || b.stornoVon !== null || buchungen.some((s) => s.stornoVon === b.id)),
        )
        .slice(0, limit);
      const kontoSumme = (b: KettenBuchung) =>
        b.zeilen.filter((z) => z.kontoId === kontoId).reduce((t, z) => t + z.betragCent, 0);
      return seite.map((b): JournalEintrag => {
        const richtung = (vorzeichen: 1 | -1): BuchungRichtungDto[] => {
          const proKonto = new Map<string, BuchungRichtungDto>();
          for (const z of b.zeilen) {
            if (Math.sign(z.betragCent) !== vorzeichen) continue;
            const alt = proKonto.get(z.kontoId);
            proKonto.set(z.kontoId, {
              kontoId: z.kontoId,
              kontoName: konten.get(z.kontoId)?.name ?? z.kontoId,
              betragCent: (alt?.betragCent ?? 0) + Math.abs(z.betragCent),
            });
          }
          return [...proKonto.values()];
        };
        let konto: JournalEintrag['konto'] = null;
        if (kontoId) {
          const saldoNach = buchungen
            .filter((x) => x.seq <= b.seq)
            .reduce((summe, x) => summe + kontoSumme(x), 0);
          konto = { betragCent: kontoSumme(b), saldoNachCent: saldoNach };
        }
        return { ...eintrag(b), abgang: richtung(-1), zugang: richtung(1), konto };
      });
    },
    async buchung(id) {
      const b = buchungen.find((x) => x.id === id);
      if (!b) return undefined;
      const detail: BuchungDetailEintrag = {
        ...eintrag(b),
        quelleId: b.quelleId,
        prevHash: b.prevHash,
        hash: b.hash,
        belege: belege.erstattungBelege(b.id),
        zeilen: [...structuredClone(b.zeilen)]
          .sort((x, y) => x.pos - y.pos)
          .map((z) => ({
            id: `${b.id}-${z.pos}`,
            ...z,
            kontoName: konten.get(z.kontoId)?.name ?? z.kontoId,
            stueckelung: z.stueckelung
              .map((s) => ({ ...s }))
              .sort((x, y) => x.nennwertCent - y.nennwertCent),
          })),
      };
      return detail;
    },
    async bargeld() {
      const faecher = [...konten.values()]
        .filter((k) => k.parentId === SAFE_KONTO_ID && k.stueckelung && !k.archiviert)
        .sort((a, b) => a.name.localeCompare(b.name))
        .flatMap((k) => bestandKonto(k.id) ?? []);
      return bargeldUebersicht(faecher);
    },
    async zaehlen(eingabe, sub) {
      const schon = zaehlungenListe.find((z) => z.schluessel === eingabe.idempotenzSchluessel);
      if (schon)
        return {
          id: schon.id,
          buchungId: schon.buchung?.id ?? null,
          buchungSeq: schon.buchung?.seq ?? null,
          differenzCent: schon.differenzCent,
          wiederholt: true,
        };
      const fach = pruefKonten().find((k) => k.id === eingabe.kontoId);
      const fehler = zaehlungKontoFehler(fach);
      const fachBestand = bestandKonto(eingabe.kontoId);
      if (fehler.length > 0 || !fach || !fachBestand) throw new BuchungUngueltig(fehler);
      const ergebnis = berechneZaehlung(
        fach.id,
        stueckelungVollstaendig(fachBestand.anzahl),
        eingabe.ist,
      );
      const id = randomUUID();
      let gebucht: { id: string; seq: number } | undefined;
      if (ergebnis.zeilen.length > 0) {
        const zeilen = ergebnis.zeilen.map((z) => ({
          kontoId: z.kontoId,
          betragCent: z.betragCent,
          nettoCent: null,
          steuerCent: null,
          steuersatz: null,
          steuerArt: 'keine' as const,
          stueckelung: z.stueckelung,
        }));
        const buchungFehler = pruefeBuchung({ zeilen }, pruefKonten());
        if (buchungFehler.length > 0) throw new BuchungUngueltig(buchungFehler);
        gebucht = await anhaengen({
          datum: eingabe.datum,
          text: eingabe.text ?? zaehlungBuchungstext(fach.name, ergebnis.differenzCent),
          quelleTyp: 'zaehlung',
          datumVerschiebbar: true,
          quelleId: id,
          eventId: null,
          stornoVon: null,
          erstelltVon: sub,
          zeilen,
        });
      }
      zaehlungenListe.push({
        id,
        kontoId: fach.id,
        kontoName: fach.name,
        datum: eingabe.datum,
        gezaehltVon: sub,
        gezaehltAm: new Date().toISOString(),
        sollCent: ergebnis.sollCent,
        istCent: ergebnis.istCent,
        differenzCent: ergebnis.differenzCent,
        buchung: gebucht ?? null,
        text: eingabe.text,
        posten: ergebnis.posten,
        schluessel: eingabe.idempotenzSchluessel,
      });
      return {
        id,
        buchungId: gebucht?.id ?? null,
        buchungSeq: gebucht?.seq ?? null,
        differenzCent: ergebnis.differenzCent,
      };
    },
    async zaehlungen({ kontoId, limit }) {
      return [...zaehlungenListe]
        .reverse()
        .filter((z) => !kontoId || z.kontoId === kontoId)
        .slice(0, limit)
        .map((z): ZaehlungListeEintrag => ({
          id: z.id,
          kontoId: z.kontoId,
          kontoName: z.kontoName,
          datum: z.datum,
          gezaehltVon: z.gezaehltVon,
          gezaehltAm: z.gezaehltAm,
          sollCent: z.sollCent,
          istCent: z.istCent,
          differenzCent: z.differenzCent,
          buchung: z.buchung,
        }));
    },
    async zaehlung(id) {
      const z = zaehlungenListe.find((x) => x.id === id);
      if (!z) return undefined;
      const detail: ZaehlungDetailEintrag = structuredClone({ ...z, schluessel: undefined });
      delete (detail as Partial<typeof z>).schluessel;
      return detail;
    },
    async kassen(mitArchiv) {
      return [...kassen.keys()]
        .flatMap((id) => kasseDto(id)?.dto ?? [])
        .filter((k) => mitArchiv || !k.archiviert)
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    async kasseAnlegen(daten) {
      kassenKontenPruefen(daten.standardErloesKontoId, daten.standardZielFachId, null);
      kategorienPruefen(daten.standardKategorieIds);
      const id = randomUUID();
      konten.set(id, {
        id,
        name: daten.name,
        art: 'bargeld',
        parentId: SAFE_KONTO_ID,
        stueckelung: true,
        steuersatzArt: null,
        euerZeile: null,
        archiviert: false,
      });
      kassen.set(id, {
        erloesId: daten.standardErloesKontoId,
        zielId: daten.standardZielFachId,
        grundbestand: grundbestandMap(daten.grundbestand),
        kategorieIds: new Set(daten.standardKategorieIds),
      });
      return id;
    },
    async kasseAendern(kontoId, daten) {
      const kasse = kassen.get(kontoId);
      if (!kasse) return false;
      kassenKontenPruefen(daten.standardErloesKontoId, daten.standardZielFachId, kontoId);
      kategorienPruefen(daten.standardKategorieIds ?? []);
      if (daten.name !== undefined) konten.get(kontoId)!.name = daten.name;
      kasse.erloesId = daten.standardErloesKontoId;
      kasse.zielId = daten.standardZielFachId;
      kasse.grundbestand = grundbestandMap(daten.grundbestand);
      if (daten.standardKategorieIds !== undefined)
        kasse.kategorieIds = new Set(daten.standardKategorieIds);
      return true;
    },
    async kassenAbrechnungVorschau(kontoId) {
      const k = kasseDto(kontoId);
      if (!k) return undefined;
      const liste = kassenzaehlungenListe
        .filter((z) => z.kontoId === kontoId && (k.seit === null || z.gezaehltAm > k.seit))
        .flatMap((z) => {
          const e = events.get(z.eventId);
          return e ? [{ ...z, e }] : [];
        });
      const zaehlungen = neuesteJeEvent(liste)
        .map((z) => ({
          id: z.id,
          eventId: z.eventId,
          eventTitel: eventTitelAnzeige(z.e.titel, z.e.kategorie),
          eventBeginn: z.e.beginn,
          summeCent: z.summeCent,
          posten: structuredClone(z.posten),
          gezaehltVon: z.gezaehltVon,
          gezaehltAm: z.gezaehltAm,
        }))
        .sort(
          (a, b) =>
            a.eventBeginn.localeCompare(b.eventBeginn) || a.eventId.localeCompare(b.eventId),
        );
      return { kasse: k.dto, zaehlungen };
    },
    async kasseAbrechnen(eingabe, sub) {
      const schon = abrechnungenListe.find((a) => a.schluessel === eingabe.idempotenzSchluessel);
      if (schon)
        return {
          id: schon.id,
          buchungId: schon.buchung?.id ?? null,
          buchungSeq: schon.buchung?.seq ?? null,
          einnahmeCent: schon.einnahmeCent,
          fehlerCent: schon.fehlerCent,
          wiederholt: true,
        };
      const stamm = kassen.get(eingabe.kontoId);
      const kasse = konten.get(eingabe.kontoId);
      const nutzbar = kasseNutzbarFehler(stamm, kasse);
      if (nutzbar.length > 0 || !stamm || !kasse) throw new BuchungUngueltig(nutzbar);
      const eventFehler: string[] = [];
      if (eingabe.events.some((e) => !events.has(e.eventId)))
        eventFehler.push('Ein Event der Zuordnung gibt es nicht.');
      for (const e of eingabe.events) {
        if (!e.zaehlungId) continue;
        const z = kassenzaehlungenListe.find((x) => x.id === e.zaehlungId);
        if (!z || z.kontoId !== eingabe.kontoId || z.eventId !== e.eventId)
          eventFehler.push(
            'Eine Dienst-Zählung der Zuordnung passt nicht zur Kasse und zum Event.',
          );
      }
      const plan = planeKassenabrechnung({
        eingabe,
        stamm: {
          kontoId: eingabe.kontoId,
          grundbestand: [...stamm.grundbestand].map(([nennwertCent, anzahl]) => ({
            nennwertCent,
            anzahl,
          })),
        },
        konten: kassenKonten(),
        bestand: alleBestand(),
        zeitraeume: STEUERSATZ_ZEITRAEUME_SEED,
      });
      const fehler = [...eventFehler, ...plan.fehler];
      if (fehler.length > 0 || !plan.rechnung) throw new BuchungUngueltig(fehler);
      const r = plan.rechnung;
      const id = randomUUID();
      const gebucht =
        r.zeilen.length > 0
          ? await anhaengen({
              datum: eingabe.datum,
              text: kassenabrechnungBuchungstext(kasse.name, r.einnahmeCent),
              quelleTyp: 'kassenabrechnung',
              datumVerschiebbar: true,
              quelleId: id,
              eventId: null,
              stornoVon: null,
              erstelltVon: sub,
              zeilen: r.zeilen,
            })
          : undefined;
      abrechnungenListe.push({
        id,
        kontoId: kasse.id,
        kontoName: kasse.name,
        datum: eingabe.datum,
        sollCent: r.sollCent,
        istCent: r.istCent,
        einnahmeCent: r.einnahmeCent,
        fehlerCent: r.fehlerCent,
        buchung: gebucht ?? null,
        storniert: false,
        erstelltVon: sub,
        erstelltAm: new Date().toISOString(),
        erloesKonto: { id: eingabe.erloesKontoId, name: kontoName(eingabe.erloesKontoId) },
        zielFach: { id: eingabe.zielFachId, name: kontoName(eingabe.zielFachId) },
        transferCent: r.transferCent,
        posten: r.posten,
        transfers: eingabe.transfers.map((t) => ({ ...t, fachName: kontoName(t.fachId) })),
        events: eingabe.events.map((e) => {
          const ev = events.get(e.eventId)!;
          return {
            eventId: e.eventId,
            eventTitel: eventTitelAnzeige(ev.titel, ev.kategorie),
            eventBeginn: ev.beginn,
            zaehlungId: e.zaehlungId,
            betragCent: e.betragCent,
          };
        }),
        schluessel: eingabe.idempotenzSchluessel,
        ereignisse: eingabe.events.length,
      });
      return {
        id,
        buchungId: gebucht?.id ?? null,
        buchungSeq: gebucht?.seq ?? null,
        einnahmeCent: r.einnahmeCent,
        fehlerCent: r.fehlerCent,
      };
    },
    async kassenabrechnungen({ kontoId, limit }) {
      const storniert = storniertIds();
      return [...abrechnungenListe]
        .reverse()
        .filter((a) => !kontoId || a.kontoId === kontoId)
        .slice(0, limit)
        .map((a) => {
          const detail = structuredClone(a) as Partial<typeof a> & KassenabrechnungDetailEintrag;
          const liste: KassenabrechnungListeEintrag = {
            id: detail.id,
            kontoId: detail.kontoId,
            kontoName: detail.kontoName,
            datum: detail.datum,
            sollCent: detail.sollCent,
            istCent: detail.istCent,
            einnahmeCent: detail.einnahmeCent,
            fehlerCent: detail.fehlerCent,
            buchung: detail.buchung,
            storniert: detail.buchung !== null && storniert.has(detail.buchung.id),
            erstelltVon: detail.erstelltVon,
            erstelltAm: detail.erstelltAm,
          };
          return liste;
        });
    },
    async kassenabrechnung(id) {
      const a = abrechnungenListe.find((x) => x.id === id);
      if (!a) return undefined;
      const detail: Partial<typeof a> & KassenabrechnungDetailEintrag = structuredClone(a);
      delete detail.schluessel;
      delete detail.ereignisse;
      detail.storniert = a.buchung !== null && storniertIds().has(a.buchung.id);
      return detail;
    },
    async kassenKurz() {
      return [...kassen.keys()]
        .flatMap((id) => {
          const k = konten.get(id);
          return k && !k.archiviert ? [{ kontoId: id, name: k.name }] : [];
        })
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    async eventKassen(eventId) {
      const ev = events.get(eventId);
      if (!ev) return undefined;
      const liste = kassenzaehlungenListe.filter((z) => z.eventId === eventId).reverse();
      const gilt = new Set<string>();
      const aktive = [...kassen.keys()].flatMap((id) => {
        const k = kasseDto(id);
        return k && !k.dto.archiviert ? [k] : [];
      });
      const ids = new Set(aktive.map((k) => k.dto.kontoId));
      const explizit = eventKassenListe.get(eventId);
      const zugewiesen = new Set(
        explizit
          ? [...explizit]
          : [...kassen]
              .filter(([, k]) => k.kategorieIds.has(ev.kategorieId ?? 'kat'))
              .map(([id]) => id),
      );
      const storniert = storniertIds();
      const dto = baueEventKassen({
        eventId,
        kassen: aktive.map((k) => ({
          kontoId: k.dto.kontoId,
          name: k.dto.name,
          saldoCent: k.dto.saldoCent,
          seit: k.seit,
        })),
        zugewiesen,
        zaehlungen: kassenzaehlungenListe
          .filter((z) => ids.has(z.kontoId))
          .flatMap((z) => {
            const e = events.get(z.eventId);
            return e
              ? [
                  {
                    id: z.id,
                    kontoId: z.kontoId,
                    eventId: z.eventId,
                    summeCent: z.summeCent,
                    gezaehltAm: z.gezaehltAm,
                    eventBeginn: e.beginn,
                  },
                ]
              : [];
          }),
        abrechnungen: abrechnungenListe.map((a) => ({
          id: a.id,
          kontoId: a.kontoId,
          buchungId: a.buchung?.id ?? null,
          datum: a.datum,
          sollCent: a.sollCent,
          istCent: a.istCent,
          erstelltAm: a.erstelltAm,
          events: a.events,
        })),
        storniert,
      });
      const karte = buchungen
        .filter(
          (b) =>
            b.quelleTyp === 'sumup' &&
            b.eventId === eventId &&
            b.stornoVon === null &&
            !storniert.has(b.id),
        )
        .flatMap((b) => b.zeilen.filter((z) => z.kontoId === SUMUP_ERLOES_KONTO_ID));
      return {
        angepasst: explizit !== undefined,
        ...dto,
        gesperrteKontoIds: gesperrteKassen(
          ev.beginn,
          kassenzaehlungenListe.flatMap((z) => {
            const e = events.get(z.eventId);
            return e && ids.has(z.kontoId) ? [{ kontoId: z.kontoId, eventBeginn: e.beginn }] : [];
          }),
        ),
        sumupCent: karte.length === 0 ? null : -karte.reduce((s, z) => s + z.betragCent, 0),
        zaehlungen: liste
          .filter((z) => ids.has(z.kontoId))
          .map((z) => {
            const ersetzt = gilt.has(z.kontoId);
            gilt.add(z.kontoId);
            const kopie: Partial<typeof z> & KassenzaehlungEintrag = structuredClone(z);
            delete kopie.schluessel;
            return { ...kopie, ersetzt };
          }),
      };
    },
    async eventKassenFestlegen(eventId, kontoIds) {
      const event = events.get(eventId);
      if (!event) return false;
      if (!eventFristOffen(event)) throw new BuchungUngueltig([KASSENZAEHLUNG_FRIST_FEHLER]);
      const ids = [...new Set(kontoIds ?? [])];
      if (ids.some((id) => !kassen.has(id) || konten.get(id)?.archiviert))
        throw new BuchungUngueltig(['Eine Kasse gibt es nicht oder sie ist archiviert.']);
      if (kontoIds === null) eventKassenListe.delete(eventId);
      else eventKassenListe.set(eventId, new Set(ids));
      return true;
    },
    async kasseZaehlen(eingabe, sub) {
      const schon = kassenzaehlungenListe.find(
        (z) => z.schluessel === eingabe.idempotenzSchluessel,
      );
      if (schon) return { id: schon.id, summeCent: schon.summeCent, wiederholt: true };
      const kasse = konten.get(eingabe.kontoId);
      const fehler = kasseNutzbarFehler(kassen.get(eingabe.kontoId), kasse);
      const event = events.get(eingabe.eventId);
      if (!event) fehler.push('Das Event gibt es nicht.');
      else if (event.abgesagt) fehler.push('Das Event ist abgesagt.');
      else if (!eventFristOffen(event)) fehler.push(KASSENZAEHLUNG_FRIST_FEHLER);
      else if (
        kassenzaehlungenListe.some((z) => {
          const e = z.kontoId === eingabe.kontoId ? events.get(z.eventId) : undefined;
          return !!e && Date.parse(e.beginn) > Date.parse(event.beginn);
        })
      )
        fehler.push(KASSENZAEHLUNG_SPAETER_FEHLER);
      if (fehler.length > 0 || !kasse) throw new BuchungUngueltig(fehler);
      const id = randomUUID();
      const summeCent = stueckelungSumme(eingabe.ist);
      kassenzaehlungenListe.push({
        id,
        kontoId: kasse.id,
        kontoName: kasse.name,
        eventId: eingabe.eventId,
        summeCent,
        posten: stueckelungVollstaendig(anzahlenAus(eingabe.ist)),
        gezaehltVon: sub,
        gezaehltAm: new Date().toISOString(),
        ersetzt: false,
        schluessel: eingabe.idempotenzSchluessel,
      });
      return { id, summeCent };
    },
    async festschreibungen() {
      return structuredClone(
        [...festschreibungenListe].sort((a, b) => b.monat.localeCompare(a.monat)),
      );
    },
    async fruehesteBuchung() {
      return buchungen.map((b) => b.datum).sort()[0] ?? null;
    },
    async festschreibungHinweise() {
      return structuredClone(hinweise);
    },
    async festschreibungAnlegen(neu) {
      if (neu.erwarteterZaehler !== zaehler.wert)
        throw new FestschreibungKonflikt(
          'Es wurde gleichzeitig gebucht. Bitte versuche es noch einmal.',
        );
      const naechster = naechsterFestschreibbarerMonat({
        letzterFest:
          festschreibungenListe
            .map((f) => f.monat)
            .sort()
            .at(-1) ?? null,
        fruehesteBuchung: buchungen.map((b) => b.datum).sort()[0] ?? null,
        heuteBerlin: datumBerlin(neu.jetzt),
      });
      if (naechster !== neu.monat)
        throw new FestschreibungKonflikt(
          naechster
            ? `Als Nächstes ist ${monatAnzeigen(naechster)} dran.`
            : 'Es kann kein Monat festgeschrieben werden.',
        );
      festschreibungenListe.push({
        id: randomUUID(),
        monat: neu.monat,
        bisSeq: neu.bisSeq,
        kopfHash: neu.kopfHash,
        anzahl: neu.anzahl,
        exportSchluessel: neu.exportSchluessel,
        festgeschriebenVon: neu.sub,
        festgeschriebenAm: neu.jetzt,
      });
    },
    async letzterExportSeq() {
      return Math.max(0, ...exporte.map((e) => e.bisSeq));
    },
    async datenexportDaten(von, bis) {
      const imZeitraum = structuredClone(buchungen)
        .filter((b) => b.datum >= von && b.datum <= bis)
        .sort((a, b) => a.seq - b.seq);
      const belegTeil = await belege.datenexportBelege(von, bis);
      const rechnungTeil = await rechnungen.datenexportRechnungen(von, bis);
      return {
        konten: [...konten.values()]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((k) => ({
            id: k.id,
            name: k.name,
            art: k.art,
            parentId: k.parentId,
            stueckelung: k.stueckelung,
            steuersatzArt: k.steuersatzArt ?? null,
            archiviert: k.archiviert,
          })),
        buchungen: imZeitraum.map((b) => ({
          id: b.id,
          seq: b.seq,
          datum: b.datum,
          text: b.text,
          quelleTyp: b.quelleTyp,
          quelleId: b.quelleId,
          eventId: b.eventId,
          stornoVon: b.stornoVon,
          erstelltVon: b.erstelltVon,
          erstelltAm: new Date(b.erstelltAm).toISOString(),
          prevHash: b.prevHash,
          hash: b.hash,
        })),
        zeilen: imZeitraum.flatMap((b) =>
          b.zeilen.map((z) => ({
            buchungId: b.id,
            pos: z.pos,
            kontoId: z.kontoId,
            betragCent: z.betragCent,
            nettoCent: z.nettoCent ?? null,
            steuerCent: z.steuerCent ?? null,
            steuersatz: z.steuersatz ?? null,
            steuerArt: z.steuerArt,
          })),
        ),
        stueckelung: imZeitraum.flatMap((b) =>
          b.zeilen.flatMap((z) =>
            (z.stueckelung ?? []).map((s) => ({
              buchungId: b.id,
              pos: z.pos,
              nennwertCent: s.nennwertCent,
              anzahl: s.anzahl,
            })),
          ),
        ),
        ...belegTeil,
        ...rechnungTeil,
        festschreibungen: [...festschreibungenListe]
          .sort((a, b) => a.monat.localeCompare(b.monat))
          .map((f) => ({
            id: f.id,
            monat: f.monat,
            bisSeq: f.bisSeq,
            kopfHash: f.kopfHash,
            anzahl: f.anzahl,
            exportSchluessel: f.exportSchluessel,
            festgeschriebenVon: f.festgeschriebenVon,
            festgeschriebenAm: f.festgeschriebenAm.toISOString(),
          })),
      };
    },
    async datenexporte() {
      return structuredClone([...datenexporteListe].reverse());
    },
    async datenexportEintragen({ id: vorgegeben, ...neu }) {
      const id = vorgegeben ?? `datenexport-${datenexporteListe.length + 1}`;
      datenexporteListe.push({ id, ...neu });
      return id;
    },
    async exportEintragen(e) {
      exporte.push(e);
    },
    async kettenDaten() {
      return {
        buchungen: structuredClone(buchungen),
        belegDateien: structuredClone(belegDateien),
        zaehlerWert: zaehler.wert,
        zaehlerHash: zaehler.letzterHash,
      };
    },
  };
  return {
    store,
    vorstand,
    exporte,
    festschreibungenListe,
    datenexporteListe,
    hinweise,
    konten,
    buchungen,
    /** Beleg files `kettenDaten` reports (tests add their own). */
    belegDateien,
    zaehler,
    events,
    kassen,
    kategorien,
    lager,
  };
}
