import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type SubmitEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  kuerzeVerhaeltnis,
  MONITOR_DAUER_MAX_S,
  MONITOR_DAUER_MIN_S,
  MONITOR_MODI,
  MONITOR_MODUS_LABELS,
  MONITOR_STANDARD_DAUER_S,
  monitorPlanSchema,
  verhaeltnisText,
  type MonitorModus,
  type MonitorPlanDto,
  type Seitenverhaeltnis,
} from '@c4/shared';
import { unwrap, useApi } from '../api';
import { BestaetigenDialog } from '../BestaetigenDialog';
import { SortierbareListe } from '../SortierbareListe';
import { fehlerText, pruefen } from '../warenApi';
import { ZahlFeld } from '../ZahlFeld';
import { ZurueckLink } from '../ZurueckLink';
import {
  monitorInvalidieren,
  useMonitorPlan,
  useMonitorPlanVorschau,
  useMonitorRessourcen,
  useMonitorTypen,
  useMonitore,
} from './monitorDaten';
import { MonitorVorschauModal } from './MonitorVorschau';

interface Zeile {
  key: string;
  typId: string | null;
  ressourceId: string | null;
  /** Shown text; for resources the title and kind. */
  titel: string;
  dauerS: number | string;
}

const neueKey = () => crypto.randomUUID();
const ARTEN = { bild: 'Bild', qr: 'QR-Code' } as const;
const zuZeile = (e: MonitorPlanDto['eintraege'][number]): Zeile => ({
  key: neueKey(),
  typId: e.typId,
  ressourceId: e.ressourceId,
  titel: e.ressourceId
    ? `${e.ressourceTitel ?? ''} (${e.ressourceArt ? ARTEN[e.ressourceArt] : ''})`
    : (e.typName ?? ''),
  dauerS: e.dauerS ?? '',
});

/** Create or edit a plan: name, mode, default duration and the sortable entries. */
export function MonitorPlanPage() {
  const { id } = useParams<{ id: string }>();
  const plan = useMonitorPlan(id);
  if (id && plan.isLoading) return <Loader />;
  if (id && (plan.error || !plan.data)) {
    return (
      <Stack maw={700}>
        <ZurueckLink to="/monitor?tab=plaene">Zurück zu den Plänen</ZurueckLink>
        <Alert color="red">Der Plan konnte nicht geladen werden.</Alert>
      </Stack>
    );
  }
  return <PlanFormular key={id ?? 'neu'} id={id} plan={plan.data} />;
}

function PlanFormular({ id, plan }: Readonly<{ id?: string; plan?: MonitorPlanDto }>) {
  const api = useApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: typen = [] } = useMonitorTypen();
  const { data: ressourcen = [] } = useMonitorRessourcen();
  const { data: monitore = [] } = useMonitore();

  const [name, setName] = useState(plan?.name ?? '');
  const [modus, setModus] = useState<MonitorModus>(plan?.modus ?? 'reihenfolge');
  const [standardDauerS, setStandardDauerS] = useState<number | string>(
    plan?.standardDauerS ?? MONITOR_STANDARD_DAUER_S,
  );
  const [zeilen, setZeilen] = useState<Zeile[]>(() => plan?.eintraege.map(zuZeile) ?? []);
  const [fehler, setFehler] = useState<string | null>(null);
  const [loeschen, setLoeschen] = useState(false);
  const [vorschauOffen, setVorschauOffen] = useState(false);
  const [vorschauVerhaeltnis, setVorschauVerhaeltnis] = useState<string | null>(null);

  const typNachId = useMemo(() => new Map(typen.map((t) => [t.id, t])), [typen]);

  /** Resources the plan shows right now: active, type not archived, each only once. */
  const anzahlAktuell = useMemo(() => {
    const treffer = new Set<string>();
    const gueltig = (r: (typeof ressourcen)[number]) =>
      r.status === 'aktiv' && !typNachId.get(r.typId)?.archiviert;
    for (const z of zeilen) {
      for (const r of ressourcen) {
        if (gueltig(r) && (z.ressourceId ? r.id === z.ressourceId : r.typId === z.typId)) {
          treffer.add(r.id);
        }
      }
    }
    return treffer.size;
  }, [zeilen, ressourcen, typNachId]);

  const typOptionen = typen
    .filter((t) => !t.archiviert)
    .sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }))
    .map((t) => ({ value: t.id, label: t.name }));
  const ressourcenOptionen = useMemo(() => {
    const gruppen = new Map<string, { value: string; label: string }[]>();
    for (const r of ressourcen) {
      const liste = gruppen.get(r.typName) ?? [];
      liste.push({
        value: r.id,
        label: `${r.titel} (${ARTEN[r.art]}${r.status === 'aktiv' ? '' : r.status === 'geplant' ? ', geplant' : ', abgelaufen'})`,
      });
      gruppen.set(r.typName, liste);
    }
    return [...gruppen.entries()]
      .sort(([a], [b]) => a.localeCompare(b, 'de', { numeric: true }))
      .map(([group, items]) => ({ group, items }));
  }, [ressourcen]);

  const typHinzu = (typId: string | null) => {
    const t = typId ? typNachId.get(typId) : undefined;
    if (t) {
      setZeilen((z) => [
        ...z,
        { key: neueKey(), typId: t.id, ressourceId: null, titel: t.name, dauerS: '' },
      ]);
    }
  };
  const ressourceHinzu = (ressourceId: string | null) => {
    const r = ressourcen.find((x) => x.id === ressourceId);
    if (r) {
      setZeilen((z) => [
        ...z,
        {
          key: neueKey(),
          typId: null,
          ressourceId: r.id,
          titel: `${r.titel} (${ARTEN[r.art]})`,
          dauerS: '',
        },
      ]);
    }
  };

  const speichern = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async (json: ReturnType<typeof monitorPlanSchema.parse>) =>
      id
        ? ((await unwrap(
            await api.monitor.plaene[':id'].$patch({ param: { id }, json }),
          )) as MonitorPlanDto)
        : ((await unwrap(await api.monitor.plaene.$post({ json }))) as MonitorPlanDto),
    onSuccess: async (gespeichert) => {
      await monitorInvalidieren(qc);
      if (!id)
        void navigate(`/monitor/plaene/${encodeURIComponent(gespeichert.id)}`, { replace: true });
    },
  });

  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const parsed = monitorPlanSchema.safeParse({
      name,
      modus,
      standardDauerS: typeof standardDauerS === 'number' ? standardDauerS : Number.NaN,
      eintraege: zeilen.map((z) => ({
        ...(z.ressourceId ? { ressourceId: z.ressourceId } : { typId: z.typId }),
        dauerS: typeof z.dauerS === 'number' ? z.dauerS : null,
      })),
    });
    if (!parsed.success) return setFehler(parsed.error.issues[0]?.message ?? 'Ungültige Eingabe.');
    setFehler(null);
    speichern.mutate(parsed.data);
  };

  // Preview ratios: the ones of the monitors using this plan, the most frequent first (16:9 without monitors).
  const verhaeltnisse = useMemo(() => {
    const zaehler = new Map<string, { v: Seitenverhaeltnis; n: number }>();
    for (const m of monitore.filter((x) => x.planId === id)) {
      const v = kuerzeVerhaeltnis(m.seitenverhaeltnisBreite, m.seitenverhaeltnisHoehe);
      const k = verhaeltnisText(v);
      zaehler.set(k, { v, n: (zaehler.get(k)?.n ?? 0) + 1 });
    }
    const liste = [...zaehler.values()].sort((a, b) => b.n - a.n).map((x) => x.v);
    return liste.length > 0 ? liste : [{ breite: 16, hoehe: 9 }];
  }, [monitore, id]);
  const gewaehltesVerhaeltnis =
    verhaeltnisse.find((v) => verhaeltnisText(v) === vorschauVerhaeltnis) ?? verhaeltnisse[0]!;
  const vorschau = useMonitorPlanVorschau(id, vorschauOffen);

  return (
    <Stack maw={700}>
      <ZurueckLink to="/monitor?tab=plaene">Zurück zu den Plänen</ZurueckLink>
      <Title order={2}>{id ? 'Plan bearbeiten' : 'Plan anlegen'}</Title>
      <form onSubmit={onSubmit}>
        <Stack>
          <TextInput label="Name" value={name} onChange={(e) => setName(e.currentTarget.value)} />
          <div>
            <Text size="sm" fw={500} mb={4}>
              Modus
            </Text>
            <SegmentedControl
              fullWidth
              size="md"
              value={modus}
              onChange={(v) => setModus(v as MonitorModus)}
              data={MONITOR_MODI.map((m) => ({ value: m, label: MONITOR_MODUS_LABELS[m] }))}
            />
            {modus === 'zufall' && (
              <Text size="sm" c="dimmed" mt={4}>
                Im Zufallsmodus werden die Einträge gemischt, die Reihenfolge unten gilt nicht.
              </Text>
            )}
          </div>
          <ZahlFeld
            label="Standarddauer (Sekunden)"
            description="Wie lange jede Ressource gezeigt wird, wenn der Eintrag keine eigene Dauer hat."
            value={standardDauerS}
            onChange={setStandardDauerS}
            min={MONITOR_DAUER_MIN_S}
            max={MONITOR_DAUER_MAX_S}
            allowDecimal={false}
          />

          <Stack gap="xs">
            <Text fw={600}>Einträge</Text>
            {zeilen.length === 0 && <Text c="dimmed">Noch keine Einträge.</Text>}
            <SortierbareListe
              eintraege={zeilen}
              onChange={setZeilen}
              zeile={(z, _i, griff) => (
                <Paper withBorder p="xs">
                  <Group wrap="nowrap" align="flex-start" gap="xs">
                    {griff}
                    <Stack gap="xs" style={{ flex: 1, minWidth: 0 }}>
                      <Text fw={500} style={{ overflowWrap: 'anywhere' }}>
                        {z.ressourceId ? z.titel : `Typ: ${z.titel} (alle gültigen)`}
                      </Text>
                      <ZahlFeld
                        aria-label={`Dauer für ${z.titel} in Sekunden`}
                        placeholder={`Standard (${typeof standardDauerS === 'number' ? standardDauerS : MONITOR_STANDARD_DAUER_S} s)`}
                        value={z.dauerS}
                        onChange={(v) =>
                          setZeilen((alle) =>
                            alle.map((x) => (x.key === z.key ? { ...x, dauerS: v } : x)),
                          )
                        }
                        min={MONITOR_DAUER_MIN_S}
                        max={MONITOR_DAUER_MAX_S}
                        allowDecimal={false}
                      />
                    </Stack>
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      size={42}
                      aria-label={`${z.titel} entfernen`}
                      onClick={() => setZeilen((alle) => alle.filter((x) => x.key !== z.key))}
                    >
                      <IconTrash size={18} />
                    </ActionIcon>
                  </Group>
                </Paper>
              )}
            />
            <Group grow align="flex-end" wrap="wrap">
              <Select
                label="Typ hinzufügen"
                placeholder="Typ wählen"
                data={typOptionen}
                value={null}
                onChange={typHinzu}
                searchable
                nothingFoundMessage="Kein Typ gefunden"
              />
              <Select
                label="Ressource hinzufügen"
                placeholder="Ressource wählen"
                data={ressourcenOptionen}
                value={null}
                onChange={ressourceHinzu}
                searchable
                nothingFoundMessage="Keine Ressource gefunden"
              />
            </Group>
            <Group gap="xs">
              <Badge variant="light">{anzahlAktuell}</Badge>
              <Text size="sm" c="dimmed">
                {anzahlAktuell === 1 ? 'Ressource' : 'Ressourcen'} werden aktuell gezeigt (aktiv,
                ohne archivierte Typen, ohne Doppelte).
              </Text>
            </Group>
          </Stack>

          {fehler && <Alert color="red">{fehler}</Alert>}
          {speichern.error && (
            <Alert color="red">{fehlerText(speichern.error, 'Speichern fehlgeschlagen.')}</Alert>
          )}
          {speichern.isSuccess && id && <Alert color="green">Gespeichert.</Alert>}
          <Group grow preventGrowOverflow={false}>
            <Button type="submit" loading={speichern.isPending}>
              {id ? 'Speichern' : 'Anlegen'}
            </Button>
          </Group>
        </Stack>
      </form>

      {id && plan && (
        <>
          <Stack gap="xs">
            <Text fw={600}>Vorschau</Text>
            <Text size="sm" c="dimmed">
              Zeigt den gespeicherten Plan.
            </Text>
            <Group grow align="flex-end" wrap="wrap">
              {verhaeltnisse.length > 1 && (
                <Select
                  label="Seitenverhältnis"
                  allowDeselect={false}
                  data={verhaeltnisse.map((v) => verhaeltnisText(v))}
                  value={verhaeltnisText(gewaehltesVerhaeltnis)}
                  onChange={setVorschauVerhaeltnis}
                />
              )}
              <Button variant="default" onClick={() => setVorschauOffen(true)}>
                Vorschau
              </Button>
            </Group>
          </Stack>
          <Stack gap="xs">
            <Text fw={600}>Verwendet von</Text>
            {plan.monitore.length === 0 ? (
              <Text c="dimmed">Kein Monitor nutzt diesen Plan.</Text>
            ) : (
              <Group gap="xs">
                {plan.monitore.map((m) => (
                  <Badge key={m} variant="light" size="lg">
                    {m}
                  </Badge>
                ))}
              </Group>
            )}
          </Stack>
          <Button variant="light" color="red" onClick={() => setLoeschen(true)}>
            Plan löschen
          </Button>
          {vorschauOffen && vorschau.data && (
            <MonitorVorschauModal
              opened
              onClose={() => setVorschauOffen(false)}
              seitenverhaeltnis={gewaehltesVerhaeltnis}
              playlist={vorschau.data}
            />
          )}
          {vorschauOffen && vorschau.error && (
            <Alert color="red" withCloseButton onClose={() => setVorschauOffen(false)}>
              Die Vorschau konnte nicht geladen werden.
            </Alert>
          )}
          {loeschen && (
            <BestaetigenDialog
              titel="Plan löschen?"
              bestaetigenText="Löschen"
              onClose={() => setLoeschen(false)}
              onBestaetigt={async () => {
                await pruefen(await api.monitor.plaene[':id'].$delete({ param: { id } }));
                await monitorInvalidieren(qc);
                void navigate('/monitor?tab=plaene', { replace: true });
              }}
            >
              <Text>
                „{plan.name}“ wird gelöscht.
                {plan.monitore.length > 0 &&
                  ' Die Monitore, die ihn nutzen, zeigen danach nichts mehr an.'}
              </Text>
            </BestaetigenDialog>
          )}
        </>
      )}
    </Stack>
  );
}
