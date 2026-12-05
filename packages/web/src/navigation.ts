/** Entry of the app navigation as `AppLayout` defines it: a link, or a group with `kinder` (collapsible). */
export interface NavDefinition<I> {
  /** Target of a plain link; a group links to its first visible child. */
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
 * The visible entries: hidden ones are dropped, a group keeps its visible children only and disappears when
 * none is left; it links to its first visible child (so "Sitzungen" leads to Themen without the right for Protokolle).
 */
export function navSichtbar<I>(defs: readonly NavDefinition<I>[]): NavEintrag<I>[] {
  const ergebnis: NavEintrag<I>[] = [];
  for (const d of defs) {
    if (!d.show) continue;
    if (d.kinder) {
      const kinder = d.kinder
        .filter((k) => k.show)
        .map(({ to, label, icon }) => ({ to, label, icon }));
      const erstes = kinder[0];
      if (erstes) ergebnis.push({ to: erstes.to, label: d.label, icon: d.icon, kinder });
    } else if (d.to) {
      ergebnis.push({ to: d.to, label: d.label, icon: d.icon });
    }
  }
  return ergebnis;
}

/** Whether `pathname` is the page `to` or below it. */
export const pfadAktiv = (pathname: string, to: string): boolean =>
  pathname === to || (to !== '/' && pathname.startsWith(`${to}/`));

/** Whether a child of the group is the current page (the group is then active and open). */
export const kindAktiv = (
  eintrag: Pick<NavEintrag<unknown>, 'kinder'>,
  pathname: string,
): boolean => !!eintrag.kinder?.some((k) => pfadAktiv(pathname, k.to));
