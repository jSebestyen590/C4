import {
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  centAnzeigen,
  KONTINGENT_FRIST_FEHLER,
  kassenzaehlungOffen,
  type EventDto,
  type KontingentArt,
  type KontingentDto,
  type KontingentTasteDto,
} from '@c4/shared';
import { useAuth } from './auth';
import { BetragAuswahl } from './BetragAuswahl';
import { useApi } from './api';
import { BetragFeld } from './BetragFeld';
import { BuchInhaber } from './buchDaten';
import { schluesselFuer } from './buchungFormular';
import {
  KONTINGENT_ABSCHLUSS_LABEL,
  KONTINGENT_ART_LABEL,
  kontingentJson,
  kontingentKeys,
  kontingentPfad,
  kontingentStandAnzeige,
  useKontingentBetraege,
  useKontingente,
} from './kontingentDaten';
import { KlickKarte } from './KartenOderTabelle';
import { MitgliedSelect } from './MitgliedSelect';
import { useMitgliederListe } from './organisator';
import { fehlerText } from './warenApi';

/** Cash that went through the Eventkasse because of the Kontingente: `+` received, `-` paid out. */
export function kontingentBargeld(liste: readonly KontingentDto[]): {
  einCent: number;
  ausCent: number;
} {
  let einCent = 0;
  let ausCent = 0;
  for (const k of liste) {
    if (k.art === 'vorauszahlung') einCent += k.stand.eingezahltCent;
    const a = k.stand.abschluss;
    if (a?.art === 'bar_bezahlt') einCent += a.betragCent;
    if (a?.art === 'rest_ausgezahlt') ausCent += a.betragCent;
  }
  return { einCent, ausCent };
}

/** Modal: create a Kontingent (Art, recipient, with a Vorauszahlung the first Einzahlung, confirmation). */
function KontingentAnlegenModal({
  event,
  onClose,
}: Readonly<{ event: EventDto; onClose: () => void }>) {
  const api = useApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const handy = useMediaQuery('(max-width: 48em)');
  const mitglieder = useMitgliederListe();
  const betraege = useKontingentBetraege();
  const { can } = useAuth();
  const [tasten, setTasten] = useState<KontingentTasteDto[]>([]);
  const [art, setArt] = useState<KontingentArt>('vorauszahlung');
  const [empfaenger, setEmpfaenger] = useState<'mitglied' | 'extern'>('mitglied');
  const [sub, setSub] = useState<string | null>(null);
  const [externName, setExternName] = useState('');
  const [einzahlung, setEinzahlung] = useState<number | null>(null);
  const [notiz, setNotiz] = useState('');
  const [bestaetigen, setBestaetigen] = useState(false);
  const schluessel = useRef<{ schluessel: string; inhalt: string } | null>(null);

  const kandidaten = (mitglieder.data ?? []).filter((m) => !m.deaktiviert);
  const empfaengerOk = empfaenger === 'mitglied' ? sub !== null : externName.trim() !== '';
  const einzahlungOk = art === 'nachtraeglich' || (einzahlung !== null && einzahlung > 0);
  const gueltig = empfaengerOk && einzahlungOk;
  const name =
    empfaenger === 'mitglied'
      ? ((): string => {
          const m = kandidaten.find((x) => x.sub === sub);
          return m ? (m.username ?? `${m.vorname} ${m.nachname}`) : '';
        })()
      : externName.trim();

  const anlegen = useMutation({
    meta: { eigeneFehlermeldung: true },
    mutationFn: async () => {
      const body = (key: string) => ({
        idempotenzSchluessel: key,
        eventId: event.id,
        art,
        ...(empfaenger === 'mitglied' ? { mitgliedSub: sub } : { externName: externName.trim() }),
        ...(notiz.trim() ? { notiz: notiz.trim() } : {}),
        ...(art === 'vorauszahlung' ? { einzahlungCent: einzahlung ?? 0 } : {}),
        tasten,
      });
      schluessel.current = schluesselFuer(schluessel.current, JSON.stringify(body('')), () =>
        crypto.randomUUID(),
      );
      return kontingentJson<{ id: string }>(
        await api.kontingente.$post({ json: body(schluessel.current.schluessel) }),
      );
    },
    onSuccess: async ({ id }) => {
      await qc.invalidateQueries({ queryKey: kontingentKeys.alle });
      onClose();
      void navigate(kontingentPfad(event.id, id));
    },
  });

  return (
    <Modal
      opened
      onClose={anlegen.isPending ? () => undefined : onClose}
      title={bestaetigen ? 'Kontingent anlegen?' : 'Kontingent anlegen'}
      fullScreen={handy}
    >
      {bestaetigen ? (
        <Stack>
          {art === 'vorauszahlung' ? (
            <Text>{centAnzeigen(einzahlung ?? 0)} bar in die Eventkasse erhalten?</Text>
          ) : (
            <Text>Kontingent „Nachträglich“ für {name} anlegen?</Text>
          )}
          <Text size="sm">
            {tasten.length === 0
              ? 'Keine Beträge gewählt.'
              : `${tasten.length} ${tasten.length === 1 ? 'Betrag' : 'Beträge'} gewählt.`}
          </Text>
          <Text size="sm" c="dimmed">
            {art === 'vorauszahlung'
              ? 'Das Geld gehört in die Kasse des Events und erscheint in der Kassenabrechnung als Einnahme.'
              : 'Es wird erst am Ende abgerechnet.'}
          </Text>
          {anlegen.isError && (
            <Alert color="red">
              {fehlerText(anlegen.error, 'Das Anlegen ist fehlgeschlagen.')}
            </Alert>
          )}
          <Group grow preventGrowOverflow={false}>
            <Button
              variant="default"
              size="md"
              disabled={anlegen.isPending}
              onClick={() => {
                anlegen.reset();
                setBestaetigen(false);
              }}
            >
              Zurück
            </Button>
            <Button size="md" loading={anlegen.isPending} onClick={() => anlegen.mutate()}>
              {art === 'vorauszahlung' ? 'Ja, erhalten' : 'Anlegen'}
            </Button>
          </Group>
        </Stack>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (gueltig) setBestaetigen(true);
          }}
        >
          <Stack>
            <SegmentedControl
              fullWidth
              size="md"
              value={art}
              onChange={(v) => setArt(v as KontingentArt)}
              data={[
                { value: 'vorauszahlung', label: 'Vorauszahlung' },
                { value: 'nachtraeglich', label: 'Nachträglich' },
              ]}
            />
            <Text size="sm" c="dimmed">
              {art === 'vorauszahlung'
                ? 'Die Gastgeberin zahlt vorab einen Betrag in die Kasse, davon werden die Getränke abgestrichen.'
                : 'Getränke werden abgestrichen und am Ende bar bezahlt oder in Rechnung gestellt.'}
            </Text>
            <SegmentedControl
              fullWidth
              size="md"
              value={empfaenger}
              onChange={(v) => setEmpfaenger(v as 'mitglied' | 'extern')}
              data={[
                { value: 'mitglied', label: 'Mitglied' },
                { value: 'extern', label: 'Extern' },
              ]}
            />
            {empfaenger === 'mitglied' ? (
              <MitgliedSelect
                label="Mitglied"
                placeholder="Mitglied suchen"
                mitglieder={kandidaten}
                value={sub}
                onChange={setSub}
                nothingFoundMessage="Nichts gefunden"
                data-autofocus
              />
            ) : (
              <TextInput
                size="md"
                label="Externer Name"
                value={externName}
                onChange={(e) => setExternName(e.currentTarget.value)}
                maxLength={100}
                data-autofocus
              />
            )}
            {art === 'vorauszahlung' && (
              <BetragFeld size="md" label="Einzahlung" value={einzahlung} onWert={setEinzahlung} />
            )}
            <TextInput
              size="md"
              label="Notiz (optional)"
              value={notiz}
              onChange={(e) => setNotiz(e.currentTarget.value)}
              maxLength={200}
            />
            <Stack gap="xs">
              <Text size="sm" fw={500}>
                Beträge (optional)
              </Text>
              <Text size="xs" c="dimmed">
                Wähle die Preise, die zu diesem Kontingent passen. Sie erscheinen als Tasten zum
                Abstreichen.
              </Text>
              <BetragAuswahl
                pool={betraege.data ?? []}
                laedt={betraege.isLoading}
                value={tasten}
                onChange={setTasten}
                kannVerwalten={can('finanzen:verwalten')}
              />
            </Stack>
            <Group grow preventGrowOverflow={false}>
              <Button variant="default" size="md" onClick={onClose}>
                Abbrechen
              </Button>
              <Button type="submit" size="md" disabled={!gueltig}>
                Weiter
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  );
}

/** One card per Kontingent: recipient, Art, big Rest (Vorauszahlung) or Summe (Nachträglich), status badge. */
function KontingentKarte({ eventId, k }: Readonly<{ eventId: string; k: KontingentDto }>) {
  const abschluss = k.stand.abschluss;
  const vor = k.art === 'vorauszahlung';
  const anzeige = kontingentStandAnzeige(k);
  return (
    <KlickKarte to={kontingentPfad(eventId, k.id)}>
      <Group justify="space-between" wrap="nowrap" align="flex-start" gap="sm">
        <Stack gap={2} style={{ minWidth: 0 }}>
          <Text component="div">
            <BuchInhaber seite={k} verlinken={false} />
          </Text>
          <Group gap="xs">
            <Text size="sm" c="dimmed">
              {KONTINGENT_ART_LABEL[k.art]}
            </Text>
            {abschluss && (
              <Badge color={abschluss.art === 'rechnung' ? 'orange' : 'gray'} variant="light">
                {KONTINGENT_ABSCHLUSS_LABEL[abschluss.art]}
              </Badge>
            )}
          </Group>
        </Stack>
        <Stack gap={0} align="flex-end" style={{ flexShrink: 0 }}>
          <Text size="xs" c="dimmed">
            {anzeige.label}
          </Text>
          <Text
            fw={700}
            size="xl"
            c={vor ? (anzeige.cent > 0 ? 'green' : 'red') : undefined}
            style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}
          >
            {centAnzeigen(anzeige.cent)}
          </Text>
          {anzeige.ausgezahltCent !== null && (
            <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
              {centAnzeigen(anzeige.ausgezahltCent)} ausgezahlt
            </Text>
          )}
        </Stack>
      </Group>
    </KlickKarte>
  );
}

/**
 * Section „Kontingente“ of the event page (for everyone with `kasse:zaehlen`): the Getränke-Kontingente
 * of the event as cards, „Kontingent anlegen“ (not on a cancelled event, disabled a week after the end) and the cash that went through
 * the Eventkasse because of them.
 */
export function EventKontingente({ event }: Readonly<{ event: EventDto }>) {
  const [offen, setOffen] = useState(false);
  const [jetzt] = useState(() => Date.now());
  const abgelaufen = !kassenzaehlungOffen(event.ende, jetzt);
  const daten = useKontingente(event.id);
  const liste = daten.data ?? [];
  const bar = kontingentBargeld(liste);
  if (daten.isLoading) return null;
  if (liste.length === 0 && event.abgesagt) return null;
  return (
    <Stack gap="sm">
      <Group justify="space-between" wrap="wrap">
        <Title order={3}>Kontingente</Title>
        {!event.abgesagt && (
          <Button size="md" variant="light" onClick={() => setOffen(true)} disabled={abgelaufen}>
            Kontingent anlegen
          </Button>
        )}
      </Group>
      {!event.abgesagt && abgelaufen && (
        <Text size="sm" c="dimmed">
          {KONTINGENT_FRIST_FEHLER}
        </Text>
      )}
      {daten.isError && <Alert color="red">Die Kontingente konnten nicht geladen werden.</Alert>}
      {daten.data && liste.length === 0 && (
        <Text size="sm" c="dimmed">
          Noch kein Kontingent für dieses Event.
        </Text>
      )}
      {liste.map((k) => (
        <KontingentKarte key={k.id} eventId={event.id} k={k} />
      ))}
      {liste.length > 0 && (
        <Paper p="sm" bg="var(--mantine-color-default-hover)">
          <Text size="sm">
            Bar über die Kasse: +{centAnzeigen(bar.einCent)} / −{centAnzeigen(bar.ausCent)}
          </Text>
        </Paper>
      )}
      {offen && <KontingentAnlegenModal event={event} onClose={() => setOffen(false)} />}
    </Stack>
  );
}
