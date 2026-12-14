import { describe, expect, it } from 'vitest';
import {
  artVorschlag,
  csvLesen,
  csvSchreiben,
  datumAusDateiname,
  datumAusText,
  datumVorschlag,
  titelVorschlag,
  zeilenPruefen,
  type ManifestZeile,
} from './protokollArchivImport';

const SHA = 'a'.repeat(64);
const zeile = (z: Partial<ManifestZeile> = {}): ManifestZeile => ({
  datei: 'a.pdf',
  sha256: SHA,
  datum: '2008-03-12',
  art: 'sitzung',
  titel: 'Sitzung',
  seiten: '2',
  textzeichen: '100',
  datum_quelle: 'dateiname',
  hinweis: '',
  ...z,
});

describe('datumAusDateiname', () => {
  it.each([
    ['2008-03-12 Sitzung.pdf', '2008-03-12'],
    ['Protokoll_20080312.pdf', '2008-03-12'],
    ['Protokoll 12.03.2008.pdf', '2008-03-12'],
    ['Protokoll 1.3.2008.pdf', '2008-03-01'],
    ['Protokoll 12.03.08.pdf', '2008-03-12'],
    ['Protokoll 12.03.98.pdf', '1998-03-12'],
  ])('%s', (name, erwartet) => {
    expect(datumAusDateiname(name)?.datum).toBe(erwartet);
  });

  it('rejects invalid dates', () => {
    expect(datumAusDateiname('Protokoll 31.02.2008.pdf')).toBeUndefined();
    expect(datumAusDateiname('2008-13-01.pdf')).toBeUndefined();
    expect(datumAusDateiname('Protokoll.pdf')).toBeUndefined();
  });

  it('does not read digits out of longer numbers', () => {
    expect(datumAusDateiname('Scan 1234567890123.pdf')).toBeUndefined();
  });

  it('skips an invalid date and takes the next valid one', () => {
    expect(datumAusDateiname('31.02.2008 und 28.02.2008.pdf')?.datum).toBe('2008-02-28');
  });
});

describe('datumAusText', () => {
  it('takes the first date after a keyword, not the first date overall', () => {
    const text = 'Gedruckt am 01.01.2020\nProtokoll der Sitzung vom 12.03.2008';
    expect(datumAusText(text)?.datum).toBe('2008-03-12');
  });

  it('falls back to the first date without keyword', () => {
    expect(datumAusText('Irgendwas 05.06.2009 und 07.08.2010')?.datum).toBe('2009-06-05');
  });

  it('returns nothing without a valid date', () => {
    expect(datumAusText('31.02.2008 nichts')).toBeUndefined();
    expect(datumAusText('')).toBeUndefined();
  });

  it('marks the source', () => {
    expect(datumAusText('vom 1.2.2010')?.quelle).toBe('text');
    expect(datumVorschlag('x.pdf', 'vom 1.2.2010')?.quelle).toBe('text');
    expect(datumVorschlag('2009-01-02.pdf', 'vom 1.2.2010')?.quelle).toBe('dateiname');
  });
});

describe('artVorschlag', () => {
  it('detects MV, JHV and Mitgliederversammlung', () => {
    expect(artVorschlag('Protokoll MV 2008.pdf', '')).toBe('mitgliederversammlung');
    expect(artVorschlag('2008_JHV.pdf', '')).toBe('mitgliederversammlung');
    expect(artVorschlag('x.pdf', 'Protokoll der Mitgliederversammlung')).toBe(
      'mitgliederversammlung',
    );
  });

  it('defaults to Sitzung', () => {
    expect(artVorschlag('Sitzung.pdf', 'Protokoll der Sitzung')).toBe('sitzung');
    expect(artVorschlag('Kommversammlung.pdf', '')).toBe('sitzung');
  });
});

describe('titelVorschlag', () => {
  it('is the German kind plus the date', () => {
    const d = datumAusDateiname('2008-03-12.pdf');
    expect(titelVorschlag('sitzung', d)).toBe('Sitzung 12.03.2008');
    expect(titelVorschlag('mitgliederversammlung', datumAusText('vom 5.6.2009'))).toBe(
      'Mitgliederversammlung 05.06.2009',
    );
  });

  it('is the kind alone without a date', () => {
    expect(titelVorschlag('sitzung', undefined)).toBe('Sitzung');
    expect(titelVorschlag('mitgliederversammlung', undefined)).toBe('Mitgliederversammlung');
  });
});

describe('CSV', () => {
  it('writes a BOM and round-trips special characters', () => {
    const zeilen = [
      zeile({ titel: 'Mit "Anführungszeichen"; und Semikolon', hinweis: 'Zeile 1\nZeile 2' }),
      zeile({ sha256: 'b'.repeat(64), titel: 'Ärger, Öl & Übung', datei: 'ü/ä.pdf' }),
    ];
    const csv = csvSchreiben(zeilen);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csvLesen(csv)).toEqual(zeilen);
  });

  it('reads files without BOM and with LF line ends and blank lines', () => {
    const kopf = 'datei;sha256;datum;art;titel;seiten;textzeichen;datum_quelle;hinweis';
    const text = `${kopf}\n a.pdf;${SHA};2008-03-12;sitzung; T ;1;5;;\n\n`;
    const zeilen = csvLesen(text);
    expect(zeilen).toHaveLength(1);
    expect(zeilen[0]).toMatchObject({ datei: 'a.pdf', titel: 'T', hinweis: '' });
  });

  it('rejects a manifest with missing columns', () => {
    expect(() => csvLesen('datei;sha256\na;b')).toThrow(/fehlen Spalten/);
    expect(() => csvLesen('')).toThrow(/leer/);
  });
});

describe('zeilenPruefen', () => {
  it('accepts a valid row', () => {
    expect(zeilenPruefen([zeile()])).toEqual([]);
  });

  it('lists all errors with the CSV line', () => {
    const fehler = zeilenPruefen([
      zeile({ datum: '' }),
      zeile({ sha256: 'b'.repeat(64), datum: '2008-02-31', art: 'x', titel: '' }),
    ]);
    expect(fehler.filter((f) => f.zeile === 3)).toHaveLength(3);
    expect(fehler.find((f) => f.zeile === 2)?.meldung).toMatch(/Datum fehlt/);
  });

  it('rejects rows without text unless --ohne-text', () => {
    expect(zeilenPruefen([zeile({ textzeichen: '0' })])).toHaveLength(1);
    expect(zeilenPruefen([zeile({ textzeichen: '0' })], { ohneText: true })).toEqual([]);
  });

  it('rejects the same sha256 twice', () => {
    const fehler = zeilenPruefen([zeile(), zeile()]);
    expect(fehler).toHaveLength(1);
    expect(fehler[0]).toMatchObject({ zeile: 3 });
  });
});
