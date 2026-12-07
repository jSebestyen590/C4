import { randomUUID } from 'node:crypto';
import { nachTitel, type AnleitungDaten, type AnleitungenStore } from './anleitungen';

/** Map-backed Anleitungen store for tests, with the same rules as the real one. */
export function createFakeAnleitungenStore() {
  const liste = new Map<string, AnleitungDaten>();
  const kopie = (a: AnleitungDaten): AnleitungDaten => structuredClone(a);
  const store: AnleitungenStore = {
    async liste() {
      return [...liste.values()]
        .map((a) => {
          const { schritte, ...kopf } = kopie(a);
          return {
            ...kopf,
            schrittTitel: schritte.flatMap((s) => (s.titel ? [s.titel] : [])),
            schrittAnzahl: schritte.length,
          };
        })
        .sort(nachTitel);
    },
    async holen(id) {
      const a = liste.get(id);
      return a && kopie(a);
    },
    async anlegen(daten) {
      const id = randomUUID();
      const jetzt = new Date();
      liste.set(id, {
        id,
        titel: daten.titel,
        beschreibung: daten.beschreibung,
        erstelltVon: daten.sub,
        erstelltAm: jetzt,
        geaendertVon: daten.sub,
        geaendertAm: jetzt,
        schritte: [],
      });
      return id;
    },
    async ersetzen(id, erwartetGeaendertAm, daten, sub) {
      const a = liste.get(id);
      if (!a) return 'nicht_gefunden';
      if (a.geaendertAm.getTime() !== erwartetGeaendertAm.getTime()) return 'konflikt';
      a.titel = daten.titel;
      a.beschreibung = daten.beschreibung;
      a.geaendertVon = sub;
      // Strictly later than before, so that two saves in one millisecond still differ.
      a.geaendertAm = new Date(Math.max(Date.now(), a.geaendertAm.getTime() + 1));
      a.schritte = structuredClone(daten.schritte).map((s) => ({ id: randomUUID(), ...s }));
      return 'ok';
    },
    async loeschen(id) {
      return liste.delete(id);
    },
  };
  return { store, liste };
}
