import {
  Alert,
  Badge,
  Button,
  Collapse,
  Grid,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconAdjustmentsHorizontal, IconSearch } from '@tabler/icons-react';
import { useEffect, useState, type FormEvent, type MouseEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { markierBegriffe, SUCHE_MIN_ZEICHEN, type ProtokollSucheTrefferDto } from '@c4/shared';
import { Fundstelle } from '../Fundstelle';
import { FeldLabel } from '../InfoHinweis';
import { PROTOKOLL_ART_LABELS } from '../i18n';
import { ListenSelect } from '../ListenSelect';
import { tagAnzeigen } from '../kalenderZeit';
import {
  protokollArchivLink,
  protokollLink,
  useProtokolle,
  useProtokollSuche,
  type ProtokollSucheParameter,
} from '../protokollDaten';
import {
  jahrBereichAnpassen,
  protokollJahre,
  stelleWechseln,
  trefferZaehler,
  trefferGesamt,
  gekapptHinweis,
} from '../protokoll/sucheLogik';
import { TrefferVorschau } from '../protokoll/TrefferVorschau';
import { ZurueckLink } from '../ZurueckLink';

const ENTPRELLEN_MS = 400;

const SUCHHILFE = [
  'Alle Wörter müssen vorkommen, z. B. haushalt beschluss.',
  'Der Wortanfang genügt: bierpr findet Bierpreis.',
  'Mit Anführungszeichen suchst du eine Wortfolge: "neuer vorstand" findet nur diese Wörter direkt hintereinander.',
  'Was in Anführungszeichen steht, wird genau gesucht, ohne Tippfehler: "Konrad" findet nicht Conrad.',
  '*rad findet auch Wortteile: Fahrrad, Conrad (mindestens 3 Zeichen nach dem Sternchen).',
  'Auch in Wortfolgen: "test *uche" findet Test Kuchen.',
  'Groß-/Kleinschreibung und Umlaute sind egal (ä wie a, ß wie ss).',
  'Kleine Tippfehler werden bei Wörtern ab 5 Buchstaben verziehen: haushlat findet Haushalt.',
].join('\n');

function TrefferKarte({
  t,
  onOeffnen,
}: Readonly<{ t: ProtokollSucheTrefferDto; onOeffnen: (fundstelle: number) => void }>) {
  const archiv = t.quelle === 'archiv';
  const ziel = archiv
    ? protokollArchivLink(t.id, t.fundstellen.find((f) => f.seite)?.seite)
    : protokollLink(t.id);
  return (
    <Paper
      component={Link}
      to={ziel}
      withBorder
      p="md"
      style={{ color: 'inherit', textDecoration: 'none' }}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        // Plain click: preview in the drawer; middle / Cmd / Ctrl / Shift click keeps the link.
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        const stelle = (e.target as Element).closest('[data-fundstelle]');
        onOeffnen(stelle ? Number(stelle.getAttribute('data-fundstelle')) : 0);
      }}
    >
      <Stack gap="xs">
        <Group justify="space-between" wrap="nowrap" align="flex-start" gap="xs">
          <Text fw={700} style={{ overflowWrap: 'anywhere' }}>
            {t.titel}
          </Text>
          {archiv ? (
            <Badge color="gray" variant="light">
              Archiv
            </Badge>
          ) : (
            t.offiziell && (
              <Badge color="indigo" variant="light">
                Offiziell
              </Badge>
            )
          )}
        </Group>
        <Text size="sm" c="dimmed">
          {tagAnzeigen(`${t.datum}T12:00:00Z`)} · {PROTOKOLL_ART_LABELS[t.art]}
        </Text>
        {t.fundstellen.map((f, i) => (
          <div key={i} data-fundstelle={i}>
            <Fundstelle fundstelle={f} />
          </div>
        ))}
      </Stack>
    </Paper>
  );
}

/** Full-text search over the app protocols and the archived PDFs; the state lives in the URL. */
export function ProtokollSuchePage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const anfrage: ProtokollSucheParameter = {
    q: params.get('q') ?? '',
    von: params.get('von') ?? '',
    bis: params.get('bis') ?? '',
    quelle: params.get('quelle') ?? 'alle',
    sortierung: params.get('sortierung') === 'alt' ? 'alt' : 'neu',
  };
  const [eingabe, setEingabe] = useState(anfrage.q);
  // `q` last set by this page (typing, submit, clear) and the `q` of the previous render: a URL
  // `q` that differs from both came from the browser history and is taken over into the field.
  const [selbstQ, setSelbstQ] = useState(anfrage.q);
  const [vorigesQ, setVorigesQ] = useState(anfrage.q);
  if (anfrage.q !== vorigesQ) {
    setVorigesQ(anfrage.q);
    if (anfrage.q !== selbstQ) {
      setSelbstQ(anfrage.q);
      setEingabe(anfrage.q);
    }
  }
  const breit = useMediaQuery('(min-width: 48em)') ?? false;
  const [filterOffen, setFilterOffen] = useState(false);

  const setzen = (aenderung: Partial<ProtokollSucheParameter>) => {
    const neu = new URLSearchParams(params);
    // A new query or filter closes the preview.
    neu.delete('offen');
    neu.delete('f');
    for (const [k, v] of Object.entries(aenderung)) {
      if (v) neu.set(k, v);
      else neu.delete(k);
    }
    if (aenderung.q !== undefined) setSelbstQ(aenderung.q);
    setParams(neu, { replace: true });
  };

  // Search 400 ms after the last keystroke (from 2 characters on).
  useEffect(() => {
    const q = eingabe.trim();
    if (q === anfrage.q || q.length < SUCHE_MIN_ZEICHEN) return;
    const timer = setTimeout(() => setzen({ q }), ENTPRELLEN_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `setzen` is recreated on every render
  }, [eingabe, anfrage.q]);

  const absenden = (e: FormEvent) => {
    e.preventDefault();
    setzen({ q: eingabe.trim() });
  };

  // Only years with protocols (completed app protocols and archive); a year from the URL stays selectable.
  const liste = useProtokolle();
  const jahre = protokollJahre(liste.data, [anfrage.von, anfrage.bis]);
  // Von <= Bis: the other end follows, in one URL update.
  const jahrSetzen = (aenderung: Partial<{ von: string; bis: string }>) =>
    setzen(jahrBereichAnpassen({ von: anfrage.von, bis: anfrage.bis }, aenderung));

  const suche = useProtokollSuche({ ...anfrage, q: anfrage.q.trim() });
  const aktiveFilter = [anfrage.von, anfrage.bis, anfrage.quelle !== 'alle'].filter(Boolean).length;
  // Preview drawer: `offen=<quelle>:<id>` (+ `f=<index of the hit>`). Opening pushes a history entry
  // (back / swipe closes it without searching again), previous / next replace it.
  const offen = params.get('offen');
  const trefferListe = suche.data?.pages.flatMap((s) => s.treffer) ?? [];
  const { gesamt, genau: gesamtGenau } = trefferGesamt(suche.data?.pages ?? []);
  const gekappt = suche.data?.pages.some((s) => s.gekappt) ?? false;
  const ladend = suche.isFetching && !suche.isFetchingNextPage;
  const vorschauIndex = offen ? trefferListe.findIndex((t) => `${t.quelle}:${t.id}` === offen) : -1;
  const vorschauTreffer = vorschauIndex >= 0 ? trefferListe[vorschauIndex] : undefined;
  const fundstelleNr = Math.max(0, Number(params.get('f')) || 0);
  const vorschauZustand = { vorschau: true };
  const vorschauOeffnen = (t: ProtokollSucheTrefferDto, f: number) => {
    const neu = new URLSearchParams(params);
    neu.set('offen', `${t.quelle}:${t.id}`);
    if (f > 0) neu.set('f', String(f));
    else neu.delete('f');
    setParams(neu, { state: vorschauZustand });
  };
  const vorschauZu = (t: ProtokollSucheTrefferDto) => {
    const neu = new URLSearchParams(params);
    neu.set('offen', `${t.quelle}:${t.id}`);
    neu.delete('f');
    setParams(neu, { replace: true, state: location.state });
  };
  const vorschauWechseln = async (richtung: -1 | 1) => {
    // Next at the end of the loaded hits loads the next page and jumps to its first hit.
    if (richtung === 1 && vorschauIndex === trefferListe.length - 1 && suche.hasNextPage) {
      const res = await suche.fetchNextPage();
      const neue = res.data?.pages.flatMap((s) => s.treffer) ?? [];
      if (neue.length > trefferListe.length) {
        vorschauZu(neue[trefferListe.length]!);
        return;
      }
    }
    const t = trefferListe[stelleWechseln(vorschauIndex, trefferListe.length, richtung)];
    if (t) vorschauZu(t);
  };
  const vorschauSchliessen = () => {
    if ((location.state as { vorschau?: boolean } | null)?.vorschau) {
      navigate(-1);
      return;
    }
    const neu = new URLSearchParams(params);
    neu.delete('offen');
    neu.delete('f');
    setParams(neu, { replace: true });
  };
  const suchbegriffe = markierBegriffe(anfrage.q);
  const zuKurz = eingabe.trim().length > 0 && eingabe.trim().length < SUCHE_MIN_ZEICHEN;

  const filter = (
    <Grid align="flex-end" gap="sm">
      <Grid.Col span={{ base: 6, sm: 2 }}>
        <ListenSelect
          label="Von (Jahr)"
          size="md"
          data={jahre}
          value={anfrage.von || null}
          onChange={(v) => jahrSetzen({ von: v ?? '' })}
          clearable
          searchable
          placeholder="Alle"
        />
      </Grid.Col>
      <Grid.Col span={{ base: 6, sm: 2 }}>
        <ListenSelect
          label="Bis (Jahr)"
          size="md"
          data={jahre}
          value={anfrage.bis || null}
          onChange={(v) => jahrSetzen({ bis: v ?? '' })}
          clearable
          searchable
          placeholder="Alle"
        />
      </Grid.Col>
      <Grid.Col span={{ base: 12, sm: 8 }}>
        <Stack gap={4}>
          <Text size="sm" fw={500}>
            Quelle
          </Text>
          <SegmentedControl
            size="md"
            fullWidth
            value={anfrage.quelle}
            onChange={(v) => setzen({ quelle: v === 'alle' ? '' : v })}
            data={[
              { value: 'alle', label: 'Alle' },
              { value: 'app', label: 'App' },
              { value: 'archiv', label: 'Archiv' },
            ]}
          />
        </Stack>
      </Grid.Col>
    </Grid>
  );

  return (
    <Stack maw="60rem">
      <ZurueckLink to="/protokolle">Protokolle</ZurueckLink>
      <Title order={2}>Protokolle durchsuchen</Title>
      <form onSubmit={absenden} role="search">
        <Group align="flex-end" wrap="nowrap" gap="xs">
          <TextInput
            type="search"
            size="md"
            style={{ flex: 1 }}
            label={<FeldLabel text="Suchbegriff" hilfe={SUCHHILFE} />}
            placeholder="z. B. Haushalt"
            value={eingabe}
            onChange={(e) => {
              const wert = e.currentTarget.value;
              setEingabe(wert);
              // Clearing the field drops the old hits at once (filters stay).
              if (wert.trim() === '' && anfrage.q !== '') setzen({ q: '' });
            }}
            data-autofocus
          />
          <Button type="submit" size="md" leftSection={<IconSearch size={18} />}>
            Suchen
          </Button>
        </Group>
      </form>
      {!breit && (
        <Button
          variant="default"
          size="md"
          leftSection={<IconAdjustmentsHorizontal size={18} />}
          rightSection={aktiveFilter > 0 ? <Badge circle>{aktiveFilter}</Badge> : undefined}
          onClick={() => setFilterOffen((o) => !o)}
          aria-expanded={filterOffen}
        >
          Filter
        </Button>
      )}
      {breit ? filter : <Collapse expanded={filterOffen}>{filter}</Collapse>}
      {zuKurz && <Text c="dimmed">Bitte gib mindestens {SUCHE_MIN_ZEICHEN} Zeichen ein.</Text>}
      {ladend && <Loader m="md" aria-label="Es wird gesucht" />}
      {suche.isError && (
        <Alert color="red">Die Suche ist fehlgeschlagen. Versuche es noch einmal.</Alert>
      )}
      {suche.data && !ladend && trefferListe.length === 0 && (
        <Text c="dimmed">Keine Treffer für „{anfrage.q}“.</Text>
      )}
      {suche.data && !ladend && trefferListe.length > 0 && (
        <Stack gap="sm">
          <Text c="dimmed">{trefferZaehler(trefferListe.length, gesamt, gesamtGenau)}</Text>
          {gekappt && !suche.hasNextPage && (
            <Alert color="yellow">{gekapptHinweis(anfrage.sortierung)}</Alert>
          )}
          {trefferListe.length > 1 && (
            <SegmentedControl
              size="md"
              fullWidth
              aria-label="Sortierung"
              value={anfrage.sortierung}
              onChange={(v) => setzen({ sortierung: v === 'neu' ? '' : v })}
              data={[
                { value: 'neu', label: 'Neueste zuerst' },
                { value: 'alt', label: 'Älteste zuerst' },
              ]}
            />
          )}
          {trefferListe.map((t) => (
            <TrefferKarte
              key={`${t.quelle}-${t.id}`}
              t={t}
              onOeffnen={(f) => vorschauOeffnen(t, f)}
            />
          ))}
          {suche.hasNextPage && (
            <Button
              size="md"
              variant="default"
              fullWidth
              loading={suche.isFetchingNextPage}
              onClick={() => void suche.fetchNextPage()}
            >
              Weitere Treffer laden
            </Button>
          )}
        </Stack>
      )}
      {vorschauTreffer && (
        <TrefferVorschau
          treffer={vorschauTreffer}
          fundstelle={Math.min(fundstelleNr, Math.max(0, vorschauTreffer.fundstellen.length - 1))}
          nr={vorschauIndex + 1}
          gesamt={gesamt}
          gesamtGenau={gesamtGenau}
          begriffe={suchbegriffe}
          onVorher={() => void vorschauWechseln(-1)}
          onNachher={() => void vorschauWechseln(1)}
          onClose={vorschauSchliessen}
        />
      )}
    </Stack>
  );
}
