import { describe, expect, it, vi } from 'vitest';
import { aktiviertText, meldeMitgliedAktiviert } from './mitgliedAktiviertBenachrichtigung';

const basis = {
  sub: 'neu',
  username: 'nina',
  vorname: 'Nina',
  nachname: 'Neu',
  status: 'anwaerter' as const,
  anrede: 'neutral' as const,
};

describe('aktiviertText', () => {
  it('names status in the form of address, prefers the username, falls back to the real name', () => {
    expect(aktiviertText(basis)).toBe('Anwärter:in nina ist jetzt dabei.');
    expect(aktiviertText({ ...basis, anrede: 'weiblich' })).toBe(
      'Anwärterin nina ist jetzt dabei.',
    );
    expect(aktiviertText({ ...basis, username: null, status: 'extern', anrede: 'maennlich' })).toBe(
      'Externer Nina Neu ist jetzt dabei.',
    );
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
      text: 'Anwärter:in nina ist jetzt dabei.',
      url: '/app/mitglieder/nina',
      dedupeSchluessel: 'mitglied-aktiviert:neu',
    });
  });
});
