import { randomUUID } from 'node:crypto';
import { angebotAbgelaufen, MAERKTE, type Inhalt, type StandardGebinde } from '@c4/shared';
import type { AngebotAbrufRow, AngebotRow, AngebotZuordnungRow } from './db/schema';
import {
  angebotDto,
  angebotZeile,
  inBatches,
  laeuftNoch,
  nachName,
  neuesteOk,
  standVon,
  suchWoerter,
  suchbegriffeLesen,
  SUCHE_MAX,
  zuordnungDto,
  type AngebotStore,
} from './angebote';

/** A Ware as the fake knows it (the real store reads `waren` and `ware_aliase`). */
export interface FakeAngebotWare {
  name: string;
  aliase?: string[];
  archiviert?: boolean;
  /** Content of the Ware's Gebinde (l/kg); the real store derives it from `gebinde`. */
  inhalte?: Inhalt[];
  /** Standard Gebinde in l/kg; the real store derives it from `gebinde`. */
  standardGebinde?: StandardGebinde | null;
}

/** Array-backed Angebote store for tests. */
export function createFakeAngebotStore(jetzt: () => Date = () => new Date()) {
  const abrufe: AngebotAbrufRow[] = [];
  let zeilen: AngebotRow[] = [];
  const waren = new Map<string, FakeAngebotWare>();
  const merklisteRows = new Map<
    string,
    { suchbegriffe: string; vergleichen: boolean; angelegtAm: Date; angelegtVon: string }
  >();
  let zuordnungen: AngebotZuordnungRow[] = [];
  /** Sizes of the insert/delete batches, in order (to check the chunking). */
  const batchGroessen: number[] = [];

  const aktuelleIds = (maerkte: readonly string[]) =>
    new Set(
      [...neuesteOk(abrufe).values()].filter((a) => maerkte.includes(a.markt)).map((a) => a.id),
    );

  const store: AngebotStore = {
    async abrufStarten(markt) {
      const id = randomUUID();
      abrufe.push({
        id,
        markt,
        gestartetAm: jetzt(),
        beendetAm: null,
        status: 'laeuft',
        anzahl: null,
        fehler: null,
      });
      return id;
    },
    async laufenderAbruf() {
      const a = abrufe.find((x) => laeuftNoch(x, jetzt()));
      return a ? { ...a } : undefined;
    },
    async abrufFehler(id, fehler) {
      const a = abrufe.find((x) => x.id === id);
      zeilen = zeilen.filter((z) => z.abrufId !== id);
      if (a) Object.assign(a, { status: 'fehler', beendetAm: jetzt(), fehler });
    },
    async abrufErfolg(id, liste) {
      const a = abrufe.find((x) => x.id === id);
      if (!a) throw new Error('Abruf nicht gefunden');
      for (const chunk of inBatches(liste)) {
        batchGroessen.push(chunk.length);
        zeilen.push(...chunk.map((e) => angebotZeile(id, a.markt, e)));
      }
      Object.assign(a, { status: 'ok', beendetAm: jetzt(), anzahl: liste.length, fehler: null });
      for (const chunk of inBatches(
        zeilen.filter((z) => z.markt === a.markt && z.abrufId !== id),
      )) {
        batchGroessen.push(-chunk.length);
        const weg = new Set(chunk.map((z) => z.id));
        zeilen = zeilen.filter((z) => !weg.has(z.id));
      }
    },
    async stand() {
      return standVon(abrufe);
    },
    async aktuelleAngebote() {
      const ids = aktuelleIds(MAERKTE.filter((m) => m.aktiv).map((m) => m.id));
      return zeilen.filter((z) => ids.has(z.abrufId)).map(angebotDto);
    },
    async suche(q, maerkte, heute) {
      const woerter = suchWoerter(q);
      if (woerter.length === 0) return [];
      const ids = aktuelleIds(maerkte);
      return zeilen
        .filter(
          (z) =>
            ids.has(z.abrufId) &&
            !angebotAbgelaufen(z, heute) &&
            woerter.every((w) => z.titelNorm.includes(w)),
        )
        .sort((a, b) => (a.appPreisCent ?? a.preisCent) - (b.appPreisCent ?? b.preisCent))
        .slice(0, SUCHE_MAX)
        .map(angebotDto);
    },
    async merkliste() {
      return [...waren.entries()]
        .filter(([, w]) => !w.archiviert)
        .map(([wareId, w]) => {
          const m = merklisteRows.get(wareId);
          return {
            ware: {
              id: wareId,
              name: w.name,
              aliase: [...(w.aliase ?? [])].sort(),
              archiviert: false,
              inhalte: [...(w.inhalte ?? [])],
              standardGebinde: w.standardGebinde ?? null,
            },
            suchbegriffe: suchbegriffeLesen(m?.suchbegriffe ?? '[]'),
            vergleichen: m?.vergleichen ?? true,
            zuordnungen: zuordnungen
              .filter((z) => z.wareId === wareId)
              .sort((a, b) => a.angelegtAm.getTime() - b.angelegtAm.getTime())
              .map(zuordnungDto),
          };
        })
        .sort(nachName);
    },
    async merklisteSetzen(wareId, suchbegriffe, vergleichen, von) {
      if (!waren.has(wareId)) return false;
      const text = JSON.stringify(suchbegriffe);
      const vorhanden = merklisteRows.get(wareId);
      if (vorhanden) Object.assign(vorhanden, { suchbegriffe: text, vergleichen });
      else
        merklisteRows.set(wareId, {
          suchbegriffe: text,
          vergleichen,
          angelegtAm: jetzt(),
          angelegtVon: von,
        });
      return true;
    },
    async vergleichenSetzen(aenderungen, von) {
      if (aenderungen.some((a) => !waren.get(a.wareId) || waren.get(a.wareId)?.archiviert))
        return false;
      for (const a of aenderungen) {
        const vorhanden = merklisteRows.get(a.wareId);
        if (vorhanden) vorhanden.vergleichen = a.vergleichen;
        else
          merklisteRows.set(a.wareId, {
            suchbegriffe: '[]',
            vergleichen: a.vergleichen,
            angelegtAm: jetzt(),
            angelegtVon: von,
          });
      }
      return true;
    },
    async zuordnungAnlegen(eingabe, von) {
      if (!waren.has(eingabe.wareId)) return undefined;
      const vorhanden = zuordnungen.find(
        (z) =>
          z.wareId === eingabe.wareId &&
          z.markt === eingabe.markt &&
          z.marktArtikelId === eingabe.marktArtikelId,
      );
      if (vorhanden) {
        Object.assign(vorhanden, { art: eingabe.art, titel: eingabe.titel });
        return zuordnungDto(vorhanden);
      }
      const neu: AngebotZuordnungRow = {
        id: randomUUID(),
        wareId: eingabe.wareId,
        markt: eingabe.markt,
        marktArtikelId: eingabe.marktArtikelId,
        art: eingabe.art,
        titel: eingabe.titel,
        angelegtAm: jetzt(),
        angelegtVon: von,
      };
      zuordnungen.push(neu);
      return zuordnungDto(neu);
    },
    async zuordnungLoeschen(id) {
      const vorher = zuordnungen.length;
      zuordnungen = zuordnungen.filter((z) => z.id !== id);
      return zuordnungen.length < vorher;
    },
  };

  return {
    ...store,
    /** Test helper: makes a Ware known (the real store reads `waren`). */
    wareSetzen(id: string, ware: FakeAngebotWare) {
      waren.set(id, ware);
    },
    /** Test helper: number of stored offer rows, optionally of one fetch. */
    anzahlZeilen(abrufId?: string) {
      return zeilen.filter((z) => abrufId === undefined || z.abrufId === abrufId).length;
    },
    batchGroessen,
  };
}

export type FakeAngebotStore = ReturnType<typeof createFakeAngebotStore>;
