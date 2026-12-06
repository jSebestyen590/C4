import { Alert, Button, Group, Loader, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { datumAnzeigen, datumBerlin, type AnleitungListeEintrag } from '@c4/shared';
import { anleitungenFiltern } from '../anleitungLogik';
import { anleitungLink, useAnleitungen } from '../anleitungDaten';
import { useAuth } from '../auth';
import { KartenOderTabelle, KlickKarte } from '../KartenOderTabelle';
import { mitgliedName } from '../mitglied';
import { StatusName } from '../StatusAnzeige';

const schritteText = (n: number) => (n === 1 ? '1 Schritt' : `${n} Schritte`);

function GeaendertVon({ a }: Readonly<{ a: AnleitungListeEintrag }>) {
  return (
    <>
      {a.geaendertVon ? (
        <StatusName status={a.geaendertVon.status}>{mitgliedName(a.geaendertVon)}</StatusName>
      ) : (
        '–'
      )}
      {', '}
      {datumAnzeigen(datumBerlin(a.geaendertAm))}
    </>
  );
}

function AnleitungKarte({ a }: Readonly<{ a: AnleitungListeEintrag }>) {
  return (
    <KlickKarte to={anleitungLink(a.id)}>
      <Stack gap={4}>
        <Text fw={700} style={{ overflowWrap: 'anywhere' }}>
          {a.titel}
        </Text>
        {a.beschreibung && (
          <Text size="sm" c="dimmed" lineClamp={2}>
            {a.beschreibung}
          </Text>
        )}
        <Text size="sm" c="dimmed">
          {schritteText(a.schrittAnzahl)} · zuletzt geändert von <GeaendertVon a={a} />
        </Text>
      </Stack>
    </KlickKarte>
  );
}

/** All Anleitungen with a client-side search; cards on phones, a table from `sm`. */
export function AnleitungenPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const liste = useAnleitungen();
  const [suche, setSuche] = useState('');
  const treffer = useMemo(() => anleitungenFiltern(liste.data ?? [], suche), [liste.data, suche]);

  return (
    <Stack maw="60rem">
      <Group justify="space-between" wrap="nowrap" gap="xs">
        <Title order={2}>Anleitungen</Title>
        {can('anleitungen:schreiben') && (
          <Button component={Link} to="/anleitungen/neu" leftSection={<IconPlus size={18} />}>
            Anleitung anlegen
          </Button>
        )}
      </Group>
      <TextInput
        placeholder="Suchen in Titel, Beschreibung und Schritten"
        aria-label="Anleitungen durchsuchen"
        leftSection={<IconSearch size={18} />}
        value={suche}
        onChange={(e) => setSuche(e.currentTarget.value)}
      />
      {liste.isPending && <Loader m="md" aria-label="Anleitungen werden geladen" />}
      {liste.isError && <Alert color="red">Die Anleitungen konnten nicht geladen werden.</Alert>}
      {liste.data && liste.data.length === 0 && (
        <Text c="dimmed">
          Noch keine Anleitungen.
          {can('anleitungen:schreiben') ? ' Lege die erste mit „Anleitung anlegen“ an.' : ''}
        </Text>
      )}
      {liste.data && liste.data.length > 0 && treffer.length === 0 && (
        <Text c="dimmed">Keine Anleitung passt zur Suche.</Text>
      )}
      <KartenOderTabelle
        zeilen={treffer}
        zeilenKey={(a) => a.id}
        minWidth={520}
        kartenAbstand="sm"
        tabelle={{ highlightOnHover: true, layout: 'fixed' }}
        spalten={
          <colgroup>
            <col />
            <col style={{ width: '7rem' }} />
            <col style={{ width: '14rem' }} />
          </colgroup>
        }
        karte={(a) => <AnleitungKarte a={a} />}
        kopf={
          <Table.Tr>
            <Table.Th>Titel</Table.Th>
            <Table.Th>Schritte</Table.Th>
            <Table.Th>Zuletzt geändert</Table.Th>
          </Table.Tr>
        }
        zeile={(a) => (
          <Table.Tr
            style={{ cursor: 'pointer' }}
            onClick={() => void navigate(anleitungLink(a.id))}
          >
            <Table.Td>
              <Text component="span" fw={700} style={{ overflowWrap: 'anywhere' }}>
                {a.titel}
              </Text>
              {a.beschreibung && (
                <Text size="sm" c="dimmed" lineClamp={1}>
                  {a.beschreibung}
                </Text>
              )}
            </Table.Td>
            <Table.Td>{a.schrittAnzahl}</Table.Td>
            <Table.Td>
              <GeaendertVon a={a} />
            </Table.Td>
          </Table.Tr>
        )}
      />
    </Stack>
  );
}
