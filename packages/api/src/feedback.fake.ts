import { randomUUID } from 'node:crypto';
import type { FeedbackDaten, FeedbackEintragDaten, FeedbackStore } from './feedback';

/** Map-backed Feedback store for tests, with the same rules as the real one. Times strictly increase. */
export function createFakeFeedbackStore() {
  const liste = new Map<string, FeedbackDaten>();
  const eintraege = new Map<string, FeedbackEintragDaten>();
  let letzte = 0;
  const jetzt = (): Date => {
    letzte = Math.max(Date.now(), letzte + 1);
    return new Date(letzte);
  };
  const faden = (id: string) =>
    [...eintraege.values()]
      .filter((e) => e.feedbackId === id)
      .sort((a, b) => a.erstelltAm.getTime() - b.erstelltAm.getTime())
      .map((e) => ({ ...e }));
  const store: FeedbackStore = {
    async liste(status) {
      return [...liste.values()]
        .filter((f) => f.status === status)
        .sort((a, b) => b.letzteAktivitaet.getTime() - a.letzteAktivitaet.getTime())
        .map((f) => ({
          ...f,
          anzahlKommentare: faden(f.id).filter((e) => e.typ === 'kommentar').length,
        }));
    },
    async byId(id) {
      const f = liste.get(id);
      return f && { feedback: { ...f }, eintraege: faden(id) };
    },
    async anlegen(daten) {
      const id = randomUUID();
      const t = jetzt();
      liste.set(id, {
        id,
        ...daten,
        erstelltAm: t,
        bearbeitetAm: null,
        status: 'offen',
        abgeschlossenVon: null,
        abgeschlossenAm: null,
        letzteAktivitaet: t,
      });
      return id;
    },
    async aendern(id, daten) {
      const f = liste.get(id);
      if (!f) return false;
      Object.assign(f, daten, { bearbeitetAm: jetzt() });
      return true;
    },
    async loeschen(id) {
      for (const [eid, e] of eintraege) if (e.feedbackId === id) eintraege.delete(eid);
      return liste.delete(id);
    },
    async kommentarAnlegen(feedbackId, autor, text) {
      const id = randomUUID();
      const t = jetzt();
      eintraege.set(id, {
        id,
        feedbackId,
        typ: 'kommentar',
        autor,
        text,
        erstelltAm: t,
        bearbeitetAm: null,
      });
      const f = liste.get(feedbackId);
      if (f) f.letzteAktivitaet = t;
      return id;
    },
    async kommentarAendern(eintragId, text) {
      const e = eintraege.get(eintragId);
      if (!e) return false;
      e.text = text;
      e.bearbeitetAm = jetzt();
      return true;
    },
    async kommentarLoeschen(eintragId) {
      return eintraege.delete(eintragId);
    },
    async statusSetzen(id, status, autor, kommentar) {
      const f = liste.get(id);
      if (!f) return false;
      const t = jetzt();
      f.status = status;
      f.abgeschlossenVon = status === 'abgeschlossen' ? autor : null;
      f.abgeschlossenAm = status === 'abgeschlossen' ? t : null;
      f.letzteAktivitaet = t;
      const eid = randomUUID();
      eintraege.set(eid, {
        id: eid,
        feedbackId: id,
        typ: status === 'abgeschlossen' ? 'abgeschlossen' : 'wiedergeoeffnet',
        autor,
        text: kommentar,
        erstelltAm: t,
        bearbeitetAm: null,
      });
      return true;
    },
  };
  return { store, liste, eintraege };
}
