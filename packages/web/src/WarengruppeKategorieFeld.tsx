import { Select } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useState } from 'react';
import { useAuth } from './auth';
import type { BaumZusatzHook } from './BaumKnotenFormular';
import { kontoOptionen, useKonten, useWarengruppenKategorien } from './finanzenDaten';
import { erbtVon, useWarengruppeKategorieSpeichern } from './WarengruppeKategorieDialog';

/** True when the chosen Kategorie differs from the one set directly on the Warengruppe. */
export const kategorieGeaendert = (gewaehlt: string | null, eigene: string | null) =>
  gewaehlt !== eigene;

/**
 * Extra field "Kategorie" of the Warengruppe form (right `finanzen:buchen`, otherwise hidden): preselected with the
 * Kategorie set directly on the group, shows the inherited one as a hint. Saved after the group itself.
 */
export const useWarengruppeKategorieZusatz: BaumZusatzHook = ({ knoten, parentId }) => {
  // Searchable would open the keyboard, which covers the list on iOS (the Name field is focused already).
  const touch = useMediaQuery('(pointer: coarse)') ?? false;
  const darf = useAuth().can('finanzen:buchen');
  const gruppen = useWarengruppenKategorien({ enabled: darf });
  const konten = useKonten(false, { enabled: darf });
  const speichern = useWarengruppeKategorieSpeichern();
  const [wert, setWert] = useState<string | null | undefined>(undefined);
  const eigene = knoten
    ? (gruppen.data?.find((g) => g.id === knoten.id)?.kategorieId ?? null)
    : null;
  const aktuell = wert === undefined ? eigene : wert;
  const geerbtVon = aktuell === null ? erbtVon({ parentId }, gruppen.data ?? []) : null;
  const aufwand = (konten.data ?? []).filter((k) => k.art === 'aufwand' && !k.archiviert);
  return {
    feld: darf ? (
      <Select
        label="Kategorie"
        placeholder="Keine Kategorie zugeordnet"
        description={geerbtVon ? `Geerbt von ${geerbtVon}` : undefined}
        clearable
        clearButtonProps={{ 'aria-label': 'Kategorie leeren', 'aria-hidden': false }}
        searchable={!touch}
        disabled={gruppen.isPending || konten.isPending}
        data={kontoOptionen(aufwand)}
        value={aktuell}
        onChange={setWert}
        nothingFoundMessage="Keine Kategorie gefunden"
      />
    ) : null,
    geaendert: darf && kategorieGeaendert(aktuell, eigene),
    speichern: async (id) => {
      if (darf) await speichern.mutateAsync({ id, kategorieId: aktuell });
    },
  };
};
