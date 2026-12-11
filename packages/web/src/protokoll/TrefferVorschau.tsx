import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Drawer,
  Group,
  Loader,
  Stack,
  Text,
} from '@mantine/core';
import { IconChevronLeft, IconChevronRight, IconExternalLink } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { ProtokollDto, ProtokollSucheTrefferDto } from '@c4/shared';
import { PROTOKOLL_ART_LABELS } from '../i18n';
import { tagAnzeigen } from '../kalenderZeit';
import { ortZeile } from '../fundstelleLogik';
import { PdfSeiten } from '../PdfSeiten';
import {
  protokollArchivLink,
  protokollLink,
  useProtokoll,
  useProtokollArchiv,
} from '../protokollDaten';
import { textHervorheben, zuRangeScrollen } from '../textHervorheben';
import { useProtokollBilder } from './bilderDaten';
import { ProtokollDokumentAnsicht } from './ProtokollDokumentAnsicht';
import { useDokumentEingabe } from './useDokumentEingabe';

/** The document of an app protocol; jumps to the Baustein of the hit and marks the search terms. */
function AppInhalt({
  dto,
  begriffe,
  knotenId,
}: Readonly<{ dto: ProtokollDto; begriffe: readonly string[]; knotenId?: string }>) {
  const bilder = useProtokollBilder(dto.id, dto.bilder);
  const eingabe = useDokumentEingabe(dto, dto.inhalt, dto.kopf, bilder);
  const host = useRef<HTMLDivElement>(null);
  const begriffeSchluessel = begriffe.join('\u0000');

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let aufraeumen = () => {};
    // After the render of the document (members and categories may arrive later).
    const timer = setTimeout(() => {
      const markiert = textHervorheben(
        el,
        begriffeSchluessel ? begriffeSchluessel.split('\u0000') : [],
      );
      aufraeumen = markiert.aufraeumen;
      const anker = knotenId ? el.querySelector(`[data-id="${CSS.escape(knotenId)}"]`) : null;
      const erster = markiert.ranges[0];
      if (anker) anker.scrollIntoView({ block: 'start' });
      else if (erster) zuRangeScrollen(erster);
      else el.scrollIntoView({ block: 'start' });
    }, 50);
    return () => {
      clearTimeout(timer);
      aufraeumen();
    };
  }, [eingabe, begriffeSchluessel, knotenId]);

  return (
    <div ref={host}>
      <ProtokollDokumentAnsicht eingabe={eingabe} ohneGliederung />
    </div>
  );
}

function InhaltLaden({
  q,
  children,
}: Readonly<{
  q: { isPending: boolean; isError: boolean };
  children: React.ReactNode;
}>) {
  if (q.isPending) return <Loader m="md" aria-label="Protokoll wird geladen" />;
  if (q.isError) return <Alert color="red">Das Protokoll konnte nicht geladen werden.</Alert>;
  return children;
}

function AppTreffer({
  t,
  f,
  begriffe,
}: Readonly<{ t: ProtokollSucheTrefferDto; f: number; begriffe: readonly string[] }>) {
  const q = useProtokoll(t.id);
  return (
    <InhaltLaden q={q}>
      {q.data && (
        <AppInhalt dto={q.data} begriffe={begriffe} knotenId={t.fundstellen[f]?.knotenId} />
      )}
    </InhaltLaden>
  );
}

function ArchivTreffer({
  t,
  f,
  begriffe,
}: Readonly<{ t: ProtokollSucheTrefferDto; f: number; begriffe: readonly string[] }>) {
  const q = useProtokollArchiv(t.id);
  return (
    <InhaltLaden q={q}>
      {q.data && <PdfSeiten url={q.data.url} seite={t.fundstellen[f]?.seite} begriffe={begriffe} />}
    </InhaltLaden>
  );
}

/**
 * Preview of a search hit in a drawer (full screen on phones): the document at the place of the hit
 * with the search terms marked; previous/next hit of the result list below.
 */
export function TrefferVorschau({
  treffer,
  fundstelle,
  nr,
  gesamt,
  begriffe,
  onVorher,
  onNachher,
  onClose,
}: Readonly<{
  treffer: ProtokollSucheTrefferDto;
  /** Index of the selected hit in `treffer.fundstellen`. */
  fundstelle: number;
  /** Position of the protocol in the result list (1-based) and the number of protocols. */
  nr: number;
  gesamt: number;
  begriffe: readonly string[];
  onVorher: () => void;
  onNachher: () => void;
  onClose: () => void;
}>) {
  const archiv = treffer.quelle === 'archiv';
  const ziel = archiv
    ? protokollArchivLink(treffer.id, treffer.fundstellen[fundstelle]?.seite)
    : protokollLink(treffer.id);
  const knopf = { size: 42, variant: 'default' as const };
  const stelle = treffer.fundstellen[fundstelle];
  const [inhalt, setInhalt] = useState<HTMLDivElement | null>(null);
  const [kopf, setKopf] = useState<HTMLElement | null>(null);

  // The header covers the top of the scroll container: jumps (scrollIntoView) keep its height free.
  useEffect(() => {
    if (!inhalt || !kopf) return;
    const messen = (ziel: HTMLElement, hoehe: number) => {
      ziel.style.setProperty('scroll-padding-top', `calc(${hoehe}px + var(--mantine-spacing-md))`);
    };
    messen(inhalt, kopf.offsetHeight);
    const beobachter = new ResizeObserver(() => messen(inhalt, kopf.offsetHeight));
    beobachter.observe(kopf);
    return () => beobachter.disconnect();
  }, [inhalt, kopf]);

  return (
    <Drawer.Root opened onClose={onClose} position="right" size="min(52rem, 100%)" zIndex={300}>
      <Drawer.Overlay />
      <Drawer.Content ref={setInhalt}>
        <Drawer.Header ref={setKopf} style={{ display: 'block' }}>
          <Stack gap="xs">
            <Group wrap="nowrap" align="flex-start" justify="space-between" gap="xs">
              <Text fw={700} lineClamp={2} style={{ overflowWrap: 'anywhere' }}>
                {treffer.titel}
              </Text>
              <Drawer.CloseButton size={42} aria-label="Vorschau schließen" />
            </Group>
            <Group gap="xs">
              {archiv && (
                <Badge color="gray" variant="light">
                  Archiv
                </Badge>
              )}
              <Text size="sm" c="dimmed">
                {tagAnzeigen(`${treffer.datum}T12:00:00Z`)} · {PROTOKOLL_ART_LABELS[treffer.art]}
              </Text>
            </Group>
            <Group justify="space-between" gap="xs">
              <Group gap="xs" wrap="nowrap">
                <ActionIcon
                  {...knopf}
                  onClick={onVorher}
                  disabled={nr <= 1}
                  aria-label="Vorheriger Treffer"
                >
                  <IconChevronLeft size={20} />
                </ActionIcon>
                <Text size="sm" aria-live="polite">
                  {nr} / {gesamt}
                </Text>
                <ActionIcon
                  {...knopf}
                  onClick={onNachher}
                  disabled={nr >= gesamt}
                  aria-label="Nächster Treffer"
                >
                  <IconChevronRight size={20} />
                </ActionIcon>
              </Group>
              <Button
                component={Link}
                to={ziel}
                variant="default"
                size="md"
                leftSection={<IconExternalLink size={18} />}
              >
                Protokoll öffnen
              </Button>
            </Group>
            {stelle && (
              <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>
                {ortZeile(stelle)}
                {archiv && stelle.seite ? ` · Seite ${stelle.seite}` : ''}
              </Text>
            )}
          </Stack>
        </Drawer.Header>
        <Drawer.Body p="sm" pb="calc(var(--mantine-spacing-sm) + env(safe-area-inset-bottom))">
          <Box key={`${treffer.quelle}-${treffer.id}`}>
            {archiv ? (
              <ArchivTreffer t={treffer} f={fundstelle} begriffe={begriffe} />
            ) : (
              <AppTreffer t={treffer} f={fundstelle} begriffe={begriffe} />
            )}
          </Box>
        </Drawer.Body>
      </Drawer.Content>
    </Drawer.Root>
  );
}
