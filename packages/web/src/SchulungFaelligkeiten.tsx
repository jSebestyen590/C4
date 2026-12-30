import { Badge, Group, Paper, Stack, Switch, Table, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { datumAnzeigen, type FaelligkeitDto } from '@c4/shared';
import { KartenOderTabelle } from './KartenOderTabelle';
import { mitgliedLink, mitgliedName } from './mitglied';
import { SchulungZustandBadge } from './schulungAnzeige';
import { StatusName } from './StatusAnzeige';

function MitgliedLink({ f }: Readonly<{ f: FaelligkeitDto }>) {
  const m = f.mitglied;
  return (
    <Link
      to={mitgliedLink(m)}
      style={{ textDecoration: 'none', minWidth: 0, overflowWrap: 'anywhere' }}
    >
      <StatusName status={m.status}>{mitgliedName(m)}</StatusName>
    </Link>
  );
}

const gueltigBisText = (f: FaelligkeitDto) =>
  f.gueltigBis ? `gültig bis ${datumAnzeigen(f.gueltigBis)}` : 'noch nie geschult';

const offenText = (f: FaelligkeitDto) =>
  f.offen > 0 ? `${f.offen} Bestätigung${f.offen === 1 ? '' : 'en'} offen` : null;

/** The active members with their state for this Schulung; by default only those who need one. */
export function SchulungFaelligkeiten({
  faelligkeiten,
}: Readonly<{ faelligkeiten: FaelligkeitDto[] }>) {
  const [nurFaellig, setNurFaellig] = useState(true);
  const sichtbar = nurFaellig
    ? faelligkeiten.filter((f) => f.zustand !== 'gueltig' || f.offen > 0)
    : faelligkeiten;
  return (
    <Stack>
      <Title order={4}>Fällig</Title>
      <Switch
        label="Nur fällige anzeigen"
        checked={nurFaellig}
        onChange={(e) => setNurFaellig(e.currentTarget.checked)}
      />
      {sichtbar.length === 0 && (
        <Text c="dimmed">
          {nurFaellig ? 'Niemand ist fällig.' : 'Es gibt keine aktiven Mitglieder.'}
        </Text>
      )}
      <KartenOderTabelle
        zeilen={sichtbar}
        zeilenKey={(f) => f.mitglied.sub}
        minWidth={560}
        karte={(f) => (
          <Paper withBorder p="md">
            <Stack gap={4}>
              <Group justify="space-between" wrap="nowrap" align="flex-start">
                <MitgliedLink f={f} />
                <SchulungZustandBadge zustand={f.zustand} />
              </Group>
              <Text size="sm" c="dimmed">
                {gueltigBisText(f)}
              </Text>
              {offenText(f) && (
                <Badge color="blue" variant="light" w="fit-content">
                  {offenText(f)}
                </Badge>
              )}
            </Stack>
          </Paper>
        )}
        kopf={
          <Table.Tr>
            <Table.Th>Mitglied</Table.Th>
            <Table.Th>Stand</Table.Th>
            <Table.Th>Gültig bis</Table.Th>
            <Table.Th>Offen</Table.Th>
          </Table.Tr>
        }
        zeile={(f) => (
          <Table.Tr>
            <Table.Td>
              <MitgliedLink f={f} />
            </Table.Td>
            <Table.Td>
              <SchulungZustandBadge zustand={f.zustand} />
            </Table.Td>
            <Table.Td>{f.gueltigBis ? datumAnzeigen(f.gueltigBis) : '–'}</Table.Td>
            <Table.Td>{f.offen > 0 ? f.offen : ''}</Table.Td>
          </Table.Tr>
        )}
      />
    </Stack>
  );
}
