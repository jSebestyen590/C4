import { describe, expect, it } from 'vitest';
import {
  KONTINGENT_NEULADEN_MS,
  kontingentNeuladenIntervall,
  kontingentStandAnzeige,
} from './kontingentDaten';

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

describe('kontingentNeuladenIntervall', () => {
  const offen = { stand: { restCent: 600, verbrauchtCent: 400, abschluss: null } };
  it('reloads every 10 s while open', () => {
    expect(kontingentNeuladenIntervall(offen, false)).toBe(KONTINGENT_NEULADEN_MS);
    expect(KONTINGENT_NEULADEN_MS).toBe(10_000);
  });
  it('pauses while own taps are queued', () => {
    expect(kontingentNeuladenIntervall(offen, true)).toBe(false);
  });
  it('stops after a valid Abschluss', () => {
    const abgeschlossen = {
      stand: { ...offen.stand, abschluss: { art: 'bar_bezahlt' as const, betragCent: 400 } },
    };
    expect(kontingentNeuladenIntervall(abgeschlossen, false)).toBe(false);
  });
  it('reloads before the first data arrived', () => {
    expect(kontingentNeuladenIntervall(undefined, false)).toBe(KONTINGENT_NEULADEN_MS);
  });
});
