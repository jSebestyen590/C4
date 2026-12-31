/** Entry of the app navigation as `AppLayout` defines it: a link, or a group with `kinder` (collapsible). */
export interface NavDefinition<I> {
  /**
   * Target of a plain link. A group with `to` has a page of its own (e.g. Kalender > Privatpartys) and `show`
   * then only governs that page; a group without `to` links to its first visible child.
   */
  to?: string;
  label: string;
  icon: I;
  show: boolean;
  kinder?: readonly NavKindDefinition<I>[];
}

export interface NavKindDefinition<I> {
  to: string;
  label: string;
  icon: I;
  show: boolean;
}

/** A visible navigation entry; `kinder` is set (and not empty) for a group. */
export interface NavEintrag<I> {
  to: string;
  label: string;
  icon: I;
  kinder?: readonly { to: string; label: string; icon: I }[];
}

/**
 * The visible entries: hidden ones are dropped, a group keeps its visible children only. A group without a page
 * of its own links to its first visible child (so "Sitzungen" leads to Themen without the right for Protokolle)
 * and disappears when none is left; one with a page stays a plain link when no child is visible, so it can't
 * be expanded, and links to its first child when only its own page is hidden.
 */
export function navSichtbar<I>(defs: readonly NavDefinition<I>[]): NavEintrag<I>[] {
  const ergebnis: NavEintrag<I>[] = [];
  for (const d of defs) {
    const kinder = (d.kinder ?? [])
      .filter((k) => k.show)
      .map(({ to, label, icon }) => ({ to, label, icon }));
    const eigeneSeite = d.show && d.to;
    if (!d.show && !(d.to && kinder.length)) continue;
    const to = eigeneSeite || kinder[0]?.to;
    if (!to) continue;
    ergebnis.push(
      kinder.length
        ? { to, label: d.label, icon: d.icon, kinder }
        : { to, label: d.label, icon: d.icon },
    );
  }
  return ergebnis;
}

/** Whether `pathname` is the page `to` or below it. */
export const pfadAktiv = (pathname: string, to: string): boolean =>
  pathname === to || (to !== '/' && pathname.startsWith(`${to}/`));

/**
 * `to` of the active child: a child whose `to` carries a query matches when the path is equal and
 * all its query params are in `search`; a query match wins over plain path matches.
 */
export const aktivesKind = (
  kinder: ReadonlyArray<{ to: string }> | undefined,
  pathname: string,
  search: string,
): string | undefined => {
  const params = new URLSearchParams(search);
  const mitQuery = kinder?.find((k) => {
    const [pfad, query] = k.to.split('?');
    if (query === undefined || pathname !== pfad) return false;
    return [...new URLSearchParams(query)].every(([name, wert]) => params.get(name) === wert);
  });
  if (mitQuery) return mitQuery.to;
  return kinder?.find((k) => !k.to.includes('?') && pfadAktiv(pathname, k.to))?.to;
};

/** Whether a child of the group is the current page (the group is then active and open). */
export const kindAktiv = (
  eintrag: Pick<NavEintrag<unknown>, 'kinder'>,
  pathname: string,
  search = '',
): boolean => aktivesKind(eintrag.kinder, pathname, search) !== undefined;

/**
 * The one active entry of several whose paths may nest: a query entry wins on an exact match, else the
 * longest matching path (of `to` or `auch`).
 */
export function aktivesZiel(
  ziele: ReadonlyArray<{ to: string; auch?: readonly string[] }>,
  pathname: string,
  search: string,
): string | undefined {
  const mitQuery = aktivesKind(
    ziele.filter((z) => z.to.includes('?')),
    pathname,
    search,
  );
  if (mitQuery) return mitQuery;
  let treffer: string | undefined;
  let laenge = 0;
  for (const z of ziele) {
    for (const pfad of [z.to, ...(z.auch ?? [])]) {
      if (pfad.length > laenge && pfadAktiv(pathname, pfad)) {
        treffer = z.to;
        laenge = pfad.length;
      }
    }
  }
  return treffer;
}
