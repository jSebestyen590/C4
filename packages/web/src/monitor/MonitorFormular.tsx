import { Alert, Button, Group, Modal, Select, Stack, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import {
  kuerzeVerhaeltnis,
  MONITOR_VERHAELTNIS_MAX,
  MONITOR_VERHAELTNIS_VORGABEN,
  monitorSchema,
  verhaeltnisText,
  type MonitorDto,
} from '@c4/shared';
import { unwrap, useApi } from '../api';
import { BestaetigenDialog } from '../BestaetigenDialog';
import { fehlerText, pruefen } from '../warenApi';
import { ZahlFeld } from '../ZahlFeld';
import { MonitorLink } from './MonitorLink';
import { monitorInvalidieren, useMonitorPlaene } from './monitorDaten';

const EIGENES = 'eigenes';
const KEIN_PLAN = '';

const vorgabeFuer = (breite: number, hoehe: number): string => {
  const k = kuerzeVerhaeltnis(breite, hoehe);
  const treffer = MONITOR_VERHAELTNIS_VORGABEN.find((v) => {
    const kv = kuerzeVerhaeltnis(v.breite, v.hoehe);
    return kv.breite === k.breite && kv.hoehe === k.hoehe;
  });
  return treffer ? verhaeltnisText(treffer) : EIGENES;
};

/** Create or edit a monitor; editing shows the kiosk link, `onAngelegt` switches to the new monitor. */
export function MonitorFormular({
  monitor,
  onClose,
  onAngelegt,
}: Readonly<{
  monitor?: MonitorDto;
  onClose: () => void;
  onAngelegt: (id: string) => void;
}>) {
  const api = useApi();
  const qc = useQueryClient();
  const { data: plaene = [] } = useMonitorPlaene();
  const [name, setName] = useState(monitor?.name ?? '');
  const [vorgabe, setVorgabe] = useState(
    monitor ? vorgabeFuer(monitor.seitenverhaeltnisBreite, monitor.seitenverhaeltnisHoehe) : '16:9',
  );
  const [breite, setBreite] = useState<number | string>(monitor?.seitenverhaeltnisBreite ?? 16);
  const [hoehe, setHoehe] = useState<number | string>(monitor?.seitenverhaeltnisHoehe ?? 9);
  const [planId, setPlanId] = useState(monitor?.planId ?? KEIN_PLAN);
  const [fehler, setFehler] = useState<string | null>(null);
  const [erneuern, setErneuern] = useState(false);
  const [loeschen, setLoeschen] = useState(false);

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (json: ReturnType<typeof monitorSchema.parse>) => {
      if (monitor) {
        await pruefen(
          await api.monitor.monitore[':id'].$patch({ param: { id: monitor.id }, json }),
        );
        return null;
      }
      return (await unwrap(await api.monitor.monitore.$post({ json }))) as MonitorDto;
    },
    onSuccess: async (neu) => {
      await monitorInvalidieren(qc);
      if (neu) onAngelegt(neu.id);
      else onClose();
    },
  });

  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const gewaehlt =
      vorgabe === EIGENES
        ? {
            b: typeof breite === 'number' ? breite : Number.NaN,
            h: typeof hoehe === 'number' ? hoehe : Number.NaN,
          }
        : (() => {
            const v = MONITOR_VERHAELTNIS_VORGABEN.find((x) => verhaeltnisText(x) === vorgabe)!;
            return { b: v.breite, h: v.hoehe };
          })();
    const parsed = monitorSchema.safeParse({
      name,
      seitenverhaeltnisBreite: gewaehlt.b,
      seitenverhaeltnisHoehe: gewaehlt.h,
      planId: planId || null,
    });
    if (!parsed.success) return setFehler(parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.');
    setFehler(null);
    speichern.mutate(parsed.data);
  };

  if (monitor && erneuern) {
    return (
      <BestaetigenDialog
        titel="Link erneuern?"
        bestaetigenText="Link erneuern"
        color="orange"
        onClose={() => setErneuern(false)}
        onBestaetigt={async () => {
          await pruefen(
            await api.monitor.monitore[':id'].token.$post({ param: { id: monitor.id } }),
          );
          await monitorInvalidieren(qc);
          setErneuern(false);
          notifications.show({
            color: 'green',
            message: 'Neuer Link erstellt. Der alte Link ist ungültig.',
          });
        }}
      >
        <Text>
          Der bisherige Link wird ungültig. Der Monitor zeigt nichts mehr an, bis du den neuen Link
          dort geöffnet hast.
        </Text>
      </BestaetigenDialog>
    );
  }
  if (monitor && loeschen) {
    return (
      <BestaetigenDialog
        titel="Monitor löschen?"
        bestaetigenText="Löschen"
        onClose={() => setLoeschen(false)}
        onBestaetigt={async () => {
          await pruefen(await api.monitor.monitore[':id'].$delete({ param: { id: monitor.id } }));
          await monitorInvalidieren(qc);
          onClose();
        }}
      >
        <Text>„{monitor.name}“ wird gelöscht, sein Link funktioniert danach nicht mehr.</Text>
      </BestaetigenDialog>
    );
  }

  return (
    <Modal opened onClose={onClose} title={monitor ? 'Monitor bearbeiten' : 'Monitor anlegen'}>
      <form onSubmit={onSubmit}>
        <Stack>
          <TextInput
            label="Name"
            description="z. B. Monitor im Eingang"
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            data-autofocus
          />
          {monitor && <MonitorLink token={monitor.token} />}
          <Select
            label="Seitenverhältnis"
            description="Breite zu Höhe des Bildschirms"
            allowDeselect={false}
            data={[
              ...MONITOR_VERHAELTNIS_VORGABEN.map((v) => ({
                value: verhaeltnisText(v),
                label: verhaeltnisText(v),
              })),
              { value: EIGENES, label: 'Eigenes' },
            ]}
            value={vorgabe}
            onChange={(v) => v && setVorgabe(v)}
          />
          {vorgabe === EIGENES && (
            <Group grow align="flex-end" wrap="wrap">
              <ZahlFeld
                label="Breite"
                value={breite}
                onChange={setBreite}
                min={1}
                max={MONITOR_VERHAELTNIS_MAX}
                allowDecimal={false}
              />
              <ZahlFeld
                label="Höhe"
                value={hoehe}
                onChange={setHoehe}
                min={1}
                max={MONITOR_VERHAELTNIS_MAX}
                allowDecimal={false}
              />
            </Group>
          )}
          <Select
            label="Plan"
            data={[
              { value: KEIN_PLAN, label: 'Kein Plan' },
              ...plaene.map((p) => ({ value: p.id, label: p.name })),
            ]}
            allowDeselect={false}
            value={planId}
            onChange={(v) => setPlanId(v ?? KEIN_PLAN)}
          />
          {fehler && <Alert color="red">{fehler}</Alert>}
          {speichern.error && (
            <Alert color="red">{fehlerText(speichern.error, 'Speichern fehlgeschlagen.')}</Alert>
          )}
          <Group grow preventGrowOverflow={false}>
            <Button variant="default" onClick={onClose}>
              Abbrechen
            </Button>
            <Button type="submit" loading={speichern.isPending}>
              {monitor ? 'Speichern' : 'Anlegen'}
            </Button>
          </Group>
          {monitor && (
            <Group grow preventGrowOverflow={false}>
              <Button variant="light" color="orange" onClick={() => setErneuern(true)}>
                Link erneuern
              </Button>
              <Button variant="light" color="red" onClick={() => setLoeschen(true)}>
                Löschen
              </Button>
            </Group>
          )}
        </Stack>
      </form>
    </Modal>
  );
}
