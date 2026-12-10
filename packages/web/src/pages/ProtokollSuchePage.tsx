import {
  Alert,
  Badge,
  Button,
  Collapse,
  Grid,
  Group,
  Loader,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconAdjustmentsHorizontal, IconSearch } from '@tabler/icons-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PROTOKOLL_ARTEN, type ProtokollSucheTrefferDto } from '@c4/shared';
import { Fundstelle } from '../Fundstelle';
import { PROTOKOLL_ART_LABELS } from '../i18n';
import { KlickKarte } from '../KartenOderTabelle';
import { ListenSelect } from '../ListenSelect';
import { tagAnzeigen } from '../kalenderZeit';
import {
  protokollArchivLink,
  protokollLink,
  useProtokollSuche,
  type ProtokollSucheParameter,
} from '../protokollDaten';
import { ZurueckLink } from '../ZurueckLink';

const ENTPRELLEN_MS = 400;

const jahre = (() => {
  const bis = new Date().getFullYear();
  return Array.from({ length: bis - 1989 }, (_, i) => String(bis - i));
})();

function TrefferKarte({ t }: Readonly<{ t: ProtokollSucheTrefferDto }>) {
  const archiv = t.quelle === 'archiv';
  const ziel = archiv
    ? protokollArchivLink(t.id, t.fundstellen.find((f) => f.seite)?.seite)
    : protokollLink(t.id);
  return (
    <KlickKarte to={ziel}>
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
          <Fundstelle key={i} fundstelle={f} />
        ))}
      </Stack>
    </KlickKarte>
  );
}

/** Full-text search over the app protocols and the archived PDFs; the state lives in the URL. */
export function ProtokollSuchePage() {
  const [params, setParams] = useSearchParams();
  const anfrage: ProtokollSucheParameter = {
    q: params.get('q') ?? '',
    von: params.get('von') ?? '',
    bis: params.get('bis') ?? '',
    art: params.get('art') ?? '',
    quelle: params.get('quelle') ?? 'alle',
  };
  const [eingabe, setEingabe] = useState(anfrage.q);
  const breit = useMediaQuery('(min-width: 48em)') ?? false;
  const [filterOffen, setFilterOffen] = useState(false);

  const setzen = (aenderung: Partial<ProtokollSucheParameter>) => {
    const neu = new URLSearchParams(params);
    for (const [k, v] of Object.entries(aenderung)) {
      if (v) neu.set(k, v);
      else neu.delete(k);
    }
    setParams(neu, { replace: true });
  };

  // Search 400 ms after the last keystroke (from 2 characters on).
  useEffect(() => {
    const q = eingabe.trim();
    if (q === anfrage.q || q.length < 2) return;
    const timer = setTimeout(() => setzen({ q }), ENTPRELLEN_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `setzen` is recreated on every render
  }, [eingabe, anfrage.q]);

  const absenden = (e: FormEvent) => {
    e.preventDefault();
    setzen({ q: eingabe.trim() });
  };

  const suche = useProtokollSuche({ ...anfrage, q: anfrage.q.trim() });
  const aktiveFilter = [anfrage.von, anfrage.bis, anfrage.art, anfrage.quelle !== 'alle'].filter(
    Boolean,
  ).length;
  const zuKurz = eingabe.trim().length > 0 && eingabe.trim().length < 2;

  const filter = (
    <Grid align="flex-end" gap="sm">
      <Grid.Col span={{ base: 6, sm: 2 }}>
        <ListenSelect
          label="Von (Jahr)"
          size="md"
          data={jahre}
          value={anfrage.von || null}
          onChange={(v) => setzen({ von: v ?? '' })}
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
          onChange={(v) => setzen({ bis: v ?? '' })}
          clearable
          searchable
          placeholder="Alle"
        />
      </Grid.Col>
      <Grid.Col span={{ base: 12, sm: 3 }}>
        <ListenSelect
          label="Art"
          size="md"
          data={PROTOKOLL_ARTEN.map((a) => ({ value: a, label: PROTOKOLL_ART_LABELS[a] }))}
          value={anfrage.art || null}
          onChange={(v) => setzen({ art: v ?? '' })}
          clearable
          placeholder="Alle"
        />
      </Grid.Col>
      <Grid.Col span={{ base: 12, sm: 5 }}>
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
            label="Suchbegriff"
            placeholder="z. B. Haushalt"
            value={eingabe}
            onChange={(e) => setEingabe(e.currentTarget.value)}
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
      {zuKurz && <Text c="dimmed">Bitte gib mindestens 2 Zeichen ein.</Text>}
      {suche.isFetching && <Loader m="md" aria-label="Es wird gesucht" />}
      {suche.isError && (
        <Alert color="red">Die Suche ist fehlgeschlagen. Versuche es noch einmal.</Alert>
      )}
      {suche.data && !suche.isFetching && suche.data.length === 0 && (
        <Text c="dimmed">Keine Treffer für „{anfrage.q}“.</Text>
      )}
      {suche.data && !suche.isFetching && (
        <Stack gap="sm">
          {suche.data.map((t) => (
            <TrefferKarte key={`${t.quelle}-${t.id}`} t={t} />
          ))}
        </Stack>
      )}
      {!anfrage.q && !zuKurz && (
        <Text c="dimmed" size="sm">
          Durchsucht werden die Protokolle in der App und die archivierten PDFs.{' '}
          <Link to="/protokolle">Zur Liste</Link>
        </Text>
      )}
    </Stack>
  );
}
