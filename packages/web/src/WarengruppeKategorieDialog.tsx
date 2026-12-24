import { Alert, Button, Group, Modal, Select, Stack, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { WarengruppeKategorieDto } from '@c4/shared';
import { useApi } from './api';
import {
  finanzenKeys,
  jsonOderFehler,
  kontoOptionen,
  useKonten,
  useWarengruppenKategorien,
} from './finanzenDaten';
import { ModalFussleiste } from './ModalFussleiste';
import { fehlerText } from './warenApi';

/** Sets the Kategorie of a Warengruppe (null = remove) and reloads the lists that show it. */
export function useWarengruppeKategorieSpeichern() {
  const api = useApi();
  const qc = useQueryClient();
  return useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (a: { id: string; kategorieId: string | null }) =>
      jsonOderFehler(
        await api.finanzen.warengruppen[':id'].kategorie.$put({
          param: { id: a.id },
          json: { kategorieId: a.kategorieId },
        }),
      ),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: finanzenKeys.warengruppenKategorien }),
        qc.invalidateQueries({ queryKey: finanzenKeys.belegWaren }),
      ]);
    },
  });
}

/** Name of the nearest group above `g` that has its own Kategorie (the one `g` inherits from). */
export function erbtVon(
  g: { parentId: string | null },
  alle: readonly WarengruppeKategorieDto[],
): string | null {
  let aktuell = alle.find((x) => x.id === g.parentId);
  while (aktuell && aktuell.kategorieId === null)
    aktuell = alle.find((x) => x.id === aktuell?.parentId);
  return aktuell?.name ?? null;
}

/**
 * Small dialog to change the Kategorie of one Warengruppe (right `finanzen:buchen`). Mount it only while it is
 * open, as a sibling of other modals (nested modals do not scroll on iOS).
 */
export function WarengruppeKategorieDialog({
  warengruppeId,
  onClose,
}: Readonly<{ warengruppeId: string; onClose: () => void }>) {
  const touch = useMediaQuery('(pointer: coarse)') ?? false;
  const gruppen = useWarengruppenKategorien();
  const konten = useKonten(false);
  const speichern = useWarengruppeKategorieSpeichern();
  const gruppe = gruppen.data?.find((g) => g.id === warengruppeId);
  const [wert, setWert] = useState<string | null | undefined>(undefined);
  const aufwand = (konten.data ?? []).filter((k) => k.art === 'aufwand' && !k.archiviert);
  const aktuell = wert === undefined ? (gruppe?.kategorieId ?? null) : wert;
  const geerbtVon =
    gruppe && gruppe.kategorieId === null ? erbtVon(gruppe, gruppen.data ?? []) : null;
  return (
    <Modal opened onClose={onClose} title="Kategorie der Warengruppe" size="md">
      <Stack>
        <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
          {gruppe?.name ?? '…'}
        </Text>
        <Select
          label="Kategorie"
          placeholder="Keine Kategorie zugeordnet"
          description={geerbtVon && aktuell === null ? `Geerbt von ${geerbtVon}` : undefined}
          clearable
          clearButtonProps={{ 'aria-label': 'Kategorie leeren', 'aria-hidden': false }}
          searchable={!touch}
          disabled={!gruppe}
          data={kontoOptionen(aufwand)}
          value={aktuell}
          onChange={setWert}
          nothingFoundMessage="Keine Kategorie gefunden"
        />
        {speichern.error && <Alert color="red">{fehlerText(speichern.error)}</Alert>}
        <ModalFussleiste>
          <Group justify="flex-end" wrap="nowrap">
            <Button variant="default" onClick={onClose}>
              Abbrechen
            </Button>
            <Button
              loading={speichern.isPending}
              disabled={!gruppe}
              onClick={() =>
                speichern.mutate(
                  { id: warengruppeId, kategorieId: aktuell },
                  { onSuccess: onClose },
                )
              }
            >
              Speichern
            </Button>
          </Group>
        </ModalFussleiste>
      </Stack>
    </Modal>
  );
}
