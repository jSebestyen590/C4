// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { ProtokollDokument, ProtokollListeAntwort } from '@c4/shared';
import {
  ancestorIds,
  eigenerBausteinId,
  startStelleInBaustein,
  jahrBereichAnpassen,
  protokollJahre,
  startStelle,
  stelleWechseln,
  stellenNachMeldung,
  stellenOrte,
  stellenOrtZeile,
  trefferZaehler,
  trefferGesamt,
  gekapptHinweis,
} from './sucheLogik';

describe('protokollJahre', () => {
  it('collects years of closed app protocols and archive entries, newest first, without duplicates', () => {
    const liste = {
      protokolle: [
        { status: 'abgeschlossen', beginn: '2024-03-01T18:00:00Z' },
        { status: 'entwurf', beginn: '2026-03-01T18:00:00Z' },
        { status: 'abgeschlossen', beginn: '2024-05-01T18:00:00Z' },
      ],
      archiv: [{ datum: '2009-01-02' }, { datum: '2015-06-07' }],
    } as unknown as ProtokollListeAntwort;
    expect(protokollJahre(liste)).toEqual(['2024', '2015', '2009']);
  });

  it('keeps years from the URL and ignores invalid ones', () => {
    expect(protokollJahre(undefined, ['2020', 'x', ''])).toEqual(['2020']);
  });
});

describe('jahrBereichAnpassen', () => {
  it('moves Bis up when Von is set above it', () => {
    expect(jahrBereichAnpassen({ von: '', bis: '2015' }, { von: '2020' })).toEqual({
      von: '2020',
      bis: '2020',
    });
  });
  it('moves Von down when Bis is set below it', () => {
    expect(jahrBereichAnpassen({ von: '2018', bis: '' }, { bis: '2010' })).toEqual({
      von: '2010',
      bis: '2010',
    });
  });
  it('leaves a valid or incomplete range alone and allows clearing', () => {
    expect(jahrBereichAnpassen({ von: '2010', bis: '2020' }, { von: '2012' })).toEqual({
      von: '2012',
      bis: '2020',
    });
    expect(jahrBereichAnpassen({ von: '2010', bis: '2020' }, { bis: '' })).toEqual({
      von: '2010',
      bis: '',
    });
  });
});

describe('startStelle / stelleWechseln', () => {
  it('finds the first hit in the Fundstelle, else 0', () => {
    const stellen = [{ seite: 1 }, { seite: 2 }, { seite: 2 }, { seite: 3 }];
    expect(startStelle(stellen, (s) => s.seite === 2)).toBe(1);
    expect(startStelle(stellen, (s) => s.seite === 9)).toBe(0);
    expect(startStelle([], () => true)).toBe(0);
  });
  it('wraps around at both ends', () => {
    expect(stelleWechseln(0, 3, -1)).toBe(2);
    expect(stelleWechseln(0, 3, 1)).toBe(1);
    expect(stelleWechseln(2, 3, 1)).toBe(0);
    expect(stelleWechseln(0, 1, 1)).toBe(0);
    expect(stelleWechseln(0, 0, 1)).toBe(0);
  });
});

describe('stellenOrte / stellenOrtZeile', () => {
  const inhalt = {
    type: 'doc',
    content: [
      {
        type: 'abschnitt',
        attrs: { art: 'vergangenes' },
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'frei' }] }],
      },
      {
        type: 'abschnitt',
        attrs: { art: 'gegenwaertiges' },
        content: [
          {
            type: 'bausteinThema',
            attrs: { id: 'A', daten: { titel: 'Haushalt' } },
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: 'Haushalt' }] },
              {
                type: 'bausteinThema',
                attrs: { id: 'B', daten: { titel: 'Bier' } },
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bier' }] }],
              },
              {
                type: 'bausteinTodo',
                attrs: { id: 'T', daten: { titel: 'Vorbereiten' } },
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Notiz' }] }],
              },
            ],
          },
        ],
      },
    ],
  } as unknown as ProtokollDokument;
  const titel = { vergangenes: 'Vergangenes', gegenwaertiges: 'Gegenwärtiges' };

  it('builds the path from outside in and falls back to the section', () => {
    const orte = stellenOrte(inhalt, titel);
    expect(orte.get('B')).toEqual({ abschnitt: 'Gegenwärtiges', pfad: ['Haushalt', 'Bier'] });
    expect(stellenOrtZeile(orte, ['B', 'A'])).toBe('Gegenwärtiges · Haushalt → Bier');
    expect(stellenOrtZeile(orte, ['unbekannt', 'A'])).toBe('Gegenwärtiges · Haushalt');
    expect(stellenOrtZeile(orte, ['abschnitt:vergangenes'])).toBe('Vergangenes');
    expect(stellenOrtZeile(orte, ['x'])).toBeUndefined();
  });

  const html =
    '<section data-id="abschnitt:gegenwaertiges"><span data-id="A"></span>' +
    '<div data-baustein-id="A" style="display:contents"><p id="a">Haushalt</p>' +
    '<span data-id="B"></span><div data-baustein-id="B"><p id="b">Bier</p></div></div></section>';

  it('resolves nested Bausteine innermost first (anchor spans are no ancestors)', () => {
    document.body.innerHTML = html;
    expect(ancestorIds(document.getElementById('b')!.firstChild)).toEqual([
      'B',
      'A',
      'abschnitt:gegenwaertiges',
    ]);
    expect(ancestorIds(document.getElementById('a')!.firstChild)).toEqual([
      'A',
      'abschnitt:gegenwaertiges',
    ]);
    const orte = stellenOrte(inhalt, titel);
    expect(stellenOrtZeile(orte, ancestorIds(document.getElementById('b')!.firstChild))).toBe(
      'Gegenwärtiges · Haushalt → Bier',
    );
    expect(eigenerBausteinId(document.getElementById('b')!.firstChild)).toBe('B');
  });

  it('starts at the first hit inside the chosen Baustein', () => {
    document.body.innerHTML = html;
    const mk = (id: string) => {
      const r = document.createRange();
      r.selectNodeContents(document.getElementById(id)!);
      return r;
    };
    const ranges = [mk('a'), mk('b')];
    expect(startStelleInBaustein(ranges, 'B', document.body)).toBe(1);
    expect(startStelleInBaustein(ranges, 'A', document.body)).toBe(0);
    expect(startStelleInBaustein(ranges, undefined, document.body)).toBe(0);
    expect(startStelleInBaustein(ranges, 'X', document.body)).toBe(0);
  });

  // A Todo is a `li` with its id inside the wrapper of the surrounding Baustein (no own wrapper).
  const todoHtml =
    '<section data-id="abschnitt:gegenwaertiges"><span data-id="A"></span>' +
    '<div data-baustein-id="A" style="display:contents"><p id="a">Haushalt</p>' +
    '<ul><span data-id="T"></span><li data-id="T"><p id="t">Notiz</p></li></ul></div></section>' +
    '<div class="pk-dok-kopf"><p id="k">Gäste</p></div>';
  const bereich = (id: string) => {
    const r = document.createRange();
    r.selectNodeContents(document.getElementById(id)!);
    return r;
  };

  it('finds a Todo (li with data-id) as ancestor and names its place', () => {
    document.body.innerHTML = todoHtml;
    const ids = ancestorIds(document.getElementById('t')!.firstChild);
    expect(ids).toEqual(['T', 'A', 'abschnitt:gegenwaertiges']);
    expect(eigenerBausteinId(document.getElementById('t')!.firstChild)).toBe('T');
    expect(stellenOrtZeile(stellenOrte(inhalt, titel), ids)).toBe(
      'Gegenwärtiges · Haushalt → Todo: Vorbereiten',
    );
  });

  it('starts at the first hit inside the Todo, not at hit 1', () => {
    document.body.innerHTML = todoHtml;
    const ranges = [bereich('a'), bereich('t')];
    expect(startStelleInBaustein(ranges, 'T', document.body)).toBe(1);
    expect(startStelleInBaustein(ranges, 'A', document.body)).toBe(0);
  });

  it('starts at the first hit of the section or header without knotenId', () => {
    document.body.innerHTML = todoHtml;
    const ranges = [bereich('k'), bereich('a')];
    expect(startStelleInBaustein(ranges, undefined, document.body, 'Gegenwärtiges')).toBe(1);
    expect(startStelleInBaustein(ranges, undefined, document.body, 'Kopf')).toBe(0);
    expect(startStelleInBaustein(ranges, undefined, document.body, 'Vergangenes')).toBe(0);
  });
});

describe('stellenNachMeldung', () => {
  it('scrolls on the first marking and starts at the start position', () => {
    expect(stellenNachMeldung(0, 5, 2)).toEqual({ aktuell: 2, scrollen: true });
  });
  it('keeps the index (clamped) and does not scroll on re-marking', () => {
    expect(stellenNachMeldung(3, 5, 0, true)).toEqual({ aktuell: 3, scrollen: false });
    expect(stellenNachMeldung(3, 2, 0, true)).toEqual({ aktuell: 1, scrollen: false });
    expect(stellenNachMeldung(3, 0, 0, true)).toEqual({ aktuell: 0, scrollen: false });
  });
});

describe('trefferZaehler', () => {
  it('names loaded of total, or just the total when all are loaded', () => {
    expect(trefferZaehler(20, 312)).toBe('20 von 312 Protokollen');
    expect(trefferZaehler(312, 312)).toBe('312 Protokolle');
    expect(trefferZaehler(1, 1)).toBe('1 Protokoll');
    expect(trefferZaehler(20, 20, false)).toBe('Mehr als 20 Protokolle');
  });

  it('sums the total from the loaded pages', () => {
    const s = (n: number, gesamt: number, gesamtGenau: boolean) => ({
      treffer: Array.from({ length: n }),
      gesamt,
      gesamtGenau,
    });
    expect(trefferGesamt([s(20, 137, true)])).toEqual({ gesamt: 137, genau: true });
    expect(trefferGesamt([s(20, 21, false)])).toEqual({ gesamt: 20, genau: false });
    expect(trefferGesamt([s(20, 21, false), s(5, 5, true)])).toEqual({ gesamt: 25, genau: true });
  });

  it('names the cap in the notice', () => {
    expect(gekapptHinweis('neu')).toContain('neuesten 300');
    expect(gekapptHinweis('alt')).toContain('ältesten 300');
  });
});
