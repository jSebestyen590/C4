import { NavLink } from '@mantine/core';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from './auth';
import { sichtbareGruppen, type FinanzEintrag } from './finanzenGruppen';
import { aktivesZiel } from './navigation';

/**
 * Second level of the Finanzen navigation (desktop only): the groups of the Finanzen pages. A group only
 * opens and closes; it is open while it holds the current page (until toggled by hand, the next navigation
 * resets that). A group with a single visible entry is that link.
 */
export function FinanzenUntermenue({
  pathname,
  search,
}: Readonly<{ pathname: string; search: string }>) {
  const { can } = useAuth();
  const gruppen = sichtbareGruppen(can);
  const aktiv = aktivesZiel(
    gruppen.flatMap((g) => g.eintraege),
    pathname,
    search,
  );
  // The hand-set state counts for the page it was set on only.
  const [manuell, setManuell] = useState<{ pfad: string; offen: Record<string, boolean> }>({
    pfad: pathname,
    offen: {},
  });
  const vonHand = manuell.pfad === pathname ? manuell.offen : {};

  const eintrag = ({ to, titel, icon: Icon }: FinanzEintrag) => (
    <NavLink
      key={to}
      component={Link}
      to={to}
      label={titel}
      leftSection={<Icon size={18} />}
      active={to === aktiv}
      py="sm"
    />
  );

  return gruppen.map((g) => {
    const [erster, ...weitere] = g.eintraege;
    if (erster && weitere.length === 0) return eintrag(erster);
    const offen = vonHand[g.label] ?? g.eintraege.some((e) => e.to === aktiv);
    return (
      <NavLink
        key={g.label}
        component="button"
        type="button"
        label={g.label}
        opened={offen}
        onChange={(neu) => setManuell({ pfad: pathname, offen: { ...vonHand, [g.label]: neu } })}
        aria-expanded={offen}
        childrenOffset={16}
        py="sm"
      >
        {g.eintraege.map(eintrag)}
      </NavLink>
    );
  });
}
