import { describe, expect, it } from 'vitest';
import { kontingentStandAnzeige } from './kontingentDaten';

const stand = { restCent: 600, verbrauchtCent: 400, abschluss: null };

describe('kontingentStandAnzeige', () => {
  it('shows the Rest of an open Vorauszahlung', () => {
    expect(kontingentStandAnzeige({ art: 'vorauszahlung', stand })).toEqual({
      label: 'Rest',
      cent: 600,
      ausgezahltCent: null,
    });
  });
  it('shows Rest 0 and the paid-out amount after „Rest ausgezahlt“', () => {
    const abschluss = { art: 'rest_ausgezahlt' as const, betragCent: 600 };
    expect(
      kontingentStandAnzeige({ art: 'vorauszahlung', stand: { ...stand, abschluss } }),
    ).toEqual({
      label: 'Rest',
      cent: 0,
      ausgezahltCent: 600,
    });
  });
  it('shows the Summe of a Nachträglich-Kontingent', () => {
    expect(kontingentStandAnzeige({ art: 'nachtraeglich', stand })).toEqual({
      label: 'Summe',
      cent: 400,
      ausgezahltCent: null,
    });
  });
});
