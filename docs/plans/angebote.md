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

## Datenmodell (Migrationen ab 0374 (geplant 0380), je Statement eine Datei und eine Down-Datei, IDs `text` aus dem Code)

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

- **Migrationen:** E2 belegt 0366–0373. Angebote war ab **0380** geplant und liegt nach dem Merge von E2 auf 0374–0379.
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

### Suchbegriff einer Ware pflegen

Route: /angebote/merkliste · Breite: Telefon · Spec: angebote.spec.ts
Vorbedingung: Abruf gelaufen (Stand je Markt vorhanden); Ware "Coca Cola" existiert, ist aktiv und hat ein Gebinde 1l

1. Feld "Ware suchen" = "Cola"
2. Klick Karte "Coca Cola"
   Erwartet: Weiterleitung auf /angebote/merkliste/:wareId mit Überschrift "Coca Cola", Schalter "In Angeboten vergleichen" (an) und Abschnitt "Aktuelle Treffer"
3. Feld "Suchbegriffe" = "Coca-Cola 1L", Enter
4. Klick Button "Speichern"
   Erwartet: Treffer enthalten nur Titel mit "1L" (z. B. "Coca Cola 1L")
   Erwartet: Info "Inhalt laut Gebinden der Ware: 1 l"; keine Treffer mit 1,25 l

### Ware vom Vergleich ausnehmen

Route: /angebote/merkliste/:wareId · Breite: Telefon · Spec: angebote.spec.ts
Vorbedingung: Ware "Coca Cola" mit aktuellen Treffern; Detailseite der Ware geöffnet

1. Schalter "In Angeboten vergleichen" ausschalten
   Erwartet: Meldung "Die Einstellungen sind gespeichert."; Schalter aus
2. Öffne /angebote
   Erwartet: Karte "Coca Cola" fehlt unter "Waren im Angebot"
3. Öffne /angebote/merkliste, Filter "Nicht verglichen"
   Erwartet: Karte "Coca Cola" mit "nicht verglichen", Schalter "Coca Cola in Angeboten vergleichen" aus
4. In der Karte Schalter "Coca Cola in Angeboten vergleichen" einschalten
   Erwartet: Badge "geändert", Leiste unten mit "Speichern (1)" und "Verwerfen"; Karte bleibt in der Liste
5. Versuche die Karte zu öffnen
   Erwartet: Dialog "Eingabe verwerfen?"; "Weiter bearbeiten" schließt ihn, keine Navigation
6. "Speichern (1)" klicken
   Erwartet: Meldung "Die Einstellungen sind gespeichert."; Leiste weg; Karte "Coca Cola" ist auf /angebote wieder da

### Merkliste: Vergleich sammeln und speichern

Route: /angebote/merkliste · Breite: Telefon · Spec: angebote.spec.ts
Vorbedingung: Mindestens zwei aktive Waren im Vergleich (z. B. „Coca Cola" und „Apfelsaft"), beide Schalter an. Keine ungespeicherten Änderungen. Zum Aufräumen am Ende Schalter wieder an und speichern.

1. Klick Schalter „Coca Cola in Angeboten vergleichen" (aus)
2. Klick Schalter „Apfelsaft in Angeboten vergleichen" (aus)
3. Erwartet Zwischenstand: beide Karten zeigen Badge „geändert". Leiste mit Button „Speichern (2)" und Button „Verwerfen" sichtbar. Kein Netzwerk-Request beim Umschalten. Kein horizontaler Scroll.
4. Klick Schalter „Apfelsaft in Angeboten vergleichen" (wieder an)
5. Erwartet: nur noch Coca Cola mit Badge „geändert", Button „Speichern (1)"
6. Klick Link „Coca Cola" (Karte)
7. Erwartet: Dialog „Eingabe verwerfen?" mit „Verwerfen" und „Weiter bearbeiten"
8. Klick Button „Weiter bearbeiten"
9. Erwartet: Dialog zu, Seite bleibt /angebote/merkliste, „Speichern (1)" noch da
10. Klick Button „Speichern (1)" (genau ein `PATCH /api/angebote/merkliste`)
    Erwartet: Meldung „Die Einstellungen sind gespeichert."; Leiste („Speichern", „Verwerfen") weg; Eintrag „Coca Cola" zeigt „nicht verglichen"
11. Klick Schalter „Coca Cola in Angeboten vergleichen" (an), dann Klick Button „Verwerfen"
    Erwartet: Schalter wieder aus, kein Badge, Leiste weg
12. Klick Schalter „Coca Cola in Angeboten vergleichen" (an), Klick Button „Speichern (1)"
    Erwartet: Meldung „Die Einstellungen sind gespeichert."; „Coca Cola" ohne „nicht verglichen" (Endzustand an)

Hinweis für die Spec: Karten und Tabelle stehen beide im DOM; nur sichtbare Schalter ansprechen.

### Aus dem Vergleich kuratieren

Route: /angebote · Breite: Telefon · Spec: angebote.spec.ts
Vorbedingung: Ware „Jameson“ mit mindestens zwei Märkten im Angebot (Treffer von Globus, Selgros und HIT), Nutzer mit Admin-Recht. Bei einem Spec-Lauf eine eigene Ware mit Präfix E2E anlegen, falls die dev-Daten nicht stabil sind.

1. Klick auf Reiter „Nach Ware“ (Standard)
2. Klick auf „Weitere Märkte (2)“ in der Karte „Jameson“
   Erwartet: Karte klappt auf, URL bleibt /angebote
3. Klick auf den Preisbereich der Karte „Jameson“ (z. B. Text „13,99 € je Flasche“)
   Erwartet: URL /angebote/merkliste/<id>, Überschrift „Jameson“, Abschnitt „Aktuelle Treffer“
4. Klick Button „Aktionen für Jameson Select Reserve 40% 0,7L“
5. Klick Menüpunkt „Ausschließen“
   Erwartet: Abschnitt „Feste und ausgeschlossene Angebote“ enthält „Jameson Select Reserve 40% 0,7L“ mit Badge „AUSGESCHLOSSEN“ und Button „Aufheben“; der Treffer fehlt unter „Aktuelle Treffer“
6. Klick Button „Aufheben“
   Erwartet: Eintrag und „AUSGESCHLOSSEN“ verschwinden, der Treffer steht wieder unter „Aktuelle Treffer“
7. Browser-Zurück
   Erwartet: URL /angebote
8. Klick auf Reiter „Nach Tag“, dann Klick auf eine Karte
   Erwartet: keine Navigation (Tagesansicht ist nicht klickbar), URL bleibt /angebote?ansicht=tag

Zusätzlich Breite Desktop (ab 768 px), Zeilenklick in Nach Ware öffnet die Detailseite, in Nach Tag passiert nichts.

### Treffer fest zuordnen, ausschließen, aufheben

Route: /angebote/merkliste/:wareId · Breite: Telefon · Spec: angebote.spec.ts
Vorbedingung: Ware mit Treffern, z. B. "Coca Cola"

1. Klick Button "Aktionen für Coca Cola 1L", Klick Menüpunkt "Fest zuordnen"
   Erwartet: Treffer mit Marke "FEST ZUGEORDNET"; Abschnitt "Feste und ausgeschlossene Angebote" mit "Coca Cola 1L" · "FEST"
2. Klick Button "Aktionen für Coca Cola Zero 1L", Klick Menüpunkt "Ausschließen"
   Erwartet: "Coca Cola Zero 1L" nicht mehr in den Treffern; im Abschnitt "AUSGESCHLOSSEN"
3. Klick Button "Aufheben" bei beiden Einträgen
   Erwartet: Abschnitt "Feste und ausgeschlossene Angebote" verschwindet; "Coca Cola Zero 1L" ist wieder unter den Treffern

### Vergleich und freie Suche

Route: /angebote · Breite: Telefon · Spec: nein (reine Anzeige; Daten kommen vom Abruf der Märkte und ändern sich täglich)
Vorbedingung: Angebote abgerufen (Stand aller vier Märkte aktuell), Ware "Coca Cola" mit Gebinde Kasten.

1. Seite /angebote öffnen, warten bis Abschnitt "Waren im Angebot" geladen ist
2. Tab "Nach Ware" (Standard) prüfen: Karte "Coca Cola" zeigt großen Preis "… € je Kasten" des günstigsten Markts. Keine Karten "Aktuell kein Angebot".
3. Klick "Weitere Märkte (2)" in der Karte "Coca Cola"
   Erwartet: Märkte aufsteigend nach Preis (Globus 9,99 € je Kasten, Badge MIT APP, HIT 9,99 € je Kasten, Selgros 11,28 € je Kasten mit "12 × 0,94 € = 11,28 €")
4. Klick Tab "Nach Tag"
   Erwartet: Überschrift "Heute, …", Preise je Kasten bzw. je Flasche, Badge "APP" bei Waren mit App-Preis (z. B. Baileys, Butter)
5. Feld "Angebote durchsuchen" = "Goldkrone"
   Erwartet: Kaufland "3,99 €", Badge "MIT APP", "ohne App 4,49 €"
6. Feld "Angebote durchsuchen" = "Milch"
   Erwartet: HIT "Bärenmarke Die frische Milch …" mit "0,88 €", Badge "MIT APP", "ohne App 0,99 €"

### Tagesübersicht der Merkliste

Route: /angebote?ansicht=tag · Breite: Telefon · Spec: nein (reine Anzeige, Umschalten ändert keine Daten)
Vorbedingung: Abruf vorhanden; eine aktive Ware (z. B. "Coca Cola") mit Angeboten, die über mehrere Tage gelten

1. Öffne /angebote
2. Abschnitt "Waren im Angebot": Umschalter "Nach Ware" ist aktiv und zeigt Karten mit Zeitraum je Angebot (z. B. "Do 17.12.–Do 24.12."), ohne Bilder
3. Klick auf "Nach Tag"
   Erwartet: URL enthält `?ansicht=tag`; Überschrift "Heute, <Wochentag> <TT.MM.>", danach je Tag eine Überschrift ohne Sonntage; je Tag eine Karte pro Ware mit Markt und Preis je Kasten (z. B. "Selgros 11,28 € je Kasten"), günstigster Markt zuerst; bei unbekanntem Inhalt Badge "INHALT UNBEKANNT"; kein horizontaler Scroll
4. Klick auf "Nach Ware"
   Erwartet: wieder die Karten je Ware

## Stand der Umsetzung

Stand 18.12.2026 (zuletzt 7a5228e, auf dev deployt), Branch `angebote`, Draft-PR #165, `main` (mit E2) eingemergt. Alle Phasen 0–5 umgesetzt; Tests,
Typecheck, Lint, Format und Build grün. Auf dev deployt (17.12.); `pnpm e2e` gegen dev grün für die Angebote-Routen (Smoke `phone` inkl. Detailroute 7/7),
`browser-check` am Handy ok, erster „Jetzt abrufen“ auf dev lief für alle vier Märkte ohne Fehler.

### Feedback-Runde 1 (17.12.)

- Inhalt-Filter: Treffer einer Ware müssen zur Füllmenge ihrer Gebinde (l/kg, Obergebinde über das Untergebinde) passen.
  Die Füllmenge eines Angebots liest `angebotInhalte` aus `mengeText`, sonst aus dem Titel („12 x 1 l“ = 1 l). Angebote ohne
  erkennbare Menge bleiben Treffer mit Badge „Inhalt unbekannt“; `fest` geht vor. Kein Eingabefeld, keine Migration.
  Dateien: `shared/src/angebote.ts` (`angebotInhalte`, `inhaltUnbekannt`, `treffer`), `api/src/angebote.ts` (`wareInhalte`,
  `merkliste()`), Detail- und Vergleichsseite. Bekannte Grenze: „1.350 g“ würde als 1,35 kg gelesen.

### Feedback-Runde 2 (17.12.)

- Keine Bilder mehr: `bildUrl` aus DTO, Clients und Web entfernt; Spalte `bild_url` bleibt (`@deprecated`), Migration `0380`
  leert sie.
- Zeiträume: Jede Angebotszeile zeigt „Mo 14.12.–Sa 19.12.“ (`gueltigText` in `web/src/angeboteDaten.ts`), künftige zusätzlich
  das Badge „Ab …“. Abgelaufene fallen in Vergleich, Treffern und Suche raus (`heuteBerlin()` in der Route); der Vergleich nimmt
  je Markt zuerst heute gültige, sonst die frühesten künftigen.
- Tagesübersicht: Umschalter „Nach Ware“/„Nach Tag“ auf `/angebote` (`?ansicht=tag`), Logik `tagesUebersicht` in shared (14
  Tage, ohne Sonntage), Anzeige `web/src/AngebotTagesUebersicht.tsx`. `vergleichDto` trägt dafür alle nicht abgelaufenen Treffer
  (`angebote`).
- Künftige Angebote: Kaufland liefert die Folgewochen mit; Selgros, Globus und HIT veröffentlichen nur die laufende Woche
  (für Globus keine Vorschau-URL gefunden).

### Feedback-Runde 3 (17.12.)

- Kastenpreis: Angebote werden auf das Standard-Gebinde der Ware hochgerechnet (`gebindePreis` in shared; aus erkannter
  Packung „N x M l“ über die Füllmenge, sonst aus dem Grundpreis), Vergleich und Tagesübersicht sortieren danach, wenn alle
  verglichenen Angebote einen haben. Anzeige „11,28 € je Kasten“ mit Herkunft in `AngebotPreis`; Detailseite zeigt das
  Standard-Gebinde. `wareStandardGebinde` in `api/src/angebote.ts`.
- App-Preise: Spalten `app_preis_cent`, `app_grundpreis_cent` (Migrationen 0381/0382); Kaufland `loyaltyFormattedPrice`
  (Kaufland Card), HIT `appPrice`, Selgros `prices[].appPrice` (heute überall leer), Globus keins. `wirksamerPreis` /
  `wirksamerGrundpreis` sind überall maßgeblich (auch freie Suche), Badge „mit App“ + „ohne App …“. Neue App-Preise
  erscheinen erst nach dem nächsten Abruf.
- Merkliste automatisch: alle aktiven Waren, `angebot_merkliste` hält nur Overrides (Suchbegriffe, `vergleichen`,
  Migration 0383); Opt-out-Schalter „In Angeboten vergleichen“; Seite „Waren im Angebotsvergleich“ mit Suche und Filter;
  Abschnitt „Angebote“ auf der Waren-Detailseite (`AngebotWareEinstellungen.tsx`); Vergleich zeigt nur Waren mit Treffern;
  Löschen einer Ware räumt Override und Zuordnungen mit ab. `DELETE /angebote/merkliste/:wareId` entfällt.
- Laufzeit: `vergleich` cached normierte Angebote und Suchwörter (WeakMap); `/api/angebote/vergleich` auf dev von ~15 s auf
  1,6–2,9 s. Benchmark-Test `shared/src/angebote.laufzeit.test.ts`.
- Pill-Entfernen-Knöpfe (25 px) bleiben eine app-weite Ausnahme (`packages/e2e/ausnahmen.ts`).

### Feedback-Runde 4 (17.12.)

- Globus: `mgprice` ist der App-Preis (31 von 726 Artikeln); im Subtitle stehen dann normaler und App-Grundpreis
  (`parseGrundpreise`). Packungsgröße aus dem Subtitle, wenn `menge` keine hat („je Kiste · … 12 x 1 l …“).
- Gebindepreis ohne erkennbare Packung: Füllmenge = wirksamer Preis / wirksamer Grundpreis; ±5 % zur Gebinde-Gesamtmenge →
  Preis unverändert, ±5 % zum Einzelinhalt → × Anzahl, sonst Grundpreis-Hochrechnung mit „≈“ (Anzeige seit Runde 5 als Rechnung, s. u.).
- Desktop: ab `md` volle Breite und Tabellen (`KartenOderTabelle` mit neuer Prop `ab="md"`): Vergleich mit Zeile je Ware und
  Spalte je Markt (günstigste grün, bei Gleichstand alle), Tagesübersicht, Suche, Trefferliste, Warenliste. Darunter Karten.

### Feedback-Runde 5 (17.12.)

- „Waren im Angebotsvergleich“: Schalter „In Angeboten vergleichen“ je Eintrag (Karte rechts, Tabelle Spalte „Vergleichen“),
  gemeinsame Komponente `VergleichenSchalter` in `AngebotWareEinstellungen.tsx`. Die Karte ist dafür kein `KlickKarte`-Link mehr,
  sondern `Paper` mit Klick (Name bleibt Link). Der Schalter zeigt den neuen Zustand sofort (optimistisch).
- Sammel-Speichern statt Sofort-Speichern in der Liste: Die Schalter auf `/angebote/merkliste` sammeln Änderungen lokal (Badge „geändert“),
  `InventurLeiste` mit „Speichern (n)“ / „Verwerfen“, ein Request `PATCH /api/angebote/merkliste` (`vergleichenSetzen`), Warnung beim
  Verlassen über `useVerwerfenWarnung`. Detail- und Waren-Seite speichern weiter sofort (`VergleichenSchalter`).
- Ladezeit `/angebote` auf dev gemessen: Inhalt nach ca. 2,7 s (Median), `/api/angebote/vergleich` ca. 1,9 s.
- „Coca Cola light“ bei Selgros und „1.350 g“: bleiben so (Entscheid Nutzer).

- Hochgerechnete Gebindepreise zeigen die Rechnung: „6 × 3,99 € = 23,94 €“ (mit App-Preis der App-Einzelpreis), über den
  Grundpreis „12 l × 0,83 €/l ≈ 9,96 €“; nichts, wenn das Angebot das Gebinde ist. `gebindePreis` liefert dafür `faktor`,
  Text `gebindeRechnungText` (`web/src/angeboteDaten.ts`), angezeigt in `AngebotPreis` und der Tagesübersicht (Karten und
  Tabelle). Die freie Suche hat keine Ware und daher keinen Gebindepreis.

- Detailseite: Button „Aufheben“ bei festen/ausgeschlossenen Angeboten schrumpfte neben langen Titeln (`Group nowrap`) und
  wurde abgeschnitten; jetzt `flexShrink: 0`.

- `/angebote` „Nach Ware“: Karte/Zeile öffnet mit `angebote:verwalten` die Angebote-Detailseite der Ware (Kuratieren direkt
  aus dem Vergleich), Name als Link, „Weitere Märkte“ navigiert nicht. „Nach Tag“ bleibt bewusst nicht klickbar (Nutzer).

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
  `angebote/fixtures/`, Job `angeboteJob.ts`, Routen `routes/angebote.ts`, Migrationen `0374`–`0379`, Verdrahtung in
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
- Migrationen nach dem Merge von E2 auf `0374`–`0379` umnummeriert (geplant waren 0380+).

### Offene Punkte

- Nach „Speichern“ der Suchbegriffe, „Fest zuordnen“ und „Ausschließen“ fiel im Browser-Check keine Rückmeldung auf
  (Änderung wird sofort sichtbar); prüfen, ob eine Meldung gewünscht ist.
- Die Standzeile zeigt je Markt nur den Stand, nicht die Anzahl der Angebote.
- Bei Kaufland ist `marke` gleich dem Titel-Anfang (Kaufland liefert keine eigene Marke).
- Auf dev steht „Coca Cola“ (Suchbegriff „Coca-Cola 1L“) auf der Merkliste von Testuser2; der Smoke der Detailroute braucht
  mindestens einen Eintrag, sonst wird sie übersprungen.
- Flow-Specs: `packages/e2e/angebote.spec.ts` (fünf Abläufe mit eigenen E2E-Waren, räumen auf; grün auf dev). Voller `pnpm e2e`
  gegen dev (18.12., Stand 7a5228e): 336 grün, `schulungen.spec.ts` einmal flaky, `passwort.spec.ts` rot wegen
  Cognito-Drosselung („Zu viele Versuche“) nach wiederholten Läufen, nicht Angebote. Merge-Gate für Angebote leer.
- Letzte Feedback-Runde abgeschlossen (Nutzer: „Passt alles“); bereit zum Merge nach OK und grüner CI.
