import { Anchor, Badge, Text } from '@mantine/core';
import { Link } from 'react-router-dom';
import {
  THEMA_ABSCHNITT_LABELS,
  THEMA_STATUS_LABELS,
  datumAnzeigen,
  zeitpunktAnzeigen,
  type ThemaListeDto,
  type ThemaMitglied,
} from '@c4/shared';
import { useAuth } from '../auth';
import { mitgliedLink, mitgliedName } from '../mitglied';
import { NeuerTabLink } from '../NeuerTabLink';
import { StatusName } from '../StatusAnzeige';

export const MitgliedLink = ({ m }: Readonly<{ m: ThemaMitglied }>) => (
  <Anchor component={Link} to={mitgliedLink(m)} underline="never">
    <StatusName status={m.status}>{mitgliedName(m)}</StatusName>
  </Anchor>
);

export const AbschnittBadge = ({
  abschnitt,
}: Readonly<{ abschnitt: ThemaListeDto['abschnitt'] }>) => (
  <Badge variant="light" color="gray">
    {THEMA_ABSCHNITT_LABELS[abschnitt]}
  </Badge>
);

export const ThemaStatusBadge = ({ status }: Readonly<{ status: ThemaListeDto['status'] }>) => (
  <Badge variant="light" color={status === 'offen' ? 'blue' : 'green'}>
    {THEMA_STATUS_LABELS[status]}
  </Badge>
);

/** "durch Protokoll vom ..." resp. "außerhalb eines Protokolls geschlossen" of a closed Thema; nothing while open. */
export function GeschlossenText({
  thema,
  mitMitglied = false,
  link = false,
}: Readonly<{ thema: ThemaListeDto; mitMitglied?: boolean; link?: boolean }>) {
  const { can } = useAuth();
  if (thema.status !== 'geschlossen') return null;
  const q = thema.geschlossenDurch;
  if (q) {
    const text = `${q.eventName} vom ${datumAnzeigen(q.datum)}`.trim();
    const ziel = `/protokolle/${encodeURIComponent(q.protokollId)}`;
    return (
      <Text size="sm" c="dimmed">
        Geschlossen durch Protokoll{' '}
        {link && can('protokolle:lesen') ? <NeuerTabLink to={ziel}>{text}</NeuerTabLink> : text}
      </Text>
    );
  }
  return (
    <Text size="sm" c="dimmed">
      außerhalb eines Protokolls geschlossen
      {mitMitglied && thema.geschlossenVon && (
        <>
          {' von '}
          <MitgliedLink m={thema.geschlossenVon} />
          {thema.geschlossenAm && ` am ${zeitpunktAnzeigen(thema.geschlossenAm)}`}
        </>
      )}
    </Text>
  );
}
