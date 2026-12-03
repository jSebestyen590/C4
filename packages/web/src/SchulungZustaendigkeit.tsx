import { Alert, Button, Group, Modal, Paper, Stack, Text, Title } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import {
  datumAnzeigen,
  zustaendigkeitEingabeSchema,
  type Posten,
  type SchulungDetailDto,
  type SchulungZustaendigkeitDto,
} from '@c4/shared';
import { unwrap, useApi } from './api';
import { BestaetigenDialog } from './BestaetigenDialog';
import { DatumFeld } from './DatumFeld';
import { ListenSelect } from './ListenSelect';
import { postenKeys } from './queryKeys';
import { schulungenInvalidieren } from './schulungDaten';
import { fehlerText, pruefen } from './warenApi';

const zeitraum = (z: SchulungZustaendigkeitDto) =>
  `${datumAnzeigen(z.startDatum)} – ${z.endDatum ? datumAnzeigen(z.endDatum) : 'unbefristet'}`;

/** Dialog to assign a Posten for a period or, with `eintrag`, to change or delete one. */
function ZustaendigkeitDialog({
  schulungId,
  eintrag,
  onClose,
}: Readonly<{ schulungId: string; eintrag?: SchulungZustaendigkeitDto; onClose: () => void }>) {
  const api = useApi();
  const qc = useQueryClient();
  const [postenId, setPostenId] = useState<string | null>(eintrag?.postenId ?? null);
  const [start, setStart] = useState(eintrag?.startDatum ?? '');
  const [ende, setEnde] = useState(eintrag?.endDatum ?? '');
  const [fehler, setFehler] = useState<string | null>(null);
  const [loeschen, setLoeschen] = useState(false);
  const posten = useQuery({
    queryKey: postenKeys.liste(false),
    queryFn: async () => (await unwrap(await api.posten.$get({ query: {} }))) as Posten[],
  });

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (json: { postenId: string; startDatum: string; endDatum: string | null }) => {
      const param = { id: schulungId };
      await pruefen(
        eintrag
          ? await api.schulungen[':id'].zustaendigkeiten[':zid'].$put({
              param: { ...param, zid: eintrag.id },
              json,
            })
          : await api.schulungen[':id'].zustaendigkeiten.$post({ param, json }),
      );
    },
    onSuccess: async () => {
      await schulungenInvalidieren(qc);
      onClose();
    },
  });

  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!postenId) return setFehler('Bitte wähle einen Posten.');
    const parsed = zustaendigkeitEingabeSchema.safeParse({
      postenId,
      startDatum: start,
      endDatum: ende || null,
    });
    if (!parsed.success) return setFehler(parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.');
    setFehler(null);
    speichern.mutate(parsed.data);
  };

  // A Posten that is archived now may still be part of an old entry: keep it selectable.
  const optionen = (posten.data ?? []).map((p) => ({ value: p.id, label: p.name }));
  if (eintrag && !optionen.some((o) => o.value === eintrag.postenId))
    optionen.push({ value: eintrag.postenId, label: eintrag.postenName });

  return (
    <Modal opened onClose={onClose} title={eintrag ? 'Zuständigkeit ändern' : 'Posten zuordnen'}>
      <form onSubmit={onSubmit}>
        <Stack>
          <ListenSelect
            label="Posten"
            data={optionen}
            value={postenId}
            onChange={setPostenId}
            searchable
            allowDeselect={false}
            nothingFoundMessage="Kein Posten gefunden"
            data-autofocus
          />
          <DatumFeld label="Start" value={start} onWert={setStart} loeschbar={false} />
          <DatumFeld label="Ende (optional)" value={ende} onWert={setEnde} />
          {fehler && <Alert color="red">{fehler}</Alert>}
          {speichern.isError && (
            <Alert color="red">
              {fehlerText(speichern.error, 'Die Zuständigkeit konnte nicht gespeichert werden.')}
            </Alert>
          )}
          <Button type="submit" loading={speichern.isPending}>
            Speichern
          </Button>
          {eintrag && (
            <Button color="red" variant="light" onClick={() => setLoeschen(true)}>
              Zuständigkeit löschen
            </Button>
          )}
        </Stack>
      </form>
      {loeschen && eintrag && (
        <BestaetigenDialog
          titel="Zuständigkeit löschen?"
          bestaetigenText="Löschen"
          onClose={() => setLoeschen(false)}
          onBestaetigt={async () => {
            await pruefen(
              await api.schulungen[':id'].zustaendigkeiten[':zid'].$delete({
                param: { id: schulungId, zid: eintrag.id },
              }),
            );
            await schulungenInvalidieren(qc);
            onClose();
          }}
        >
          <Text>
            Die Zuständigkeit von „{eintrag.postenName}“ ({zeitraum(eintrag)}) wird gelöscht.
          </Text>
        </BestaetigenDialog>
      )}
    </Modal>
  );
}

function ZustaendigkeitZeile({
  schulungId,
  eintrag,
  heute,
  darfPflegen,
}: Readonly<{
  schulungId: string;
  eintrag: SchulungZustaendigkeitDto;
  heute: string;
  darfPflegen: boolean;
}>) {
  const [offen, { open, close }] = useDisclosure(false);
  const aktuell =
    eintrag.startDatum <= heute && (eintrag.endDatum === null || eintrag.endDatum >= heute);
  return (
    <Paper withBorder p="sm" opacity={aktuell ? 1 : 0.6}>
      <Group justify="space-between" wrap="nowrap" align="center">
        <div style={{ minWidth: 0 }}>
          <Text fw={600} style={{ overflowWrap: 'anywhere' }}>
            {eintrag.postenName}
          </Text>
          <Text size="sm" c="dimmed">
            {zeitraum(eintrag)}
          </Text>
        </div>
        {darfPflegen && (
          <Button variant="default" onClick={open}>
            Ändern
          </Button>
        )}
      </Group>
      {offen && <ZustaendigkeitDialog schulungId={schulungId} eintrag={eintrag} onClose={close} />}
    </Paper>
  );
}

/** Which Posten is responsible for the Schulung, with history; only `schulungen:verwalten` edits it. */
export function SchulungZustaendigkeit({
  schulung,
  heute,
  darfPflegen,
}: Readonly<{ schulung: SchulungDetailDto; heute: string; darfPflegen: boolean }>) {
  const [offen, { open, close }] = useDisclosure(false);
  return (
    <Stack>
      <Group justify="space-between" align="flex-end">
        <Title order={4}>Zuständigkeit</Title>
        {darfPflegen && (
          <Button leftSection={<IconPlus size={18} />} onClick={open}>
            Posten zuordnen
          </Button>
        )}
      </Group>
      {schulung.zustaendigkeiten.length === 0 && (
        <Text c="dimmed">Noch kein Posten zugeordnet. Bis dahin verwalten nur Berechtigte.</Text>
      )}
      {schulung.zustaendigkeiten.map((z) => (
        <ZustaendigkeitZeile
          key={z.id}
          schulungId={schulung.id}
          eintrag={z}
          heute={heute}
          darfPflegen={darfPflegen}
        />
      ))}
      {offen && <ZustaendigkeitDialog schulungId={schulung.id} onClose={close} />}
    </Stack>
  );
}
