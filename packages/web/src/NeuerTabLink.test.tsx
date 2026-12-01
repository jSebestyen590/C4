// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NeuerTabLink } from './NeuerTabLink';
import { TabDrawerProvider } from './TabDrawer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('./routes/appRouten', async () => {
  const { createElement } = await import('react');
  const { Route } = await import('react-router-dom');
  const { NeuerTabLink: Link } = await import('./NeuerTabLink');
  return {
    appRouten: () =>
      createElement(Route, {
        path: '*',
        element: createElement(Link, { to: '/ware', children: 'Ware' }),
      }),
  };
});

let aufraeumen: () => void = () => {};
afterEach(() => {
  aufraeumen();
  vi.unstubAllGlobals();
});

function rendern() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() =>
    root.render(
      <MantineProvider env="test">
        <MemoryRouter>
          <TabDrawerProvider config={{} as never}>
            <NeuerTabLink to="/lager">Lager</NeuerTabLink>
          </TabDrawerProvider>
        </MemoryRouter>
      </MantineProvider>,
    ),
  );
  aufraeumen = () => {
    act(() => root.unmount());
    container.remove();
  };
  return container;
}

const klick = (el: Element, init: MouseEventInit = {}) =>
  act(
    () =>
      void el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init })),
  );

const frame = () => act(async () => void (await new Promise((r) => setTimeout(r, 50))));

describe('NeuerTabLink', () => {
  it('opens the drawer on a plain left click and keeps the href', async () => {
    const a = rendern().querySelector('a')!;
    expect(a.getAttribute('target')).toBeNull();
    expect(a.getAttribute('href')).toBe('/lager');
    expect(document.body.textContent).not.toContain('Hier öffnen');
    klick(a);
    await frame();
    expect(document.body.textContent).toContain('Hier öffnen');
  });

  it('leaves modifier clicks to the browser', async () => {
    const a = rendern().querySelector('a')!;
    klick(a, { ctrlKey: true });
    klick(a, { metaKey: true });
    klick(a, { shiftKey: true });
    await frame();
    expect(document.body.textContent).not.toContain('Hier öffnen');
  });

  it('stacks a second drawer for a link inside a drawer; close closes only the top one', async () => {
    klick(rendern().querySelector('a')!);
    await frame();
    expect(document.querySelectorAll('[aria-label="Schließen"]')).toHaveLength(1);
    const imDrawer = document.querySelector('[role="dialog"] a')!;
    klick(imDrawer);
    await frame();
    expect(document.querySelectorAll('[aria-label="Schließen"]')).toHaveLength(2);
    klick(document.querySelectorAll('[aria-label="Schließen"]')[1]!);
    await frame();
    expect(document.querySelectorAll('[aria-label="Schließen"]')).toHaveLength(1);
  });
});
