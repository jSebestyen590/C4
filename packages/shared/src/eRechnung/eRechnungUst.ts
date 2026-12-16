import {
  belegBerechnen,
  belegVereinsPosten,
  istEigenbeleg,
  type BelegEntwurfDaten,
  type BelegRechnung,
} from '../belege';
import { E_RECHNUNG_TYP_GUTSCHRIFT, type ERechnung } from './eRechnungTypen';
import { privatanteilBerechnen } from './eRechnungPrivat';

export interface UstAbweichung {
  /** Basis points */
  satz: number;
  /** Tax per the Beleg: club items (with corrections) plus the private part. */
  belegCent: number;
  /** Tax per the e-invoice (BT-117), negative for a Gutschrift. */
  eRechnungCent: number;
}

/**
 * Tax per tax rate of the draft compared with the tax breakdown of the e-invoice. Beleg side: tax of the
 * club items (`belegBerechnen`, incl. corrections) plus the tax of the private positions
 * (`privatanteilBerechnen`); e-invoice side: the sum of `steuerCent` per rate (negative for a Gutschrift,
 * as in `eRechnungVorbelegung`). Returns only the rates that differ, highest rate first. An Eigenbeleg has
 * no Vorsteuer: no check.
 */
export function ustAbweichungen(
  modell: ERechnung,
  daten: BelegEntwurfDaten & Pick<BelegRechnung, 'eigenbeleg'>,
): UstAbweichung[] {
  if (istEigenbeleg(daten)) return [];
  const vorzeichen = modell.typ === E_RECHNUNG_TYP_GUTSCHRIFT ? -1 : 1;
  const beleg = new Map<number, number>();
  const soll = new Map<number, number>();
  const add = (m: Map<number, number>, satz: number, cent: number) =>
    m.set(satz, (m.get(satz) ?? 0) + cent);
  for (const s of belegBerechnen(belegVereinsPosten(daten)).jeSteuersatz)
    add(beleg, s.satz, s.steuer);
  const privat = [...new Set(daten.privat?.positionen ?? [])];
  for (const s of privatanteilBerechnen(modell, privat).jeSteuersatz)
    add(beleg, s.satz, vorzeichen * s.steuerCent);
  for (const s of modell.steuern) add(soll, s.steuersatz, vorzeichen * s.steuerCent);
  return [...new Set([...beleg.keys(), ...soll.keys()])]
    .sort((a, b) => b - a)
    .map((satz) => ({ satz, belegCent: beleg.get(satz) ?? 0, eRechnungCent: soll.get(satz) ?? 0 }))
    .filter((x) => x.belegCent !== x.eRechnungCent);
}
