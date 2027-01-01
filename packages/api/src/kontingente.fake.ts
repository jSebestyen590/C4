import { randomUUID } from 'node:crypto';
import type {
  KontingentAbschlussRow,
  KontingentBetragRow,
  KontingentEintragRow,
  KontingentRechnungsentwurfRow,
  KontingentRow,
  KontingentTasteRow,
} from './db/schema';
import { KONTINGENT_FRIST_FEHLER, kassenzaehlungOffen } from '@c4/shared';
import {
  abschlussPruefen,
  abschlussStornoPruefen,
  abschlussStornoZeile,
  abschlussZeile,
  eintragPruefen,
  eintragStornoPruefen,
  eintragStornoZeile,
  eintragZeile,
  entwurfMap,
  KONTINGENT_ABGESCHLOSSEN,
  KONTINGENT_ABSCHLUSS_NICHT_RECHNUNG,
  KONTINGENT_EVENT_ABGESAGT,
  KONTINGENT_EVENT_FEHLT,
  KONTINGENT_SCHON_ENTWURF,
  KONTINGENT_SCHON_GESTELLT,
  KontingentKonflikt,
  KontingentUngueltig,
  kontingentZeile,
  mitStand,
  nachEventDatum,
  passtZuStatus,
  standVon,
  tastenPruefen,
  tastenZeilen,
  type KontingentEventInfo,
  type KontingentMitStand,
  type KontingentRechnung,
  type KontingentStore,
} from './kontingente';

/** An event as the fake knows it (the real store reads the `events` table). */
export interface FakeKontingentEvent {
  titel: string;
  /** ISO timestamp. */
  beginn: string;
  /** ISO timestamp; defaults to `beginn`. */
  ende?: string;
  abgesagt: boolean;
}

/** Array-backed Kontingente store for tests. */
export function createFakeKontingentStore() {
  const events = new Map<string, FakeKontingentEvent>();
  const betraege: KontingentBetragRow[] = [];
  const kontingente: KontingentRow[] = [];
  let tasten: KontingentTasteRow[] = [];
  const eintraege: KontingentEintragRow[] = [];
  const abschluesse: KontingentAbschlussRow[] = [];
  const entwuerfe: KontingentRechnungsentwurfRow[] = [];
  const verworfen = new Set<string>();
  const gestellt: (KontingentRechnung & { vermerkId: string; storniert: boolean })[] = [];

  const eventInfo = (id: string): KontingentEventInfo | undefined => {
    const e = events.get(id);
    return e
      ? {
          id,
          titel: e.titel,
          beginn: new Date(e.beginn),
          ende: new Date(e.ende ?? e.beginn),
          abgesagt: e.abgesagt,
        }
      : undefined;
  };
  const storniert = (vermerkId: string) =>
    gestellt.some((g) => g.vermerkId === vermerkId && g.storniert);
  const entwuerfeVon = (kontingentId: string) =>
    entwurfMap(
      entwuerfe.filter(
        (e) => e.kontingentId === kontingentId && !verworfen.has(e.id) && !storniert(e.id),
      ),
      gestellt,
    );
  const zeilen = (id: string) => ({
    eintraege: eintraege.filter((e) => e.kontingentId === id),
    abschluesse: abschluesse.filter((a) => a.kontingentId === id),
  });
  const mitStandVon = (row: KontingentRow): KontingentMitStand => {
    const z = zeilen(row.id);
    return mitStand(
      row,
      z.eintraege,
      z.abschluesse,
      entwuerfeVon(row.id),
      entwuerfe.filter((e) => e.kontingentId === row.id && storniert(e.id)),
    );
  };

  const store: KontingentStore = {
    async betraege() {
      return betraege.map((b) => ({ ...b })).sort((a, b) => a.position - b.position);
    },
    async betraegeErsetzen(liste) {
      const jetzt = new Date();
      betraege.splice(
        0,
        betraege.length,
        ...liste.map((b, position) => ({
          id: randomUUID(),
          bezeichnung: b.bezeichnung,
          betragCent: b.betragCent,
          position,
          erstelltAm: jetzt,
        })),
      );
    },
    async tastenErsetzen(kontingentId, neu) {
      const row = kontingente.find((k) => k.id === kontingentId);
      if (!row) return undefined;
      const z = zeilen(kontingentId);
      if (standVon(z.eintraege, z.abschluesse).abschluss) {
        throw new KontingentKonflikt(KONTINGENT_ABGESCHLOSSEN);
      }
      tastenPruefen(
        betraege,
        tasten.filter((t) => t.kontingentId === kontingentId),
        neu,
      );
      tasten = [
        ...tasten.filter((t) => t.kontingentId !== kontingentId),
        ...tastenZeilen(kontingentId, neu),
      ];
      return { id: kontingentId };
    },
    async fuerEvent(eventId) {
      return kontingente.filter((k) => k.eventId === eventId).map(mitStandVon);
    },
    async eventHatKontingente(eventId) {
      return kontingente.some((k) => k.eventId === eventId);
    },
    async kontingent(id) {
      const row = kontingente.find((k) => k.id === id);
      const event = row && eventInfo(row.eventId);
      if (!row || !event) return undefined;
      const z = zeilen(id);
      return {
        ...mitStandVon(row),
        eintraege: z.eintraege.map((e) => ({ ...e })),
        abschluesse: z.abschluesse.map((a) => ({ ...a })),
        entwuerfe: entwuerfeVon(id),
        event,
        tasten: tasten
          .filter((t) => t.kontingentId === id)
          .sort((a, b) => a.position - b.position)
          .map((t) => ({ ...t })),
      };
    },
    async anlegen(eingabe, sub) {
      const schon = kontingente.find(
        (k) => k.idempotenzSchluessel === eingabe.idempotenzSchluessel,
      );
      if (schon) return { id: schon.id, wiederholt: true };
      const event = eventInfo(eingabe.eventId);
      if (!event) throw new KontingentUngueltig(KONTINGENT_EVENT_FEHLT);
      if (event.abgesagt) throw new KontingentKonflikt(KONTINGENT_EVENT_ABGESAGT);
      if (!kassenzaehlungOffen(event.ende, Date.now()))
        throw new KontingentKonflikt(KONTINGENT_FRIST_FEHLER);
      tastenPruefen(betraege, [], eingabe.tasten);
      const jetzt = new Date();
      const row = kontingentZeile(eingabe, sub, jetzt);
      kontingente.push(row);
      tasten.push(...tastenZeilen(row.id, eingabe.tasten));
      if (eingabe.einzahlungCent !== null) {
        eintraege.push(
          eintragZeile(
            row.id,
            {
              idempotenzSchluessel: `${eingabe.idempotenzSchluessel}:einzahlung`,
              typ: 'einzahlung',
              betragCent: eingabe.einzahlungCent,
              formel: null,
            },
            sub,
            jetzt,
          ),
        );
      }
      return { id: row.id };
    },
    async eintragAnlegen(kontingentId, eingabe, sub) {
      const schon = eintraege.find((e) => e.idempotenzSchluessel === eingabe.idempotenzSchluessel);
      if (schon) return { id: schon.id, wiederholt: true };
      const row = kontingente.find((k) => k.id === kontingentId);
      if (!row) return undefined;
      const z = zeilen(kontingentId);
      eintragPruefen(row.art, eingabe, standVon(z.eintraege, z.abschluesse));
      const neu = eintragZeile(kontingentId, eingabe, sub, new Date());
      eintraege.push(neu);
      return { id: neu.id };
    },
    async eintragStornieren(eintragId, eingabe, sub) {
      const schon = eintraege.find((e) => e.idempotenzSchluessel === eingabe.idempotenzSchluessel);
      if (schon) return { id: schon.id, wiederholt: true };
      const original = eintraege.find((e) => e.id === eintragId);
      const row = original && kontingente.find((k) => k.id === original.kontingentId);
      if (!original || !row) return undefined;
      const z = zeilen(row.id);
      eintragStornoPruefen(row.art, original, z.eintraege, standVon(z.eintraege, z.abschluesse));
      const neu = eintragStornoZeile(original, eingabe, sub, new Date());
      eintraege.push(neu);
      return { id: neu.id };
    },
    async abschliessen(kontingentId, eingabe, sub) {
      const schon = abschluesse.find(
        (a) => a.idempotenzSchluessel === eingabe.idempotenzSchluessel,
      );
      if (schon) return { id: schon.id, wiederholt: true };
      const row = kontingente.find((k) => k.id === kontingentId);
      if (!row) return undefined;
      const z = zeilen(kontingentId);
      const betragCent = abschlussPruefen(row.art, eingabe, standVon(z.eintraege, z.abschluesse));
      const neu = abschlussZeile(kontingentId, eingabe, betragCent, sub, new Date());
      abschluesse.push(neu);
      return { id: neu.id };
    },
    async abschlussStornieren(abschlussId, eingabe, sub) {
      const schon = abschluesse.find(
        (a) => a.idempotenzSchluessel === eingabe.idempotenzSchluessel,
      );
      if (schon) return { id: schon.id, wiederholt: true };
      const original = abschluesse.find((a) => a.id === abschlussId);
      if (!original) return undefined;
      abschlussStornoPruefen(
        original,
        abschluesse.filter((a) => a.kontingentId === original.kontingentId),
        entwuerfeVon(original.kontingentId),
      );
      const neu = abschlussStornoZeile(original, eingabe, sub, new Date());
      abschluesse.push(neu);
      return { id: neu.id };
    },
    async uebersicht(status) {
      return kontingente
        .map(mitStandVon)
        .filter((z) => passtZuStatus(z, status))
        .flatMap((z) => {
          const event = eventInfo(z.row.eventId);
          return event ? [{ ...z, event }] : [];
        })
        .sort(nachEventDatum);
    },
    async rechnungsentwurfVermerken(kontingentId, abschlussId, entwurfId, sub) {
      const row = kontingente.find((k) => k.id === kontingentId);
      const z = zeilen(kontingentId);
      const stand = standVon(z.eintraege, z.abschluesse);
      if (!row || stand.abschluss?.id !== abschlussId || stand.abschluss.art !== 'rechnung') {
        throw new KontingentKonflikt(KONTINGENT_ABSCHLUSS_NICHT_RECHNUNG);
      }
      const vorhanden = entwuerfeVon(kontingentId).get(abschlussId);
      if (vorhanden) {
        throw new KontingentKonflikt(
          vorhanden.rechnung ? KONTINGENT_SCHON_GESTELLT : KONTINGENT_SCHON_ENTWURF,
        );
      }
      entwuerfe.push({
        id: randomUUID(),
        kontingentId,
        abschlussId,
        entwurfId,
        erstelltVon: sub,
        erstelltAm: new Date(),
      });
    },
    async rechnungsentwurfVerworfen(entwurfId) {
      for (const e of entwuerfe) if (e.entwurfId === entwurfId) verworfen.add(e.id);
    },
  };
  /** What `stellenTx` of the real store writes: the noted draft became a Rechnung. */
  const rechnungGestellt = (entwurfId: string, rechnung: KontingentRechnung) => {
    const vermerk = entwuerfe.find((e) => e.entwurfId === entwurfId);
    if (!vermerk) return;
    const { id, nummer } = rechnung;
    gestellt.push({ vermerkId: vermerk.id, id, nummer, storniert: false });
  };
  /** The Rechnung got a Stornorechnung (the real store reads this from `fin_rechnungen`). */
  const rechnungStorniert = (rechnungId: string) => {
    for (const g of gestellt) if (g.id === rechnungId) g.storniert = true;
  };
  return {
    store,
    events,
    kontingente,
    eintraege,
    abschluesse,
    entwuerfe,
    verworfen,
    betraege,
    rechnungGestellt,
    rechnungStorniert,
  };
}
