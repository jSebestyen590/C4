import { Alert, Button, Checkbox, Modal, Select, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import {
  POSTEN_RECHTE,
  heuteBerlin,
  rechteUeberlassungAendernSchema,
  rechteUeberlassungDatenSchema,
  type PostenRecht,
  type RechteUeberlassung,
  type UeberlassungMitglied,
} from '@c4/shared';
import { unwrap, useApi } from './api';
import { useAuth } from './auth';
import { BestaetigenDialog } from './BestaetigenDialog';
import { DatumFeld } from './DatumFeld';
import { PERMISSION_LABELS } from './i18n';
import { mitgliedName } from './mitglied';
import { StatusName } from './StatusAnzeige';
import { mitgliedOptionen, useEigeneSub, useMitgliederListe } from './organisator';
import { mitgliederKeys, postenKeys, ueberlassungKeys } from './queryKeys';
import { fehlerText, pruefen } from './warenApi';

/** Refreshes everything a changed Überlassung affects: the lists, the Posten, the member pages and the own rights. */
export function useUeberlassungenAktualisieren() {
  const qc = useQueryClient();
  const { rechteNeuLaden } = useAuth();
  return async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ueberlassungKeys.alle }),
      qc.invalidateQueries({ queryKey: postenKeys.alle }),
      qc.invalidateQueries({ queryKey: mitgliederKeys.alle }),
      qc.invalidateQueries({ queryKey: mitgliederKeys.me }),
    ]);
    rechteNeuLaden();
  };
}

/** Ends (deletes) one Überlassung and refreshes the affected data. */
export function useUeberlassungBeenden() {
  const api = useApi();
  const aktualisieren = useUeberlassungenAktualisieren();
  return async (id: string) => {
    await pruefen(await api['rechte-ueberlassungen'][':id'].$delete({ param: { id } }));
    await aktualisieren();
    notifications.show({ color: 'green', message: 'Die Überlassung wurde beendet.' });
  };
}

/**
 * Dialog to give rights to a member (`postenId` set: out of the own Besetzung of that Posten, else a direct
 * grant) or, with `ueberlassung`, to change or end one. `empfaenger` fixes the recipient (member page).
 */
export function RechteUeberlassungDialog({
  postenId = null,
  ueberlassung,
  empfaenger,
  opened,
  onClose,
}: Readonly<{
  postenId?: string | null;
  ueberlassung?: RechteUeberlassung;
  empfaenger?: UeberlassungMitglied;
  opened: boolean;
  onClose: () => void;
}>) {
  const api = useApi();
  const { can } = useAuth();
  const aktualisieren = useUeberlassungenAktualisieren();
  const beenden = useUeberlassungBeenden();
  const eigeneSub = useEigeneSub();
  const mitglieder = useMitgliederListe();
  const quellPosten = ueberlassung ? (ueberlassung.posten?.id ?? null) : postenId;
  // Same query as the Posten page, so the rights are usually cached already.
  const posten = useQuery({
    queryKey: postenKeys.eins(quellPosten ?? undefined),
    queryFn: async () => {
      const res = await api.posten[':id'].$get({ param: { id: quellPosten ?? '' } });
      if (res.status === 404) return null;
      return unwrap(res);
    },
    enabled: opened && quellPosten !== null,
  });
  const [sub, setSub] = useState<string | null>(empfaenger?.sub ?? null);
  const [rechte, setRechte] = useState<string[]>(ueberlassung?.rechte ?? []);
  const [start, setStart] = useState(ueberlassung?.start ?? heuteBerlin());
  const [ende, setEnde] = useState(ueberlassung?.ende ?? '');
  const [fehler, setFehler] = useState<string | null>(null);
  const [beendenOffen, setBeendenOffen] = useState(false);

  const erlaubt: readonly PostenRecht[] =
    quellPosten !== null ? (posten.data?.rechte ?? []) : POSTEN_RECHTE.filter((r) => can(r));
  const optionen = POSTEN_RECHTE.filter(
    (r) => erlaubt.includes(r) || ueberlassung?.rechte.includes(r),
  );

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (json: {
      empfaengerSub: string;
      rechte: PostenRecht[];
      start: string;
      ende: string | null;
    }) => {
      if (ueberlassung) {
        const { rechte: r, start: s, ende: e } = json;
        await pruefen(
          await api['rechte-ueberlassungen'][':id'].$put({
            param: { id: ueberlassung.id },
            json: { rechte: r, start: s, ende: e },
          }),
        );
      } else {
        await pruefen(
          await api['rechte-ueberlassungen'].$post({ json: { ...json, postenId: quellPosten } }),
        );
      }
    },
    onSuccess: async () => {
      await aktualisieren();
      notifications.show({
        color: 'green',
        message: ueberlassung
          ? 'Die Überlassung wurde gespeichert.'
          : 'Die Rechte wurden überlassen.',
      });
      onClose();
    },
  });

  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const eingabe = {
      empfaengerSub: sub ?? '',
      rechte: rechte as PostenRecht[],
      start,
      ende: ende || null,
    };
    const schema = ueberlassung ? rechteUeberlassungAendernSchema : rechteUeberlassungDatenSchema;
    const parsed = schema.safeParse(eingabe);
    if (!ueberlassung && !sub) return setFehler('Wähle ein Mitglied aus.');
    if (!parsed.success) return setFehler(parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.');
    setFehler(null);
    speichern.mutate(eingabe);
  };

  const optionenMitglieder = mitgliedOptionen(
    (mitglieder.data ?? []).filter((m) => m.sub !== eigeneSub),
  );

  return (
    <>
      <Modal
        opened={opened}
        onClose={onClose}
        title={
          ueberlassung ? 'Überlassung ändern' : postenId ? 'Rechte überlassen' : 'Rechte vergeben'
        }
      >
        <form onSubmit={onSubmit}>
          <Stack>
            {ueberlassung && (
              <Text>
                Für{' '}
                <StatusName status={ueberlassung.empfaenger.status}>
                  {mitgliedName(ueberlassung.empfaenger)}
                </StatusName>
              </Text>
            )}
            {!ueberlassung && (
              <Select
                label="Mitglied"
                searchable
                placeholder="Mitglied wählen"
                data={optionenMitglieder}
                value={sub}
                onChange={setSub}
                disabled={empfaenger !== undefined}
                nothingFoundMessage="Kein Mitglied gefunden"
                data-autofocus
              />
            )}
            <Checkbox.Group
              label="Rechte"
              description={
                quellPosten !== null
                  ? 'Du kannst die Rechte überlassen, die dieser Posten gewährt.'
                  : 'Du kannst nur Rechte vergeben, die du selbst hast.'
              }
              value={rechte}
              onChange={setRechte}
            >
              <Stack gap="xs" mt="xs">
                {optionen.map((r) => (
                  <Checkbox key={r} value={r} label={PERMISSION_LABELS[r]} />
                ))}
                {optionen.length === 0 && (
                  <Text size="sm" c="dimmed">
                    {posten.isPending && quellPosten !== null
                      ? 'Rechte werden geladen …'
                      : 'Es gibt keine Rechte, die du überlassen kannst.'}
                  </Text>
                )}
              </Stack>
            </Checkbox.Group>
            <DatumFeld label="Start" value={start} onWert={setStart} loeschbar={false} />
            <DatumFeld label="Ende (optional)" value={ende} onWert={setEnde} />
            {fehler && <Alert color="red">{fehler}</Alert>}
            {speichern.isError && <Alert color="red">{fehlerText(speichern.error)}</Alert>}
            <Button type="submit" loading={speichern.isPending}>
              {ueberlassung ? 'Speichern' : postenId ? 'Überlassen' : 'Vergeben'}
            </Button>
            {ueberlassung && (
              <Button color="red" variant="light" onClick={() => setBeendenOffen(true)}>
                Überlassung beenden
              </Button>
            )}
          </Stack>
        </form>
      </Modal>
      {beendenOffen && ueberlassung && (
        <BestaetigenDialog
          titel="Überlassung beenden?"
          bestaetigenText="Beenden"
          onClose={() => setBeendenOffen(false)}
          onBestaetigt={async () => {
            await beenden(ueberlassung.id);
            onClose();
          }}
        >
          <Text>Die Rechte stehen der Person danach nicht mehr zur Verfügung.</Text>
        </BestaetigenDialog>
      )}
    </>
  );
}
