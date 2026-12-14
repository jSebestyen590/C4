import { MantineProvider } from '@mantine/core';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { EinreichungDto, MeineAuslagenDto } from '@c4/shared';
import { EinreichungKarte, MeineAuslagenKarte } from './MeineBelegePage';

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

  it('says "Du schuldest" for a negative open sum', () => {
    expect(render(a({ offenCent: -500 }))).toContain('Du schuldest');
  });
});
