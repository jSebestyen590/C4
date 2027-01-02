import { NavLink } from '@mantine/core';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from './auth';
import { sichtbareGruppen, type FinanzEintrag } from './finanzenGruppen';
import { NavChevron } from './NavChevron';
import { aktivesZiel } from './navigation';

/**
 * Second level of the Finanzen navigation (sidebar and burger menu): the groups of the Finanzen pages. A group with a
 * `ziel` navigates there and opens on a click on its name (only the chevron toggles it); the others only open
 * and close. A group is open while it holds the current page (until toggled by hand, the next navigation
 * resets that). A group with a single visible entry is that link.
 */
export function FinanzenUntermenue({
  pathname,
  search,
  onNavigiert,
}: Readonly<{
  pathname: string;
  search: string;
  /** Called on every navigating click (closes the mobile menu), not when a group only toggles. */
  onNavigiert: () => void;
}>) {
  const { can } = useAuth();
  const navigate = useNavigate();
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
      onClick={onNavigiert}
      py="sm"
    />
  );

  return gruppen.map((g) => {
    const [erster, ...weitere] = g.eintraege;
    if (erster && weitere.length === 0) return eintrag(erster);
    const offen = vonHand[g.label] ?? g.eintraege.some((e) => e.to === aktiv);
    const setOffen = (neu: boolean) =>
      setManuell({ pfad: pathname, offen: { ...vonHand, [g.label]: neu } });
    // Only if the user may see the target page.
    const ziel = g.eintraege.find((e) => e.to === g.ziel)?.to;
    if (ziel) {
      return (
        <NavLink
          key={g.label}
          component={Link}
          to={ziel}
          label={g.label}
          opened={offen}
          onClick={() => {
            // Not the default toggle: the name navigates and opens, the chevron only toggles.
            navigate(ziel);
            setOffen(true);
            onNavigiert();
          }}
          rightSection={
            <NavChevron label={g.label} offen={offen} onToggle={() => setOffen(!offen)} />
          }
          disableRightSectionRotation
          childrenOffset={4}
          py="sm"
        >
          {g.eintraege.map(eintrag)}
        </NavLink>
      );
    }
    return (
      <NavLink
        key={g.label}
        component="button"
        type="button"
        label={g.label}
        opened={offen}
        onChange={setOffen}
        aria-expanded={offen}
        childrenOffset={4}
        py="sm"
      >
        {g.eintraege.map(eintrag)}
      </NavLink>
    );
  });
}
