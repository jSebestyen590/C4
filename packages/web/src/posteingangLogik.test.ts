import { describe, expect, it } from 'vitest';
import {
  abrufText,
  grundGueltig,
  groesseText,
  kannUebernehmen,
  kannVerwerfen,
  kannWiederOeffnen,
  pruefstufeAnzeige,
} from './posteingangLogik';

describe('posteingangLogik', () => {
  it('requires a reason of 1 to 500 characters', () => {
    expect(grundGueltig('   ')).toBe(false);
    expect(grundGueltig('Doppelt')).toBe(true);
    expect(grundGueltig('x'.repeat(501))).toBe(false);
  });

  it('allows the actions by status', () => {
    expect(kannUebernehmen({ status: 'eingegangen', hatDatei: true })).toBe(true);
    expect(kannUebernehmen({ status: 'eingegangen', hatDatei: false })).toBe(false);
    expect(kannUebernehmen({ status: 'verworfen', hatDatei: true })).toBe(false);
    expect(kannVerwerfen({ status: 'entwurf' })).toBe(true);
    expect(kannVerwerfen({ status: 'verworfen' })).toBe(false);
    expect(kannWiederOeffnen({ status: 'verworfen' })).toBe(true);
    expect(kannWiederOeffnen({ status: 'eingegangen' })).toBe(false);
  });

  it('labels the check result', () => {
    expect(pruefstufeAnzeige('ok').color).toBe('green');
    expect(pruefstufeAnzeige('formatfehler').label).toBe('Formatfehler');
  });

  it('formats sizes and the fetch result', () => {
    expect(groesseText(12)).toBe('12 B');
    expect(groesseText(2048)).toBe('2 KB');
    expect(groesseText(1.5 * 1024 * 1024)).toBe('1,5 MB');
    expect(abrufText(1, 0)).toBe('1 neuer Eingang');
    expect(abrufText(0, 2)).toBe('0 neue Eingänge, 2 Dubletten übersprungen');
  });
});
