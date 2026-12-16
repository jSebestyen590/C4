/** UN/ECE rec. 20 / 21 unit codes as German names: [singular, plural]. */
const EINHEITEN: Record<string, [string, string]> = {
  C62: ['Stück', 'Stück'],
  H87: ['Stück', 'Stück'],
  PCE: ['Stück', 'Stück'],
  EA: ['Stück', 'Stück'],
  KGM: ['Kilogramm', 'Kilogramm'],
  GRM: ['Gramm', 'Gramm'],
  LTR: ['Liter', 'Liter'],
  MLT: ['Milliliter', 'Milliliter'],
  MTR: ['Meter', 'Meter'],
  HUR: ['Stunde', 'Stunden'],
  DAY: ['Tag', 'Tage'],
  MON: ['Monat', 'Monate'],
  XPP: ['Packung', 'Packungen'],
  XBX: ['Karton', 'Kartons'],
  XCR: ['Kasten', 'Kästen'],
  XBO: ['Flasche', 'Flaschen'],
  XBC: ['Kasten', 'Kästen'],
  XPK: ['Packung', 'Packungen'],
  XPA: ['Päckchen', 'Päckchen'],
  XSA: ['Sack', 'Säcke'],
  XBG: ['Beutel', 'Beutel'],
  XRO: ['Rolle', 'Rollen'],
  XCT: ['Karton', 'Kartons'],
  XCS: ['Kiste', 'Kisten'],
  XCX: ['Dose', 'Dosen'],
  XTN: ['Dose', 'Dosen'],
  XBJ: ['Eimer', 'Eimer'],
  XJR: ['Glas', 'Gläser'],
  XKG: ['Fass', 'Fässer'],
  XBA: ['Fass', 'Fässer'],
  XTU: ['Tube', 'Tuben'],
  XPX: ['Palette', 'Paletten'],
  XBE: ['Bündel', 'Bündel'],
  KMT: ['Kilometer', 'Kilometer'],
  CMT: ['Zentimeter', 'Zentimeter'],
  MTK: ['Quadratmeter', 'Quadratmeter'],
  MTQ: ['Kubikmeter', 'Kubikmeter'],
  MIN: ['Minute', 'Minuten'],
  SET: ['Set', 'Sets'],
  PR: ['Paar', 'Paare'],
  DZN: ['Dutzend', 'Dutzend'],
  LS: ['pauschal', 'pauschal'],
  WEE: ['Woche', 'Wochen'],
  ANN: ['Jahr', 'Jahre'],
};

/** Unit name for the quantity in thousandths: exactly 1 -> singular, otherwise (also 0.5) plural. */
export const einheitText = (code: string | null, mengeMilli: number): string => {
  if (!code) return '';
  const namen = EINHEITEN[code];
  if (!namen) return code;
  return mengeMilli === 1000 ? namen[0] : namen[1];
};
