import { Badge, Button, Group, Paper, Stack, Table, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  bezeichnungFuer,
  datumAnzeigen,
  heuteBerlin,
  type RechteUeberlassung,
  type UeberlassungHinweis,
  type UeberlassungMitglied,
} from '@c4/shared';
import { BestaetigenDialog } from './BestaetigenDialog';
import { KartenOderTabelle } from './KartenOderTabelle';
import { PERMISSION_LABELS } from './i18n';
import { mitgliedLink, mitgliedName } from './mitglied';
import { RechteUeberlassungDialog, useUeberlassungBeenden } from './RechteUeberlassungDialog';
import { StatusName } from './StatusAnzeige';

const HINWEIS_TEXT: Record<UeberlassungHinweis, (u: RechteUeberlassung) => string> = {
  beginnt: (u) => `Beginnt am ${datumAnzeigen(u.start)}`,
  abgelaufen: () => 'Abgelaufen',
  posten_abgegeben: () => 'Posten abgegeben',
  posten_archiviert: () => 'Posten archiviert',
  recht_entfernt: () => 'Recht vom Posten entfernt',
};

const zeitraumText = (u: RechteUeberlassung) =>
  `${u.start > heuteBerlin() ? 'ab' : 'seit'} ${datumAnzeigen(u.start)}, ${
    u.wirksamBis
      ? `bis ${datumAnzeigen(u.wirksamBis)}${u.wirksamBisAusPosten ? ' (Ende der Postenrechte)' : ''}`
      : 'unbefristet'
  }`;

/** A member as a bold, status-coloured link; the link must not trigger the clickable card around it. */
function Person({ m }: Readonly<{ m: UeberlassungMitglied }>) {
  return (
    <Link
      to={mitgliedLink(m)}
      style={{ textDecoration: 'none' }}
      onClick={(e: MouseEvent) => e.stopPropagation()}
    >
      <StatusName status={m.status}>{mitgliedName(m)}</StatusName>
    </Link>
  );
}

function Quelle({ u }: Readonly<{ u: RechteUeberlassung }>) {
  return (
    <Text size="sm" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
      {u.posten ? 'von ' : 'direkt von '}
      <Person m={u.ueberlassenVon} />
      {u.posten && ` als ${bezeichnungFuer(u.posten, u.ueberlassenVon.anrede)}`}
    </Text>
  );
}

function RechteBadges({ u }: Readonly<{ u: RechteUeberlassung }>) {
  return (
    <Group gap={4}>
      {u.rechte.map((r) => (
        <Badge
          key={r}
          variant="light"
          color={u.wirksameRechte.includes(r) ? 'blue' : 'gray'}
          style={{ textTransform: 'none' }}
        >
          {PERMISSION_LABELS[r]}
        </Badge>
      ))}
    </Group>
  );
}

function Hinweis({ u }: Readonly<{ u: RechteUeberlassung }>) {
  if (!u.hinweis) return null;
  return (
    <Text size="sm" c="orange">
      {HINWEIS_TEXT[u.hinweis](u)}
    </Text>
  );
}

/**
 * List of Rechteüberlassungen: cards on phones, a table from `sm`. Not (or only partly) effective ones
 * are grey with a note. A whole card or row opens the edit dialog when `darfBearbeiten`; with
 * `zurueckgeben` (the recipient's own list) a button gives the rights back instead.
 */
export function RechteUeberlassungListe({
  eintraege,
  empfaengerZeigen = true,
  zurueckgeben = false,
}: Readonly<{
  eintraege: readonly RechteUeberlassung[];
  /** Shows the recipient; off where the page already is about them. */
  empfaengerZeigen?: boolean;
  zurueckgeben?: boolean;
}>) {
  return (
    <KartenOderTabelle
      zeilen={eintraege}
      zeilenKey={(u) => u.id}
      kartenAlsStapel
      karte={(u) => (
        <Eintrag u={u} zurueckgeben={zurueckgeben}>
          {(klick, aktion) => (
            <Paper
              withBorder
              p="sm"
              opacity={u.wirksam ? 1 : 0.7}
              {...klick}
              style={{ cursor: klick ? 'pointer' : undefined }}
            >
              <Stack gap={6}>
                {empfaengerZeigen && <Person m={u.empfaenger} />}
                <RechteBadges u={u} />
                <Text size="sm">{zeitraumText(u)}</Text>
                <Quelle u={u} />
                <Hinweis u={u} />
                {aktion}
              </Stack>
            </Paper>
          )}
        </Eintrag>
      )}
      kopf={
        <Table.Tr>
          {empfaengerZeigen && <Table.Th>Mitglied</Table.Th>}
          <Table.Th>Rechte</Table.Th>
          <Table.Th>Zeitraum</Table.Th>
          <Table.Th>Quelle</Table.Th>
          {zurueckgeben && <Table.Th />}
        </Table.Tr>
      }
      tabelle={{ highlightOnHover: true }}
      zeile={(u) => (
        <Eintrag u={u} zurueckgeben={zurueckgeben}>
          {(klick, aktion) => (
            <Table.Tr
              {...klick}
              style={{ cursor: klick ? 'pointer' : undefined, opacity: u.wirksam ? 1 : 0.7 }}
            >
              {empfaengerZeigen && (
                <Table.Td>
                  <Person m={u.empfaenger} />
                </Table.Td>
              )}
              <Table.Td>
                <RechteBadges u={u} />
              </Table.Td>
              <Table.Td>
                <Text size="sm">{zeitraumText(u)}</Text>
                <Hinweis u={u} />
              </Table.Td>
              <Table.Td>
                <Quelle u={u} />
              </Table.Td>
              {zurueckgeben && <Table.Td>{aktion}</Table.Td>}
            </Table.Tr>
          )}
        </Eintrag>
      )}
    />
  );
}

/** Wires one entry to its dialogs; hands the click props and the "Zurückgeben" button to the layout. */
function Eintrag({
  u,
  zurueckgeben,
  children,
}: Readonly<{
  u: RechteUeberlassung;
  zurueckgeben: boolean;
  children: (
    klick:
      | {
          role: 'button';
          tabIndex: 0;
          onClick: () => void;
          onKeyDown: (e: React.KeyboardEvent) => void;
        }
      | undefined,
    aktion: ReactNode,
  ) => ReactNode;
}>) {
  const [bearbeiten, { open: bearbeitenOeffnen, close: bearbeitenSchliessen }] =
    useDisclosure(false);
  const [rueckgabe, { open: rueckgabeOeffnen, close: rueckgabeSchliessen }] = useDisclosure(false);
  const beenden = useUeberlassungBeenden();
  const klick = u.darfBearbeiten
    ? {
        role: 'button' as const,
        tabIndex: 0 as const,
        onClick: bearbeitenOeffnen,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            bearbeitenOeffnen();
          }
        },
      }
    : undefined;
  const aktion = zurueckgeben ? (
    <Button variant="default" onClick={rueckgabeOeffnen}>
      Zurückgeben
    </Button>
  ) : null;
  return (
    <>
      {children(klick, aktion)}
      {bearbeiten && (
        <RechteUeberlassungDialog ueberlassung={u} opened onClose={bearbeitenSchliessen} />
      )}
      {rueckgabe && (
        <BestaetigenDialog
          titel="Rechte zurückgeben?"
          bestaetigenText="Zurückgeben"
          onClose={rueckgabeSchliessen}
          onBestaetigt={() => beenden(u.id)}
        >
          <Text>
            Du gibst die überlassenen Rechte zurück. Danach kannst du sie nicht mehr nutzen.
          </Text>
        </BestaetigenDialog>
      )}
    </>
  );
}
