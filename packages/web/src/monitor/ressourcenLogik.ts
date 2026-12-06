import {
  anteilAusBildFormat,
  bildFormatAusAnteil,
  bildFormatAusVerhaeltnis,
  formatiereBildFormat,
  kuerzeVerhaeltnis,
  verhaeltnisText,
  type MonitorRessourceDto,
  type MonitorRessourceStatus,
  type Seitenverhaeltnis,
} from '@c4/shared';

// Pure helpers of the resource form and list (ratios of the monitors, side-image slider, filters).

export const STANDARD_VERHAELTNIS: Seitenverhaeltnis = { breite: 16, hoehe: 9 };

export const SLIDER_MIN = 20;
export const SLIDER_MAX = 80;
export const SLIDER_SCHRITT = 5;

/** The distinct ratios of the monitors, the most frequent first (ties: order of appearance); 16:9 without monitors. */
export function monitorVerhaeltnisse(
  monitore: readonly { seitenverhaeltnisBreite: number; seitenverhaeltnisHoehe: number }[],
): Seitenverhaeltnis[] {
  const zaehler = new Map<string, { v: Seitenverhaeltnis; n: number }>();
  for (const m of monitore) {
    const v = kuerzeVerhaeltnis(m.seitenverhaeltnisBreite, m.seitenverhaeltnisHoehe);
    const k = verhaeltnisText(v);
    zaehler.set(k, { v, n: (zaehler.get(k)?.n ?? 0) + 1 });
  }
  // Array.sort is stable, so equal counts keep the order of appearance.
  const liste = [...zaehler.values()].sort((a, b) => b.n - a.n).map((x) => x.v);
  return liste.length > 0 ? liste : [STANDARD_VERHAELTNIS];
}

/** The ratio named by `text` ("16:9"), else the first (most frequent) one. */
export const waehleVerhaeltnis = (
  liste: readonly Seitenverhaeltnis[],
  text: string | null,
): Seitenverhaeltnis => liste.find((v) => verhaeltnisText(v) === text) ?? liste[0]!;

/** Slider position (percent of the long side the image takes) for a side-image format, snapped to 5 and clamped. */
export function sliderAusFormat(format: number, v: Seitenverhaeltnis): number {
  const prozent = anteilAusBildFormat(format, v.breite, v.hoehe) * 100;
  const gerastet = Math.round(prozent / SLIDER_SCHRITT) * SLIDER_SCHRITT;
  return Math.min(SLIDER_MAX, Math.max(SLIDER_MIN, gerastet));
}

/** Side-image format for a slider position on a monitor of ratio `v`. */
export const formatAusSlider = (prozent: number, v: Seitenverhaeltnis): number =>
  bildFormatAusAnteil(prozent / 100, v.breite, v.hoehe);

/** Whole-number width:height fields for a format ("8:9" -> 8 and 9). */
export function felderAusFormat(format: number): { breite: number; hoehe: number } {
  const [b, h] = formatiereBildFormat(format).split(':').map(Number);
  return { breite: b ?? 1, hoehe: h ?? 1 };
}

/** Format from the two fields; null while one of them is empty or not a positive whole number. */
export function formatAusFeldern(breite: number | string, hoehe: number | string): number | null {
  if (typeof breite !== 'number' || typeof hoehe !== 'number') return null;
  if (!Number.isInteger(breite) || !Number.isInteger(hoehe) || breite < 1 || hoehe < 1) return null;
  return bildFormatAusVerhaeltnis(breite, hoehe);
}

/** Whether two formats are the same for the crop (an image cropped to one does not fit the other). */
export const formatGleich = (a: number, b: number): boolean => Math.abs(a - b) < 0.001;

export type StatusFilter = 'offen' | 'alle' | MonitorRessourceStatus;

/** List filter: by type and status (`offen` = everything but expired, the default). */
export function filtereRessourcen(
  liste: readonly MonitorRessourceDto[],
  typId: string | null,
  status: StatusFilter,
): MonitorRessourceDto[] {
  return liste.filter(
    (r) =>
      (!typId || r.typId === typId) &&
      (status === 'alle' || (status === 'offen' ? r.status !== 'abgelaufen' : r.status === status)),
  );
}
