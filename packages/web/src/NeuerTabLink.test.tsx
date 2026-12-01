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

function rendern(standalone: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: standalone && query.includes('standalone'),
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

const klick = (el: Element) =>
  act(() => void el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));

describe('NeuerTabLink', () => {
  it('opens a new tab in the browser', () => {
    const a = rendern(false).querySelector('a')!;
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('href')).toBe('/lager');
  });

  it('opens the drawer instead in the standalone app', () => {
    const container = rendern(true);
    const a = container.querySelector('a')!;
    expect(a.getAttribute('target')).toBeNull();
    expect(document.body.textContent).not.toContain('Hier öffnen');
    klick(a);
    expect(document.body.textContent).toContain('Hier öffnen');
  });
});
