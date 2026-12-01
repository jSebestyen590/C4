import { ActionIcon, Button, Drawer, Group } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconX } from '@tabler/icons-react';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { Routes, useLocation, useNavigate } from 'react-router-dom';
import type { AppConfig } from '@c4/shared';
import { appRouten } from './routes/appRouten';

interface TabDrawerKontext {
  oeffnen: (pfad: string) => void;
}

const Kontext = createContext<TabDrawerKontext | null>(null);
const ImDrawer = createContext(false);

/** Opens an internal path in the right-hand drawer (stand-in for "new tab" in the home screen app). */
export function useTabDrawer(): TabDrawerKontext | null {
  return useContext(Kontext);
}

/** True inside the drawer, e.g. to hide links that navigate the main history. */
export function useImTabDrawer(): boolean {
  return useContext(ImDrawer);
}

/**
 * Provides `oeffnen(pfad)` and renders the drawer with the app routes. In the standalone app a new tab would
 * reload the app in a separate window, so internal "new tab" links open here instead. Must sit inside the router.
 */
export function TabDrawerProvider({
  config,
  children,
}: Readonly<{ config: AppConfig; children: ReactNode }>) {
  const [offen, setOffen] = useState<{ pfad: string; ortKey: string } | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const schmal = useMediaQuery('(max-width: 48em)') ?? true;
  // Navigating the main window (link inside the drawer, "Hier öffnen") changes the location key and so closes the drawer.
  const pfad = offen?.ortKey === location.key ? offen.pfad : null;
  const setPfad = (p: string | null) =>
    setOffen(p === null ? null : { pfad: p, ortKey: location.key });
  const wert = useMemo(
    () => ({ oeffnen: (p: string) => setOffen({ pfad: p, ortKey: location.key }) }),
    [location.key],
  );

  return (
    <Kontext.Provider value={wert}>
      {children}
      <Drawer
        opened={pfad !== null}
        onClose={() => setPfad(null)}
        position="right"
        size={schmal ? '100%' : 720}
        withCloseButton={false}
        padding={0}
        zIndex={400}
        styles={{ content: { height: '100dvh' }, body: { height: '100%', overflowY: 'auto' } }}
      >
        <ImDrawer.Provider value>
          <Group
            justify="space-between"
            wrap="nowrap"
            px="md"
            pb="xs"
            style={{ paddingTop: 'calc(env(safe-area-inset-top) + var(--mantine-spacing-xs))' }}
          >
            <ActionIcon
              variant="subtle"
              color="gray"
              size={42}
              aria-label="Schließen"
              onClick={() => setPfad(null)}
            >
              <IconX size={22} />
            </ActionIcon>
            <Button
              variant="default"
              onClick={() => {
                if (pfad) void navigate(pfad);
              }}
            >
              Hier öffnen
            </Button>
          </Group>
          {pfad !== null && <Routes location={pfad}>{appRouten(config)}</Routes>}
        </ImDrawer.Provider>
      </Drawer>
    </Kontext.Provider>
  );
}
