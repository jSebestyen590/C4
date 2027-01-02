// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StatusUebersicht } from './MitgliederPage';

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
});

describe('StatusUebersicht', () => {
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  afterEach(() => act(() => root.unmount()));

  it('toggles the status on the tile, not on the copy icon', async () => {
    const onUmschalten = vi.fn();
    await act(async () =>
      root.render(
        <MantineProvider>
          <StatusUebersicht
            mitglieder={[]}
            kopieren
            gewaehlt={['mitglied']}
            onUmschalten={onUmschalten}
          />
        </MantineProvider>,
      ),
    );
    const kacheln = [...container.querySelectorAll<HTMLButtonElement>('button[aria-pressed]')];
    expect(kacheln.map((k) => k.getAttribute('aria-pressed'))).toContain('true');

    await act(async () => kacheln[0]!.click());
    expect(onUmschalten).toHaveBeenCalledTimes(1);

    const icon = container.querySelector<HTMLButtonElement>(
      'button[aria-label^="E-Mail-Adressen kopieren"]',
    )!;
    expect(kacheln.some((k) => k.contains(icon))).toBe(false);
    await act(async () => icon.click());
    expect(onUmschalten).toHaveBeenCalledTimes(1);
  });
});
