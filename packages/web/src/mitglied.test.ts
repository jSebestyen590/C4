import { describe, expect, it } from 'vitest';
import { anzeigename, mitgliedName } from './mitglied';

const leer = { username: null, vorname: '', nachname: '', email: null };

describe('mitgliedName', () => {
  it('prefers the username, then the full name', () => {
    expect(mitgliedName({ ...leer, username: 'otto', vorname: 'Otto' })).toBe('otto');
    expect(mitgliedName({ ...leer, vorname: 'Otto', nachname: 'N' })).toBe('Otto N');
  });

  it('falls back to "Ohne Namen"', () => {
    expect(mitgliedName(leer)).toBe('Ohne Namen');
  });
});

describe('anzeigename', () => {
  it('uses the email before "Ohne Namen"', () => {
    expect(anzeigename({ ...leer, email: 'a@b.de' })).toBe('a@b.de');
    expect(anzeigename(leer)).toBe('Ohne Namen');
  });
});
