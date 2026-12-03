import { Badge } from '@mantine/core';
import type { FaelligkeitZustand } from '@c4/shared';
import { SCHULUNG_ZUSTAND_LABELS } from './i18n';

const ZUSTAND_FARBE: Record<FaelligkeitZustand, string> = {
  nie: 'gray',
  abgelaufen: 'red',
  laeuft_ab: 'orange',
  gueltig: 'green',
};

/** State of a member for a Schulung as a colored badge ("Gültig", "Läuft bald ab", ...). */
export function SchulungZustandBadge({ zustand }: Readonly<{ zustand: FaelligkeitZustand }>) {
  return (
    <Badge color={ZUSTAND_FARBE[zustand]} variant="light">
      {SCHULUNG_ZUSTAND_LABELS[zustand]}
    </Badge>
  );
}
