import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import {
  auslagenAuswertung,
  auswertungJahrSchema,
  auswertungJahreSchema,
  auswertungZeitraumSchema,
  auswertungsZeilen,
  einkaufAuswertung,
  euerAuswertung,
  eventEinnahmen,
  eventVerlauf,
  guvAuswertung,
  heuteBerlin,
  jahrGrenzen,
  pfandSaldo,
  ustAuswertung,
  type AuslagenAuswertungDto,
  type EinkaufAuswertungDto,
  type EuerAuswertungDto,
  type EventAuswertungDto,
  type GuvAuswertungDto,
  type UstAuswertungDto,
} from '@c4/shared';
import { type AuthEnv } from '../auth';
import type { RoutenKontext } from './kontext';
import { finanzenMitgliederLaden } from './finanzenMitglieder';

// Auswertungen (docs/finanzen.md „Auswertungen“): the store delivers raw rows, `@c4/shared` calculates.
export const finanzenAuswertungenRoutes = (ctx: RoutenKontext) => {
  const { deps, auth, finanzenLesen } = ctx;

  /**
   * The journal lines of USt, G+V and EÜR. One loader for all three, so they cannot drift apart:
   * Auslagen count with the date of their Erstattung (see `auswertungsZeilen`).
   */
  const zeilenLaden = async (von: string, bis: string) => {
    const [zeilen, auslagen] = await Promise.all([
      deps.finanzen.auswertungZeilen(von, bis),
      deps.finanzen.auswertungAuslagenVerschiebung(von, bis),
    ]);
    return auswertungsZeilen(zeilen, auslagen);
  };

  return new Hono<AuthEnv>()
    .get(
      '/finanzen/auswertungen/ust',
      auth,
      finanzenLesen,
      zValidator('query', auswertungZeitraumSchema),
      async (c) => {
        const { von, bis, intervall } = c.req.valid('query');
        const [zeilen, saetze] = await Promise.all([
          zeilenLaden(von, bis),
          deps.finanzen.auswertungSteuersaetze(),
        ]);
        const dto: UstAuswertungDto = ustAuswertung(zeilen, von, bis, intervall, saetze);
        return c.json(dto);
      },
    )
    .get(
      '/finanzen/auswertungen/guv',
      auth,
      finanzenLesen,
      zValidator('query', auswertungZeitraumSchema),
      async (c) => {
        const { von, bis, intervall, betrag } = c.req.valid('query');
        const [zeilen, konten] = await Promise.all([
          zeilenLaden(von, bis),
          deps.finanzen.auswertungKonten(),
        ]);
        const dto: GuvAuswertungDto = guvAuswertung(
          zeilen,
          konten,
          von,
          bis,
          intervall,
          betrag === 'brutto',
        );
        return c.json(dto);
      },
    )
    .get(
      '/finanzen/auswertungen/euer',
      auth,
      finanzenLesen,
      zValidator('query', auswertungJahrSchema),
      async (c) => {
        const { jahr } = c.req.valid('query');
        const { von, bis } = jahrGrenzen(jahr);
        const [zeilen, konten] = await Promise.all([
          zeilenLaden(von, bis),
          deps.finanzen.auswertungKonten(),
        ]);
        const dto: EuerAuswertungDto = euerAuswertung(zeilen, konten, jahr);
        return c.json(dto);
      },
    )
    .get(
      '/finanzen/auswertungen/auslagen',
      auth,
      finanzenLesen,
      zValidator('query', auswertungZeitraumSchema),
      async (c) => {
        const { von, bis, intervall } = c.req.valid('query');
        const [roh, mitglied] = await Promise.all([
          deps.finanzen.auswertungAuslagen({ von, bis }),
          finanzenMitgliederLaden(deps),
        ]);
        const berechnet = auslagenAuswertung(roh, von, bis, intervall, heuteBerlin());
        const dto: AuslagenAuswertungDto = {
          ...berechnet,
          mitglieder: berechnet.mitglieder.map((m) => ({
            ...m,
            mitglied: mitglied(m.mitgliedId),
          })),
        };
        return c.json(dto);
      },
    )
    .get(
      '/finanzen/auswertungen/events',
      auth,
      finanzenLesen,
      zValidator('query', auswertungZeitraumSchema),
      async (c) => {
        const { von, bis, intervall } = c.req.valid('query');
        const quellen = await deps.finanzen.auswertungEventQuellen(von, bis);
        const events = eventEinnahmen(quellen);
        const summe = events.reduce(
          (s, e) => ({
            barBruttoCent: s.barBruttoCent + e.barBruttoCent,
            barNettoCent: s.barNettoCent + e.barNettoCent,
            karteBruttoCent: s.karteBruttoCent + e.karteBruttoCent,
            karteNettoCent: s.karteNettoCent + e.karteNettoCent,
            summeBruttoCent: s.summeBruttoCent + e.summeBruttoCent,
            summeNettoCent: s.summeNettoCent + e.summeNettoCent,
          }),
          {
            barBruttoCent: 0,
            barNettoCent: 0,
            karteBruttoCent: 0,
            karteNettoCent: 0,
            summeBruttoCent: 0,
            summeNettoCent: 0,
          },
        );
        const dto: EventAuswertungDto = {
          von,
          bis,
          intervall,
          events,
          summe,
          verlauf: eventVerlauf(quellen, von, bis, intervall),
        };
        return c.json(dto);
      },
    )
    .get(
      '/finanzen/auswertungen/einkauf',
      auth,
      finanzenLesen,
      zValidator('query', auswertungJahreSchema),
      async (c) => {
        const { vonJahr, bisJahr } = c.req.valid('query');
        const [{ posten, gebinde, aliase }, pfandZeilen] = await Promise.all([
          deps.finanzen.auswertungEinkauf(vonJahr, bisJahr),
          deps.finanzen.auswertungPfandZeilen(bisJahr),
        ]);
        const dto: EinkaufAuswertungDto = einkaufAuswertung(
          posten,
          gebinde,
          vonJahr,
          bisJahr,
          pfandSaldo(pfandZeilen, vonJahr, bisJahr),
          aliase,
        );
        return c.json(dto);
      },
    );
};
