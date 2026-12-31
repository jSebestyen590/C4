import { MantineProvider } from '@mantine/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EinreichungDto, MeineAuslagenDto } from '@c4/shared';
import { auslagenSaetze, EinreichungKarte, MeineAuslagenKarte } from './MeineBelegePage';

const breit = vi.hoisted(() => ({ wert: false }));
vi.mock('../useBreit', () => ({ useBreit: () => breit.wert }));

const e = (extra: Partial<EinreichungDto> = {}): EinreichungDto => ({
  id: 'e1',
  status: 'eingereicht',
  belegdatum: '2026-11-18',
  betragCent: 1234,
  rechnungssteller: 'Metro',
  notiz: null,
  verworfenGrund: null,
  belegNummer: null,
  eingereichtAm: '2026-11-19T10:00:00Z',
  gebuchtCent: null,
  gebuchtVonAnrede: null,
  ...extra,
});

const html = (x: EinreichungDto) =>
  renderToStaticMarkup(
    <MantineProvider>
      <MemoryRouter>
        <EinreichungKarte e={x} />
      </MemoryRouter>
    </MantineProvider>,
  );

describe('EinreichungKarte', () => {
  it('shows date, Rechnungssteller, amount and status as a link', () => {
    const h = html(e());
    expect(h).toContain('Metro');
    expect(h).toContain('18.11.2026');
    expect(h).toContain('Eingereicht');
    expect(h).toContain('href="/belege/e1"');
  });

  it('shows the reason when rejected and the number when booked', () => {
    expect(html(e({ status: 'verworfen', verworfenGrund: 'Unleserlich' }))).toContain(
      'Grund: Unleserlich',
    );
    expect(html(e({ status: 'gebucht', belegNummer: 'B-12' }))).toContain('B-12');
  });
});

describe('EinreichungKarte correction', () => {
  it('shows a booked sum that differs from the submitted one, gendered', () => {
    const h = html(
      e({ status: 'gebucht', betragCent: 23456, gebuchtCent: 25180, gebuchtVonAnrede: 'weiblich' }),
    );
    expect(h).toContain('Von der Finanzerin gebucht: 251,80');
    expect(html(e({ status: 'gebucht', gebuchtCent: 1234 }))).not.toContain('gebucht:');
  });
});

describe('MeineAuslagenKarte', () => {
  const a = (extra: Partial<MeineAuslagenDto> = {}): MeineAuslagenDto => ({
    offenCent: 2500,
    offenAnzahl: 2,
    aeltesteOffen: { belegdatum: '2026-11-01', tage: 30 },
    jahr: {
      jahr: 2026,
      summeCent: 10000,
      erstattetCent: 7500,
      verzoegerungEinreichung: null,
      verzoegerungBeleg: 12.5,
    },
    ...extra,
  });
  const render = (x: MeineAuslagenDto | null, liste: EinreichungDto[] = []) =>
    renderToStaticMarkup(
      <MantineProvider>
        <MeineAuslagenKarte a={x} einreichungen={liste} />
      </MantineProvider>,
    );
  // The figures are asserted in the desktop layout, where they are always shown.
  beforeEach(() => {
    breit.wert = true;
  });

  it('shows the figures without a button from sm on', () => {
    const h = render(a());
    expect(h).toContain('Ausgelegt 2026');
    expect(h).not.toContain('Kennzahlen anzeigen');
  });

  it('shows open, year figures and the fallback delay', () => {
    const h = render(a());
    expect(h).toContain('Offen');
    expect(h).toContain('älteste gebuchte seit 30 Tage');
    expect(h).toContain('Ausgelegt 2026');
    expect(h).toContain('12,5 Tage');
  });

  it('adds the submissions not booked yet', () => {
    const h = render(a(), [e({ betragCent: 12300 }), e({ status: 'gebucht', betragCent: 999 })]);
    expect(h).toMatch(/Gebucht:<\/p>.*?25,00\s€/);
    expect(h).toMatch(/Eingereicht:<\/p>.*?123,00\s€/);
    expect(h).toContain('3 Belege');
    expect(render(null, [e()])).toMatch(/Eingereicht:<\/p>.*?12,34\s€/);
  });

  it('starts with the sentence and keeps the figures collapsed on phones', () => {
    breit.wert = false;
    const h = render(a(), [e({ betragCent: 1230 })]);
    expect(h).toMatch(/Du bekommst noch 25,00\s€ zurück\./);
    expect(h).toMatch(/Dazu 1 eingereichter Beleg über 12,30\s€, der noch geprüft wird\./);
    expect(h).toContain('Kennzahlen anzeigen');
    expect(h).toContain('aria-expanded="false"');
    expect(h).not.toContain('Ausgelegt 2026');
  });

  it('words the open sum and the submissions not booked yet', () => {
    const text = (...x: Parameters<typeof auslagenSaetze>) => {
      const s = auslagenSaetze(...x);
      return [s.satz, s.zusatz].map((t) => t?.replace(/\s/g, ' ') ?? null);
    };
    expect(text(6490, 2, 1230)).toEqual([
      'Du bekommst noch 64,90 € zurück.',
      'Dazu 2 eingereichte Belege über 12,30 €, die noch geprüft werden.',
    ]);
    expect(text(-500, 0, 0)).toEqual(['Du schuldest dem Verein noch 5,00 €.', null]);
    expect(text(0, 0, 0)).toEqual(['Für dich ist gerade nichts offen.', null]);
    expect(text(0, 1, 1230)).toEqual([
      '1 eingereichter Beleg über 12,30 € wird noch geprüft.',
      null,
    ]);
    expect(text(0, 2, 1230)).toEqual([
      '2 eingereichte Belege über 12,30 € werden noch geprüft.',
      null,
    ]);
  });

  it('says "Du schuldest" for a negative open sum', () => {
    expect(render(a({ offenCent: -500 }))).toContain('Du schuldest');
  });
});
