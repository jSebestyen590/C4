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
  const render = (x: MeineAuslagenDto) =>
    renderToStaticMarkup(
      <MantineProvider>
        <MeineAuslagenKarte a={x} />
      </MantineProvider>,
    );

  it('shows open, year figures and the fallback delay', () => {
    const h = render(a());
    expect(h).toContain('Offen');
    expect(h).toContain('älteste seit 30 Tage');
    expect(h).toContain('Ausgelegt 2026');
    expect(h).toContain('12,5 Tage');
  });

  it('says "Du schuldest" for a negative open sum', () => {
    expect(render(a({ offenCent: -500 }))).toContain('Du schuldest');
  });
});
