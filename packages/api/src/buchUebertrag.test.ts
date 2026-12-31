import { describe, expect, it } from 'vitest';
import { abrechnungsEintrag, stornoEintrag } from './buch';
import { createFakeBuchStore } from './buch.fake';

async function aufbau() {
  const { store } = createFakeBuchStore();
  const seiteId = await store.seiteAnlegen({ nummer: 1, mitgliedSub: 'm', externName: null }, 'a');
  return { store, seiteId };
}
const daten = (seiteId: string, schluessel = 'k1') => ({
  seiteId,
  betragCent: -1250,
  idempotenzSchluessel: schluessel,
});

describe('uebertragAnlegen', () => {
  it('zählt zum Saldo, ist idempotent und fehlt in der Rangliste', async () => {
    const { store, seiteId } = await aufbau();
    const a = await store.uebertragAnlegen(daten(seiteId), 'a');
    expect(a.neu).toBe(true);
    const b = await store.uebertragAnlegen(daten(seiteId), 'a');
    expect(b).toEqual({ id: a.id, neu: false });
    expect((await store.seite(seiteId))?.saldoCent).toBe(-1250);
    expect(await store.fuerRangliste()).toEqual([]);
    const [e] = await store.verlauf(seiteId);
    expect(e?.row).toMatchObject({ art: 'uebertrag', striche: 0, barCent: 0, abzahlungCent: 0 });
  });

  it('wirft bei unbekannter Seite und bei einem zweiten Anfangssaldo', async () => {
    const { store, seiteId } = await aufbau();
    await expect(store.uebertragAnlegen(daten('x'), 'a')).rejects.toThrow();
    await store.uebertragAnlegen(daten(seiteId), 'a');
    await expect(store.uebertragAnlegen(daten(seiteId, 'k2'), 'a')).rejects.toThrow('Anfangssaldo');
  });

  it('Storno setzt den Saldo zurück, erbt die Art und erlaubt einen neuen', async () => {
    const { store, seiteId } = await aufbau();
    const a = await store.uebertragAnlegen(daten(seiteId), 'a');
    await store.stornieren(a.id, { idempotenzSchluessel: 's1', text: 'falsch' }, 'a');
    expect((await store.seite(seiteId))?.saldoCent).toBe(0);
    const verlauf = await store.verlauf(seiteId);
    expect(verlauf.find((v) => v.row.stornoVon === a.id)?.row.art).toBe('uebertrag');
    expect((await store.uebertragAnlegen(daten(seiteId, 'k2'), 'a')).neu).toBe(true);
  });
});

describe('stornoEintrag', () => {
  it('negiert den Betrag eines normalen Eintrags wie bisher', () => {
    const e = abrechnungsEintrag(
      { seiteId: 's', striche: 3, strichwertCent: 110, barCent: 50, abzahlungCent: 200 },
      'ab',
      'a',
      new Date(),
    );
    const s = stornoEintrag(e, { idempotenzSchluessel: 'k', text: 'x' }, 'a', new Date());
    expect(s.betragCent).toBe(-e.betragCent);
    expect(s.striche).toBe(-3);
    expect(s.art).toBe('eintrag');
  });
});
