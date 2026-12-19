import { describe, expect, it } from 'vitest';
import { versandZiel } from './rechnungsversandZiel';

describe('versandZiel', () => {
  it('sends to the entered addresses only in prod', () => {
    expect(versandZiel('prod', 'p@x.de', ['a@x.de'], ['c@x.de'])).toEqual({
      an: ['a@x.de'],
      cc: ['c@x.de'],
      umgeleitetAn: null,
    });
  });

  it.each(['dev', undefined, '', 'Prod'])('redirects for %s', (umgebung) => {
    expect(versandZiel(umgebung, 'p@x.de', ['a@x.de'], ['c@x.de'])).toEqual({
      an: ['p@x.de'],
      cc: [],
      umgeleitetAn: ['a@x.de', 'c@x.de'],
    });
  });
});
