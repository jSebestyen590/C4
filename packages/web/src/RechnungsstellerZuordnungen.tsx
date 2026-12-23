import {
  ActionIcon,
  Alert,
  Anchor,
  Group,
  Loader,
  Modal,
  Paper,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { type PositionsZuordnungDto, type RechnungsstellerDto } from '@c4/shared';
import { useApi } from './api';
import { BestaetigenDialog } from './BestaetigenDialog';
import { anzahlText } from './belegFormular';
import { finanzenKeys, jsonOderFehler, useZuordnungen } from './finanzenDaten';
import { KartenOderTabelle } from './KartenOderTabelle';
import { mitgliedLink, mitgliedName } from './mitglied';
import { StatusName } from './StatusAnzeige';

const SCHLUESSEL_ART: Record<PositionsZuordnungDto['schluesselArt'], string> = {
  artikelnummer: 'Art.-Nr.',
  gtin: 'GTIN',
  text: 'Text',
};

const schluesselText = (z: PositionsZuordnungDto) =>
  `${SCHLUESSEL_ART[z.schluesselArt]} ${z.schluessel}`;

const zielText = (z: PositionsZuordnungDto) =>
  z.ziel.art === 'ware'
    ? `Ware: ${z.ziel.wareName} · ${z.ziel.gebindeBezeichnung} · Faktor ${anzahlText(z.ziel.faktorMilli)}`
    : `Artikel: ${z.ziel.artikel} → ${z.ziel.kategorieName}`;

const datumText = (iso: string) =>
  new Date(iso).toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin' });

/**
 * The stored position mappings of a Rechnungssteller (E-Rechnung): invoice text, key, target, when and by whom
 * remembered, the Beleg they come from. Table from `sm`, cards on phones. With `darfLoeschen` (finanzen:buchen)
 * a mapping can be deleted after a confirmation. Mount it only while it is open.
 */
export function RechnungsstellerZuordnungen({
  rechnungssteller,
  darfLoeschen,
  onClose,
}: Readonly<{
  rechnungssteller: Pick<RechnungsstellerDto, 'id' | 'name'>;
  darfLoeschen: boolean;
  onClose: () => void;
}>) {
  const api = useApi();
  const qc = useQueryClient();
  const liste = useZuordnungen(rechnungssteller.id);
  const [loeschen, setLoeschen] = useState<PositionsZuordnungDto | null>(null);

  const von = (z: PositionsZuordnungDto) =>
    z.gemerktVon ? (
      <Anchor component={Link} to={mitgliedLink(z.gemerktVon)} underline="never">
        <StatusName status={z.gemerktVon.status}>{mitgliedName(z.gemerktVon)}</StatusName>
      </Anchor>
    ) : (
      <Text span>–</Text>
    );
  const beleg = (z: PositionsZuordnungDto) =>
    z.belegId && z.belegNummer ? (
      <Anchor component={Link} to={`/finanzen/belege/${z.belegId}`}>
        {z.belegNummer}
      </Anchor>
    ) : (
      <Text span>–</Text>
    );
  const loeschIcon = (z: PositionsZuordnungDto) =>
    darfLoeschen && (
      <ActionIcon
        variant="subtle"
        color="red"
        size={42}
        aria-label={`Zuordnung „${z.text}“ löschen`}
        onClick={() => setLoeschen(z)}
      >
        <IconTrash size={20} />
      </ActionIcon>
    );

  return (
    <Modal opened onClose={onClose} title={`Zuordnungen: ${rechnungssteller.name}`} size="xl">
      <Stack>
        <Text size="sm" c="dimmed">
          Beim Lesen einer E-Rechnung dieses Rechnungsstellers werden Positionen mit passender
          Nummer oder passendem Text daraus vorbelegt. Beim Buchen gemerkt, hier gelöscht.
        </Text>
        {liste.isPending && <Loader m="md" aria-label="Wird geladen" />}
        {liste.isError && <Alert color="red">Die Zuordnungen konnten nicht geladen werden.</Alert>}
        {liste.data?.length === 0 && <Text c="dimmed">Keine Zuordnungen gemerkt.</Text>}
        {liste.data && (
          <KartenOderTabelle
            zeilen={liste.data}
            zeilenKey={(z) => z.id}
            kartenAlsStapel
            minWidth={640}
            karte={(z) => (
              <Paper withBorder p="sm" data-zuordnung={z.id}>
                <Group justify="space-between" wrap="nowrap" align="flex-start">
                  <Stack gap={2} style={{ minWidth: 0 }}>
                    <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
                      {z.text}
                    </Text>
                    <Text size="sm" c="dimmed">
                      {schluesselText(z)}
                    </Text>
                    <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                      {zielText(z)}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {datumText(z.gemerktAm)} von {von(z)}
                      {z.belegNummer && <> · Beleg {beleg(z)}</>}
                    </Text>
                  </Stack>
                  {loeschIcon(z)}
                </Group>
              </Paper>
            )}
            kopf={
              <Table.Tr>
                <Table.Th>Rechnungstext</Table.Th>
                <Table.Th>Schlüssel</Table.Th>
                <Table.Th>Ziel</Table.Th>
                <Table.Th>Gemerkt</Table.Th>
                <Table.Th>Beleg</Table.Th>
                {darfLoeschen && <Table.Th w={54} aria-label="Aktionen" />}
              </Table.Tr>
            }
            zeile={(z) => (
              <Table.Tr data-zuordnung={z.id}>
                <Table.Td style={{ overflowWrap: 'anywhere' }}>{z.text}</Table.Td>
                <Table.Td style={{ overflowWrap: 'anywhere' }}>{schluesselText(z)}</Table.Td>
                <Table.Td style={{ overflowWrap: 'anywhere' }}>{zielText(z)}</Table.Td>
                <Table.Td>
                  {datumText(z.gemerktAm)}
                  <br />
                  {von(z)}
                </Table.Td>
                <Table.Td>{beleg(z)}</Table.Td>
                {darfLoeschen && <Table.Td>{loeschIcon(z)}</Table.Td>}
              </Table.Tr>
            )}
          />
        )}
      </Stack>
      {loeschen && (
        <BestaetigenDialog
          titel="Zuordnung löschen?"
          bestaetigenText="Löschen"
          onClose={() => setLoeschen(null)}
          onBestaetigt={async () => {
            await jsonOderFehler(
              await api.finanzen.rechnungssteller[':id'].zuordnungen[':zid'].$delete({
                param: { id: rechnungssteller.id, zid: loeschen.id },
              }),
            );
            await qc.invalidateQueries({ queryKey: ['finanzen', 'rechnungssteller'] });
            await qc.invalidateQueries({ queryKey: finanzenKeys.zuordnungen(rechnungssteller.id) });
          }}
        >
          <Text>
            „{loeschen.text}“ ({schluesselText(loeschen)}) wird nicht mehr vorbelegt. Bereits
            gebuchte Belege bleiben unverändert.
          </Text>
        </BestaetigenDialog>
      )}
    </Modal>
  );
}
