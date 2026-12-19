import { ActionIcon, Button, Drawer, Group } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconX } from '@tabler/icons-react';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Routes, useLocation, useNavigate } from 'react-router-dom';
import type { AppConfig } from '@c4/shared';
import { appRouten } from './routes/appRouten';

interface TabDrawerKontext {
  oeffnen: (pfad: string) => void;
}

const Kontext = createContext<TabDrawerKontext | null>(null);
const ImDrawer = createContext(false);
const StapelTiefe = createContext(0);
const EbenenPfad = createContext<string | null>(null);

/** Opens an internal path in the right-hand drawer (side view next to the current page). */
export function useTabDrawer(): TabDrawerKontext | null {
  return useContext(Kontext);
}

/**
 * Number of open drawer levels (a level still counts while its slide-out runs). Overlays below the TabDrawer use
 * it to ignore Escape while a TabDrawer level is above them.
 */
export function useTabDrawerTiefe(): number {
  return useContext(StapelTiefe);
}

/** Path (incl. query) shown by the surrounding drawer level, `null` outside the drawer. */
export function useTabDrawerPfad(): string | null {
  return useContext(EbenenPfad);
}

/** True inside the drawer, e.g. to hide links that navigate the main history. */
export function useImTabDrawer(): boolean {
  return useContext(ImDrawer);
}

/**
 * Provides `oeffnen(pfad)` and renders the drawer stack with the app routes. Internal "open aside" links open here
 * instead of a new browser tab; from the main page the stack becomes `[pfad]`, a link inside drawer level i opens a
 * further drawer above it. Must sit inside the router.
 */
export function TabDrawerProvider({
  config,
  children,
}: Readonly<{ config: AppConfig; children: ReactNode }>) {
  const [stapel, setStapel] = useState<string[]>([]);
  const location = useLocation();
  const [ortKey, setOrtKey] = useState(location.key);
  const navigate = useNavigate();
  const schmal = useMediaQuery('(max-width: 48em)') ?? true;
  // Any navigation of the main window (back button, link in a drawer, "Hier öffnen") closes the whole stack. The
  // state is reset itself, so it doesn't reopen when the same location is reached again.
  if (ortKey !== location.key) {
    setOrtKey(location.key);
    setStapel([]);
  }
  const wert = useMemo(() => ({ oeffnen: (p: string) => setStapel([p]) }), []);

  return (
    <Kontext.Provider value={wert}>
      <StapelTiefe.Provider value={stapel.length}>{children}</StapelTiefe.Provider>
      {stapel.map((pfad, i) => (
        <TabDrawerEbene
          key={i}
          config={config}
          pfad={pfad}
          schmal={schmal}
          oberste={i === stapel.length - 1}
          oeffnen={(p) => setStapel((alt) => alt.slice(0, i + 1).concat(p))}
          schliessen={() => setStapel((alt) => alt.slice(0, i))}
          hierOeffnen={() => void navigate(pfad)}
        />
      ))}
    </Kontext.Provider>
  );
}

function TabDrawerEbene({
  config,
  pfad,
  schmal,
  oberste,
  oeffnen,
  schliessen,
  hierOeffnen,
}: Readonly<{
  config: AppConfig;
  pfad: string;
  schmal: boolean;
  oberste: boolean;
  oeffnen: (pfad: string) => void;
  schliessen: () => void;
  hierOeffnen: () => void;
}>) {
  // Links inside this level open the next level above it (own context per level).
  const wert = useMemo(() => ({ oeffnen }), [oeffnen]);
  // Start closed and open after the mount so Mantine runs the slide-in; closing only starts the slide-out and the
  // level leaves the stack in `onExitTransitionEnd`.
  const [offen, setOffen] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOffen(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <Drawer
      opened={offen}
      onClose={() => setOffen(false)}
      onExitTransitionEnd={schliessen}
      // Only the top level reacts to Escape, otherwise one key press would close the whole stack.
      closeOnEscape={oberste && offen}
      position="right"
      size={schmal ? '100%' : 720}
      withCloseButton={false}
      padding={0}
      styles={{
        content: { height: '100dvh' },
        body: {
          height: '100%',
          overflowY: 'auto',
          padding:
            '0 calc(env(safe-area-inset-right) + var(--mantine-spacing-md)) calc(env(safe-area-inset-bottom) + var(--mantine-spacing-md)) calc(env(safe-area-inset-left) + var(--mantine-spacing-md))',
        },
      }}
    >
      <Kontext.Provider value={wert}>
        <ImDrawer.Provider value>
          <EbenenPfad.Provider value={pfad}>
            <Group
              justify="space-between"
              wrap="nowrap"
              pb="xs"
              style={{ paddingTop: 'calc(env(safe-area-inset-top) + var(--mantine-spacing-xs))' }}
            >
              <ActionIcon
                variant="subtle"
                color="gray"
                size={42}
                aria-label="Schließen"
                onClick={() => setOffen(false)}
              >
                <IconX size={22} />
              </ActionIcon>
              <Button variant="default" onClick={hierOeffnen}>
                Hier öffnen
              </Button>
            </Group>
            <Routes location={pfad}>{appRouten(config)}</Routes>
          </EbenenPfad.Provider>
        </ImDrawer.Provider>
      </Kontext.Provider>
    </Drawer>
  );
}
