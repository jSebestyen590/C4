// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core';
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, Route, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '@c4/shared';
import { routerRouten } from './routerRouten';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Kaputt(): never {
  throw new Error('Seite kaputt');
}

const rahmen = { kaputt: false };
vi.mock('../AppLayout', () => ({
  AppLayout: ({ children }: { children: ReactNode }) => {
    if (rahmen.kaputt) throw new Error('Rahmen kaputt');
    return (
      <div>
        <nav>Menü</nav>
        {children}
      </div>
    );
  },
}));
vi.mock('../TabDrawer', () => ({
  TabDrawerProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../PasskeyAbfrage', () => ({ PasskeyAbfrage: () => null }));
vi.mock('../PushAbfrage', () => ({ PushAbfrage: () => null }));
vi.mock('../monitor/MonitorAnzeigeSeite', () => ({ MonitorAnzeigeSeite: () => <p>Monitor</p> }));
vi.mock('./appRouten', () => ({
  appRouten: () => (
    <>
      <Route path="/kalender" element={<p>Kalender</p>} />
      <Route path="/kaputt" element={<Kaputt />} />
    </>
  ),
}));

let root: ReturnType<typeof createRoot> | null = null;
async function oeffnen(pfad: string) {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
  const router = createMemoryRouter(routerRouten({} as AppConfig), { initialEntries: [pfad] });
  root = createRoot(document.createElement('div'));
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(() =>
    root!.render(
      <MantineProvider>
        <RouterProvider router={router} />
      </MantineProvider>,
    ),
  );
  return host;
}
const knopf = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll('a,button')].find((e) => e.textContent === text) as HTMLElement;

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  rahmen.kaputt = false;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('routerRouten', () => {
  it('shows the error page inside the frame when a page crashes, and leaves it via "Zum Kalender"', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const host = await oeffnen('/kaputt');
    expect(host.textContent).toContain('Hier ist etwas schiefgelaufen');
    expect(host.textContent).toContain('Menü');
    expect(host.textContent).not.toContain('Seite kaputt');
    await act(async () => {
      knopf(host, 'Zum Kalender').click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(host.textContent).toContain('Kalender');
    expect(host.textContent).not.toContain('Hier ist etwas schiefgelaufen');
  });

  it('shows the error page without the frame when the frame crashes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    rahmen.kaputt = true;
    const host = await oeffnen('/kalender');
    expect(host.textContent).toContain('Hier ist etwas schiefgelaufen');
    expect(host.textContent).not.toContain('Menü');
  });
});
