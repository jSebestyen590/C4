import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Select,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type SubmitEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  MONITOR_RESSOURCEN_STATUS_LABELS,
  monitorRessourceSchema,
  verhaeltnisText,
  type MonitorAnzeigeEintragDto,
  type MonitorRessourceDto,
} from '@c4/shared';
import { unwrap, useApi } from '../api';
import { BestaetigenDialog } from '../BestaetigenDialog';
import { DatumFeld } from '../DatumFeld';
import { fehlerText, pruefen } from '../warenApi';
import { ZurueckLink } from '../ZurueckLink';
import { MONITOR_BILD_MAX_KANTE, monitorBildHochladen } from './bildVerarbeitung';
import { MonitorBildFeld, type BildWert } from './MonitorBildFeld';
import { MonitorVorschau } from './MonitorVorschau';
import {
  monitorInvalidieren,
  useMonitorRessourcen,
  useMonitorTypen,
  useMonitore,
} from './monitorDaten';
import {
  qrStart,
  RessourceQrFelder,
  seitenbildNeuZuschneiden,
  type QrZustand,
} from './RessourceQrFelder';
import { monitorVerhaeltnisse, waehleVerhaeltnis } from './ressourcenLogik';

type Art = 'bild' | 'qr';
const ARTEN: Record<Art, string> = { bild: 'Bild', qr: 'QR-Code' };
const KEIN_ZUSCHNITT = 'frei';
const NEU_ZUSCHNEIDEN_TEXT = 'Das Bildformat hat sich geändert. Schneide das Seitenbild neu zu.';
const LISTE = '/monitor';

/** Create or edit a resource (image or QR code); the kind of an existing resource is fixed. */
export function MonitorRessourcePage() {
  const { id } = useParams<{ id: string }>();
  const { data: liste, isLoading, error } = useMonitorRessourcen({ eigeneFehlermeldung: true });
  if (id && isLoading) return <Loader />;
  const ressource = id ? liste?.find((r) => r.id === id) : undefined;
  if (id && (error || !ressource)) {
    return (
      <Stack maw={700}>
        <ZurueckLink to={LISTE}>Zurück zu den Ressourcen</ZurueckLink>
        <Alert color="red">Die Ressource konnte nicht geladen werden.</Alert>
      </Stack>
    );
  }
  // A fresh form state after every save: the saved pictures come back as server URLs.
  return (
    <RessourcenFormular
      key={`${id ?? 'neu'}-${ressource?.geaendertAm ?? ''}`}
      ressource={ressource}
    />
  );
}

function RessourcenFormular({ ressource }: Readonly<{ ressource?: MonitorRessourceDto }>) {
  const api = useApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: typen = [] } = useMonitorTypen();
  const { data: monitore = [] } = useMonitore();
  const verhaeltnisse = useMemo(() => monitorVerhaeltnisse(monitore), [monitore]);

  const [art, setArt] = useState<Art>(ressource?.art ?? 'bild');
  const [titel, setTitel] = useState(ressource?.titel ?? '');
  const [typId, setTypId] = useState<string | null>(ressource?.typId ?? null);
  const [startAm, setStartAm] = useState(ressource?.startAm ?? '');
  const [ablaufAm, setAblaufAm] = useState(ressource?.ablaufAm ?? '');
  const [bild, setBild] = useState<BildWert | null>(
    ressource?.art === 'bild'
      ? { key: ressource.bildKey, url: ressource.bildUrl, blob: null, format: null }
      : null,
  );
  const [qr, setQr] = useState<QrZustand>(() =>
    qrStart(ressource?.art === 'qr' ? ressource : undefined),
  );
  const [zuschnitt, setZuschnitt] = useState<string | null>(null);
  const [vorschauText, setVorschauText] = useState<string | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [fehlerFelder, setFehlerFelder] = useState<Record<string, string>>({});
  const [loeschen, setLoeschen] = useState(false);

  const typOptionen = typen
    .filter((t) => !t.archiviert || t.id === ressource?.typId)
    .map((t) => ({ value: t.id, label: t.archiviert ? `${t.name} (archiviert)` : t.name }));

  // Ratios: cutting a picture goes to a monitor ratio (or none), the preview shows any monitor ratio.
  const zuschnittVerhaeltnis =
    zuschnitt === KEIN_ZUSCHNITT ? null : waehleVerhaeltnis(verhaeltnisse, zuschnitt);
  const vorschauVerhaeltnis = waehleVerhaeltnis(verhaeltnisse, vorschauText);
  const verhaeltnisOptionen = verhaeltnisse.map((v) => verhaeltnisText(v));

  const artWechseln = (neu: Art) => {
    setArt(neu);
    setBild(null);
  };

  const speichern = useMutation({
    mutationFn: async () => {
      const bildKey = async (b: BildWert | null) =>
        !b ? null : b.blob ? await monitorBildHochladen(api, b.blob) : b.key;
      const gemeinsam = {
        titel,
        typId: typId ?? '',
        startAm: startAm || null,
        ablaufAm: ablaufAm || null,
      };
      const json = monitorRessourceSchema.parse(
        art === 'bild'
          ? { art, ...gemeinsam, bildKey: (await bildKey(bild)) ?? '' }
          : {
              art,
              ...gemeinsam,
              qrInhalt: qr.inhalt,
              qrStil: qr.stil,
              qrLogo: qr.logo,
              qrLogoKey: qr.logo === 'eigenes' ? await bildKey(qr.logoBild) : null,
              bildKey: qr.seitenbild ? await bildKey(qr.bild) : null,
              qrBildFormat: qr.seitenbild ? qr.format : null,
            },
      );
      return ressource
        ? ((await unwrap(
            await api.monitor.ressourcen[':id'].$patch({ param: { id: ressource.id }, json }),
          )) as MonitorRessourceDto)
        : ((await unwrap(await api.monitor.ressourcen.$post({ json }))) as MonitorRessourceDto);
    },
    onSuccess: async (gespeichert) => {
      await monitorInvalidieren(qc);
      notifications.show({ color: 'green', message: 'Gespeichert.' });
      if (!ressource)
        void navigate(`/monitor/ressourcen/${encodeURIComponent(gespeichert.id)}`, {
          replace: true,
        });
    },
    onError: (e) => setFehler(fehlerText(e)),
  });

  /** The first problem with the pictures (the schema only sees keys, not pictures still to be uploaded). */
  const bildProblem = (): string | null => {
    if (art === 'bild') return bild ? null : 'Bitte wähle ein Bild.';
    if (qr.logo === 'eigenes' && !qr.logoBild) return 'Bitte lade ein eigenes Logo hoch.';
    if (qr.seitenbild && !qr.bild) return 'Bitte wähle ein Seitenbild oder schalte es aus.';
    if (art === 'qr' && seitenbildNeuZuschneiden(qr)) return NEU_ZUSCHNEIDEN_TEXT;
    return null;
  };

  const pruefenUndSpeichern = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFehler(null);
    setFehlerFelder({});
    const felder: Record<string, string> = {};
    if (!titel.trim()) felder.titel = 'Bitte gib einen Titel an.';
    if (!typId) felder.typId = 'Bitte wähle einen Typ.';
    if (startAm && ablaufAm && ablaufAm < startAm)
      felder.ablaufAm = 'Das Ablaufdatum liegt vor dem Start.';
    if (art === 'qr' && !qr.inhalt.trim())
      felder.qrInhalt = 'Bitte gib den Inhalt des QR-Codes an.';
    const problem = bildProblem();
    setFehler(problem);
    setFehlerFelder(felder);
    if (problem || Object.keys(felder).length > 0) return;
    speichern.mutate();
  };

  // The re-crop hint is derived from the current state, not kept as a stored error.
  const angezeigterFehler =
    fehler === NEU_ZUSCHNEIDEN_TEXT && !(art === 'qr' && seitenbildNeuZuschneiden(qr))
      ? null
      : fehler;

  const vorschauEintrag: MonitorAnzeigeEintragDto =
    art === 'bild'
      ? { id: 'vorschau', art: 'bild', bildUrl: bild?.url ?? null, qr: null, dauerS: 10 }
      : {
          id: 'vorschau',
          art: 'qr',
          bildUrl: qr.seitenbild ? (qr.bild?.url ?? null) : null,
          qr: {
            inhalt: qr.inhalt.trim() || 'QR-Code',
            bildFormat: qr.seitenbild ? qr.format : null,
            logo: qr.logo,
            logoUrl: qr.logo === 'eigenes' ? (qr.logoBild?.url ?? null) : null,
            stil: qr.stil,
          },
          dauerS: 10,
        };

  return (
    <Stack maw={700}>
      <ZurueckLink to={LISTE}>Zurück zu den Ressourcen</ZurueckLink>
      <Group justify="space-between" align="center">
        <Title order={2}>{ressource ? 'Ressource bearbeiten' : 'Ressource anlegen'}</Title>
        {ressource && (
          <Group gap="xs">
            <Badge variant="light">{ARTEN[ressource.art]}</Badge>
            <Badge
              color={
                ressource.status === 'aktiv'
                  ? 'green'
                  : ressource.status === 'geplant'
                    ? 'blue'
                    : 'gray'
              }
            >
              {MONITOR_RESSOURCEN_STATUS_LABELS[ressource.status]}
            </Badge>
          </Group>
        )}
      </Group>
      <form onSubmit={pruefenUndSpeichern}>
        <Stack>
          {!ressource && (
            <div>
              <Text size="sm" fw={500} mb={4}>
                Art
              </Text>
              <SegmentedControl
                fullWidth
                size="md"
                value={art}
                onChange={(v) => artWechseln(v as Art)}
                data={(Object.keys(ARTEN) as Art[]).map((a) => ({ value: a, label: ARTEN[a] }))}
              />
            </div>
          )}
          <TextInput
            label="Titel"
            value={titel}
            onChange={(e) => setTitel(e.currentTarget.value)}
            error={fehlerFelder.titel}
          />
          <Select
            label="Typ"
            placeholder="Typ wählen"
            data={typOptionen}
            value={typId}
            onChange={setTypId}
            allowDeselect={false}
            error={fehlerFelder.typId}
          />
          <SimpleGrid cols={{ base: 1, xs: 2 }} style={{ alignItems: 'end' }}>
            <DatumFeld label="Start (optional)" value={startAm} onWert={setStartAm} />
            <DatumFeld
              label="Ablauf (optional)"
              value={ablaufAm}
              onWert={setAblaufAm}
              min={startAm || null}
              error={fehlerFelder.ablaufAm}
            />
          </SimpleGrid>

          {art === 'bild' ? (
            <Stack gap="sm">
              <Select
                label="Zuschnitt"
                description="Das Bild wird auf das Seitenverhältnis eines Monitors zugeschnitten."
                allowDeselect={false}
                data={[
                  ...verhaeltnisOptionen.map((v) => ({ value: v, label: v })),
                  { value: KEIN_ZUSCHNITT, label: 'Nicht zuschneiden' },
                ]}
                value={
                  zuschnittVerhaeltnis ? verhaeltnisText(zuschnittVerhaeltnis) : KEIN_ZUSCHNITT
                }
                onChange={setZuschnitt}
              />
              <MonitorBildFeld
                label="Bild"
                wert={bild}
                onChange={setBild}
                aspect={
                  zuschnittVerhaeltnis
                    ? zuschnittVerhaeltnis.breite / zuschnittVerhaeltnis.hoehe
                    : null
                }
                maxKante={MONITOR_BILD_MAX_KANTE}
              />
            </Stack>
          ) : (
            <RessourceQrFelder
              zustand={qr}
              onChange={setQr}
              verhaeltnis={vorschauVerhaeltnis}
              fehler={fehlerFelder.qrInhalt}
            />
          )}

          <Stack gap="xs">
            <Text fw={600}>Vorschau</Text>
            {verhaeltnisOptionen.length > 1 && (
              <Select
                label="Monitor-Seitenverhältnis"
                allowDeselect={false}
                data={verhaeltnisOptionen}
                value={verhaeltnisText(vorschauVerhaeltnis)}
                onChange={setVorschauText}
              />
            )}
            <MonitorVorschau
              seitenverhaeltnis={vorschauVerhaeltnis}
              maxHoehe="60dvh"
              eintrag={vorschauEintrag}
            />
          </Stack>

          {angezeigterFehler && <Alert color="red">{angezeigterFehler}</Alert>}
          <Button type="submit" loading={speichern.isPending}>
            {ressource ? 'Speichern' : 'Anlegen'}
          </Button>
        </Stack>
      </form>
      {ressource && (
        <Button variant="light" color="red" onClick={() => setLoeschen(true)}>
          Ressource löschen
        </Button>
      )}
      {loeschen && ressource && (
        <BestaetigenDialog
          titel="Ressource löschen?"
          bestaetigenText="Löschen"
          onClose={() => setLoeschen(false)}
          onBestaetigt={async () => {
            await pruefen(
              await api.monitor.ressourcen[':id'].$delete({ param: { id: ressource.id } }),
            );
            await monitorInvalidieren(qc);
            void navigate(LISTE, { replace: true });
          }}
        >
          <Text>„{ressource.titel}“ wird gelöscht und auch aus allen Plänen entfernt.</Text>
        </BestaetigenDialog>
      )}
    </Stack>
  );
}
