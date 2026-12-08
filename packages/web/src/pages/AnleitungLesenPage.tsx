import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Group,
  Loader,
  Modal,
  Progress,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconX } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { anleitungLink, useAnleitung } from '../anleitungDaten';
import { schrittKlemmen, wischRichtung } from '../lesemodusLogik';
import { RichTextAnzeige } from '../RichTextEditor';
import { ZoomBild } from '../ZoomBild';

/** The page below must not scroll while the overlay is open. */
function useBodyScrollSperre() {
  useEffect(() => {
    const alt = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = alt;
    };
  }, []);
}

/** Keeps the screen on while reading; silently ignored when unavailable or denied. */
function useWachhalten() {
  useEffect(() => {
    let sperre: WakeLockSentinel | null = null;
    let aktiv = true;
    const anfordern = async () => {
      try {
        const s = await navigator.wakeLock?.request('screen');
        if (!s) return;
        if (aktiv) sperre = s;
        else void s.release().catch(() => undefined);
      } catch {
        // not available or denied
      }
    };
    const sichtbar = () => {
      if (document.visibilityState === 'visible') void anfordern();
    };
    void anfordern();
    document.addEventListener('visibilitychange', sichtbar);
    return () => {
      aktiv = false;
      document.removeEventListener('visibilitychange', sichtbar);
      void sperre?.release().catch(() => undefined);
    };
  }, []);
}

/**
 * Reading mode: fixed full-screen overlay above the AppShell (header 100, modal 200), step in the URL
 * (`?schritt=`, 1-based). `role="dialog"` keeps the pull-to-refresh away from its scrolling.
 */
export function AnleitungLesenPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const abfrage = useAnleitung(id);
  const [bild, setBild] = useState<string | null>(null);
  const mitte = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  /** Images currently zoomed in; while any is, one-finger drags pan the image and never swipe steps. */
  const gezoomt = useRef(new Set<string>());
  useBodyScrollSperre();
  useWachhalten();

  const anleitung = abfrage.data;
  const anzahl = anleitung?.schritte.length ?? 0;
  const schritt = schrittKlemmen(params.get('schritt'), anzahl);
  // Entered from the overview: closing removes the reading entry (back goes on to the overview's origin).
  const vonUebersicht = (location.state as { vonUebersicht?: boolean } | null)?.vonUebersicht;
  const schliessen = useCallback(() => {
    if (vonUebersicht) navigate(-1);
    else navigate(id ? anleitungLink(id) : '/anleitungen', { replace: true });
  }, [navigate, id, vonUebersicht]);
  const gehe = useCallback(
    (ziel: number) => {
      if (ziel < 1 || ziel > anzahl) return;
      setParams({ schritt: String(ziel) }, { replace: true, state: location.state });
    },
    [anzahl, setParams, location.state],
  );

  useEffect(() => {
    mitte.current?.scrollTo({ top: 0 });
  }, [schritt]);

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (bild) return;
      if (e.key === 'ArrowRight') gehe(schritt + 1);
      else if (e.key === 'ArrowLeft') gehe(schritt - 1);
      else if (e.key === 'Escape') schliessen();
    };
    window.addEventListener('keydown', taste);
    return () => window.removeEventListener('keydown', taste);
  }, [bild, gehe, schliessen, schritt]);

  const aktuell = anleitung?.schritte[schritt - 1];
  const letzter = schritt >= anzahl;

  return (
    <Box
      role="dialog"
      aria-label="Lesemodus"
      style={{
        position: 'fixed',
        inset: 0,
        height: '100dvh',
        zIndex: 150,
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--mantine-color-body)',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
      onTouchStart={(e) => {
        start.current =
          e.touches.length === 1 && !bild && gezoomt.current.size === 0
            ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY }
            : null;
      }}
      onTouchEnd={(e) => {
        const s = start.current;
        start.current = null;
        const t = e.changedTouches[0];
        if (!s || !t || bild) return;
        const r = wischRichtung(t.clientX - s.x, t.clientY - s.y);
        if (r !== 0) gehe(schritt + r);
      }}
    >
      <Group wrap="nowrap" gap="sm" px="sm" py={6}>
        <ActionIcon
          variant="subtle"
          color="gray"
          size={44}
          aria-label="Lesemodus schließen"
          onClick={schliessen}
        >
          <IconX size={24} />
        </ActionIcon>
        <Text fw={600} truncate style={{ flex: 1, minWidth: 0 }}>
          {anleitung?.titel ?? 'Anleitung'}
        </Text>
        {anzahl > 0 && (
          <Text c="dimmed" size="sm" style={{ whiteSpace: 'nowrap' }}>
            {schritt} / {anzahl}
          </Text>
        )}
      </Group>
      <Progress value={anzahl > 0 ? (schritt / anzahl) * 100 : 0} size="sm" radius={0} />

      <Box ref={mitte} p="md" style={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain' }}>
        {abfrage.isLoading && <Loader />}
        {abfrage.isError && <Alert color="red">Die Anleitung konnte nicht geladen werden.</Alert>}
        {anleitung && anzahl === 0 && (
          <Alert color="blue">Diese Anleitung hat noch keine Schritte.</Alert>
        )}
        {aktuell && (
          <Stack gap="md" maw={800} mx="auto">
            {aktuell.titel && <Title order={2}>{aktuell.titel}</Title>}
            <RichTextAnzeige inhalt={aktuell.inhalt} schriftgroesse={20} />
            {aktuell.bilder.map((b) => (
              <ZoomBild
                key={`${aktuell.id}-${b.schluessel}`}
                src={b.url}
                modus="rahmen"
                onTap={() => setBild(b.url)}
                onGezoomt={(z) => {
                  if (z) gezoomt.current.add(b.schluessel);
                  else gezoomt.current.delete(b.schluessel);
                }}
              />
            ))}
          </Stack>
        )}
      </Box>

      <Group
        grow
        gap="sm"
        p="sm"
        style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}
      >
        {anzahl === 0 ? (
          <Button size="lg" onClick={schliessen}>
            Schließen
          </Button>
        ) : (
          <>
            <Button
              size="lg"
              variant="default"
              disabled={schritt <= 1}
              onClick={() => gehe(schritt - 1)}
            >
              Zurück
            </Button>
            <Button size="lg" onClick={letzter ? schliessen : () => gehe(schritt + 1)}>
              {letzter ? 'Fertig' : 'Weiter'}
            </Button>
          </>
        )}
      </Group>

      <Modal
        opened={!!bild}
        onClose={() => setBild(null)}
        fullScreen
        title="Bild"
        closeButtonProps={{ 'aria-label': 'Bild schließen', size: 'lg' }}
        styles={{
          content: {
            display: 'flex',
            flexDirection: 'column',
            height: '100dvh',
            paddingTop: 'env(safe-area-inset-top)',
            paddingBottom: 'env(safe-area-inset-bottom)',
          },
          body: { flex: 1, minHeight: 0, overflow: 'hidden', padding: 0 },
        }}
      >
        {bild && <ZoomBild src={bild} modus="vollbild" />}
      </Modal>
    </Box>
  );
}
