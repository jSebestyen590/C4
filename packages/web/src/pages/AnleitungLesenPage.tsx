import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Group,
  Image,
  Loader,
  Modal,
  Progress,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconX } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { anleitungLink, useAnleitung } from '../anleitungDaten';
import { schrittKlemmen, wischRichtung } from '../lesemodusLogik';
import { RichTextAnzeige } from '../RichTextEditor';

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
  const [params, setParams] = useSearchParams();
  const abfrage = useAnleitung(id);
  const [bild, setBild] = useState<string | null>(null);
  const mitte = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  useBodyScrollSperre();
  useWachhalten();

  const anleitung = abfrage.data;
  const anzahl = anleitung?.schritte.length ?? 0;
  const schritt = schrittKlemmen(params.get('schritt'), anzahl);
  const schliessen = useCallback(
    () => navigate(id ? anleitungLink(id) : '/anleitungen'),
    [navigate, id],
  );
  const gehe = useCallback(
    (ziel: number) => {
      if (ziel < 1 || ziel > anzahl) return;
      setParams({ schritt: String(ziel) });
    },
    [anzahl, setParams],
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
          e.touches.length === 1 && !bild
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
              <Image
                key={b.schluessel}
                src={b.url}
                alt=""
                radius="sm"
                style={{ cursor: 'zoom-in' }}
                onClick={() => setBild(b.url)}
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
      >
        {bild && <Image src={bild} alt="" fit="contain" mah="calc(100dvh - 100px)" />}
      </Modal>
    </Box>
  );
}
