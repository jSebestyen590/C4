import { monitorGueltig } from '@c4/shared';

/** What the playlist needs of a resource. */
export interface PlaylistRessource {
  id: string;
  typId: string;
  startAm: Date | null;
  ablaufAm: Date | null;
  erstelltAm: Date;
}

/** Entry of a plan: either a whole type or one resource. */
export interface PlaylistEintrag {
  typId: string | null;
  ressourceId: string | null;
  dauerS: number | null;
}

/**
 * The playlist of a plan at `jetzt`: type entries expand to all resources of the type (oldest
 * first), only resources that are valid now and whose type is not archived are kept, a resource
 * that occurs more than once stays at its first position. The duration falls back to the standard
 * duration of the plan.
 */
export function monitorPlaylist<R extends PlaylistRessource>(
  plan: { standardDauerS: number },
  eintraege: readonly PlaylistEintrag[],
  ressourcen: readonly R[],
  archivierteTypen: ReadonlySet<string>,
  jetzt: Date,
): { ressource: R; dauerS: number }[] {
  const spielbar = (r: R) =>
    !archivierteTypen.has(r.typId) && monitorGueltig(r.startAm, r.ablaufAm, jetzt) === 'aktiv';
  const nachId = new Map(ressourcen.map((r) => [r.id, r]));
  const aelteste = [...ressourcen].sort(
    (a, b) => a.erstelltAm.getTime() - b.erstelltAm.getTime() || a.id.localeCompare(b.id),
  );
  const gesehen = new Set<string>();
  const ergebnis: { ressource: R; dauerS: number }[] = [];
  for (const e of eintraege) {
    const kandidaten = e.ressourceId
      ? [nachId.get(e.ressourceId)]
      : aelteste.filter((r) => r.typId === e.typId);
    for (const r of kandidaten) {
      if (!r || gesehen.has(r.id) || !spielbar(r)) continue;
      gesehen.add(r.id);
      ergebnis.push({ ressource: r, dauerS: e.dauerS ?? plan.standardDauerS });
    }
  }
  return ergebnis;
}
