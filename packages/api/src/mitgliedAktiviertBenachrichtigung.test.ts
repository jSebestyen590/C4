import { describe, expect, it, vi } from 'vitest';
import { aktiviertText, meldeMitgliedAktiviert } from './mitgliedAktiviertBenachrichtigung';

const basis = { sub: 'neu', username: 'nina', vorname: 'Nina', nachname: 'Neu' };

describe('aktiviertText', () => {
  it('prefers the username, falls back to the real name', () => {
    expect(aktiviertText(basis)).toBe('nina ist jetzt dabei.');
    expect(aktiviertText({ ...basis, username: null })).toBe('Nina Neu ist jetzt dabei.');
  });
});

describe('meldeMitgliedAktiviert', () => {
  it('sends to everyone except the new member, once per member', async () => {
    const senden = vi.fn(async () => 1);
    await meldeMitgliedAktiviert({ senden }, basis);
    expect(senden).toHaveBeenCalledWith({
      subs: 'alle',
      ausser: ['neu'],
      art: 'mitglieder.aktiviert',
      titel: 'Neues Mitglied',
      text: 'nina ist jetzt dabei.',
      url: '/app/mitglieder/nina',
      dedupeSchluessel: 'mitglied-aktiviert:neu',
    });
  });
});
