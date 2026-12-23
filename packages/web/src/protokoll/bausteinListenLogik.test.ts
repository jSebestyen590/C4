import { describe, expect, it } from 'vitest';
import type { BeschlussListenDto, WahlListenDto } from '@c4/shared';
import {
  bausteinParam,
  bausteinParamLesen,
  beschlussSuchtext,
  beschlussText,
  entscheidungText,
  filtereListe,
  wahlSuchtext,
} from './bausteinListenLogik';

const basis: BeschlussListenDto = {
  protokollId: 'p1',
  sitzungDatum: '2026-01-02',
  sitzungTitel: 'Sitzung Süd',
  bausteinId: 'b1',
  art: 'abstimmung',
  titel: 'Neue Kühlschränke',
  person: null,
  personName: null,
  entscheidung: 'angenommen',
  optionen: [],
};
const person = {
  sub: 's',
  username: 'anna',
  vorname: 'Änna',
  nachname: 'Groß',
  status: 'aktiv',
  anrede: 'f',
} as unknown as BeschlussListenDto['person'];

describe('Beschluss-Texte', () => {
  it('Aufnahme, Austritt, Fallbacks', () => {
    expect(beschlussText({ ...basis, art: 'aufnahme', person })).toBe('Aufnahme von anna');
    expect(beschlussText({ ...basis, art: 'austritt', personName: 'Max' })).toBe(
      'Ehrenmitgliedschaft von Max',
    );
    expect(beschlussText({ ...basis, art: 'aufnahme' })).toBe('Aufnahme von Person offen');
    expect(beschlussText(basis)).toBe('Neue Kühlschränke');
  });
  it('Entscheidung', () => {
    expect(entscheidungText(basis)).toBe('Angenommen');
    expect(entscheidungText({ ...basis, entscheidung: 'abgelehnt' })).toBe('Abgelehnt');
    expect(entscheidungText({ ...basis, entscheidung: null })).toBe('Offen');
    expect(entscheidungText({ ...basis, art: 'auswahl', optionen: ['A', 'B'] })).toBe(
      'Ergebnis: A, B',
    );
    expect(entscheidungText({ ...basis, art: 'auswahl', entscheidung: null })).toBe('Offen');
  });
});

describe('filtereListe', () => {
  const liste = [basis, { ...basis, bausteinId: 'b2', titel: 'Fest', person }];
  it('ignoriert Groß-/Kleinschreibung und Umlaute', () => {
    expect(filtereListe(liste, 'KUHLSCHRANKE', beschlussSuchtext)).toHaveLength(1);
    expect(filtereListe(liste, 'anna gross', beschlussSuchtext)).toHaveLength(1);
    expect(filtereListe(liste, 'angenommen sud', beschlussSuchtext)).toHaveLength(2);
    expect(filtereListe(liste, '  ', beschlussSuchtext)).toHaveLength(2);
    expect(filtereListe(liste, 'xyz', beschlussSuchtext)).toHaveLength(0);
  });
  it('Wahlen', () => {
    const w: WahlListenDto = {
      protokollId: 'p',
      sitzungDatum: '2026-01-01',
      sitzungTitel: 'T',
      bausteinId: 'w',
      posten: 'Kassenwart',
      gewaehlt: [{ person: null, name: 'Frieda Müller' }],
    };
    expect(filtereListe([w], 'muller', wahlSuchtext)).toHaveLength(1);
    expect(filtereListe([w], 'kassen', wahlSuchtext)).toHaveLength(1);
  });
});

describe('baustein-Parameter', () => {
  it('rund', () => {
    expect(bausteinParamLesen(bausteinParam(basis))).toEqual({
      protokollId: 'p1',
      bausteinId: 'b1',
    });
    expect(bausteinParamLesen('x')).toBeNull();
    expect(bausteinParamLesen(null)).toBeNull();
  });
});
