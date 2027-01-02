import {
  ActionIcon,
  Alert,
  Avatar,
  Badge,
  Box,
  CopyButton,
  Flex,
  Group,
  Loader,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from '@mantine/core';
import {
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconCopy,
  IconSelector,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { unwrap, useApi } from '../api';
import { useAuth } from '../auth';
import { useVcardToken } from '../vcard';
import { MitgliedEinladen } from '../MitgliedEinladen';
import { KontaktkanalIcons } from '../KontaktkanalIcons';
import { PostenLinks } from '../PostenAnzeige';
import {
  anzeigename,
  kontaktangaben,
  mitgliedLink,
  mitgliedName,
  nebenname,
  OHNE_NAMEN,
} from '../mitglied';
import { BADGE_FARBE, StatusBadge, StatusName } from '../StatusAnzeige';
import { MITGLIED_STATUS_MEHRZAHL } from '../i18n';
import { MITGLIED_STATI, type Mitglied, type MitgliedStatus } from '@c4/shared';
import { KartenOderTabelle } from '../KartenOderTabelle';
import { mitgliederKeys } from '../queryKeys';

type Sortierung = 'username' | 'vorname' | 'nachname';
const SORTIERUNGEN: { value: Sortierung; label: string }[] = [
  { value: 'username', label: 'Username' },
  { value: 'vorname', label: 'Vorname' },
  { value: 'nachname', label: 'Nachname' },
];

/** Empty values sort last so members without a username do not lead the list. */
const vergleichen = (a: string, b: string) =>
  a === b ? 0 : a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'de', { sensitivity: 'base' });

/** Tie-breaker of the list: nameless members stay at the end. */
const sortName = (m: Mitglied) => {
  const name = anzeigename(m);
  return name === OHNE_NAMEN ? '' : name;
};

/** Column header that sorts the table; the phone layout uses the select instead. */
function SortKopf({
  spalte,
  label,
  sortierung,
  aufsteigend,
  onSort,
}: Readonly<{
  spalte: Sortierung;
  label: string;
  sortierung: Sortierung;
  aufsteigend: boolean;
  onSort: (spalte: Sortierung) => void;
}>) {
  const aktiv = sortierung === spalte;
  const Icon = !aktiv ? IconSelector : aufsteigend ? IconChevronUp : IconChevronDown;
  return (
    <Table.Th aria-sort={!aktiv ? 'none' : aufsteigend ? 'ascending' : 'descending'}>
      <UnstyledButton onClick={() => onSort(spalte)} py="xs" fw={600}>
        <Group gap={4} wrap="nowrap">
          {label}
          <Icon size={16} aria-hidden />
        </Group>
      </UnstyledButton>
    </Table.Th>
  );
}

/**
 * How many active accounts each status has (deactivated ones are not counted). A tile toggles its
 * status in the filter; admins copy the email addresses of a status with the icon on top of it.
 */
export function StatusUebersicht({
  mitglieder,
  kopieren,
  gewaehlt,
  onUmschalten,
}: Readonly<{
  mitglieder: readonly Mitglied[];
  kopieren: boolean;
  gewaehlt: readonly MitgliedStatus[];
  onUmschalten: (status: MitgliedStatus) => void;
}>) {
  const aktive = mitglieder.filter((m) => !m.deaktiviert);
  return (
    <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs" role="group" aria-label="Anzahl je Status">
      {MITGLIED_STATI.map((status) => {
        const inStatus = aktive.filter((m) => m.status === status);
        const emails = inStatus
          .map((m) => m.email)
          .filter((e): e is string => !!e)
          .sort((a, b) => a.localeCompare(b, 'de', { sensitivity: 'base' }))
          .join('\n');
        const aktiv = gewaehlt.includes(status);
        const farbe = `var(--mantine-color-${BADGE_FARBE[status]}-filled)`;
        return (
          <Box key={status} pos="relative">
            <UnstyledButton
              aria-pressed={aktiv}
              onClick={() => onUmschalten(status)}
              w="100%"
              h="100%"
              p="sm"
              style={{
                borderRadius: 'var(--mantine-radius-md)',
                border: `1px solid ${aktiv ? farbe : 'var(--mantine-color-default-border)'}`,
                // Thickens the border of a chosen tile without moving the content.
                boxShadow: aktiv ? `inset 0 0 0 2px ${farbe}` : undefined,
                background: aktiv
                  ? `var(--mantine-color-${BADGE_FARBE[status]}-light)`
                  : 'var(--mantine-color-body)',
              }}
            >
              <Text
                component="span"
                display="block"
                fz="xl"
                fw={700}
                c={BADGE_FARBE[status]}
                lh={1.2}
                mih={kopieren ? 42 : undefined}
              >
                {inStatus.length}
              </Text>
              <Text component="span" display="block" size="sm" c="dimmed">
                {MITGLIED_STATUS_MEHRZAHL[status]}
              </Text>
            </UnstyledButton>
            {/* A sibling on top of the tile: copying does not change the filter. */}
            {kopieren && (
              <CopyButton value={emails} timeout={1500}>
                {({ copied, copy }) => (
                  <ActionIcon
                    pos="absolute"
                    top="var(--mantine-spacing-sm)"
                    right="var(--mantine-spacing-sm)"
                    variant="subtle"
                    color={copied ? 'teal' : 'gray'}
                    size={42}
                    onClick={copy}
                    disabled={emails === ''}
                    aria-label={`E-Mail-Adressen kopieren: ${MITGLIED_STATUS_MEHRZAHL[status]}`}
                  >
                    {copied ? <IconCheck size={20} /> : <IconCopy size={20} />}
                  </ActionIcon>
                )}
              </CopyButton>
            )}
          </Box>
        );
      })}
    </SimpleGrid>
  );
}

export function MitgliederPage() {
  const { vcardLink } = useVcardToken();
  const api = useApi();
  const istAdmin = useAuth().can('users:manage');
  const [suche, setSuche] = useState('');
  const [sortierung, setSortierung] = useState<Sortierung>('username');
  const [aufsteigend, setAufsteigend] = useState(true);
  const [mitDeaktivierten, setMitDeaktivierten] = useState(false);
  const [pushFilter, setPushFilter] = useState<string>('alle');
  const [statusFilter, setStatusFilter] = useState<MitgliedStatus[]>([]);
  const statusUmschalten = (status: MitgliedStatus) =>
    setStatusFilter((alt) =>
      alt.includes(status) ? alt.filter((s) => s !== status) : [...alt, status],
    );
  const zeigeDeaktivierte = istAdmin && mitDeaktivierten;
  // Own cache entry: the default `['mitglieder']` list feeds the pickers and must never contain deactivated members.
  const mitglieder = useQuery({
    meta: { eigeneFehlermeldung: true },
    queryKey: mitgliederKeys.liste(zeigeDeaktivierte),
    queryFn: async () =>
      unwrap(
        zeigeDeaktivierte
          ? await api.mitglieder.$get({ query: { deaktivierte: '1' } } as never)
          : await api.mitglieder.$get(),
      ),
  });

  const sortieren = (spalte: Sortierung) => {
    if (spalte === sortierung) setAufsteigend((a) => !a);
    else {
      setSortierung(spalte);
      setAufsteigend(true);
    }
  };

  const treffer = (mitglieder.data ?? [])
    .filter((m) => statusFilter.length === 0 || statusFilter.includes(m.status))
    .filter((m) =>
      `${m.vorname} ${m.nachname} ${m.username ?? ''} ${m.email ?? ''}`
        .toLowerCase()
        .includes(suche.trim().toLowerCase()),
    )
    .filter((m) =>
      !istAdmin || pushFilter === 'alle' || m.pushGeraete === undefined
        ? true
        : m.pushGeraete > 0 === (pushFilter === 'aktiviert'),
    )
    .sort((a, b) => {
      const [x, y] = [a[sortierung] ?? '', b[sortierung] ?? ''];
      const richtung = x === '' || y === '' ? 1 : aufsteigend ? 1 : -1;
      return richtung * vergleichen(x, y) || vergleichen(sortName(a), sortName(b));
    });

  return (
    <Stack>
      <Flex direction={{ base: 'column', sm: 'row' }} justify="space-between" gap="sm">
        <Group justify="space-between" wrap="nowrap">
          <Title order={2}>Mitglieder</Title>
          {istAdmin && <MitgliedEinladen />}
        </Group>
        <TextInput
          type="search"
          placeholder="Suchen"
          aria-label="Mitglieder suchen"
          value={suche}
          onChange={(e) => setSuche(e.currentTarget.value)}
          w={{ base: '100%', sm: 280 }}
        />
      </Flex>
      {mitglieder.data && (
        <StatusUebersicht
          mitglieder={mitglieder.data}
          kopieren={istAdmin}
          gewaehlt={statusFilter}
          onUmschalten={statusUmschalten}
        />
      )}
      {istAdmin && (
        <Group align="flex-end" gap="md">
          <Select
            size="md"
            label="Benachrichtigungen"
            data={[
              { value: 'alle', label: 'Alle' },
              { value: 'aktiviert', label: 'Aktiviert' },
              { value: 'nicht', label: 'Nicht aktiviert' },
            ]}
            value={pushFilter}
            onChange={(v) => v && setPushFilter(v)}
            allowDeselect={false}
            w={{ base: '100%', sm: 220 }}
          />
          <Switch
            label="Deaktivierte anzeigen"
            size="md"
            checked={mitDeaktivierten}
            onChange={(e) => setMitDeaktivierten(e.currentTarget.checked)}
          />
        </Group>
      )}
      <Select
        hiddenFrom="sm"
        label="Sortieren nach"
        data={SORTIERUNGEN}
        value={sortierung}
        onChange={(v) => {
          if (v) {
            setSortierung(v as Sortierung);
            setAufsteigend(true);
          }
        }}
        allowDeselect={false}
      />
      {mitglieder.isPending && <Loader m="md" aria-label="Mitglieder werden geladen" />}
      {mitglieder.isError && <Alert color="red">Mitglieder konnten nicht geladen werden.</Alert>}
      {mitglieder.data && treffer.length === 0 && (
        <Text c="dimmed">Keine Mitglieder gefunden.</Text>
      )}
      <KartenOderTabelle
        zeilen={treffer}
        zeilenKey={(m) => m.sub}
        minWidth={880}
        karte={(m) => (
          <Paper withBorder p="md" style={m.deaktiviert ? { opacity: 0.6 } : undefined}>
            <Stack gap="xs">
              {/* Only the upper part links to the detail page; the contact icons are links themselves. */}
              <Link
                to={mitgliedLink(m)}
                style={{
                  color: 'inherit',
                  textDecoration: 'none',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 'var(--mantine-spacing-xs)',
                }}
              >
                <Group wrap="nowrap">
                  <Avatar src={m.profilbildUrl} size={64} radius="xl" alt="" />
                  <div style={{ minWidth: 0 }}>
                    <Group gap="xs">
                      <StatusName status={m.status}>{anzeigename(m)}</StatusName>
                      <StatusBadge status={m.status} anrede={m.anrede} />
                    </Group>
                    {nebenname(m) && (
                      <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                        {nebenname(m)}
                      </Text>
                    )}
                    {m.deaktiviert && (
                      <Badge color="gray" variant="light" mt={4}>
                        Deaktiviert
                      </Badge>
                    )}
                    {!m.aktiviert && !m.deaktiviert && (
                      <Badge color="yellow" variant="light" mt={4}>
                        Noch nicht aktiviert
                      </Badge>
                    )}
                    {m.pushGeraete === 0 && !m.deaktiviert && (
                      <Badge color="orange" variant="light" mt={4}>
                        Keine Benachrichtigungen
                      </Badge>
                    )}
                  </div>
                </Group>
                {m.email && (
                  <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                    {m.email}
                  </Text>
                )}
                {m.telefon && <Text size="sm">{m.telefon}</Text>}
              </Link>
              <PostenLinks posten={m.posten} />
              <KontaktkanalIcons
                gewaehlt={m.kontaktkanaele}
                angaben={kontaktangaben(m)}
                vcardHref={vcardLink?.(m)}
              />
            </Stack>
          </Paper>
        )}
        kopf={
          <Table.Tr>
            {SORTIERUNGEN.map((sp) => (
              <SortKopf
                key={sp.value}
                spalte={sp.value}
                label={sp.label}
                sortierung={sortierung}
                aufsteigend={aufsteigend}
                onSort={sortieren}
              />
            ))}
            <Table.Th>Status</Table.Th>
            <Table.Th>Posten</Table.Th>
            <Table.Th>E-Mail</Table.Th>
            <Table.Th>Telefon</Table.Th>
            <Table.Th>Kontakt</Table.Th>
          </Table.Tr>
        }
        zeile={(m) => (
          <Table.Tr style={m.deaktiviert ? { opacity: 0.6 } : undefined}>
            <Table.Td>
              <Group gap="sm" wrap="nowrap">
                <Avatar src={m.profilbildUrl} size={32} radius="xl" alt="" />
                <Stack gap={4}>
                  {/* Only the username leads to the detail page, not the whole row. */}
                  <Link
                    to={mitgliedLink(m)}
                    style={{ textDecoration: 'none', whiteSpace: 'nowrap' }}
                  >
                    <StatusName status={m.status}>{mitgliedName(m)}</StatusName>
                  </Link>
                  <Group gap={4}>
                    {m.deaktiviert && (
                      <Badge color="gray" variant="light" miw="max-content">
                        Deaktiviert
                      </Badge>
                    )}
                    {!m.aktiviert && !m.deaktiviert && (
                      <Badge color="yellow" variant="light" miw="max-content">
                        Noch nicht aktiviert
                      </Badge>
                    )}
                    {m.pushGeraete === 0 && !m.deaktiviert && (
                      <Badge color="orange" variant="light" miw="max-content">
                        Keine Benachrichtigungen
                      </Badge>
                    )}
                  </Group>
                </Stack>
              </Group>
            </Table.Td>
            <Table.Td>{m.vorname}</Table.Td>
            <Table.Td>{m.nachname}</Table.Td>
            <Table.Td>
              <StatusBadge status={m.status} anrede={m.anrede} />
            </Table.Td>
            <Table.Td>
              <PostenLinks posten={m.posten} />
            </Table.Td>
            <Table.Td>{m.email}</Table.Td>
            <Table.Td>{m.telefon}</Table.Td>
            <Table.Td>
              <KontaktkanalIcons
                gewaehlt={m.kontaktkanaele}
                angaben={kontaktangaben(m)}
                groesse={36}
                vcardHref={vcardLink?.(m)}
              />
            </Table.Td>
          </Table.Tr>
        )}
      />
    </Stack>
  );
}
