# Angebote: Preise und Angebote der Märkte abrufen

## Context

Der Einkauf vergleicht vor jedem Einkauf Preise und Angebote bei Selgros, Metro, Kaufland Paunsdorf, Globus Wachau und Hit
(Leipzig). Ein täglicher Job ruft die Angebote von vier Märkten automatisch ab, speichert sie und gleicht sie mit einer
Merkliste aus dem Warensystem ab. Metro bleibt vorerst außen vor: Großmarktpreise gibt es dort nur mit Kundenlogin hinter einem
Bot-Schutz (Akamai). Das wird später entschieden, z. B. über Prospekte.

Die Schnittstellen sind inoffiziell. Sie können sich ohne Vorwarnung ändern, und der automatische Abruf ist von den
Nutzungsbedingungen der Märkte vermutlich nicht gedeckt. Deshalb gilt: nur interne Nutzung, ein Abruf pro Tag, nichts
öffentlich weitergeben. Jeder Markt scheitert für sich, laut und ohne die alten Daten zu verlieren.

## Entscheidungen (mit dir geklärt)

- **Märkte:** Selgros Leipzig, Globus Markkleeberg-Wachau, Kaufland Leipzig-Paunsdorf und Hit Leipzig. Metro kommt später.
- **Merkliste hängt an Waren** aus dem Warensystem (`waren`). Pro Ware gibt es Suchbegriffe und feste oder ausgeschlossene
  Marktartikel.
- **Seite `/angebote`:** oben der Vergleich der Merkliste über die Märkte, darunter die freie Suche in allen gespeicherten
  Angeboten.
- **Rechte:** Alle aktiven Mitglieder sehen die Seite (`angebote:lesen`). Die Merkliste pflegt, wer
  `angebote:verwalten` hat (überlassbar).
- **Keine Push-Benachrichtigung** in dieser Version.

## Weitere Entscheidungen (von mir getroffen, bei Bedarf ändern)

- **Navigation:** Kind „Angebote“ in der Gruppe „Lager“ (neben Inventar, Verleih, Waren).
- **Preise immer brutto in Cent.** Bei Selgros ist das `grossPrice`, also der Preis mit Kundenkarte. Steuersatz und
  Nettopreis speichern wir nicht.
- **Märkte und Filialen stehen als Konstante im Code** (`packages/shared/src/angebote.ts`). Es gibt keine Verwaltungsseite
  dafür.
- **Nur Angebote, keine Normalpreise** (auch nicht für Selgros, obwohl die API sie hätte).
- **Kein Verlauf der Preise.** Gespeichert wird nur der Stand des letzten erfolgreichen Abrufs je Markt. Ein Verlauf lässt
  sich später ergänzen.
- **Abruf täglich um 06:00 (Europe/Berlin)** und zusätzlich per Knopf „Jetzt abrufen“ für `angebote:verwalten`.

## Quellen je Markt (im Spike am 16.12.2026 geprüft)

| Markt                  | Quelle                                                                                                                                                                                                                                         | Inhalt                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Selgros (Markt-ID 130) | `POST https://www.selgros.de/proxy/schaufenster/docs/search.post.search?api-version=2024-07-01`, Header `api-key` (öffentlicher Schlüssel aus der Website, als Konstante; ändert er sich, schlägt der Abruf fehl), Body im Azure-Search-Format | Angebote: `filter: "markets/any(m: m eq 130) and visible eq true and offer eq true"`, `search: "*"`, `top` ≤ 1000, mit `skip` blättern (am 16.12. waren es 3.834 Treffer). Preise stehen in `prices[]` je Einheit (`ST` Stück, `CO` Karton …). Darin `price.grossPrice`, `offerPrice.grossPrice`, `offerFrom`, `offerUntil`, dazu `units[].eans`, `productBrand`, `images[0].url` und `productDetails` (Verpackungseinheit). |
| Globus Wachau          | `GET https://www.globus.de/faltblatt_online/aktuelle_woche/wac/pageitems.json`, ohne Schlüssel                                                                                                                                                 | `pages[].articles[]`: `article_id`, `title`, `subtitle` (enthält oft den Grundpreis „1 kg = 3.00“), `menge`, `dsp` („statt 0,99 € nur“), `price` („0,45 €“), `begin`, `end`                                                                                                                                                                                                                                                  |
| Kaufland Paunsdorf     | `https://filiale.kaufland.de/angebote/uebersicht.html?kloffer-week=current` (HTML, ~3 MB)                                                                                                                                                      | rund 700 Kacheln `k-product-tile` mit `__title`, `__subtitle`, `__unit-price`, `__base-price` und `k-price-tag__price` / `__discount` (statt-Preis). **Offen:** wie man die Filiale Paunsdorf wählt (Cookie oder Parameter), siehe Umsetzung, Phase 0.                                                                                                                                                                       |
| Hit Leipzig            | `GET https://www.hit.de/api/v2/leaflets/lastactive?session=…&for_store=…` (JSON)                                                                                                                                                               | **Offen:** Ohne Session und Markt-ID antwortet die API mit 400 „Invalid Customer“. Wie man an Session und Markt-ID kommt, klärt Phase 0.                                                                                                                                                                                                                                                                                     |

## Datenmodell (Migrationen ab 0380, je Statement eine Datei und eine Down-Datei, IDs `text` aus dem Code)

- **`angebot_abrufe`:** `id, markt, gestartet_am, beendet_am, status ('laeuft'|'ok'|'fehler'), anzahl, fehler text`.
  - Gelesen wird je Markt immer der neueste Abruf mit `ok`.
  - Ein Fehlschlag lässt die alten Daten sichtbar.
- **`angebote`:** `id, abruf_id, markt, markt_artikel_id, titel, titel_norm, marke, menge_text,
preis_cent, statt_preis_cent, grundpreis_cent, grundpreis_einheit ('l'|'kg'|'stk'), gebinde_preise jsonb, gueltig_von date,
gueltig_bis date, bild_url, ean`.
  - `gebinde_preise` ist eine Liste aus Bezeichnung, Inhalt und Preis in Cent, z. B. Selgros „Karton 6 × 200 g“.
  - Index (ASYNC) auf `(markt, abruf_id)`.
- **`angebot_merkliste`:** `ware_id PK (REFERENCES waren), suchbegriffe jsonb (string[]), angelegt_am, angelegt_von`.
  - Bei leeren Suchbegriffen gelten der Name der Ware und ihre Aliase.
- **`angebot_zuordnungen`:** `id, ware_id, markt, markt_artikel_id, art ('fest'|'ausgeschlossen'), titel, angelegt_am, angelegt_von`.
  - Unique-Index `(ware_id, markt, markt_artikel_id)`.

Hinweise zum Schreiben:

- **Batches:** DSQL erlaubt höchstens 3.000 geänderte Zeilen pro Transaktion. Inserts und Löschungen laufen deshalb in Batches
  von ≤ 500 Zeilen.
- **Austausch ohne Lücke:** Zuerst werden die neuen Zeilen mit der neuen `abruf_id` geschrieben. Dann wird der Abruf auf `ok`
  gesetzt. Erst danach werden die Zeilen älterer Abrufe dieses Markts gelöscht.
- **Archivierte Ware:** Ihr Merklisten-Eintrag bleibt bestehen, die Ware wird im Vergleich aber nicht angezeigt.
- **Löschen einer Ware:** prüft `angebot_merkliste`, analog zu den bestehenden 409-Prüfungen.

## Reine Logik (`packages/shared/src/angebote.ts`, Unit-Tests)

- Konstante `MAERKTE`: `selgros | globus | kaufland | hit` mit Label, Filiale und Kurzname.
- `titelNorm(text)`: Kleinschreibung, Umlaute → ae/oe/ue/ss, Satzzeichen weg, Leerzeichen zusammengefasst.
- `trifft(suchbegriff, angebot)`: Alle Wörter des Suchbegriffs kommen in `titel_norm` + Marke vor.
- `treffer(ware, merkliste, zuordnungen, angebote)`: `fest` trifft immer, `ausgeschlossen` nie, sonst entscheiden die
  Suchbegriffe.
- `vergleich(...)`: je Markt der günstigste Treffer. Sortiert wird nach Grundpreis, wenn beide einen in derselben Einheit
  haben, sonst nach Preis.
- Parser für Preis- und Grundpreis-Texte: „0,45 €“, „1 kg = 3.00“, „1 l = 2,38 €“, Kaufland-`base-price`.
- zod-Schemas der DTOs: `AngebotDto`, `MerklisteEintragDto`, `ZuordnungDto`, `VergleichDto`, `AbrufStandDto`.

## Abruf (Job und Knopf)

- **Markt-Clients** in `packages/api/src/angebote/<markt>.ts`, jeweils `create<Markt>(deps)` mit `deps.fetch ?? fetch`:
  - Muster wie `sumup.ts`: zod-Parse der Antwort, `if (!res.ok) throw`.
  - Neu ist `AbortSignal.timeout(20_000)` je Request.
  - Der User-Agent ist browserähnlich.
  - Jeder Client liefert eine Liste normierter Angebote.
  - Für Kaufland wird das HTML geparst. Gibt es schon eine HTML-Parser-Abhängigkeit, nimm die; sonst ist `node-html-parser`
    in Ordnung.
- **Job:** `angeboteAbrufen(deps)` in `packages/api/src/angeboteJob.ts`, Muster `finanzenSumupJob.ts`:
  - Die Märkte laufen nacheinander. Der Fehler eines Markts wird im Abruf protokolliert, und die übrigen Märkte laufen weiter.
  - Liefert ein Abruf 0 Angebote, gilt er als `fehler` („keine Angebote gefunden“), weil das fast immer eine geänderte
    Schnittstelle bedeutet.
- **Verdrahtung:**
  - Event `{c4: "angebote-job"}` in `lambda.ts` (Kommentar oben ergänzen), Job im Rückgabeobjekt von `bootstrap.ts`.
  - `aws_scheduler_schedule.angebote_job` in `infra/modules/app/main.tf`, Vorlage `suchindex` (Zeile ~515):
    `cron(0 6 * * ? *)`, Europe/Berlin, 2 Retries.
- **Knopf „Jetzt abrufen“:** `POST /api/angebote/abruf` startet den Job asynchron, im Muster der bestehenden
  Lambda-Selbstaufrufe (den Ort findet der Implementer, `rg -n "InvocationType" packages/api`). Läuft gerade ein Abruf
  (`laeuft`, jünger als 15 Minuten), antwortet die Route mit 409.
- **Tests:** Fixtures mit gekürzten echten Antworten (wenige Artikel) in `packages/api/src/angebote/fixtures/`. Je Client gibt
  es Tests mit injiziertem `fetch`. Job-Tests decken ab: Ein Markt scheitert, die anderen laufen weiter. 0 Treffer ergibt
  `fehler`. Alte Daten bleiben bis zum Erfolg stehen.

## API (`packages/api/src/angebote.ts` Store + `angebote.fake.ts`, Routen `routes/angebote.ts`)

| Route                                                                    | Recht     | Inhalt                                                                                               |
| ------------------------------------------------------------------------ | --------- | ---------------------------------------------------------------------------------------------------- |
| `GET /api/angebote/vergleich`                                            | lesen     | Merklisten-Waren mit ihren Treffern je Markt (`vergleich`), dazu der Stand je Markt                  |
| `GET /api/angebote?q=&markt=`                                            | lesen     | Suche über `titel_norm` (ILIKE je Wort), höchstens 100 Treffer, nur aus dem aktuellen Abruf je Markt |
| `GET /api/angebote/stand`                                                | lesen     | letzter Abruf je Markt (Zeit, Status, Anzahl, Fehler)                                                |
| `GET /api/angebote/merkliste`                                            | verwalten | Einträge mit Ware, Suchbegriffen und Zuordnungen                                                     |
| `PUT /api/angebote/merkliste/:wareId`                                    | verwalten | anlegen oder Suchbegriffe ändern                                                                     |
| `DELETE /api/angebote/merkliste/:wareId`                                 | verwalten | löscht den Eintrag samt Zuordnungen                                                                  |
| `POST /api/angebote/zuordnungen`, `DELETE /api/angebote/zuordnungen/:id` | verwalten | `fest` bzw. `ausgeschlossen` setzen oder aufheben                                                    |
| `POST /api/angebote/abruf`                                               | verwalten | Abruf jetzt starten                                                                                  |

Registrierung in `app.ts`, Store in `bootstrap.ts`, Fake in `test/appTestHelfer.ts`, Tabellentypen in `db/schema.ts`,
Routen-Tests in `routes/angebote.test.ts`. Vorlage ist das Feature Schlüssel bzw. Kontingente.

## Rechte (`packages/shared/src/roles.ts`)

- `angebote:lesen`: in `STATUS_PERMISSIONS` überall dort, wo auch `waren:lesen` steht.
- `angebote:verwalten`: überlassbar (Liste der delegierbaren Rechte) und in `ROLE_PERMISSIONS` wie `waren:verwalten`.
- Deutsche Labels in `PERMISSION_LABELS`: „Angebote ansehen“ bzw. „Angebote verwalten“.

## Web (mobile first)

- **`/angebote`** (`angebote:lesen`):
  - **Standzeile je Markt:** „Selgros · Stand 16.12., 06:02“. Ist der Abruf fehlgeschlagen oder älter als 2 Tage, gibt es
    einen gelben Hinweis mit dem Datum des letzten erfolgreichen Abrufs.
  - **Abschnitt „Merkliste“:** eine Karte je Ware mit Warenname und dem günstigsten Treffer groß (Markt, Preis, durchgestrichener
    statt-Preis, „bis Sa 19.12.“, Grundpreis). Aufklappbar sind die besten Treffer der übrigen Märkte.
  - Ohne Merkliste gibt es einen Hinweis und für Verwalter einen Link zur Pflege.
  - **Abschnitt „Suche“:** `TextInput`, Markt-Filter (`Chip.Group`, mehrere). Die Ergebnisse
    kommen als Karten unter `sm` und als Tabelle ab `sm` (`KartenOderTabelle`): kleines Bild, Titel, Marke/Menge, Markt, Preis,
    statt-Preis, gültig bis.
- **`/angebote/merkliste`** (`angebote:verwalten`):
  - Liste der Merklisten-Waren (`KlickKarte`) mit der Zahl der aktuellen Treffer.
  - „Ware hinzufügen“ über einen Ware-Select (Muster `InventurWareDialog.tsx`; ist er allgemein nutzbar, wird er zum Baustein
    und kommt in `ui-bausteine.md`).
  - Knopf „Jetzt abrufen“ mit dem Stand daneben.
- **`/angebote/merkliste/:wareId`** (`angebote:verwalten`):
  - Suchbegriffe (`TagsInput`, Platzhalter: Name und Aliase der Ware).
  - Aktuelle Treffer je Markt mit den Aktionen „Fest zuordnen“ und „Ausschließen“ (`AktionsMenue`).
  - Liste der festen und ausgeschlossenen Zuordnungen mit „Aufheben“.
  - Eintrag löschen.
- Routen in `routes/angeboteRouten.tsx`, Registrierung in `appRouten.tsx`, Navigation in `AppLayout.tsx` (Gruppe „Lager“).
- Neue Routen in `packages/e2e/routen.ts`, `:wareId` in `setup/idQuellen.ts`.
- Alle Texte auf Deutsch. Die Markennamen werden so geschrieben, wie die Märkte es tun (Selgros, Globus, Kaufland, HIT).

## Doku

- Neue Seite `docs/angebote.md` mit Überblick, Quellen je Markt, Abruf/Job, Datenmodell, Rechte, API, Oberfläche und
  Rechtliches (nur intern, inoffizielle Schnittstellen). Dazu eine Zeile in `docs/README.md`.
- `docs/waren.md`: Hinweis, dass Waren auf der Merkliste der Angebote stehen können (Löschprüfung).
- `docs/ui-bausteine.md`: neue oder allgemein gemachte Bausteine eintragen.
- `docs/datenbank.md`: nur ergänzen, wenn das Batch-Muster für mehr als 3.000 Zeilen neu ist.

## Abstimmung mit E-Rechnung E2 (PR #163, Branch `e-rechnung-postfach`)

- **Migrationen:** E2 belegt 0366–0373. Angebote beginnt deshalb bei **0380**. Vor dem Merge noch einmal prüfen, ob
  inzwischen etwas 0380+ belegt.
- **Gemeinsame Dateien:** `app.ts`, `bootstrap.ts`, `lambda.ts`, `infra/modules/app/main.tf`, `db/schema.ts`,
  `test/appTestHelfer.ts` und `packages/e2e/routen.ts` ändert E2 ebenfalls. Neue Blöcke kommen deshalb als eigene,
  zusammenhängende Abschnitte dazu (nicht mitten in fremde Blöcke). Bestehende Zeilen werden nicht umsortiert. Ist E2
  gemergt, wird `main` in `angebote` gemergt (kein Rebase).
- **dev:** E2 läuft gerade auf dev, und die dev-Datenbank hat dessen Migrationen. Solange E2 nicht in `main` ist, gibt es
  **keinen Deploy von `angebote` nach dev** und keinen lokalen Stack, der die neuen Tabellen braucht. Bis dahin wird mit
  Unit- und Routen-Tests (Fakes) entwickelt. Lokaler Stack, `pnpm e2e`, `browser-check` und Deploy kommen erst nach dem Merge
  von E2, oder wenn du es freigibst.

## Umsetzung (Phasen, je Phase ein frischer `implementer`)

0. **Spike Kaufland und Hit** (kurz, mit `curl`, ohne Browser-Login):
   - Kaufland: Wie wählt man Paunsdorf? Danach die Filialkennung als Konstante festhalten.
   - Hit: Woher kommen Session und Markt-ID für Leipzig, und funktionieren sie ohne Login über Tage?
   - Bleibt ein Markt unlösbar, wird er in `MAERKTE` als `aktiv: false` geführt und hier unter „Stand der Umsetzung“ notiert.
     Die anderen Phasen hängen nicht daran.
1. Shared-Logik und Schemas, Rechte, Migrationen, Store und Fake, Unit-Tests.
2. Markt-Clients mit Fixtures, Job, `lambda.ts`/`bootstrap.ts`, Terraform-Schedule, Knopf-Route.
3. Übrige API-Routen und Routen-Tests.
4. Web-Seiten, Navigation, E2E-Routen.
5. Doku.

Danach führt ein `tester` `pnpm -r test`, Typecheck, Lint und `pnpm e2e` gegen den lokalen Stack aus. Ein `browser-check`
prüft `/angebote` am Handy (375 px) und die Merklisten-Pflege. Die Prüfabläufe kommen unter „Prüfabläufe“. Den Job testest du
lokal mit einem einmaligen Aufruf von `angeboteAbrufen` gegen die echten Märkte, das Ergebnis landet in der dev-Datenbank.
Anschließend folgen PR und Deploy nach dev; nach dem Deploy einmal „Jetzt abrufen“ ausführen.

## Verifikation

- Nach einem Abruf zeigt `/angebote` für jeden aktiven Markt einen Stand von heute und Treffer in der Suche
  (z. B. „hummus“ bei Selgros).
- Eine Ware mit Suchbegriff „club mate“ zeigt im Vergleich Treffer aus mehreren Märkten. „Ausschließen“ entfernt einen Treffer
  dauerhaft, „Fest zuordnen“ zeigt einen Artikel auch dann, wenn kein Suchbegriff passt.
- Ein Markt mit kaputter Antwort (Test mit Fixture) setzt seinen Abruf auf `fehler`. Die Seite zeigt den Hinweis und die alten
  Angebote.

## Prüfabläufe

(werden bei der Umsetzung von `browser-check` geliefert)

## Stand der Umsetzung

Stand 16.12.2026, Branch `angebote`, Draft-PR #165. Alle Phasen 0–5 umgesetzt; Tests, Typecheck, Lint, Format und Build lokal
grün. **Nicht** auf dev deployt und nicht im Browser geprüft (wartet auf den Merge von E-Rechnung E2, PR #163).

### Ergebnis Phase 0 (Spike per curl, ohne Login)

- **Kaufland Paunsdorf:** Filiale `DE3140` (aus `https://filiale.kaufland.de/.klstorefinder.json`), Auswahl per Cookie
  `x-aem-variant=DE3140`. Daten stehen als JSON in `window.SSR['<uuid>'] = {...}</script>` der Angebotsseite
  (`props.offerData.cycles[].categories[].offers[]` mit `offerId`, `salesFrom/To`, `basePrice` …). Kein HTML-Parser nötig.
- **HIT Leipzig:** `leaflets/lastactive` ist der Einkaufszettel, nicht die Angebote. Quelle ist
  `GET https://www.hit.de/maerkte/leipzig/angebote` (Markt-ID 1752) ohne Session; je Angebotskarte HTML-escaptes JSON im
  Attribut `data-leaflet`.
- **Selgros:** Der `api-key` ist nicht statisch, sondern `sha256("DD.MM.YYYY-Weekday")` (UTC, englischer Wochentag), so
  berechnet ihn die Website täglich.
- Live-Abruf der Clients (ohne DB) am 16.12.: Selgros 3.687, Globus 725, Kaufland 651, HIT 306 Angebote. Alle vier Märkte
  sind `aktiv`.

### Schlüsseldateien

- Shared: `packages/shared/src/angebote.ts` (MAERKTE, `titelNorm`, `trifft`, `treffer`, `vergleich`, Parser, Schemas), Rechte in
  `roles.ts`.
- API: Store `packages/api/src/angebote.ts` (+ `angebote.fake.ts`), Clients `packages/api/src/angebote/*.ts` mit Fixtures in
  `angebote/fixtures/`, Job `angeboteJob.ts`, Routen `routes/angebote.ts`, Migrationen `0380`–`0385`, Verdrahtung in
  `lambda.ts`, `bootstrap.ts`, `app.ts`, `test/appTestHelfer.ts`, Schedule `aws_scheduler_schedule.angebote_job` in
  `infra/modules/app/main.tf`.
- Web: `pages/AngebotePage.tsx`, `pages/AngebotMerklistePage.tsx`, `pages/AngebotMerklisteDetailPage.tsx`,
  `AngebotAnzeige.tsx`, `angeboteDaten.ts`, `routes/angeboteRouten.tsx`, Navigation in `AppLayout.tsx`, `formatTagKurz` in
  `datum.ts`; E2E-Routen in `packages/e2e/routen.ts` und `setup/idQuellen.ts`.
- Doku: `docs/angebote.md`, `docs/waren.md` (Löschprüfung), `docs/datenbank.md` (Batches), `docs/ui-bausteine.md`.

### Abweichungen vom Plan

- Quellen für Kaufland, HIT und den Selgros-Key wie oben (Phase 0).
- `gebinde_preise` und `suchbegriffe` sind `text` mit JSON statt `jsonb` (DSQL-Muster im Repo).
- Statt-Preise werden nur gespeichert, wenn sie über dem Angebotspreis liegen (HIT liefert z. B. „0.99*“ bei 0,99 €).
- Alte `angebot_abrufe`-Zeilen bleiben als Protokoll; gelöscht werden nur die `angebote`-Zeilen älterer Abrufe.
- `treffer()` nimmt die Suchbegriffe direkt statt eines Merklisten-Eintrags. `vergleich` sortiert die Märkte nur dann nach
  Grundpreis, wenn alle besten Treffer ihn in derselben Einheit haben.
- Zusätzliche Route `GET /api/angebote/merkliste/:wareId/treffer` (verwalten) für die Detailseite, weil `/vergleich` je Markt nur
  den besten Treffer liefert.
- Selgros hat keinen Grundpreis; `mengeText` kommt aus `productDetails` (`Z102`). Globus hat weder Bild noch EAN.
- Der Ware-Select der Merklistenseite bleibt lokal (kein allgemeiner `WareSelect`).
- `packages/api/src/db/migrations.test.ts` erlaubt vorübergehend die Lücke 0366–0379 (`RESERVIERT`) für E2.

### Offene Punkte

- **Nach dem Merge von E2 (#163):** `main` in `angebote` mergen (kein Rebase), Angebote-Migrationen lückenlos hinter die
  letzte Nummer in `main` umbenennen (inkl. `down/`) und `RESERVIERT` in `migrations.test.ts` entfernen.
- Danach lokaler Stack gegen dev, `pnpm e2e`, `browser-check` (`/angebote` am Handy, Merklisten-Pflege) mit Prüfabläufen,
  einmaliger Job-Lauf gegen die echten Märkte, Deploy nach dev (vorher `gh run list --workflow deploy.yml --limit 5`), dort
  „Jetzt abrufen“.
- Browser-ungeprüft: Chips (42 px), Bildgröße, Collapse der weiteren Märkte, Layout am Handy.
- Store-SQL (`abrufErfolg`, `suche`, `stand`) ist nur per Typecheck und Fake getestet, nicht gegen DSQL.
- Bei Kaufland ist `marke` gleich dem Titel-Anfang (Kaufland liefert keine eigene Marke).
