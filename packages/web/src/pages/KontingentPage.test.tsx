// @vitest-environment jsdom
import { MantineProvider } from '@mantine/core';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KontingentDetailDto, KontingentEintragDto } from '@c4/shared';
import { AbschlussModal, Verlaufsliste } from './KontingentPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mutate = vi.fn();
vi.mock('@tanstack/react-query', async (original) => ({
  ...(await original<typeof import('@tanstack/react-query')>()),
  useMutation: () => ({ mutate, isPending: false, isError: false, reset: () => undefined }),
  useQueryClient: () => ({ invalidateQueries: () => Promise.resolve() }),
}));
vi.mock('../api', () => ({ useApi: () => ({}), unwrap: () => null }));
vi.mock('../auth', () => ({ useAuth: () => ({ can: () => true }) }));

window.matchMedia = (query) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }) as unknown as MediaQueryList;
window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let ziel: HTMLDivElement;
let root: Root;
beforeEach(() => {
  mutate.mockClear();
  ziel = document.body.appendChild(document.createElement('div'));
  root = createRoot(ziel);
});
afterEach(() => {
  act(() => root.unmount());
  ziel.remove();
});

const zeige = (inhalt: ReactNode) =>
  act(() =>
    root.render(
      <MantineProvider env="test">
        <MemoryRouter>{inhalt}</MemoryRouter>
      </MantineProvider>,
    ),
  );

const knopf = (text: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === text);
const klick = (text: string) => act(() => knopf(text)!.click());

const kontingent = (rest: number, extra: Partial<KontingentDetailDto> = {}) =>
  ({
    id: 'k1',
    art: 'vorauszahlung',
    mitglied: null,
    externName: 'Gast',
    stand: { restCent: rest, verbrauchtCent: 0, eingezahltCent: rest, abschluss: null },
    eintraege: [],
    abschluesse: [],
    ...extra,
  }) as unknown as KontingentDetailDto;

const modal = (k: KontingentDetailDto) => <AbschlussModal k={k} onClose={() => undefined} />;

describe('AbschlussModal', () => {
  it('closes over 0,00 € without a second question', () => {
    zeige(modal(kontingent(0)));
    expect(document.body.textContent).toContain('Es ist kein Rest übrig.');
    expect(knopf('Weiter')).toBeUndefined();
    klick('Abschließen');
    expect(mutate).toHaveBeenCalledTimes(1);
  });

  it('asks again as soon as there is an amount', () => {
    zeige(modal(kontingent(0)));
    zeige(modal(kontingent(600)));
    expect(knopf('Abschließen')).toBeUndefined();
    klick('Weiter');
    expect(document.body.textContent).toContain('6,00 € bar aus der Eventkasse an Gast');
    expect(mutate).not.toHaveBeenCalled();
    // The Rest is gone while the question is open: no question over 0,00 €.
    zeige(modal(kontingent(0)));
    expect(document.body.textContent).not.toContain('bar aus der Eventkasse');
    expect(knopf('Abschließen')).toBeDefined();
  });
});

describe('Verlaufsliste', () => {
  const liste = (anzahl: number) => (
    <Verlaufsliste
      k={kontingent(0, {
        eintraege: Array.from(
          { length: anzahl },
          (_, i) =>
            ({
              id: `e${i}`,
              typ: 'verbrauch',
              betragCent: 100,
              formel: `Strich ${i}.`,
              stornoVon: null,
              storniert: false,
              erstelltVon: null,
              erstelltAm: `2026-12-30T18:${String(59 - i).padStart(2, '0')}:00Z`,
            }) as KontingentEintragDto,
        ),
      })}
      gesperrt={false}
      rechnungsentwurf={false}
      onStorno={() => undefined}
    />
  );

  it('shows the latest 10 until expanded', () => {
    zeige(liste(12));
    expect(ziel.textContent).toContain('Strich 9.');
    expect(ziel.textContent).not.toContain('Strich 10.');
    klick('Alle 12 Einträge anzeigen');
    expect(ziel.textContent).toContain('Strich 11.');
    klick('Weniger anzeigen');
    expect(ziel.textContent).not.toContain('Strich 10.');
  });

  it('has no button up to 10 entries', () => {
    zeige(liste(10));
    expect(knopf('Alle 10 Einträge anzeigen')).toBeUndefined();
  });
});
