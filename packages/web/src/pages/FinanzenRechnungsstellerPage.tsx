import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconCheck, IconPencil, IconX } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { RechnungsstellerDto } from '@c4/shared';
import { useApi } from '../api';
import { useAuth } from '../auth';
import { jsonOderFehler, useRechnungssteller } from '../finanzenDaten';
import { HILFE } from '../finanzenHilfe';
import { InfoHinweis } from '../InfoHinweis';
import { fehlerText } from '../warenApi';
import { RechnungsstellerZuordnungen } from '../RechnungsstellerZuordnungen';
import { ZurueckLink } from '../ZurueckLink';

/** Stammdaten of the Rechnungssteller: add, edit (name, USt-IdNr., Steuernummer) and archive inline. */
export function FinanzenRechnungsstellerPage() {
  const api = useApi();
  const qc = useQueryClient();
  const { can } = useAuth();
  const darf = can('finanzen:buchen');
  const [archiviert, setArchiviert] = useState(false);
  const liste = useRechnungssteller(archiviert, { eigeneFehlermeldung: true });
  const [neu, setNeu] = useState('');
  const [zuordnungenVon, setZuordnungenVon] = useState<RechnungsstellerDto | null>(null);
  const [bearbeiten, setBearbeiten] = useState<{
    id: string;
    name: string;
    ustId: string;
    steuernummer: string;
  } | null>(null);

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (a: {
      id?: string;
      name?: string;
      archiviert?: boolean;
      ustId?: string | null;
      steuernummer?: string | null;
    }) => {
      if (a.id)
        return jsonOderFehler(
          await api.finanzen.rechnungssteller[':id'].$patch({
            param: { id: a.id },
            json: {
              name: a.name,
              archiviert: a.archiviert,
              ustId: a.ustId,
              steuernummer: a.steuernummer,
            },
          }),
        );
      return jsonOderFehler(await api.finanzen.rechnungssteller.$post({ json: { name: a.name! } }));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['finanzen', 'rechnungssteller'] });
      setNeu('');
      setBearbeiten(null);
    },
  });
  const anlegen = () => neu.trim() && speichern.mutate({ name: neu.trim() });
  const sichern = (b: NonNullable<typeof bearbeiten>) =>
    speichern.mutate({
      id: b.id,
      name: b.name.trim(),
      ustId: b.ustId.trim() || null,
      steuernummer: b.steuernummer.trim() || null,
    });
  const zeile = (r: RechnungsstellerDto) =>
    bearbeiten?.id === r.id ? (
      <Stack
        key={r.id}
        gap="xs"
        onKeyDown={(e) => {
          if (e.key === 'Enter' && bearbeiten.name.trim()) sichern(bearbeiten);
          if (e.key === 'Escape') setBearbeiten(null);
        }}
      >
        <TextInput
          aria-label="Name"
          label="Name"
          value={bearbeiten.name}
          maxLength={120}
          onChange={(e) => setBearbeiten({ ...bearbeiten, name: e.currentTarget.value })}
          data-autofocus
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          <TextInput
            label="USt-IdNr."
            value={bearbeiten.ustId}
            maxLength={40}
            onChange={(e) => setBearbeiten({ ...bearbeiten, ustId: e.currentTarget.value })}
          />
          <TextInput
            label="Steuernummer"
            value={bearbeiten.steuernummer}
            maxLength={40}
            onChange={(e) => setBearbeiten({ ...bearbeiten, steuernummer: e.currentTarget.value })}
          />
        </SimpleGrid>
        <Group grow preventGrowOverflow={false}>
          <Button
            variant="default"
            leftSection={<IconX size={18} />}
            onClick={() => setBearbeiten(null)}
          >
            Abbrechen
          </Button>
          <Button
            leftSection={<IconCheck size={18} />}
            onClick={() => sichern(bearbeiten)}
            loading={speichern.isPending}
            disabled={bearbeiten.name.trim() === ''}
          >
            Speichern
          </Button>
        </Group>
      </Stack>
    ) : (
      <Group key={r.id} justify="space-between" wrap="nowrap">
        <Stack gap={0} style={{ minWidth: 0 }}>
          <Group gap="xs">
            <Text style={{ overflowWrap: 'anywhere' }} c={r.archiviert ? 'dimmed' : undefined}>
              {r.name}
            </Text>
            {r.archiviert && <Badge color="gray">Archiviert</Badge>}
          </Group>
          {(r.ustId || r.steuernummer) && (
            <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
              {[r.ustId && `USt-IdNr. ${r.ustId}`, r.steuernummer && `Steuernr. ${r.steuernummer}`]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          )}
        </Stack>
        <Group gap="xs" wrap="wrap" justify="flex-end">
          <Button
            variant="default"
            disabled={r.zuordnungAnzahl === 0}
            onClick={() => setZuordnungenVon(r)}
          >
            Zuordnungen ({r.zuordnungAnzahl})
          </Button>
          {darf && (
            <Group gap="xs" wrap="nowrap">
              <ActionIcon
                size={42}
                variant="default"
                aria-label={`${r.name} bearbeiten`}
                onClick={() =>
                  setBearbeiten({
                    id: r.id,
                    name: r.name,
                    ustId: r.ustId ?? '',
                    steuernummer: r.steuernummer ?? '',
                  })
                }
              >
                <IconPencil size={20} />
              </ActionIcon>
              <Button
                variant="default"
                loading={speichern.isPending && speichern.variables?.id === r.id}
                onClick={() => speichern.mutate({ id: r.id, archiviert: !r.archiviert })}
              >
                {r.archiviert ? 'Wiederherstellen' : 'Archivieren'}
              </Button>
            </Group>
          )}
        </Group>
      </Group>
    );

  return (
    <Stack maw={700}>
      <ZurueckLink to="/finanzen/belege">Belege</ZurueckLink>
      <Group gap={4}>
        <Title order={2}>Rechnungssteller</Title>
        <InfoHinweis feld="Rechnungssteller" text={HILFE.belege.rechnungssteller} />
      </Group>
      {darf && (
        <Group align="flex-start" wrap="nowrap">
          <TextInput
            style={{ flex: 1 }}
            aria-label="Rechnungssteller anlegen"
            placeholder="Name des neuen Rechnungsstellers"
            value={neu}
            maxLength={120}
            onChange={(e) => setNeu(e.currentTarget.value)}
            onKeyDown={(e) => e.key === 'Enter' && anlegen()}
          />
          <Button onClick={anlegen} loading={speichern.isPending} disabled={neu.trim() === ''}>
            Anlegen
          </Button>
        </Group>
      )}
      {speichern.isError && (
        <Alert color="red">
          {fehlerText(speichern.error, 'Das Speichern ist fehlgeschlagen.')}
        </Alert>
      )}
      <Switch
        label="Archivierte anzeigen"
        checked={archiviert}
        onChange={(e) => setArchiviert(e.currentTarget.checked)}
      />
      {liste.isPending && <Loader m="md" aria-label="Wird geladen" />}
      {liste.isError && <Alert color="red">Die Liste konnte nicht geladen werden.</Alert>}
      {liste.data && liste.data.length === 0 && (
        <Text c="dimmed">Noch keine Rechnungssteller.</Text>
      )}
      {zuordnungenVon && (
        <RechnungsstellerZuordnungen
          rechnungssteller={zuordnungenVon}
          darfLoeschen={darf}
          onClose={() => setZuordnungenVon(null)}
        />
      )}
      {liste.data && liste.data.length > 0 && (
        <Paper withBorder p="md">
          <Stack gap="sm">{liste.data.map(zeile)}</Stack>
        </Paper>
      )}
    </Stack>
  );
}
