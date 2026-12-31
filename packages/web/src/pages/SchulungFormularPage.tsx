import { Alert, Button, Group, Loader, Stack, Textarea, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { GUELTIGKEIT_MONATE_MAX, schulungEingabeSchema, type SchulungDetailDto } from '@c4/shared';
import { useApi } from '../api';
import { useGeaendert } from '../startwerte';
import { useVerwerfenWarnung } from '../useVerwerfenWarnung';
import { LoeschenDialog } from '../LoeschenDialog';
import { schulungenInvalidieren, useSchulung } from '../schulungDaten';
import { fehlerAnzeigen, fehlerText, pruefen } from '../warenApi';
import { zodFeldFehler } from '../zodFehler';
import { ZahlFeld } from '../ZahlFeld';
import { ZurueckLink } from '../ZurueckLink';

const detailLink = (id: string) => `/schulungen/${encodeURIComponent(id)}`;

interface Werte {
  name: string;
  beschreibung: string;
  gueltigkeitMonate: number | string;
}

function SchulungFormular({ schulung }: Readonly<{ schulung?: SchulungDetailDto }>) {
  const api = useApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [werte, setWerte] = useState<Werte>({
    name: schulung?.name ?? '',
    beschreibung: schulung?.beschreibung ?? '',
    gueltigkeitMonate: schulung?.gueltigkeitMonate ?? 12,
  });
  const warnung = useVerwerfenWarnung(useGeaendert(werte));
  const [fehler, setFehler] = useState<Record<string, string>>({});
  const [loeschen, setLoeschen] = useState(false);

  const eingabe = schulungEingabeSchema.safeParse({
    ...werte,
    gueltigkeitMonate:
      typeof werte.gueltigkeitMonate === 'number' ? werte.gueltigkeitMonate : Number.NaN,
  });

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (json: NonNullable<typeof eingabe.data>) => {
      if (schulung) {
        await pruefen(await api.schulungen[':id'].$put({ param: { id: schulung.id }, json }));
        return schulung.id;
      }
      const res = await api.schulungen.$post({ json });
      await pruefen(res);
      return ((await res.json()) as { id: string }).id;
    },
    onSuccess: async (id) => {
      await schulungenInvalidieren(qc);
      warnung.abgeschlossen();
      notifications.show({
        color: 'green',
        message: schulung ? 'Die Schulung wurde gespeichert.' : 'Die Schulung wurde angelegt.',
      });
      void navigate(detailLink(id), { replace: true });
    },
  });
  const archivieren = async (archiviert: boolean) => {
    if (!schulung) return;
    await pruefen(
      await api.schulungen[':id'].archiv.$put({ param: { id: schulung.id }, json: { archiviert } }),
    );
    await schulungenInvalidieren(qc);
    notifications.show({
      color: 'green',
      message: archiviert
        ? 'Die Schulung wurde archiviert.'
        : 'Die Schulung wurde wiederhergestellt.',
    });
    if (archiviert) {
      warnung.abgeschlossen();
      void navigate('/schulungen');
    }
  };
  const loeschenBestaetigt = async () => {
    if (!schulung) return;
    await pruefen(await api.schulungen[':id'].$delete({ param: { id: schulung.id } }));
    await schulungenInvalidieren(qc);
    warnung.abgeschlossen();
    notifications.show({ color: 'green', message: 'Die Schulung wurde gelöscht.' });
    void navigate('/schulungen');
  };

  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFehler(zodFeldFehler(eingabe));
    if (eingabe.success) speichern.mutate(eingabe.data);
  };

  return (
    <Stack maw={520}>
      {warnung.dialog}
      <ZurueckLink to={schulung ? detailLink(schulung.id) : '/schulungen'}>
        {schulung ? schulung.name : 'Schulungen'}
      </ZurueckLink>
      <Title order={2}>{schulung ? 'Schulung bearbeiten' : 'Schulung anlegen'}</Title>
      <form onSubmit={onSubmit}>
        <Stack>
          <TextInput
            label="Name"
            value={werte.name}
            onChange={(e) => setWerte({ ...werte, name: e.currentTarget.value })}
            error={fehler.name}
            data-autofocus
          />
          <Textarea
            label="Beschreibung"
            autosize
            minRows={3}
            value={werte.beschreibung}
            onChange={(e) => setWerte({ ...werte, beschreibung: e.currentTarget.value })}
            error={fehler.beschreibung}
          />
          <ZahlFeld
            label="Gültigkeit in Monaten"
            description="Gilt ab dem Tag der Schulung; eine spätere Änderung wirkt nur auf neue Abschlüsse."
            min={1}
            max={GUELTIGKEIT_MONATE_MAX}
            allowDecimal={false}
            value={werte.gueltigkeitMonate}
            onChange={(v) => setWerte({ ...werte, gueltigkeitMonate: v })}
            error={fehler.gueltigkeitMonate}
          />
          {speichern.isError && (
            <Alert color="red">
              {fehlerText(speichern.error, 'Die Schulung konnte nicht gespeichert werden.')}
            </Alert>
          )}
          <Button type="submit" loading={speichern.isPending}>
            {schulung ? 'Speichern' : 'Anlegen'}
          </Button>
        </Stack>
      </form>
      {schulung && (
        <Group>
          <Button
            variant="default"
            onClick={() =>
              archivieren(!schulung.archiviert).catch((e: unknown) => fehlerAnzeigen(e))
            }
          >
            {schulung.archiviert ? 'Wiederherstellen' : 'Archivieren'}
          </Button>
          <Button color="red" variant="light" onClick={() => setLoeschen(true)}>
            Löschen
          </Button>
        </Group>
      )}
      {loeschen && schulung && (
        <LoeschenDialog
          titel="Schulung löschen?"
          name={schulung.name}
          onClose={() => setLoeschen(false)}
          loeschen={loeschenBestaetigt}
          archivieren={() => archivieren(true)}
        />
      )}
    </Stack>
  );
}

/** `/schulungen/neu` and `/schulungen/:id/bearbeiten`. */
export function SchulungFormularPage() {
  const { id } = useParams();
  const schulung = useSchulung(id);
  if (!id) return <SchulungFormular />;
  if (schulung.isPending) return <Loader m="md" aria-label="Schulung wird geladen" />;
  if (schulung.isError || !schulung.data)
    return <Alert color="red">Die Schulung konnte nicht geladen werden.</Alert>;
  return <SchulungFormular key={schulung.data.id} schulung={schulung.data} />;
}
