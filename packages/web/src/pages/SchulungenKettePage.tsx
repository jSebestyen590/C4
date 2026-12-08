import { Alert, Button, Group, List, Loader, Stack, Text, Title } from '@mantine/core';
import { IconShieldCheck } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { SCHULUNGS_KETTEN_FEHLER_LABELS, type SchulungsKettenDto } from '@c4/shared';
import { useApi } from '../api';
import { formatDatumZeit } from '../datum';
import { HashAnzeige } from '../HashAnzeige';
import { InfoHinweis } from '../InfoHinweis';
import { fehlerText, pruefen } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

const HILFE_ERGEBNIS =
  'Abschlüsse von Schulungsterminen, nachgetragene Teilnahmen und die Antworten (bestätigt/abgelehnt) stehen in einer Kette: Jeder Eintrag hat eine fortlaufende Nummer und verweist per Hash auf den vorigen. Die Prüfung liest alle Einträge und kontrolliert lückenlose Nummern, die Verweise, die Hashes (erkennen nachträglich veränderte Inhalte) und den Zähler. „Kette intakt“ heißt: nichts wurde verändert. Ist das Archiv eingerichtet, vergleicht sie die Datenbank außerdem mit dem Archiv.';
const HILFE_ARCHIV =
  'Das Archiv ist ein unveränderlicher Speicher außerhalb der Datenbank, in den die Einträge täglich exportiert werden. „Noch nicht exportiert“ sind Einträge seit dem letzten Export; das ist kein Fehler.';

const zeitText = (iso: string) => formatDatumZeit(iso, 'mittelSekunden');

/** Verifies the hash chain of the Schulungen (and the archive) and shows the result. */
export function SchulungenKettePage() {
  const api = useApi();
  const pruefung = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (): Promise<SchulungsKettenDto> => {
      const res = await api.schulungen.kette.$get();
      await pruefen(res);
      return (await res.json()) as SchulungsKettenDto;
    },
  });
  const e = pruefung.data;

  return (
    <Stack maw={900}>
      <ZurueckLink to="/schulungen">Schulungen</ZurueckLink>
      <Group gap={4}>
        <Title order={2}>Kette prüfen</Title>
        <InfoHinweis feld="Kette prüfen" text={HILFE_ERGEBNIS} />
      </Group>
      <Text c="dimmed">
        Prüft alle Einträge zu Abschlüssen, Nachträgen und Antworten: lückenlose Nummern, Verweise
        auf den vorigen Eintrag, Hashes und den Zähler, bei eingerichtetem Archiv auch den Abgleich
        mit den täglichen Exporten.
      </Text>
      <Button
        leftSection={<IconShieldCheck size={18} />}
        loading={pruefung.isPending}
        onClick={() => pruefung.mutate()}
      >
        Kette prüfen
      </Button>
      {pruefung.isPending && <Loader m="md" aria-label="Kette wird geprüft" />}
      {pruefung.isError && (
        <Alert color="red">{fehlerText(pruefung.error, 'Die Prüfung ist fehlgeschlagen.')}</Alert>
      )}
      {e && (
        <Stack>
          {e.ok ? (
            <Alert color="green" title="Kette intakt">
              Alle {e.anzahl} Einträge sind unverändert.
            </Alert>
          ) : (
            <Alert color="red" title="Kette fehlerhaft">
              {e.fehler.length > 0 && (
                <List size="sm" spacing={4}>
                  {e.fehler.map((f) => (
                    <List.Item key={`${f.seq}-${f.art}-${f.schluessel ?? ''}`}>
                      {f.seq > 0 ? `Nr. ${f.seq}` : 'Archiv'}:{' '}
                      {SCHULUNGS_KETTEN_FEHLER_LABELS[f.art]}
                      {f.schluessel && (
                        <Text size="xs" ff="monospace" style={{ overflowWrap: 'anywhere' }}>
                          {f.schluessel}
                        </Text>
                      )}
                    </List.Item>
                  ))}
                </List>
              )}
              {!e.zaehlerPasst && (
                <Text size="sm">Der Zähler passt nicht zum letzten Eintrag.</Text>
              )}
            </Alert>
          )}
          <Text>Anzahl Einträge: {e.anzahl}</Text>
          <Text>Letzte Nr.: {e.letzteSeq}</Text>
          <Text>Zähler passt: {e.zaehlerPasst ? 'ja' : 'nein'}</Text>
          <HashAnzeige label="Kopf-Hash" wert={e.kopfHash} />
          <Title order={4}>
            <Group gap={4}>
              Archiv
              <InfoHinweis feld="Archiv" text={HILFE_ARCHIV} />
            </Group>
          </Title>
          {e.archivEingerichtet ? (
            <Stack gap={2}>
              <Text>Exporte: {e.exporte}</Text>
              <Text>Anker: {e.anker}</Text>
              <Text>Noch nicht exportierte Einträge: {e.nichtExportiert}</Text>
            </Stack>
          ) : (
            <Alert color="yellow">
              Das Archiv ist nicht eingerichtet. Geprüft wurde nur die Datenbank.
            </Alert>
          )}
          <Group>
            <Text size="sm" c="dimmed">
              Geprüft am {zeitText(e.geprueftAm)}
            </Text>
          </Group>
        </Stack>
      )}
    </Stack>
  );
}
