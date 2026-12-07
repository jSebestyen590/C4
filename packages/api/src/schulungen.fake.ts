import { randomUUID } from 'node:crypto';
import { GENESIS_HASH, datumBerlin, type KettenSchulungsEintrag } from '@c4/shared';
import {
  SchulungKonflikt,
  SchulungUngueltig,
  abschlussInhalt,
  abschlussPruefen,
  antwortPruefen,
  inhaberJeSchulung,
  meineBerechnen,
  nachtragPruefen,
  standBerechnen,
  terminDetail,
  terminZustand,
  zustaendigkeitGilt,
  zustaendigkeitenUeberschneiden,
  type EventDaten,
  type SchulungKern,
  type SchulungenStore,
  type TerminDaten,
  type TerminDetail,
} from './schulungen';
import { eintragErzeugen } from './schulungKette';

/** What the fake reads from the rest of the app (the tests fill it). */
export interface SchulungenQuellen {
  /** Events by id (a Termin needs its event). */
  events: Map<string, EventDaten>;
  /** Subs of the active members. */
  aktive: () => string[];
  /** Subs of all members that are not deactivated (default: `aktive`). */
  nichtDeaktiviert?: () => string[];
  /** Subs of the not deactivated EMs (default: none). */
  em?: () => string[];
  /** Posten with their Besetzungen. */
  posten: Map<
    string,
    {
      id: string;
      name: string;
      archiviert?: boolean;
      besetzungen: {
        postenId: string;
        mitgliedSub: string;
        startDatum: string;
        endDatum: string | null;
      }[];
    }
  >;
}

/** In-memory Schulungen store with a real hash chain; the tests can read all its state. */
export function createFakeSchulungenStore(quellen: SchulungenQuellen) {
  const schulungen = new Map<string, SchulungKern>();
  const zustaendigkeiten = new Map<
    string,
    {
      id: string;
      schulungId: string;
      postenId: string;
      startDatum: string;
      endDatum: string | null;
    }
  >();
  const termine = new Map<string, TerminDaten>();
  const eintraege: KettenSchulungsEintrag[] = [];
  const exporte: { bisSeq: number; kopfHash: string; schluessel: string; erstelltAm: Date }[] = [];

  const aktive = () => new Set(quellen.aktive());
  const nichtDeaktiviert = () => new Set((quellen.nichtDeaktiviert ?? quellen.aktive)());
  const eintraegeVon = (terminId: string) => eintraege.filter((e) => e.terminId === terminId);
  const nameBelegt = (name: string, ausser?: string) =>
    [...schulungen.values()].some(
      (s) => s.name.toLowerCase() === name.toLowerCase() && s.id !== ausser,
    );

  /** The Termin as detail (its event must exist). */
  const detail = (t: TerminDaten) => {
    const event = quellen.events.get(t.eventId);
    return event
      ? terminDetail(t, event, terminZustand(eintraegeVon(t.id)), nichtDeaktiviert())
      : undefined;
  };

  const anhaengen = async (
    typ: KettenSchulungsEintrag['typ'],
    terminId: string,
    inhalt: KettenSchulungsEintrag['inhalt'],
    von: string,
    jetzt: Date,
  ) => {
    const letzte = eintraege.at(-1);
    const e = await eintragErzeugen(
      { wert: (letzte?.seq ?? 0) + 1, letzterHash: letzte?.hash ?? GENESIS_HASH },
      { typ, terminId, inhalt, erstelltVon: von },
      jetzt,
    );
    eintraege.push(e);
    return e.seq;
  };

  const abschluss = async (
    art: 'abschluss' | 'nachtrag',
    terminId: string,
    teilnehmende: string[],
    von: string,
    jetzt: Date,
  ) => {
    const t = termine.get(terminId);
    const schulung = t && schulungen.get(t.schulungId);
    if (!t || !schulung) return undefined;
    const event = quellen.events.get(t.eventId);
    const zustand = terminZustand(eintraegeVon(terminId));
    const aktiveHier = new Set(teilnehmende.filter((s) => nichtDeaktiviert().has(s)));
    if (art === 'abschluss') {
      abschlussPruefen({ termin: t, zustand, event, teilnehmende, aktive: aktiveHier, jetzt });
    } else {
      nachtragPruefen({ zustand, teilnehmende, aktive: aktiveHier });
    }
    const inhalt = abschlussInhalt(
      schulung,
      { eventId: t.eventId, beginn: event!.beginn },
      teilnehmende,
      art === 'nachtrag' && zustand.datum && zustand.gueltigBis
        ? { datum: zustand.datum, gueltigBis: zustand.gueltigBis }
        : undefined,
    );
    const seq = await anhaengen(art, terminId, inhalt, von, jetzt);
    if (art === 'abschluss') termine.set(terminId, { ...t, abgeschlossenSeq: seq });
    return {
      art,
      seq,
      terminId,
      eventId: t.eventId,
      schulungId: schulung.id,
      schulungName: schulung.name,
      datum: inhalt.datum,
      gueltigBis: inhalt.gueltig_bis,
      teilnehmende: inhalt.teilnehmende,
    };
  };

  const besetzungen = () => [...quellen.posten.values()].flatMap((p) => p.besetzungen);
  const inhaber = (heute: string) =>
    inhaberJeSchulung(
      [...zustaendigkeiten.values()].filter((z) => !quellen.posten.get(z.postenId)?.archiviert),
      besetzungen(),
      heute,
    );

  const pruefeZuordnung = (
    schulungId: string,
    postenId: string,
    start: string,
    ende: string | null,
    ausser?: string,
  ) => {
    if (!quellen.posten.has(postenId)) throw new SchulungUngueltig('Den Posten gibt es nicht.');
    const neu = { startDatum: start, endDatum: ende };
    for (const z of zustaendigkeiten.values()) {
      if (
        z.schulungId === schulungId &&
        z.id !== ausser &&
        zustaendigkeitenUeberschneiden(z, neu)
      ) {
        throw new SchulungKonflikt(
          'Die Zuständigkeit überschneidet sich mit einer anderen dieser Schulung.',
        );
      }
    }
  };

  const store: SchulungenStore = {
    async alle() {
      return [...schulungen.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    },
    async holen(id) {
      return schulungen.get(id);
    },
    async anlegen(daten) {
      if (nameBelegt(daten.name)) {
        throw new SchulungKonflikt('Es gibt schon eine Schulung mit diesem Namen.');
      }
      const id = randomUUID();
      schulungen.set(id, {
        id,
        name: daten.name,
        beschreibung: daten.beschreibung ?? null,
        gueltigkeitMonate: daten.gueltigkeitMonate,
        archiviert: false,
      });
      return id;
    },
    async aktualisieren(id, daten) {
      const s = schulungen.get(id);
      if (!s) return false;
      if (nameBelegt(daten.name, id)) {
        throw new SchulungKonflikt('Es gibt schon eine Schulung mit diesem Namen.');
      }
      schulungen.set(id, {
        ...s,
        name: daten.name,
        beschreibung: daten.beschreibung ?? null,
        gueltigkeitMonate: daten.gueltigkeitMonate,
      });
      return true;
    },
    async archivieren(id, archiviert) {
      const s = schulungen.get(id);
      if (s) schulungen.set(id, { ...s, archiviert });
      return !!s;
    },
    async loeschen(id) {
      if (!schulungen.has(id)) return false;
      if ([...termine.values()].some((t) => t.schulungId === id)) {
        throw new SchulungKonflikt(
          'Zu dieser Schulung gibt es Termine. Archiviere sie stattdessen.',
        );
      }
      for (const z of [...zustaendigkeiten.values()])
        if (z.schulungId === id) zustaendigkeiten.delete(z.id);
      schulungen.delete(id);
      return true;
    },

    async zustaendigkeiten(schulungId) {
      return [...zustaendigkeiten.values()]
        .filter((z) => z.schulungId === schulungId)
        .map((z) => ({
          id: z.id,
          postenId: z.postenId,
          postenName: quellen.posten.get(z.postenId)?.name ?? '',
          startDatum: z.startDatum,
          endDatum: z.endDatum,
        }))
        .sort((a, b) => b.startDatum.localeCompare(a.startDatum) || a.id.localeCompare(b.id));
    },
    async zustaendigePosten(heute) {
      const aus = new Map<string, { id: string; name: string }>();
      for (const z of zustaendigkeiten.values()) {
        const p = quellen.posten.get(z.postenId);
        if (p && zustaendigkeitGilt(z, heute)) aus.set(z.schulungId, { id: p.id, name: p.name });
      }
      return aus;
    },
    async zustaendigkeitAnlegen(schulungId, daten) {
      if (!schulungen.has(schulungId)) return undefined;
      pruefeZuordnung(schulungId, daten.postenId, daten.startDatum, daten.endDatum);
      const id = randomUUID();
      zustaendigkeiten.set(id, { id, schulungId, ...daten });
      return id;
    },
    async zustaendigkeitAendern(schulungId, id, daten) {
      const z = zustaendigkeiten.get(id);
      if (!z || z.schulungId !== schulungId) return false;
      pruefeZuordnung(schulungId, daten.postenId, daten.startDatum, daten.endDatum, id);
      zustaendigkeiten.set(id, { id, schulungId, ...daten });
      return true;
    },
    async zustaendigkeitLoeschen(schulungId, id) {
      const z = zustaendigkeiten.get(id);
      if (!z || z.schulungId !== schulungId) return false;
      zustaendigkeiten.delete(id);
      return true;
    },
    async zustaendigeSchulungen(sub, heute) {
      return new Set([...inhaber(heute)].filter(([, subs]) => subs.has(sub)).map(([id]) => id));
    },
    async zustaendigeInhaber(schulungId, heute) {
      return [...(inhaber(heute).get(schulungId) ?? [])];
    },

    async termine(schulungId) {
      return [...termine.values()]
        .filter((t) => t.schulungId === schulungId)
        .flatMap((t) => detail(t) ?? [])
        .sort((a, b) => b.datum.localeCompare(a.datum));
    },
    async terminZuEvent(eventId) {
      const t = [...termine.values()].find((x) => x.eventId === eventId);
      return t && detail(t);
    },
    async terminHolen(terminId) {
      const t = termine.get(terminId);
      return t && detail(t);
    },
    async termineHolen(terminIds) {
      const karte = new Map<string, TerminDetail>();
      for (const id of terminIds) {
        const t = termine.get(id);
        const d = t && detail(t);
        if (d) karte.set(id, d);
      }
      return karte;
    },
    async stand(schulungId) {
      return (
        standBerechnen([schulungId], [...termine.values()], eintraege, aktive()).get(schulungId) ??
        []
      );
    },
    async standEm(schulungId) {
      return (
        standBerechnen(
          [schulungId],
          [...termine.values()],
          eintraege,
          (quellen.em ?? (() => []))(),
        ).get(schulungId) ?? []
      );
    },
    async standAlle(schulungIds) {
      return standBerechnen(schulungIds, [...termine.values()], eintraege, aktive());
    },
    async meine(sub) {
      const liste = [...termine.values()].flatMap((t) => {
        const event = quellen.events.get(t.eventId);
        return event ? [{ ...t, datum: datumBerlin(event.beginn.toISOString()) }] : [];
      });
      return meineBerechnen(
        sub,
        liste,
        eintraege,
        new Map([...schulungen].map(([id, s]) => [id, s.name])),
      );
    },

    abschliessen: (terminId, daten, von, jetzt = new Date()) =>
      abschluss('abschluss', terminId, daten.teilnehmende, von, jetzt),
    nachtragen: (terminId, daten, von, jetzt = new Date()) =>
      abschluss('nachtrag', terminId, daten.teilnehmende, von, jetzt),
    async antworten(terminId, sub, teilgenommen, jetzt = new Date()) {
      const t = termine.get(terminId);
      if (!t) return undefined;
      antwortPruefen({
        zustand: terminZustand(eintraegeVon(terminId)),
        sub,
        aktiv: nichtDeaktiviert().has(sub),
      });
      const seq = await anhaengen(
        teilgenommen ? 'bestaetigung' : 'ablehnung',
        terminId,
        { sub },
        sub,
        jetzt,
      );
      return { seq, terminId, teilgenommen };
    },

    async kettenDaten(nachSeq = 0) {
      const letzte = eintraege.at(-1);
      return {
        eintraege: eintraege.filter((e) => e.seq > nachSeq),
        zaehler: { wert: letzte?.seq ?? 0, letzterHash: letzte?.hash ?? GENESIS_HASH },
      };
    },
    async abschluesseSeit(seit) {
      return eintraege.filter(
        (e) => (e.typ === 'abschluss' || e.typ === 'nachtrag') && new Date(e.erstelltAm) >= seit,
      );
    },
    async letzterExportSeq() {
      return exporte.at(-1)?.bisSeq ?? 0;
    },
    async exportEintragen(e) {
      exporte.push(e);
    },
  };

  return {
    store,
    schulungen,
    zustaendigkeiten,
    termine,
    eintraege,
    exporte,
    /** Links an event to a Schulung like `KalenderStore.eventAnlegen` does with its third argument. */
    terminAnlegen: (schulungId: string, eventId: string, einladenMonate: number) => {
      const id = randomUUID();
      termine.set(id, { id, schulungId, eventId, einladenMonate, abgeschlossenSeq: null });
      return id;
    },
  };
}
