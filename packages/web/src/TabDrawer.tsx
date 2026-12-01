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

/** Opens an internal path in the right-hand drawer (side view next to the current page). */
export function useTabDrawer(): TabDrawerKontext | null {
  return useContext(Kontext);
}

/** True inside the drawer, e.g. to hide links that navigate the main history. */
export function useImTabDrawer(): boolean {
  return useContext(ImDrawer);
}

/**
 * Provides `oeffnen(pfad)` and renders the drawer with the app routes. Internal "open aside" links open here
 * instead of a new browser tab. Must sit inside the router.
 */
export function TabDrawerProvider({
  config,
  children,
}: Readonly<{ config: AppConfig; children: ReactNode }>) {
  const [pfad, setPfad] = useState<string | null>(null);
  const location = useLocation();
  const [ortKey, setOrtKey] = useState(location.key);
  const navigate = useNavigate();
  const schmal = useMediaQuery('(max-width: 48em)') ?? true;
  // Any navigation of the main window (back button, link in the drawer, "Hier öffnen") closes the drawer. The
  // state is reset itself, so it doesn't reopen when the same location is reached again.
  if (ortKey !== location.key) {
    setOrtKey(location.key);
    setPfad(null);
  }
  const wert = useMemo(() => ({ oeffnen: (p: string) => setPfad(p) }), []);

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
        <ImDrawer.Provider value>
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
