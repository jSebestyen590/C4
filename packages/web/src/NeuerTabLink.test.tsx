// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NeuerTabLink } from './NeuerTabLink';
import { TabDrawerProvider } from './TabDrawer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('./routes/appRouten', () => ({ appRouten: () => null }));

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

describe('NeuerTabLink', () => {
  it('opens the drawer on a plain left click and keeps the href', () => {
    const a = rendern().querySelector('a')!;
    expect(a.getAttribute('target')).toBeNull();
    expect(a.getAttribute('href')).toBe('/lager');
    expect(document.body.textContent).not.toContain('Hier öffnen');
    klick(a);
    expect(document.body.textContent).toContain('Hier öffnen');
  });

  it('leaves modifier clicks to the browser', () => {
    const a = rendern().querySelector('a')!;
    klick(a, { ctrlKey: true });
    klick(a, { metaKey: true });
    klick(a, { shiftKey: true });
    expect(document.body.textContent).not.toContain('Hier öffnen');
  });
});
