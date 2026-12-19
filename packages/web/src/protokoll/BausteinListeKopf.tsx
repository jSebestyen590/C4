import { Group, Stack, TextInput, Title } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { BAUSTEIN_PARAM } from './BausteinDrawer';
import { bausteinParam } from './bausteinListenLogik';
import type { ReactNode } from 'react';

/** Title, search field and (phone) sort select of the lists "Beschlüsse" and "Wahlen". */
export function BausteinListeKopf({
  titel,
  q,
  onQ,
  sortierAuswahl,
}: Readonly<{
  titel: string;
  q: string;
  onQ: (q: string) => void;
  sortierAuswahl: ReactNode;
}>) {
  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="nowrap">
        <Title order={2}>{titel}</Title>
      </Group>
      <TextInput
        size="md"
        placeholder="Suchen …"
        aria-label={`${titel} durchsuchen`}
        leftSection={<IconSearch size={18} />}
        value={q}
        onChange={(e) => onQ(e.currentTarget.value)}
      />
      {sortierAuswahl}
    </Stack>
  );
}

/** Opens the drawer of an entry: pushes `baustein=…` (keeping the other parameters) so Back closes it. */
export function useBausteinOeffnen() {
  const navigate = useNavigate();
  const location = useLocation();
  return (e: { protokollId: string; bausteinId: string }) => {
    const n = new URLSearchParams(location.search);
    n.set(BAUSTEIN_PARAM, bausteinParam(e));
    void navigate({ search: `?${n.toString()}` }, { state: { bausteinDrawer: true } });
  };
}

/** Keyboard activation (Enter / Space) for clickable table rows and cards. */
export const aufTaste = (aktion: () => void) => (ev: React.KeyboardEvent) => {
  if (ev.key === 'Enter' || ev.key === ' ') {
    ev.preventDefault();
    aktion();
  }
};
