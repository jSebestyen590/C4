import { Alert, Button, Group, List, Loader, Stack, Text, Title } from '@mantine/core';
import { IconShieldCheck } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { SCHULUNGS_KETTEN_FEHLER_LABELS, type SchulungsKettenDto } from '@c4/shared';
import { useApi } from '../api';
import { formatDatumZeit } from '../datum';
import { HashAnzeige } from '../HashAnzeige';
import { fehlerText, pruefen } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';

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
      <Title order={2}>Kette prüfen</Title>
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
          <Title order={4}>Archiv</Title>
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
