import { Badge, Button, Group, Text } from '@mantine/core';
import { useState } from 'react';
import { datumAnzeigen, type FaelligkeitZustand, type SchulungAntwort } from '@c4/shared';
import { BestaetigenDialog } from './BestaetigenDialog';
import { SCHULUNG_ZUSTAND_LABELS } from './i18n';
import { useSchulungAntwort } from './schulungDaten';

const ZUSTAND_FARBE: Record<FaelligkeitZustand, string> = {
  nie: 'gray',
  abgelaufen: 'red',
  laeuft_ab: 'orange',
  gueltig: 'green',
};

/** State of a member for a Schulung as a colored badge ("Gültig", "Läuft bald ab", ...). */
export function SchulungZustandBadge({ zustand }: Readonly<{ zustand: FaelligkeitZustand }>) {
  return (
    <Badge color={ZUSTAND_FARBE[zustand]} variant="light" style={{ flexShrink: 0 }}>
      {SCHULUNG_ZUSTAND_LABELS[zustand]}
    </Badge>
  );
}

const ANTWORT_FARBE: Record<SchulungAntwort, string> = {
  offen: 'gray',
  bestaetigt: 'green',
  abgelehnt: 'red',
};
const ANTWORT_LABEL: Record<SchulungAntwort, string> = {
  offen: 'Offen',
  bestaetigt: 'Bestätigt',
  abgelehnt: 'Abgelehnt',
};

/** Answer of a participant to the confirmation request as a colored badge. */
export function SchulungAntwortBadge({ antwort }: Readonly<{ antwort: SchulungAntwort }>) {
  return (
    <Badge color={ANTWORT_FARBE[antwort]} variant="light">
      {ANTWORT_LABEL[antwort]}
    </Badge>
  );
}

/**
 * The two answer buttons for an open confirmation; each answer is single and final, so a dialog
 * asks first. Used on "Meine Schulungen" and on the event page.
 */
export function SchulungAntwortButtons({
  terminId,
  schulungName,
  datum,
}: Readonly<{ terminId: string; schulungName: string; datum: string }>) {
  const antwort = useSchulungAntwort();
  const [frage, setFrage] = useState<boolean | null>(null);
  return (
    <>
      <Group grow preventGrowOverflow={false}>
        <Button color="green" onClick={() => setFrage(true)}>
          Ich habe teilgenommen
        </Button>
        <Button variant="default" onClick={() => setFrage(false)}>
          Ich war nicht dabei
        </Button>
      </Group>
      {frage !== null && (
        <BestaetigenDialog
          titel={frage ? 'Teilnahme bestätigen?' : 'Teilnahme ablehnen?'}
          bestaetigenText={frage ? 'Ich habe teilgenommen' : 'Ich war nicht dabei'}
          color={frage ? 'green' : 'red'}
          onClose={() => setFrage(null)}
          onBestaetigt={() => antwort.mutateAsync({ terminId, teilgenommen: frage })}
        >
          <Text>
            {frage
              ? `Du bestätigst, dass du an der Schulung „${schulungName}“ vom ${datumAnzeigen(datum)} teilgenommen hast.`
              : `Du gibst an, dass du bei der Schulung „${schulungName}“ vom ${datumAnzeigen(datum)} nicht dabei warst.`}
          </Text>
          <Text fw={600}>
            Deine Antwort gilt einmalig und endgültig und kann nicht geändert werden.
          </Text>
        </BestaetigenDialog>
      )}
    </>
  );
}
