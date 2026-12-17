import {
  MAERKTE,
  formatEuro,
  formatInhalt,
  gebindePackung,
  wirksamerGrundpreis,
  wirksamerPreis,
  heuteBerlin,
  marktVon,
  VERPACKUNGSEINHEIT_LABELS,
  type AbrufStandDto,
  type AngebotDto,
  type AngebotGebindePreis,
  type StandardGebinde,
} from '@c4/shared';
import { formatDatumZeit, formatTagKurz } from './datum';

export const angeboteKeys = {
  alle: ['angebote'] as const,
  vergleich: ['angebote', 'vergleich'] as const,
  suche: (q: string, maerkte: string[]) => ['angebote', 'suche', q, maerkte] as const,
  merkliste: ['angebote', 'merkliste'] as const,
  treffer: (wareId: string | undefined) => ['angebote', 'treffer', wareId] as const,
};

/** Active markets, in the order of `MAERKTE`. */
export const AKTIVE_MAERKTE = MAERKTE.filter((m) => m.aktiv);

/** An offer older than this many days without a successful fetch is flagged as outdated. */
const VERALTET_TAGE = 2;

/** `7,92 €/kg` (Grundpreis) or null when the offer has none. */
export function grundpreisText(
  a: Pick<
    AngebotDto,
    'preisCent' | 'appPreisCent' | 'grundpreisCent' | 'appGrundpreisCent' | 'grundpreisEinheit'
  >,
): string | null {
  const cent = wirksamerGrundpreis(a);
  if (cent === null || a.grundpreisEinheit === null) return null;
  return `${formatEuro(cent)}/${a.grundpreisEinheit === 'stk' ? 'Stk.' : a.grundpreisEinheit}`;
}

/** Validity period: `Mo 14.12.–Sa 19.12.`, `ab Mo 21.12.`, `bis Sa 19.12.` or null. */
export function gueltigText(a: Pick<AngebotDto, 'gueltigVon' | 'gueltigBis'>): string | null {
  const { gueltigVon: von, gueltigBis: bis } = a;
  if (von && bis)
    return von === bis ? formatTagKurz(von) : `${formatTagKurz(von)}–${formatTagKurz(bis)}`;
  if (von) return `ab ${formatTagKurz(von)}`;
  if (bis) return `bis ${formatTagKurz(bis)}`;
  return null;
}

/** `Ab Mo 21.12.` when the offer only starts in the future, else null. */
export const beginntSpaeterText = (a: Pick<AngebotDto, 'gueltigVon'>, heute = heuteBerlin()) =>
  a.gueltigVon && a.gueltigVon > heute ? `Ab ${formatTagKurz(a.gueltigVon)}` : null;

/** `Selgros · Stand 16.12., 06:02` */
export function standText(s: AbrufStandDto): string {
  const name = marktVon(s.markt).label;
  return s.letzterErfolgAm
    ? `${name} · Stand ${formatDatumZeit(s.letzterErfolgAm, 'ohneJahr').replace(' ', ', ')}`
    : `${name} · noch nie abgerufen`;
}

/** Whether the data of a market is outdated: last fetch failed or the last success is older than two days. */
export function standVeraltet(s: AbrufStandDto, jetzt = Date.now()): boolean {
  if (s.letzter?.status === 'fehler') return true;
  if (!s.letzterErfolgAm) return s.letzter !== null;
  return jetzt - new Date(s.letzterErfolgAm).getTime() > VERALTET_TAGE * 24 * 3600 * 1000;
}

/** `12 × 1 l Kasten` */
export const standardGebindeText = (g: StandardGebinde) =>
  `${g.anzahl} × ${formatInhalt(g.inhalt)} ${VERPACKUNGSEINHEIT_LABELS[g.verpackungseinheit].einzahl}`;

/** `11,28 € je Kasten`; `≈ 9,96 € je Kasten` when scaled by the (rounded) Grundpreis */
export const gebindePreisText = (p: AngebotGebindePreis, g: StandardGebinde) =>
  `${p.quelle === 'grundpreis' ? '≈ ' : ''}${formatEuro(p.cent)} je ${VERPACKUNGSEINHEIT_LABELS[g.verpackungseinheit].einzahl}`;

/** Where a Gebindepreis comes from: `hochgerechnet aus 0,94 € je 1 l`, `aus 0,83 €/l`; null when the offer is the Gebinde. */
export function gebindeHerkunftText(
  a: Pick<
    AngebotDto,
    | 'titel'
    | 'mengeText'
    | 'preisCent'
    | 'appPreisCent'
    | 'grundpreisCent'
    | 'appGrundpreisCent'
    | 'grundpreisEinheit'
  >,
  p: AngebotGebindePreis,
  g: StandardGebinde,
): string | null {
  if (p.quelle === 'gebinde') return null;
  if (p.quelle === 'grundpreis') return `ca. aus ${grundpreisText(a)}`;
  const packung = gebindePackung(a, g);
  if (!packung) return null;
  const je = `${packung.anzahl > 1 ? `${packung.anzahl} × ` : ''}${formatInhalt(packung.inhalt)}`;
  return `hochgerechnet aus ${formatEuro(wirksamerPreis(a))} je ${je}`;
}
