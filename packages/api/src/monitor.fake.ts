import { randomUUID } from 'node:crypto';
import {
  MonitorNameDoppelt,
  GESEHEN_ABSTAND_S,
  type MonitorDaten,
  type MonitorPlanDaten,
  type MonitorPlanEintragDaten,
  type MonitorRessourceDaten,
  type MonitorStore,
  type MonitorTypDaten,
} from './monitor';

/** Map-backed Monitor store for tests, with the same rules as the real one. */
export function createFakeMonitorStore() {
  const typen = new Map<string, MonitorTypDaten>();
  const ressourcen = new Map<string, MonitorRessourceDaten>();
  const plaene = new Map<string, Omit<MonitorPlanDaten, 'anzahlEintraege'>>();
  const planEintraege = new Map<string, MonitorPlanEintragDaten[]>();
  const monitore = new Map<string, MonitorDaten & { tokenHash: string }>();
  /** Number of writes of `zuletztGesehenAm`, to check the once-per-minute rule. */
  const zaehler = { gesehenGeschrieben: 0 };
  const namenspruefung = (
    namen: Iterable<{ id: string; name: string }>,
    id: string | null,
    name: string,
  ) => {
    for (const n of namen) {
      if (n.id !== id && n.name.toLowerCase() === name.toLowerCase())
        throw new MonitorNameDoppelt();
    }
  };
  const planDaten = (id: string): MonitorPlanDaten | undefined => {
    const p = plaene.get(id);
    return p && { ...p, anzahlEintraege: planEintraege.get(id)?.length ?? 0 };
  };
  const ohneToken = (m: MonitorDaten & { tokenHash: string }): MonitorDaten => ({
    id: m.id,
    name: m.name,
    seitenverhaeltnisBreite: m.seitenverhaeltnisBreite,
    seitenverhaeltnisHoehe: m.seitenverhaeltnisHoehe,
    planId: m.planId,
    zuletztGesehenAm: m.zuletztGesehenAm,
    erstelltAm: m.erstelltAm,
  });
  let letzte = 0;
  const jetzt = (): Date => {
    letzte = Math.max(Date.now(), letzte + 1);
    return new Date(letzte);
  };

  const store: MonitorStore = {
    async typen() {
      return [...typen.values()]
        .map((t) => ({ ...t }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    async typAnlegen(name) {
      namenspruefung(typen.values(), null, name);
      const t = { id: randomUUID(), name, archiviertAm: null };
      typen.set(t.id, t);
      return { ...t };
    },
    async typAendern(id, aenderung) {
      const t = typen.get(id);
      if (!t) return undefined;
      const name = aenderung.name ?? t.name;
      namenspruefung(typen.values(), id, name);
      t.name = name;
      if (aenderung.archiviert !== undefined) {
        t.archiviertAm = aenderung.archiviert ? (t.archiviertAm ?? new Date()) : null;
      }
      return { ...t };
    },

    async ressourcen() {
      return [...ressourcen.values()].map((r) => ({ ...r }));
    },
    async ressource(id) {
      const r = ressourcen.get(id);
      return r && { ...r };
    },
    async ressourceAnlegen(daten, sub) {
      const id = randomUUID();
      const t = jetzt();
      ressourcen.set(id, { id, ...daten, erstelltVon: sub, erstelltAm: t, geaendertAm: t });
      return id;
    },
    async ressourceAendern(id, daten) {
      const r = ressourcen.get(id);
      if (!r) return false;
      ressourcen.set(id, { ...r, ...daten, geaendertAm: jetzt() });
      return true;
    },
    async ressourceLoeschen(id) {
      for (const [planId, e] of planEintraege) {
        planEintraege.set(
          planId,
          e.filter((x) => x.ressourceId !== id),
        );
      }
      return ressourcen.delete(id);
    },

    async plaene() {
      return [...plaene.keys()]
        .map((id) => planDaten(id)!)
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    async plan(id) {
      const plan = planDaten(id);
      return plan && { plan, eintraege: (planEintraege.get(id) ?? []).map((e) => ({ ...e })) };
    },
    async planAnlegen(daten) {
      namenspruefung(plaene.values(), null, daten.name);
      const id = randomUUID();
      plaene.set(id, {
        id,
        name: daten.name,
        modus: daten.modus,
        standardDauerS: daten.standardDauerS,
      });
      planEintraege.set(
        id,
        daten.eintraege.map((e) => ({ ...e })),
      );
      return id;
    },
    async planAendern(id, daten) {
      if (!plaene.has(id)) return false;
      namenspruefung(plaene.values(), id, daten.name);
      plaene.set(id, {
        id,
        name: daten.name,
        modus: daten.modus,
        standardDauerS: daten.standardDauerS,
      });
      planEintraege.set(
        id,
        daten.eintraege.map((e) => ({ ...e })),
      );
      return true;
    },
    async planLoeschen(id) {
      planEintraege.delete(id);
      for (const m of monitore.values()) if (m.planId === id) m.planId = null;
      return plaene.delete(id);
    },

    async monitore() {
      return [...monitore.values()].map(ohneToken).sort((a, b) => a.name.localeCompare(b.name));
    },
    async monitor(id) {
      const m = monitore.get(id);
      return m && ohneToken(m);
    },
    async monitorAnlegen(daten, tokenHash) {
      namenspruefung(monitore.values(), null, daten.name);
      const id = randomUUID();
      monitore.set(id, { id, ...daten, tokenHash, zuletztGesehenAm: null, erstelltAm: new Date() });
      return id;
    },
    async monitorAendern(id, daten) {
      const m = monitore.get(id);
      if (!m) return false;
      namenspruefung(monitore.values(), id, daten.name);
      Object.assign(m, daten);
      return true;
    },
    async monitorLoeschen(id) {
      return monitore.delete(id);
    },
    async tokenErneuern(id, tokenHash) {
      const m = monitore.get(id);
      if (!m) return false;
      m.tokenHash = tokenHash;
      return true;
    },
    async monitorPerTokenHash(tokenHash) {
      const m = [...monitore.values()].find((x) => x.tokenHash === tokenHash);
      return m && ohneToken(m);
    },
    async gesehen(id, zeit) {
      const m = monitore.get(id);
      if (!m) return;
      if (
        m.zuletztGesehenAm &&
        zeit.getTime() - m.zuletztGesehenAm.getTime() < GESEHEN_ABSTAND_S * 1000
      ) {
        return;
      }
      m.zuletztGesehenAm = zeit;
      zaehler.gesehenGeschrieben += 1;
    },
  };
  return { store, typen, ressourcen, plaene, planEintraege, monitore, zaehler };
}
