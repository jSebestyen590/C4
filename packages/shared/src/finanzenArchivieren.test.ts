import { describe, expect, it } from 'vitest';
import { archivierenFehler, istSystemKonto, SYSTEM_KONTO_IDS } from './finanzen';
import {
  AUSLAGEN_KONTO_ID,
  FORDERUNGEN_MITGLIEDER_KONTO_ID,
  PFAND_KONTO_ID,
  KASSENDIFFERENZ_KONTO_ID,
  SAFE_KONTO_ID,
  ERLOESE_OFFEN_KONTO_ID,
  FORDERUNGEN_KONTO_ID,
  SUMUP_ERLOES_KONTO_ID,
  SUMUP_GEBUEHREN_KONTO_ID,
  SUMUP_GUTHABEN_KONTO_ID,
  UST_FINANZAMT_KONTO_ID,
} from './index';

describe('SYSTEM_KONTO_IDS', () => {
  it('contains every account constant of the shared package and the Bank, Geldtransit and Eröffnung', () => {
    for (const id of [
      SAFE_KONTO_ID,
      AUSLAGEN_KONTO_ID,
      PFAND_KONTO_ID,
      KASSENDIFFERENZ_KONTO_ID,
      FORDERUNGEN_MITGLIEDER_KONTO_ID,
      FORDERUNGEN_KONTO_ID,
      ERLOESE_OFFEN_KONTO_ID,
      SUMUP_GUTHABEN_KONTO_ID,
      SUMUP_ERLOES_KONTO_ID,
      SUMUP_GEBUEHREN_KONTO_ID,
      UST_FINANZAMT_KONTO_ID,
      'bank',
      'geldtransit',
      'eroeffnung',
    ])
      expect(SYSTEM_KONTO_IDS).toContain(id);
    expect(SYSTEM_KONTO_IDS).toHaveLength(14);
  });
});

describe('archivierenFehler', () => {
  const konto = (rest: Partial<Parameters<typeof archivierenFehler>[0]> = {}) => ({
    id: 'k1',
    name: 'Fach A',
    saldoCent: 0,
    anzahl: new Map<number, number>(),
    ...rest,
  });

  it('allows an empty account', () => {
    expect(archivierenFehler(konto())).toBeNull();
    expect(archivierenFehler(konto({ anzahl: new Map([[100, 0]]) }))).toBeNull();
  });

  it('refuses system accounts', () => {
    expect(istSystemKonto('bank')).toBe(true);
    expect(istSystemKonto('k1')).toBe(false);
    expect(archivierenFehler(konto({ id: 'bank' }))).toBe(
      'Systemkonten kannst du nicht archivieren.',
    );
  });

  it('refuses a balance', () => {
    expect(archivierenFehler(konto({ saldoCent: 1250 }))).toBe(
      'Das Konto „Fach A“ hat noch einen Saldo von 12,50 €. Buche ihn zuerst um.',
    );
    expect(archivierenFehler(konto({ saldoCent: -5 }))).toContain('-0,05 €');
  });

  it('refuses a remaining Stückelung even at balance 0', () => {
    expect(
      archivierenFehler(
        konto({
          anzahl: new Map([
            [200, 1],
            [100, -2],
          ]),
        }),
      ),
    ).toBe('Das Konto „Fach A“ hat noch eine Stückelung. Buche sie zuerst um.');
  });
});
