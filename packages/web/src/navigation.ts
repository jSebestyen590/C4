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

/** Whether a child of the group is the current page (the group is then active and open). */
export const kindAktiv = (
  eintrag: Pick<NavEintrag<unknown>, 'kinder'>,
  pathname: string,
): boolean => !!eintrag.kinder?.some((k) => pfadAktiv(pathname, k.to));
