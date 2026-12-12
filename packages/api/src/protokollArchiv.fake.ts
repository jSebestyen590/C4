import { randomUUID } from 'node:crypto';
import {
  ProtokollArchivExistiert,
  type ProtokollArchivDateien,
  type ProtokollArchivEintrag,
  type ProtokollArchivSeite,
  type ProtokollArchivStore,
} from './protokollArchiv';
import type { Ueberschrift } from './pdfGliederung';

/** Map-backed archive store for tests. */
export function createFakeProtokollArchivStore(): ProtokollArchivStore {
  const eintraege = new Map<string, ProtokollArchivEintrag>();
  const seiten = new Map<string, ProtokollArchivSeite>();
  const schluessel = (archivId: string, seite: number) => `${archivId}#${seite}`;
  return {
    async alle() {
      return [...eintraege.values()]
        .map((e) => ({ ...e }))
        .sort((a, b) => b.datum.localeCompare(a.datum) || a.titel.localeCompare(b.titel, 'de'));
    },
    async holen(id) {
      const e = eintraege.get(id);
      return e && { ...e };
    },
    async seitenAlle() {
      return [...seiten.values()]
        .map((s) => ({ ...s }))
        .sort((a, b) => a.archivId.localeCompare(b.archivId) || a.seite - b.seite);
    },
    async seitenHolen(paare) {
      return paare.flatMap((p) => {
        const s = seiten.get(schluessel(p.archivId, p.seite));
        return s ? [{ ...s }] : [];
      });
    },
    async ueberschriftenHolen(paare) {
      return [...seiten.values()]
        .filter((s) => paare.some((p) => p.archivId === s.archivId && s.seite <= p.bisSeite))
        .sort((a, b) => a.archivId.localeCompare(b.archivId) || a.seite - b.seite)
        .flatMap((s) =>
          s.ueberschriften
            ? [
                {
                  archivId: s.archivId,
                  seite: s.seite,
                  ueberschriften: JSON.parse(s.ueberschriften) as Ueberschrift[],
                },
              ]
            : [],
        );
    },
    async aendern(id, daten, sub) {
      const e = eintraege.get(id);
      if (!e) return undefined;
      const neu = { ...e, ...daten, geaendertVon: sub, geaendertAm: new Date() };
      eintraege.set(id, neu);
      return { ...neu };
    },
    async loeschen(id) {
      const e = eintraege.get(id);
      if (!e) return undefined;
      eintraege.delete(id);
      for (const s of [...seiten.values()])
        if (s.archivId === id) seiten.delete(schluessel(id, s.seite));
      return e;
    },
    async anlegen(eintrag, seitenTexte, ueberschriften) {
      if ([...eintraege.values()].some((e) => e.sha256 === eintrag.sha256))
        throw new ProtokollArchivExistiert();
      const id = eintrag.id ?? randomUUID();
      const jetzt = new Date();
      const row: ProtokollArchivEintrag = {
        ...eintrag,
        id,
        seiten: seitenTexte.length,
        erstelltAm: jetzt,
        geaendertVon: null,
        geaendertAm: jetzt,
      };
      eintraege.set(id, row);
      seitenTexte.forEach((text, i) =>
        seiten.set(schluessel(id, i + 1), {
          archivId: id,
          seite: i + 1,
          text,
          ueberschriften: ueberschriften?.[i]?.length ? JSON.stringify(ueberschriften[i]) : null,
        }),
      );
      return { ...row };
    },
  };
}

/** Records the deleted keys; URLs are fake. */
export function createFakeProtokollArchivDateien(): ProtokollArchivDateien & {
  geloescht: string[];
  hochgeladen: Map<string, Uint8Array>;
} {
  const geloescht: string[] = [];
  const hochgeladen = new Map<string, Uint8Array>();
  return {
    geloescht,
    hochgeladen,
    async anzeigeUrl(key) {
      return `https://archiv.test/${key}`;
    },
    async loeschen(key) {
      geloescht.push(key);
      hochgeladen.delete(key);
    },
    async hochladen(key, bytes) {
      hochgeladen.set(key, bytes);
    },
  };
}
