import { describe, expect, it } from 'vitest';
import { kennungNormalisieren, rechnungsstellerFinden } from './rechnungssteller';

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

  it('ignoriert archivierte und unbekannte', () => {
    expect(rechnungsstellerFinden(liste, verkaeufer('Alt GmbH', 'DE111111111'))).toBeNull();
    expect(rechnungsstellerFinden(liste, verkaeufer('Neu', 'DE999999999'))).toBeNull();
    expect(rechnungsstellerFinden(liste, verkaeufer(null, null))).toBeNull();
  });
});
