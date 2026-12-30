// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, Routes, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '@c4/shared';
import { appRouten } from './appRouten';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../auth', () => ({
  useAuth: () => ({ user: { id: 'u' }, can: () => true, login: vi.fn() }),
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
  const router = createMemoryRouter(
    [{ path: '*', element: <Routes>{appRouten({} as AppConfig)}</Routes> }],
    {
      initialEntries: [pfad],
    },
  );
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
  return { host, router };
}

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('appRouten', () => {
  it('shows the not-found page for an unknown address', async () => {
    const { host, router } = await oeffnen('/gibt-es-nicht');
    expect(host.textContent).toContain('Diese Seite gibt es nicht');
    expect(router.state.location.pathname).toBe('/gibt-es-nicht');
  });

  it('redirects / to /kalender', async () => {
    const { router } = await oeffnen('/');
    expect(router.state.location.pathname).toBe('/kalender');
  });
});
