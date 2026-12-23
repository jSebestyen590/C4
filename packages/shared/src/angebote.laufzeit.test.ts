import { describe, expect, it } from 'vitest';
import { vergleich, type AngebotDto, type MerklisteEintragDto } from './angebote';

const MAERKTE_LISTE = ['selgros', 'globus', 'kaufland', 'hit'] as const;
const PRODUKTE = ['Vollmilch', 'Mineralwasser', 'Orangensaft', 'Spaghetti', 'Butter', 'Cola'];
const MARKEN = ['Weihenstephan', 'Gerolsteiner', 'Barilla', 'Coca-Cola', 'Hohes C', null];

function angebote(n: number): AngebotDto[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `a${i}`,
    markt: MAERKTE_LISTE[i % 4]!,
    marktArtikelId: `art${i}`,
    titel: `${PRODUKTE[i % PRODUKTE.length]} Sorte ${i} ${i % 3 === 0 ? '12 x 1 l' : ''}`.trim(),
    marke: MARKEN[i % MARKEN.length]!,
    mengeText: i % 2 === 0 ? `${(i % 5) + 1} x 0,5 l` : null,
    preisCent: 100 + (i % 300),
    stattPreisCent: null,
    grundpreisCent: 200 + (i % 100),
    grundpreisEinheit: 'l',
    appPreisCent: null,
    appGrundpreisCent: null,
    gebindePreise: [],
    gueltigVon: '2026-12-14',
    gueltigBis: '2026-12-20',
    ean: null,
  }));
}

function eintraege(n: number): MerklisteEintragDto[] {
  return Array.from({ length: n }, (_, i) => ({
    ware: {
      id: `w${i}`,
      name: `${PRODUKTE[i % PRODUKTE.length]} ${i}`,
      aliase: [PRODUKTE[(i + 1) % PRODUKTE.length]!],
      archiviert: false,
      inhalte: i % 2 === 0 ? [{ menge: 0.5, einheit: 'l' as const }] : [],
      standardGebinde:
        i % 2 === 0
          ? {
              anzahl: 6,
              inhalt: { menge: 0.5, einheit: 'l' as const },
              verpackungseinheit: 'flasche' as const,
            }
          : null,
    },
    suchbegriffe: i % 3 === 0 ? [PRODUKTE[i % PRODUKTE.length]!, 'Sorte 1'] : [],
    vergleichen: true,
    zuordnungen: [],
  }));
}

describe('vergleich Laufzeit', () => {
  it('150 Waren x 6000 Angebote bleibt schnell', () => {
    const a = angebote(6000);
    const e = eintraege(150);
    const start = performance.now();
    const ergebnis = vergleich(e, a, '2026-12-17');
    const ms = performance.now() - start;
    console.log(`vergleich: ${Math.round(ms)} ms`);
    expect(ergebnis.length).toBeGreaterThan(0);
    expect(ms).toBeLessThan(2000);
  });
});
