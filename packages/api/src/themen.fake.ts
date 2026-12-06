import { randomUUID } from 'node:crypto';
import type { ThemaKommentarDaten, ThemaDaten, ThemenStore } from './themen';

/** Map-backed Themen store for tests, with the same rules as the real one. */
export function createFakeThemenStore() {
  const liste = new Map<string, ThemaDaten>();
  const kommentare = new Map<string, ThemaKommentarDaten>();
  /** Each new entry is one millisecond younger, so the order is stable within a test. */
  let tick = 0;
  const jetzt = () => new Date(Date.UTC(2026, 10, 1) + tick++);
  const kopie = <T>(wert: T): T => structuredClone(wert);
  const store: ThemenStore = {
    async liste(status) {
      return [...liste.values()]
        .filter((t) => !status || t.status === status)
        .sort((a, b) => a.erstelltAm.getTime() - b.erstelltAm.getTime())
        .map(kopie);
    },
    async byId(id) {
      const t = liste.get(id);
      return t && kopie(t);
    },
    async byIds(ids) {
      return ids.flatMap((id) => {
        const t = liste.get(id);
        return t ? [kopie(t)] : [];
      });
    },
    async anlegen(daten) {
      const id = randomUUID();
      const am = jetzt();
      liste.set(id, {
        id,
        ...daten,
        status: 'offen',
        geschlossenVon: null,
        geschlossenAm: null,
        geschlossenDurch: null,
        erstelltAm: am,
        geaendertVon: null,
        geaendertAm: am,
      });
      return id;
    },
    async aendern(id, daten, von) {
      const t = liste.get(id);
      if (!t) return 'nicht_gefunden';
      if (t.status !== 'offen') return 'geschlossen';
      Object.assign(t, daten, { geaendertVon: von, geaendertAm: jetzt() });
      return 'ok';
    },
    async schliessen(id, von, protokollId) {
      const t = liste.get(id);
      if (!t) return 'nicht_gefunden';
      if (t.status !== 'offen') return 'bereits_geschlossen';
      const am = jetzt();
      Object.assign(t, {
        status: 'geschlossen',
        geschlossenVon: von,
        geschlossenAm: am,
        geschlossenDurch: protokollId,
        geaendertVon: von,
        geaendertAm: am,
      });
      return 'ok';
    },
    async oeffnen(id, von) {
      const t = liste.get(id);
      if (!t) return false;
      Object.assign(t, {
        status: 'offen',
        geschlossenVon: null,
        geschlossenAm: null,
        geschlossenDurch: null,
        geaendertVon: von,
        geaendertAm: jetzt(),
      });
      return true;
    },
    async loeschen(id) {
      for (const [kid, k] of kommentare) if (k.themaId === id) kommentare.delete(kid);
      return liste.delete(id);
    },
    async kommentarAnzahlen(ids) {
      const anzahlen = new Map<string, number>();
      for (const k of kommentare.values()) {
        if (ids.includes(k.themaId)) anzahlen.set(k.themaId, (anzahlen.get(k.themaId) ?? 0) + 1);
      }
      return anzahlen;
    },
    async kommentare(themaId) {
      return [...kommentare.values()]
        .filter((k) => k.themaId === themaId)
        .sort((a, b) => a.erstelltAm.getTime() - b.erstelltAm.getTime())
        .map(kopie);
    },
    async kommentarById(id) {
      const k = kommentare.get(id);
      return k && kopie(k);
    },
    async kommentarAnlegen(themaId, von, text) {
      const id = randomUUID();
      kommentare.set(id, {
        id,
        themaId,
        verfasstVon: von,
        text,
        erstelltAm: jetzt(),
        geaendertAm: null,
      });
      return id;
    },
    async kommentarAendern(id, text) {
      const k = kommentare.get(id);
      if (!k) return false;
      Object.assign(k, { text, geaendertAm: jetzt() });
      return true;
    },
    async kommentarLoeschen(id) {
      return kommentare.delete(id);
    },
  };
  return { store, liste, kommentare };
}
