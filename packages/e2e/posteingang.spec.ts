import { expect, test, type Page } from '@playwright/test';
import { api, suffix, zugangstoken } from './helfer/api';
import { dialog, waehle } from './helfer/bedienung';
import { neueKennung, type Kennung } from './helfer/eRechnung';
import {
  mailEinlegenUndAbrufen,
  mailMitDoppelterNummer,
  mailMitPdf,
  mailMitZugferdUndBeilage,
  mailOhneAnhang,
  type PosteingangZeile,
} from './helfer/rechnungsmail';

/**
 * Posteingang (`docs/plans/e-rechnung.md`, Prüfabläufe „Posteingang: …“). Die Specs legen Testmails per IMAP APPEND ins
 * dev-Rechnungspostfach (`helfer/rechnungsmail.ts`), lösen den Abruf aus und arbeiten mit den Einträgen. Betreff,
 * Dateinamen, PDF-Inhalt, Rechnungssteller und Rechnungsnummer tragen Präfix `E2E` und die Lauf-Kennung, damit jede
 * Datei je Lauf einen neuen Hash hat. Die Tests bauen aufeinander auf (Mail A wird gebucht, Mail F erkennt die
 * Nummer als Dublette) und laufen nacheinander. Gebuchte Belege bleiben (GoBD); in `afterAll` werden die übrigen
 * Einträge verworfen und der Rechnungssteller archiviert. `E2E_POSTEINGANG_BEHALTEN=1` lässt sie für einen Sichtcheck
 * stehen.
 */
test.describe.configure({ mode: 'serial' });
test.use({ viewport: { width: 1440, height: 900 } });

const lauf = suffix();
const k: Kennung = neueKennung(lauf);
const betreff = {
  a: `E2E Rechnung ${lauf}`,
  sperre: `E2E Sperre ${lauf}`,
  privat: `E2E Privat ${lauf}`,
  ohne: `E2E Ohne Anhang ${lauf}`,
  doppelt: `E2E Doppelt ${lauf}`,
};
const zugferdName = `zugferd-${lauf}.pdf`;
const beilageName = `beilage-${lauf}.pdf`;
const sperreName = `sperre-${lauf}.pdf`;
const privatName = `privat-${lauf}.pdf`;
const doppeltName = `nochmal-${lauf}.xml`;

let mailA: PosteingangZeile[] = [];
let zugferd: PosteingangZeile;
let beilage: PosteingangZeile;
let sperre: PosteingangZeile;
let belegNummer = '';
let belegId = '';

test.afterAll(async ({ request }) => {
  const a = api(request);
  if (!process.env.E2E_POSTEINGANG_BEHALTEN) {
    for (const ansicht of ['offen', 'uebernommen'] as const) {
      const liste = await a.get<{ eintraege: PosteingangZeile[] }>('/api/finanzen/posteingang', {
        ansicht,
      });
      for (const e of liste.eintraege.filter((x) => x.betreff?.endsWith(` ${lauf}`)))
        await request.post(`/api/finanzen/posteingang/${e.id}/verwerfen`, {
          headers: { authorization: `Bearer ${zugangstoken()}` },
          data: { grund: 'E2E Aufräumen' },
        });
    }
  }
  const rs = await a.get<{ id: string; name: string }[]>('/api/finanzen/rechnungssteller');
  for (const r of rs.filter((x) => x.name === k.name))
    await a.patch(`/api/finanzen/rechnungssteller/${r.id}`, { archiviert: true });
});

const sichtbar = (page: Page, text: string | RegExp) =>
  page.getByText(text).filter({ visible: true }).first();

/** Öffnet den Reiter „Posteingang“ mit der Ansicht (Offen / Übernommen / Gebucht / Verworfen). */
async function oeffneListe(page: Page, ansicht: string): Promise<void> {
  await page.goto('finanzen/belege?reiter=posteingang');
  const gruppe = page.getByRole('radiogroup', { name: 'Ansicht' });
  await gruppe.getByText(ansicht, { exact: true }).click();
  await expect(gruppe.getByRole('radio', { name: ansicht, exact: true })).toBeChecked();
}

/** Zeile der Liste mit dem Dateinamen (Tabelle ab `sm`). */
const zeile = (page: Page, text: string) =>
  page.getByRole('row').filter({ hasText: text }).filter({ visible: true });

const zaehler = async (page: Page): Promise<number> => {
  const text = await page.getByRole('tab', { name: /Posteingang/ }).innerText();
  return Number(/(\d+)/.exec(text)?.[1] ?? 0);
};

/** Entwurf eines Eingangs mit E-Rechnung ausfüllen und buchen (Rechnungssteller anlegen, Kategorien, Zahlweg Bank). */
async function fuelleUndBuche(page: Page): Promise<void> {
  const block = page.getByTestId('erechnung-block');
  await expect(block.getByText('E-Rechnung geprüft: keine Auffälligkeiten')).toBeVisible();
  await block.getByRole('button', { name: `Rechnungssteller „${k.name}“ anlegen` }).click();
  await expect(page.getByPlaceholder('Rechnungssteller suchen')).toHaveValue(k.name);
  await expect(
    page.getByRole('combobox', { name: 'Kategorie, Kategorien, Zeile 1' }),
  ).toBeVisible();
  for (let i = 1; i <= 5; i++)
    await waehle(page, `Kategorie, Kategorien, Zeile ${i}`, i === 2 ? 'Getränke' : 'Einkauf');
  await page.getByPlaceholder('Zahlweg wählen', { exact: true }).click();
  await page.getByRole('option', { name: 'Bank' }).first().click();
  const weiter = page.getByRole('checkbox', { name: 'Weiteren Beleg erfassen' });
  if (await weiter.count()) await weiter.uncheck({ force: true });
  await page.getByRole('button', { name: 'Prüfen und buchen' }).click();
  const d = dialog(page, 'Beleg prüfen und buchen');
  await expect(d).toBeVisible();
  const negativ = d.getByRole('checkbox', { name: /wäre danach negativ/ });
  if (await negativ.count()) await negativ.check();
  await d.getByRole('button', { name: 'Buchen', exact: true }).click();
  await expect(page).toHaveURL(/\/finanzen\/belege\/(?!entwurf)[^/]+$/);
}

test('Posteingang: Eingang übernehmen und buchen', async ({ page, request }) => {
  const a = api(request);
  mailA = await mailEinlegenUndAbrufen(
    a,
    request,
    await mailMitZugferdUndBeilage(betreff.a, k, lauf),
    2,
  );
  zugferd = mailA.find((e) => e.dateiName === zugferdName)!;
  beilage = mailA.find((e) => e.dateiName === beilageName)!;
  expect(zugferd, 'Eintrag der ZUGFeRD-PDF').toBeTruthy();
  expect(beilage, 'Eintrag der Beilage').toBeTruthy();

  // 1: Liste, Zähler.
  await oeffneListe(page, 'Offen');
  await expect.poll(() => zaehler(page)).toBeGreaterThan(0);
  const offenVorher = await zaehler(page);
  await expect(zeile(page, zugferdName)).toBeVisible();

  // 2/3: Detailseite mit Mail-Kopf, Anhängen und Vorschau.
  await zeile(page, zugferdName).click();
  await expect(page).toHaveURL(new RegExp(`/finanzen/posteingang/${zugferd.id}$`));
  await expect(page.getByRole('heading', { name: betreff.a, level: 2 })).toBeVisible();
  await expect(sichtbar(page, /Von:/)).toBeVisible();
  await expect(sichtbar(page, 'e2e-lieferant@example.org')).toBeVisible();
  await expect(sichtbar(page, `E2E Testmail ${lauf}`)).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Original-Mail (.eml) herunterladen' }),
  ).toBeVisible();
  const anhaenge = page.getByRole('heading', { name: 'Anhänge', level: 4 }).locator('../..');
  await expect(anhaenge.getByText(zugferdName).first()).toBeVisible();
  await expect(anhaenge.getByText('Verwertet').first()).toBeVisible();

  // 4: Übernehmen.
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page).toHaveURL(/\/finanzen\/belege\/entwurf\/[^/]+$/);
  await oeffneListe(page, 'Offen');
  await expect(zeile(page, zugferdName)).toHaveCount(0);
  await expect.poll(() => zaehler(page)).toBeLessThan(offenVorher);

  // 5: Entwurf ausfüllen und buchen.
  await oeffneListe(page, 'Übernommen');
  await zeile(page, zugferdName).click();
  await page.getByRole('link', { name: 'Zum Beleg-Entwurf' }).click();
  await expect(page).toHaveURL(/\/finanzen\/belege\/entwurf\/[^/]+$/);
  await expect(page.getByRole('link', { name: 'Im Posteingang verwerfen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entwurf löschen' })).toHaveCount(0);
  await fuelleUndBuche(page);
  belegId = page.url().split('/').pop()!;
  belegNummer = (
    await page
      .getByText(/B-\d{4}-\d{4}/)
      .first()
      .innerText()
  ).match(/B-\d{4}-\d{4}/)![0];

  // Der Mail-Eingang bleibt erhalten (Ansicht „Gebucht“).
  await oeffneListe(page, 'Gebucht');
  await expect(zeile(page, belegNummer)).toBeVisible();
});

const GROESSEN = {
  Desktop: { width: 1440, height: 900 },
  Telefon: { width: 375, height: 812 },
};

// Setzt den gebuchten Beleg aus „Eingang übernehmen und buchen“ voraus (Rechnungsnummer doppelt, Ansicht „Gebucht“).
for (const [geraet, viewport] of Object.entries(GROESSEN)) {
  const handy = geraet === 'Telefon';
  test.describe(() => {
    test.use({ viewport, isMobile: handy, hasTouch: handy });

    test(`Posteingang in der Liste (${geraet})`, async ({ page, request }) => {
      const a = api(request);
      const kennung = `liste-${geraet}-${lauf}`;
      const offenName = `liste-${kennung}.pdf`;
      const doppeltListe = `nochmal-${kennung}.xml`;
      const [offen] = await mailEinlegenUndAbrufen(
        a,
        request,
        mailMitPdf(`E2E Liste ${geraet} ${lauf}`, kennung, 'liste'),
      );
      const [doppelt] = await mailEinlegenUndAbrufen(
        a,
        request,
        mailMitDoppelterNummer(`E2E Liste doppelt ${geraet} ${lauf}`, k, kennung),
      );

      const ansicht = async (name: string) => {
        if (handy) await waehle(page, 'Ansicht', name);
        else
          await page
            .getByRole('radiogroup', { name: 'Ansicht' })
            .getByText(name, { exact: true })
            .click();
      };
      const knopf = (art: string, datei: string) =>
        page.getByRole('button', { name: new RegExp(`^${art}: .*\\(${datei}\\)$`) });
      // Karte bzw. Zeile einer Datei, außerhalb der Knöpfe.
      const eintrag = (datei: string) =>
        handy
          ? page.getByRole('link').filter({ hasText: datei })
          : page.getByRole('cell').filter({ hasText: datei });
      const alleKnoepfe = page.getByRole('button', { name: /^(Übernehmen|Verwerfen): / });
      const liste = /\/finanzen\/belege\?reiter=posteingang$/;

      await page.goto('finanzen/belege?reiter=posteingang');
      await knopf('Verwerfen', offenName).click();
      const verwerfen = dialog(page, 'Eingang verwerfen?');
      await expect(verwerfen).toBeVisible();
      await expect(page).toHaveURL(liste);
      await verwerfen.getByRole('button', { name: 'Abbrechen' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await knopf('Übernehmen', doppeltListe).click();
      const trotzdem = dialog(page, 'Trotzdem übernehmen?');
      await expect(trotzdem).toBeVisible();
      await trotzdem.getByRole('button', { name: 'Abbrechen' }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page).toHaveURL(liste);

      await eintrag(offenName).click();
      await expect(page).toHaveURL(new RegExp(`/finanzen/posteingang/${offen!.id}$`));
      await page.goto('finanzen/belege?reiter=posteingang');

      for (const name of ['Übernommen', 'Gebucht', 'Verworfen']) {
        const geladen = page.waitForResponse(
          (r) => r.request().method() === 'GET' && r.url().includes('/posteingang?ansicht='),
        );
        await ansicht(name);
        await geladen;
        await expect(page.getByLabel('Posteingang wird geladen')).toHaveCount(0);
        if (name === 'Gebucht')
          await expect(page.getByText(belegNummer).filter({ visible: true })).not.toHaveCount(0);
        await expect(alleKnoepfe).toHaveCount(0);
      }

      await ansicht('Offen');
      await knopf('Verwerfen', offenName).click();
      await verwerfen.getByLabel('Begründung').fill('E2E Aufräumen');
      await verwerfen.getByRole('button', { name: 'Verwerfen', exact: true }).click();
      await expect(verwerfen).toBeHidden();
      await expect(knopf('Verwerfen', offenName)).toHaveCount(0);
      await ansicht('Verworfen');
      await expect(eintrag(offenName)).toBeVisible();

      await ansicht('Offen');
      await knopf('Übernehmen', doppeltListe).click();
      await trotzdem.getByRole('button', { name: 'Trotzdem übernehmen' }).click();
      await expect(page).toHaveURL(/\/finanzen\/belege\/entwurf\/[^/]+$/);
      await expect(page.getByRole('link', { name: 'Zum Posteingang-Eintrag' })).toHaveAttribute(
        'href',
        new RegExp(`/finanzen/posteingang/${doppelt!.id}$`),
      );
    });
  });
}

test('Posteingang: Eingang verwerfen (Privateinkauf) und wieder öffnen', async ({
  page,
  request,
}) => {
  const a = api(request);
  const [eintrag] = await mailEinlegenUndAbrufen(
    a,
    request,
    mailMitPdf(betreff.privat, lauf, 'privat'),
  );
  await page.goto(`finanzen/posteingang/${eintrag!.id}`);

  // 1: Dialog mit Pflicht-Begründung.
  await page.getByRole('button', { name: 'Verwerfen' }).click();
  const d = dialog(page, 'Eingang verwerfen?');
  await expect(d).toBeVisible();
  const schnellwahl = d.getByRole('group', { name: 'Schnellwahl für den Grund' });
  for (const g of ['Privateinkauf', 'Doppelt', 'Keine Rechnung', 'Geschäftsbrief (kein Beleg)'])
    await expect(schnellwahl.getByRole('button', { name: g })).toBeVisible();
  await expect(d.getByRole('button', { name: 'Verwerfen' })).toBeDisabled();

  // 2: Schnellwahl füllt das Textfeld.
  await schnellwahl.getByRole('button', { name: 'Privateinkauf' }).click();
  await expect(d.getByLabel('Begründung')).toHaveValue('Privateinkauf');
  await d.getByRole('button', { name: 'Verwerfen' }).click();
  await expect(page).toHaveURL(/\/finanzen\/belege\?reiter=posteingang$/);
  await expect(zeile(page, privatName)).toHaveCount(0);

  // 3: Ansicht „Verworfen“.
  await oeffneListe(page, 'Verworfen');
  const z = zeile(page, privatName);
  await expect(z).toBeVisible();
  await expect(z).toContainText('Privateinkauf');

  // 4: Wieder öffnen, erst ohne, dann mit Begründung.
  await z.click();
  await expect(sichtbar(page, 'Privateinkauf').first()).toBeVisible();
  await page.getByRole('button', { name: 'Wieder öffnen' }).click();
  const w = dialog(page, 'Eingang wieder öffnen?');
  await expect(w.getByRole('button', { name: 'Wieder öffnen' })).toBeDisabled();
  await w.getByLabel('Begründung').fill('E2E Irrtum');
  await w.getByRole('button', { name: 'Wieder öffnen' }).click();
  await expect(w).toBeHidden();
  await expect(page.getByRole('button', { name: 'Verwerfen' })).toBeVisible();
  await expect(sichtbar(page, 'Verworfen')).toBeVisible();
  await expect(sichtbar(page, 'Wieder geöffnet')).toBeVisible();
  await expect(sichtbar(page, 'E2E Irrtum')).toBeVisible();
  await oeffneListe(page, 'Offen');
  await expect(zeile(page, privatName)).toBeVisible();
});

test('Posteingang: Datei im übernommenen Entwurf gesperrt', async ({ page, request }) => {
  const a = api(request);
  const eingang = await mailEinlegenUndAbrufen(
    a,
    request,
    mailMitPdf(betreff.sperre, lauf, 'sperre'),
  );
  sperre = eingang[0]!;
  await page.goto(`finanzen/posteingang/${sperre.id}`);

  // 1: Übernehmen.
  await page.getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page).toHaveURL(/\/finanzen\/belege\/entwurf\/[^/]+$/);

  // 2: Datei sichtbar, aber nicht änderbar; Mail-Kopf darunter.
  await expect(
    sichtbar(page, 'Datei kommt aus dem Posteingang und ist nicht änderbar.'),
  ).toBeVisible();
  await expect(sichtbar(page, sperreName)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Andere Datei' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Entfernen' })).toHaveCount(0);
  await expect(sichtbar(page, 'Von:')).toBeVisible();
  await expect(sichtbar(page, 'Betreff:')).toBeVisible();
  await expect(sichtbar(page, betreff.sperre).first()).toBeVisible();

  // 3: Zurück zum Eintrag.
  await page.getByRole('link', { name: 'Zum Posteingang-Eintrag' }).click();
  await expect(page).toHaveURL(new RegExp(`/finanzen/posteingang/${sperre.id}$`));
  await expect(page.getByRole('link', { name: 'Zum Beleg-Entwurf' })).toBeVisible();
});

test('Posteingang: Ansichten Übernommen/Gebucht', async ({ page }) => {
  // Nach 1: übernommener Eintrag (Sperre) nur unter „Übernommen“.
  await oeffneListe(page, 'Offen');
  await expect(zeile(page, sperreName)).toHaveCount(0);
  await oeffneListe(page, 'Übernommen');
  await expect(zeile(page, sperreName)).toBeVisible();
  await expect(zeile(page, zugferdName)).toHaveCount(0);
  await zeile(page, sperreName).click();
  await expect(page).toHaveURL(new RegExp(`/finanzen/posteingang/${sperre.id}$`));

  // Nach 2: gebuchter Eintrag unter „Gebucht“ mit Belegnummer, Zeit und Person.
  await oeffneListe(page, 'Gebucht');
  const z = zeile(page, zugferdName);
  await expect(z).toBeVisible();
  await expect(z).toContainText(`Beleg ${belegNummer}, gebucht am `);
  await expect(z).toContainText(' von ');
  await expect(z.getByRole('link', { name: 'Testuser2' })).toBeVisible();

  // Nach 3: Klick öffnet den Beleg, nicht die Posteingang-Seite.
  await z.click();
  await expect(page).toHaveURL(new RegExp(`/finanzen/belege/${belegId}$`));
});

test('Posteingang: Mail mit mehreren Anhängen', async ({ page }) => {
  // Nach 1: Beilage (offen) trägt „Anhang n von 2“.
  await oeffneListe(page, 'Offen');
  const z = zeile(page, beilageName);
  await expect(z).toBeVisible();
  await expect(z).toContainText(/Anhang \d von 2/);

  // Nach 2: Geschwister mit Dateiname und Status; das XML gilt als gleiche E-Rechnung.
  await z.click();
  await expect(page).toHaveURL(new RegExp(`/finanzen/posteingang/${beilage.id}$`));
  await expect(page.getByRole('heading', { name: betreff.a, level: 2 })).toBeVisible();
  await expect(page.getByText(/Anhang \d von 2/).first()).toBeVisible();
  const geschwister = page
    .getByRole('heading', { name: 'Weitere Einträge aus dieser Mail', level: 4 })
    .locator('../..');
  await expect(geschwister.getByRole('link', { name: zugferdName })).toBeVisible();
  await expect(geschwister.getByText('Gebucht')).toBeVisible();
  const anhaenge = page.getByRole('heading', { name: 'Anhänge', level: 4 }).locator('../..');
  await expect(anhaenge.getByText(`rechnung-${lauf}.xml`)).toBeVisible();
  await expect(anhaenge.getByText('Nicht verwertet')).toBeVisible();
  await expect(anhaenge.getByText(`gleiche E-Rechnung wie ${zugferdName}`)).toBeVisible();

  // Nach 3: Klick auf den gebuchten Geschwister-Eintrag öffnet den Beleg.
  await geschwister.getByRole('link', { name: zugferdName }).click();
  await expect(page).toHaveURL(new RegExp(`/finanzen/belege/${belegId}$`));
});

test('Posteingang: Mail ohne Anhang (nur verwerfen)', async ({ page, request }) => {
  const a = api(request);
  const [eintrag] = await mailEinlegenUndAbrufen(a, request, mailOhneAnhang(betreff.ohne, lauf));
  expect(eintrag!.hatDatei).toBe(false);
  await oeffneListe(page, 'Offen');
  await expect(zeile(page, 'ohne Anhang').first()).toBeVisible();
  await page.goto(`finanzen/posteingang/${eintrag!.id}`);
  await expect(
    sichtbar(page, 'Die Mail hat keinen verwertbaren Anhang. Du kannst sie nur verwerfen.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Übernehmen' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Verwerfen' })).toBeVisible();
  await expect(sichtbar(page, 'Die Mail hat keine Anhänge.')).toBeVisible();
});

test('Posteingang: doppelte Rechnungsnummer', async ({ page, request }) => {
  const a = api(request);
  const [eintrag] = await mailEinlegenUndAbrufen(
    a,
    request,
    mailMitDoppelterNummer(betreff.doppelt, k, lauf),
  );
  expect(eintrag!.doppelteNummer).toBeTruthy();

  // Liste: Badge.
  await oeffneListe(page, 'Offen');
  const z = zeile(page, doppeltName);
  await expect(z).toBeVisible();
  await expect(z).toContainText('Rechnungsnr. doppelt');

  // Detail: Hinweis mit Link zum Beleg.
  await z.click();
  const hinweis = page.getByRole('alert').filter({ hasText: 'Rechnungsnummer doppelt' });
  await expect(hinweis).toContainText(
    `Diese Rechnungsnummer gibt es schon als Beleg ${belegNummer}.`,
  );
  await hinweis.getByRole('link', { name: `Beleg ${belegNummer} öffnen` }).click();
  await expect(page).toHaveURL(new RegExp(`/finanzen/belege/${belegId}$`));
});
