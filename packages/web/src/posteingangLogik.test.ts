import { describe, expect, it } from 'vitest';
import {
  abrufText,
  anhangText,
  doppelteNummerText,
  eintragZiel,
  VERWERF_SCHNELLWAHL,
  grundGueltig,
  groesseText,
  kannUebernehmen,
  kannVerwerfen,
  kannWiederOeffnen,
  pruefstufeAnzeige,
  uebernehmenHinweise,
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

  it('offers the Geschäftsbrief quick reason', () => {
    expect(VERWERF_SCHNELLWAHL).toContain('Geschäftsbrief (kein Beleg)');
  });

  it('links booked entries to the Beleg and others to the detail page', () => {
    const pfad = (id: string) => `/b/${id}`;
    expect(
      eintragZiel(
        { id: 'e1', status: 'gebucht', beleg: { id: 'b1', nummer: 'B-2026-0001' } },
        pfad,
      ),
    ).toBe('/b/b1');
    expect(eintragZiel({ id: 'e1', status: 'entwurf', beleg: null }, pfad)).toBe(
      '/finanzen/posteingang/e1',
    );
  });

  it('describes attachments and duplicate numbers', () => {
    expect(anhangText({ anhangNr: 2, anhaengeGesamt: 3 })).toBe('Anhang 2 von 3');
    expect(anhangText({ anhangNr: 1, anhaengeGesamt: 1 })).toBeNull();
    expect(anhangText({ anhangNr: null, anhaengeGesamt: null })).toBeNull();
    expect(doppelteNummerText({ art: 'beleg', belegId: 'b', nummer: 'B-2026-0001' })).toContain(
      'B-2026-0001',
    );
    expect(doppelteNummerText({ art: 'eingang', id: 'x' })).toContain('anderer Eingang');
  });

  it('asks before taking over only when there is something to see', () => {
    expect(uebernehmenHinweise({ doppelteNummer: null, pruefstufe: null })).toEqual([]);
    expect(uebernehmenHinweise({ doppelteNummer: null, pruefstufe: 'ok' })).toEqual([]);
    expect(uebernehmenHinweise({ doppelteNummer: null, pruefstufe: 'warnung' })).toHaveLength(1);
    expect(
      uebernehmenHinweise({
        doppelteNummer: { art: 'eingang', id: 'x' },
        pruefstufe: 'formatfehler',
      }),
    ).toHaveLength(2);
    expect(pruefstufeAnzeige('ok').label).toBe('E-Rechnung geprüft');
  });
});
