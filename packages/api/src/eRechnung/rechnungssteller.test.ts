import { describe, expect, it } from 'vitest';
import { kennungNormalisieren, rechnungsstellerFinden, verkaeuferGleich } from './rechnungssteller';

const r = (
  id: string,
  name: string,
  ustId: string | null,
  steuernummer: string | null,
  archiviert = false,
) => ({
  id,
  name,
  archiviert,
  ustId,
  steuernummer,
});
const verkaeufer = (
  name: string | null,
  ustIdNr: string | null,
  steuernummer: string | null = null,
) => ({
  name,
  ustIdNr,
  steuernummer,
});

describe('rechnungsstellerFinden', () => {
  const liste = [
    r('a', 'Metro Deutschland GmbH', 'DE 812 526 204', null),
    r('b', 'Getränke Müller', null, '231/123/45678'),
    r('c', 'Alt GmbH', 'DE111111111', null, true),
  ];

  it('normalisiert Kennungen', () => {
    expect(kennungNormalisieren(' de 812-526 204 ')).toBe('DE812526204');
    expect(kennungNormalisieren(null)).toBe('');
  });

  it('findet zuerst per USt-IdNr., auch mit anderen Leerzeichen und Kleinschreibung', () => {
    expect(rechnungsstellerFinden(liste, verkaeufer('Anderer Name', 'de812526204'))?.id).toBe('a');
  });

  it('findet sonst per Steuernummer, sonst per Name ohne Groß-/Kleinschreibung', () => {
    expect(rechnungsstellerFinden(liste, verkaeufer('X', null, '231/123/45678'))?.id).toBe('b');
    expect(rechnungsstellerFinden(liste, verkaeufer('GETRÄNKE müller', null))?.id).toBe('b');
  });

  it('findet archivierte nur ohne aktiven Treffer und markiert sie', () => {
    expect(rechnungsstellerFinden(liste, verkaeufer('Alt GmbH', 'DE111111111'))).toEqual({
      id: 'c',
      name: 'Alt GmbH',
      archiviert: true,
    });
    const doppelt = [
      r('x', 'Alt GmbH', 'DE111111111', null, true),
      r('y', 'Neu GmbH', 'DE111111111', null),
    ];
    expect(rechnungsstellerFinden(doppelt, verkaeufer('Alt GmbH', 'DE111111111'))?.id).toBe('y');
  });

  it('ignoriert unbekannte', () => {
    expect(rechnungsstellerFinden(liste, verkaeufer('Neu', 'DE999999999'))).toBeNull();
    expect(rechnungsstellerFinden(liste, verkaeufer(null, null))).toBeNull();
  });
});

describe('verkaeuferGleich', () => {
  const partei = (name: string, ustIdNr: string | null, steuernummer: string | null) => ({
    name,
    ustIdNr,
    steuernummer,
  });
  it('matches by USt-IdNr., Steuernummer or normalised name', () => {
    expect(verkaeuferGleich(partei('A', 'DE 123', null), partei('B', 'de123', null))).toBe(true);
    expect(verkaeuferGleich(partei('A', null, '12/345'), partei('B', null, '12345'))).toBe(true);
    expect(
      verkaeuferGleich(partei(' Muster  GmbH', null, null), partei('muster gmbh', null, null)),
    ).toBe(true);
    expect(verkaeuferGleich(partei('A', 'DE1', null), partei('B', 'DE2', null))).toBe(false);
    expect(verkaeuferGleich(partei('', null, null), partei('', null, null))).toBe(false);
  });
});
