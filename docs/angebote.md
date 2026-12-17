# Angebote

Preise und Angebote von Selgros, Globus, Kaufland und HIT: ein täglicher Job ruft sie ab, die App gleicht sie mit einer
Waren aus dem Warensystem ab (alle aktiven Waren, einzelne lassen sich ausnehmen) und zeigt den günstigsten Markt je Ware. Plan: `docs/plans/angebote.md`.

## Überblick

Ein Job ruft täglich um 06:00 (Europe/Berlin) die Angebote von Selgros Leipzig, Globus Markkleeberg-Wachau, Kaufland Leipzig-Paunsdorf und HIT Leipzig ab und speichert nur den Stand des letzten erfolgreichen Abrufs je Markt (kein Preisverlauf, keine Bilder). Preise sind immer brutto in Cent. Die Merkliste besteht aus Waren (`waren`) mit Suchbegriffen und festen oder ausgeschlossenen Marktartikeln; die Seite `/angebote` zeigt den Vergleich der Merkliste und eine freie Suche. Die Schnittstellen sind inoffiziell, die Nutzung ist rein intern. Metro ist nicht angebunden (Großmarktpreise nur mit Kundenlogin hinter Bot-Schutz).

Code: Shared `packages/shared/src/angebote.ts` (Märkte, Schemas, Treffer und Vergleich), Store `packages/api/src/angebote.ts`, Clients `packages/api/src/angebote/{selgros,globus,kaufland,hit,gemeinsam}.ts`, Job `packages/api/src/angeboteJob.ts`, Routen `packages/api/src/routes/angebote.ts`, Web `packages/web/src/pages/Angebot*.tsx`, `AngebotAnzeige.tsx`, `angeboteDaten.ts`. Migrationen `0374`–`0380`.

Abschnitte: Quellen je Markt, Abruf und Job, Datenmodell, Treffer und Vergleich, Rechte, API, Oberfläche, Rechtliches, Wenn ein Markt ausfällt

## Quellen je Markt

Märkte und Filialen stehen als Konstante in `MAERKTE` (`packages/shared/src/angebote.ts`); es gibt keine Verwaltungsseite dafür. Jeder Request hat `AbortSignal.timeout(20_000)`.

| Markt    | Quelle                                                                                                                                                                                                                                                                                                                                                                                                |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Selgros  | Such-API der Website (`selgros.de/proxy/schaufenster/…search.post.search`, Markt-ID 130). Der `api-key` ist nicht statisch, sondern der SHA-256-Hex von `"DD.MM.YYYY-Weekday"` (UTC, englischer Wochentag), wie ihn die Website täglich berechnet. Preis ist `grossPrice` (mit Kundenkarte). Ein Grundpreis fehlt; weitere Einheiten mit Angebot (z. B. Karton) werden als Gebindepreise gespeichert. |
| Globus   | `globus.de/faltblatt_online/aktuelle_woche/wac/pageitems.json` (Kürzel `wac`, Markkleeberg-Wachau); Artikel mit Preis, Statt-Preis (`dsp`), Grundpreis (`subtitle`), Gültigkeit.                                                                                                                                                                                                                      |
| Kaufland | Filiale Paunsdorf `DE3140`, gewählt per Cookie `x-aem-variant` auf `filiale.kaufland.de/angebote/uebersicht.html?kloffer-week=current`. Gelesen wird das eingebettete JSON `window.SSR[...]` der Seite, kein HTML-Parsing der Kacheln.                                                                                                                                                                |
| HIT      | `GET https://www.hit.de/maerkte/leipzig/angebote` (Markt-ID 1752); je Angebotskarte steht JSON im Attribut `data-leaflet`. Keine Session nötig (`leaflets/lastactive` ist der Einkaufszettel, nicht die Angebote).                                                                                                                                                                                    |

Der Statt-Preis wird nur gespeichert, wenn er höher als der Angebotspreis ist.

**App-Preise:** Viele Märkte haben einen günstigeren Preis „mit App“ (der Verein hat alle Apps). Er steht in `app_preis_cent` (nur gespeichert, wenn er unter dem Angebotspreis liegt), sein Grundpreis in `app_grundpreis_cent` (nur bei gleicher Einheit wie der normale). Kaufland: `loyaltyFormattedPrice` („3.99*“, Kaufland Card) und `loyaltyBasePrice`; HIT: `appPrice` und `appPriceBelowString`; Selgros: `prices[].appPrice` ist bisher immer leer, wird aber defensiv gelesen (Zahl oder `{ grossPrice }`); Globus liefert keinen App-Preis. `wirksamerPreis(a)` (= App-Preis, sonst Angebotspreis) und `wirksamerGrundpreis(a)` (App-Grundpreis, sonst der normale Grundpreis im Verhältnis App-/Angebotspreis) sind überall maßgeblich: Vergleich, Sortierung, Gebindepreis, Tagesübersicht, freie Suche (sortiert nach `coalesce(app_preis_cent, preis_cent)`). Erster Live-Abruf am 16.12.2026: Selgros 3.687, Globus 725, Kaufland 651, HIT 306 Angebote.

## Abruf und Job

- **Zeitplan:** EventBridge Scheduler `angebote_job` (`infra/modules/app/main.tf`, `cron(0 6 * * ? *)`, Zeitzone Europe/Berlin) ruft die API-Lambda mit `{"c4":"angebote-job"}` auf (`lambda.ts`, `angeboteJob`). Ein Abruf pro Tag.
- **„Jetzt abrufen“:** `POST /api/angebote/abruf` (`angebote:verwalten`) startet denselben Job als Self-Invoke und antwortet `202`. Läuft schon ein Abruf (Status `laeuft`, jünger als 15 Minuten, `ABRUF_LAUF_MAX_MS`), kommt `409`; lässt sich der Job nicht starten, `502`.
- **Jeder Markt scheitert für sich:** Die Märkte laufen nacheinander. Ein Fehler wird als fehlgeschlagener Abruf des Marktes gespeichert (Meldung in `angebot_abrufe.fehler`, Log `Angebote <markt>`), die anderen Märkte laufen weiter und die alten Angebote des Marktes bleiben stehen.
- **0 Angebote gelten als Fehler** (Quelle geändert oder leer), der alte Stand bleibt.
- **Austausch ohne Lücke:** Die neuen Angebote werden mit der Abruf-ID geschrieben; erst danach werden die `angebote`-Zeilen älterer Abrufe gelöscht. Lesende sehen nie einen halb gefüllten Markt. Die Zeilen in `angebot_abrufe` bleiben als Protokoll.
- **Batches:** Ein Markt kann mehr als 3.000 Zeilen haben (DSQL-Grenze je Transaktion). Geschrieben und gelöscht wird deshalb in Batches von höchstens 500 Zeilen (`inBatches`, `ANGEBOTE_BATCH`, siehe [datenbank.md](./datenbank.md#gleichzeitige-zugriffe)).

## Datenmodell

| Tabelle               | Inhalt                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `angebot_abrufe`      | Ein Abruf je Markt und Lauf: `markt`, `status` (`laeuft`/`ok`/`fehler`), `gestartet_am`, `beendet_am`, `anzahl`, `fehler`                                                                                                                                                                                                                                                                                      |
| `angebote`            | Aktuelle Angebote: `markt`, `markt_artikel_id`, `titel`, `marke`, `menge_text`, `preis_cent`, `statt_preis_cent`, `grundpreis_cent` und `-einheit` (`l`/`kg`/`stk`), `app_preis_cent`, `app_grundpreis_cent`, `gebinde_preise` (`text` mit JSON), `gueltig_von`/`_bis`, `ean`, `abruf_id`. `bild_url` ist veraltet (DSQL kennt kein `DROP COLUMN`), wird nicht mehr geschrieben und von Migration 0380 geleert |
| `angebot_merkliste`   | Overrides je Ware (nur wenn gesetzt): `ware_id`, `suchbegriffe` (`text` mit JSON), `vergleichen` (`boolean`, null/true = verglichen, false = Opt-out), angelegt von und am                                                                                                                                                                                                                                     |
| `angebot_zuordnungen` | Feste oder ausgeschlossene Marktartikel je Ware: `ware_id`, `markt`, `markt_artikel_id`, `art` (`fest`/`ausgeschlossen`), `titel`                                                                                                                                                                                                                                                                              |

Alle aktiven (nicht archivierten) Waren stehen automatisch auf der „Merkliste“, Suchbegriffe standardmäßig Name und Aliase. Die Tabelle hält nur Overrides; Zeilen entstehen beim ersten Speichern von Suchbegriffen oder Opt-out. Beim Löschen einer Ware räumt `wareLoeschen` Override und Zuordnungen mit ab (siehe [waren.md](./waren.md)). Der Vergleich (`vergleich()`) und die Tagesübersicht zeigen nur Waren mit Treffern; archivierte und ausgenommene Waren fehlen.

## Treffer und Vergleich

Die Logik liegt in `packages/shared/src/angebote.ts` (`treffer`, `vergleich`, `vergleichePreis`) und wird auch von der Trefferliste der Pflege genutzt.

- **Suchbegriffe:** Ein Angebot trifft einen Suchbegriff, wenn alle seine Wörter im normalisierten Titel plus Marke vorkommen (Kleinbuchstaben, ohne Umlaute und Sonderzeichen, `trifft`). Höchstens 20 Begriffe je Ware (je 100 Zeichen).
- **Fallback:** Ohne Suchbegriffe gelten Name und Aliase der Ware als Suchbegriffe.
- **Fest und ausgeschlossen:** Ein fest zugeordneter Marktartikel trifft immer, ein ausgeschlossener nie; das gilt vor den Suchbegriffen.
- **Inhalt-Filter:** Die erlaubten Füllmengen kommen automatisch aus den Gebinden der Ware (`ware_gebinde`/`gebinde`: Basisgebinde in l/kg direkt, Obergebinde über ihr Untergebinde, Stk und archivierte ignoriert; `merkliste()` liefert sie als `ware.inhalte`). Hat die Ware welche, muss ein Treffer (außer `fest`) zusätzlich eine passende Füllmenge haben. `angebotInhalte` liest die Mengen aus `mengeText`, sonst aus dem Titel (`1 l`, `0,25l`, `12 x 1 l` = 1 l, `0,7/0,5 l` = beide, ml/cl/g werden umgerechnet; `1,5 % Fett`, `1.350 W`, `10 bar` zählen nicht). Angebote ohne erkennbare Füllmenge bleiben Treffer und tragen das Badge „Inhalt unbekannt“ (`inhaltUnbekannt`, auch im Vergleich). Ohne Gebinde in l/kg gibt es keinen Filter.
- **Gültigkeit:** `gueltigVon`/`gueltigBis` (`YYYY-MM-DD`, nullable; fehlt ein Ende, ist es offen). `angebotGiltAm(a, tag)` prüft einen Tag. Abgelaufene Angebote (`gueltigBis` vor heute in Europe/Berlin) fallen in Vergleich, Treffern der Pflege und Suche raus. Kaufland liefert auch künftige Wochen, Selgros/Globus/HIT nur die laufende.
- **Gebindepreis:** Der Verein kauft das Standard-Gebinde der Ware (`waren.standard_gebinde_id`). `wareStandardGebinde` (API) macht daraus `ware.standardGebinde = { anzahl, inhalt, verpackungseinheit }`: Obergebinde = `unterAnzahl` × Inhalt des Untergebindes, Basisgebinde = 1 × Inhalt; nur l/kg, sonst (Stk, fehlend, archiviert) `null`. `angebotPackungen` liest aus dem Angebotstext Anzahl und Füllmenge („12 x 1 l“, „6x1,5l“; ohne „x“ ist die Anzahl 1; `angebotAnzahl`). `gebindePreis(angebot, standardGebinde)` rechnet den Preis auf das Standard-Gebinde: aus der erkannten Packung in derselben Einheit (`gebinde`, wenn sie schon dem Gebinde entspricht, sonst `hochgerechnet`: Preis / Menge der Packung × Menge des Gebindes; bei mehreren erkannten Füllmengen zählt die, die dem Standard gleicht), sonst aus dem Grundpreis in derselben Einheit (`grundpreis`), sonst `null`. Beispiel Coca Cola (Kasten 12 × 1 l): Selgros 0,94 € je 1 l → 11,28 €, HIT „Kasten: 12 x 1 l“ 9,99 €, Globus 0,83 €/l → 9,96 €. `vergleich` und `tagesUebersicht` geben `gebindePreis` je Treffer und `standardGebinde` je Ware aus; sortiert (je Markt der Günstigste und die Märkte) wird danach, wenn alle verglichenen Angebote einen Gebindepreis haben, sonst wie unten. Die freie Suche kennt keine Ware und bleibt beim Angebotspreis.
- **Vergleich:** `vergleich(…, heute)`: Je Markt zählen zuerst die heute gültigen Treffer, gibt es keine, die der am frühesten beginnenden künftigen Angebote; `anzahl` zählt alle nicht abgelaufenen. Je Ware liefert er zusätzlich `angebote` (alle nicht abgelaufenen Treffer) für `tagesUebersicht(vergleiche, heute, anzahlTage = 14)`: je Tag ab heute (ohne Sonntage, Tage ohne Angebot entfallen) die Waren nach Name, je Ware je Markt das günstigste Angebot des Tages, Märkte nach Preis; ein Angebot ganz ohne Datum zählt nur für heute. Je Ware (archivierte entfallen) der günstigste Treffer je Markt, der günstigste Markt zuerst. Sortiert wird (ohne durchgängigen Gebindepreis) nach Grundpreis, wenn alle besten Angebote einen Grundpreis in derselben Einheit haben, sonst nach Preis. Innerhalb eines Marktes zählt dieselbe Regel je Paar von Angeboten (`vergleichePreis`).

## Rechte

| Recht                | Wer                                                                                        | Wofür                                                          |
| -------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| `angebote:lesen`     | Alle aktiven Mitglieder (Status wie bei `waren:lesen`)                                     | Vergleich, Suche, Stand                                        |
| `angebote:verwalten` | Rollen wie bei `waren:verwalten`; überlassbar über Posten (siehe [posten.md](./posten.md)) | Suchbegriffe und Opt-out pflegen, Zuordnungen, „Jetzt abrufen“ |

Deutsche Labels in `PERMISSION_LABELS` („Angebote ansehen“, „Angebote verwalten“). Es gibt keine Push-Benachrichtigung.

## API

| Route                                                                    | Recht     | Zweck                                                                                                                         |
| ------------------------------------------------------------------------ | --------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/angebote/vergleich`                                            | lesen     | `{ vergleich, stand }`: Vergleich der Merkliste und Stand je Markt                                                            |
| `GET /api/angebote/stand`                                                | lesen     | Letzter und letzter erfolgreicher Abruf je Markt                                                                              |
| `GET /api/angebote?q=&markt=`                                            | lesen     | Suche in allen gespeicherten Angeboten (leeres `q` liefert `[]`), `markt` mehrfach                                            |
| `GET /api/angebote/merkliste`                                            | verwalten | Alle aktiven Waren mit Suchbegriffen, `vergleichen` und Zuordnungen                                                           |
| `GET /api/angebote/merkliste/:wareId/treffer`                            | verwalten | Alle aktuellen Treffer der Ware (404 bei unbekannter oder archivierter Ware; nicht nur der beste je Markt), günstigste zuerst |
| `PUT /api/angebote/merkliste/:wareId`                                    | verwalten | Suchbegriffe und `vergleichen` setzen (Upsert des Overrides)                                                                  |
| `POST /api/angebote/zuordnungen`, `DELETE /api/angebote/zuordnungen/:id` | verwalten | `fest` bzw. `ausgeschlossen` setzen oder aufheben                                                                             |
| `POST /api/angebote/abruf`                                               | verwalten | Abruf jetzt starten (`202`, `409` bei laufendem Abruf)                                                                        |

## Oberfläche

Navigation: Gruppe „Lager“ in `AppLayout` (neben Inventar, Verleih, Waren). Routen in `routes/angeboteRouten.tsx`.

- **`/angebote`** (`angebote:lesen`, mobile first): Standzeile je Markt („Selgros · Stand 16.12., 06:02“); ist der letzte Abruf fehlgeschlagen oder der letzte erfolgreiche älter als 2 Tage, steht ein gelber Hinweis mit dessen Datum da. Darunter „Waren im Angebot“ als Karten (nur Waren mit Treffern) (günstigster Treffer groß mit Markt, Preis je Standard-Gebinde („11,28 € je Kasten“, darunter klein die Herkunft „hochgerechnet aus 0,94 € je 1 l“ bzw. „aus 0,83 €/l“ und „Angebot: 0,94 € statt 1,30 €“; ohne Gebindepreis der Angebotspreis), durchgestrichenem Statt-Preis, bei App-Preis dem Badge „mit App“ (der große Preis ist der App-Preis) und klein „ohne App 4,49 €“, Zeitraum („Mo 14.12.–Sa 19.12.“, „ab …“, „bis …“) und Grundpreis; beginnt ein Angebot erst später, zusätzlich das Badge „Ab Mo 21.12.“; die übrigen Märkte aufklappbar; keine Bilder). Ein Umschalter „Nach Ware“ / „Nach Tag“ (`?ansicht=tag`) wechselt zur Tagesübersicht: je Tag („Heute, Do 17.12.“, „Mo 21.12.“) eine Karte je Ware mit „Markt Preis“ (je Kasten, wenn ein Gebindepreis vorliegt) je Markt, bei App-Preis mit Badge „App“ (`AngebotTagesUebersicht.tsx`) und die Suche (Textfeld, Marktfilter, Ergebnisse als Karten, ab `sm` als Tabelle). Ohne Treffer steht „Gerade ist keine Ware aus dem Warensystem im Angebot.“, für Verwaltende mit Link „Waren pflegen“.
- **`/angebote/merkliste`** (`angebote:verwalten`, „Waren im Angebotsvergleich“): alle aktiven Waren als Karten mit Suchbegriffen und Zahl aktueller Treffer („nicht verglichen“ bei Opt-out), Suchfeld „Ware suchen“ (Name/Alias, clientseitig) und Filter „Alle“ (Standard) / „Mit Treffern“ / „Nicht verglichen“, „Jetzt abrufen“ mit Stand. Kein Hinzufügen mehr.
- **`/angebote/merkliste/:wareId`** (`angebote:verwalten`): Suchbegriffe (Platzhalter: Name und Aliase), aktuelle Treffer je Markt mit „Fest zuordnen“ und „Ausschließen“, Liste der Zuordnungen mit „Aufheben“. Suchbegriffe und der Schalter „In Angeboten vergleichen“ (speichert sofort) stehen in `AngebotWareEinstellungen.tsx`.
- **`/waren/:id`** (Abschnitt „Angebote“, `angebote:verwalten`, nicht für archivierte Waren): dieselben Einstellungen, die drei günstigsten aktuellen Treffer und der Link „Alle Treffer und Zuordnungen“.

## Rechtliches

Die Schnittstellen der Märkte sind inoffiziell und können sich ohne Vorwarnung ändern. Der automatische Abruf ist von den Nutzungsbedingungen der Märkte vermutlich nicht gedeckt. Deshalb: nur interne Nutzung durch Mitglieder, ein Abruf pro Tag (kein Polling, „Jetzt abrufen“ nur für Verwaltende), nichts öffentlich weitergeben (keine öffentlichen Links, kein Teilen der Daten außerhalb der App).

## Wenn ein Markt ausfällt

1. Auf `/angebote` (Standzeile) oder `GET /api/angebote/stand` den Stand und die Fehlermeldung des Marktes ansehen; die Meldung steht auch in `angebot_abrufe.fehler` und im Lambda-Log (`Angebote <markt>`). Die alten Angebote bleiben stehen.
2. Die Client-Datei des Marktes in `packages/api/src/angebote/` prüfen (`selgros.ts`, `globus.ts`, `kaufland.ts`, `hit.ts`; gemeinsame Helfer in `gemeinsam.ts`).
3. Die Quelle von Hand abrufen (URLs siehe oben) und mit den Fixtures in `packages/api/src/angebote/fixtures/` vergleichen. Hat sich das Format geändert, die Fixture erneuern und den Client in `clients.test.ts` nachziehen.
4. Mit „Jetzt abrufen“ erneut starten (nach 409 kurz warten).
