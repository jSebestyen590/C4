# Schulungen

Plan vom 03.12.2026. Umsetzung in einer eigenen Session (siehe CLAUDE.md, größeres Feature).

## Ziel

Schulungen (z. B. Hygiene) werden in der App historisiert. Jede Schulung hat eine Gültigkeit in Monaten; jedes aktive Mitglied
(Status `anwaerter` oder `mitglied`, nicht deaktiviert) soll immer eine gültige Schulung haben. Ein Posten ist für eine Schulung
zuständig (Zuordnung mit Historie). Der zuständige Posten sieht, wer bis wann nachgeschult werden muss, legt Schulungstermine als
Teilnahme-Events an, lädt dabei automatisch alle ein, deren Gültigkeit bald endet, und schließt den Termin nach der Schulung ab.
Danach bestätigt jede:r Teilnehmende per Push-Aufforderung die Teilnahme oder lehnt ab. Abschluss, Bestätigung und Ablehnung sind
unumstößlich: eigene Hash-Kette wie das Finanzjournal, täglich ins Object-Lock-Archiv.

## Entscheidungen

1. **Begriffe:** _Schulung_ = Art (Name, Beschreibung, Gültigkeit), Tabelle `schulungen`. _Termin_ = Event mit Verknüpfung
   (`schulung_termine`). _Nachweis_ = bestätigte Teilnahme an einem abgeschlossenen Termin.
2. **Gültigkeit ab Schulungsdatum:** Schulungsdatum = Kalendertag des Event-Beginns (Europe/Berlin). `gueltig_bis` =
   `monateVerschieben(datum, gueltigkeit_monate)` (inklusive). Der Wert wird beim Abschluss in den Ketteneintrag geschrieben;
   eine spätere Änderung der Gültigkeit wirkt nur auf neue Abschlüsse. Eine späte Bestätigung verlängert nichts.
   Gültig ist nur, was bestätigt ist; offene Bestätigungen zählen nicht (werden aber angezeigt).
3. **Kein Nachtrag** von Schulungen ohne Event oder aus der Zeit vor der App. Anfangs sind alle aktiven Mitglieder fällig.
4. **Aktiv** = Status `anwaerter`/`mitglied`, `deaktiviert_am` leer. (geändert 03.12.2026 nach User-Vorgabe) Fälligkeit und Ziel „jedes aktive Mitglied gültig“ gelten nur für Aktive; Teilnahme, Bestätigung und Erinnerung gelten für alle nicht Deaktivierten (jeder Status, auch EM/extern). Neue Konstante `AKTIVE_STATI` in
   `packages/shared/src/status.ts` (bestehende lokale Listen in `protokolle.ts`/`protokolleAnsicht.ts` dürfen sie nutzen, kein Muss).
5. **Rechte:**
   - Neues Recht `schulungen:verwalten` (in `PERMISSIONS`, `POSTEN_RECHTE`, Label „Schulungen verwalten“): Schulungen anlegen,
     bearbeiten, archivieren, Zuständigkeit (Posten) zuordnen, alles was der zuständige Posten darf, Kette prüfen. Admins haben es.
   - **Zuständig für eine Schulung** ist, wer den an diesem Tag zugeordneten Posten innerhalb der Übergangszeit hält
     (`rechteAktiv` aus `posten.ts`). Kein eigenes Recht nötig, berechnet je Schulung: `darfSchulung(sub, schulungId)` =
     `schulungen:verwalten` ODER zuständig. Zuständige legen Termine an, schließen ab, tragen nach, sehen Fälligkeiten.
   - Alle Status sehen ihre eigenen Schulungen (Menüpunkt „Schulungen“ für alle mit Profilzeile). Fremde Nachweise sehen nur
     Zuständige und `schulungen:verwalten`; nicht auf Mitgliederseiten.
6. **Zuständigkeit mit Historie:** Tabelle `schulung_zustaendigkeiten` (Posten mit `start_datum`, `end_datum` inklusive, null =
   offen), keine Überschneidung je Schulung (Prüfung wie `keineUeberschneidung` mit `sperreBeruehren(tx, 'schulung:<id>')`).
   Pflege auf der Schulungsseite wie Besetzungen bei Posten. Ohne aktuelle Zuständigkeit verwaltet nur `schulungen:verwalten`.
7. **Termin anlegen:** Auf der Schulungsseite „Termin anlegen“ öffnet das Event-Formular (`KalenderFormular`) mit
   `?schulung=<id>`. Das Formular bekommt dann einen Abschnitt „Schulung“: feste Schulung (Anzeige), Kategorie nur
   Teilnahme-Kategorien, Teilnahme-Kreis „Niemand vorab“, und `ZahlFeld` „Einladen, wenn die Gültigkeit innerhalb von … Monaten
   abläuft“ (Standard 4, 0–Gültigkeit) und Checkbox „Auch EMs mit ablaufender Schulung einladen“ (Standard aus, `?em=1`: EMs mit mind. einem bestätigten Nachweis und `gueltig_bis` < Termin-Tag + N, auch abgelaufene; geändert 03.12.2026 nach User-Vorgabe). Bezugsdatum ist der Termin-Tag: eingeladen wird jedes aktive Mitglied ohne gültigen
   Nachweis oder mit `gueltig_bis` < Termin-Tag + N Monate. Die berechnete Liste füllt „Einzelne Personen einladen“ vor und bleibt
   dort änderbar (Snapshot über das bestehende `eingeladen`, kein dynamischer Kreis). Neuberechnung bei Änderung von Datum oder N
   (Hinweis, dass manuelle Änderungen dabei überschrieben werden). Vorschlag kommt von
   `GET /api/schulungen/:id/einladungsvorschlag?datum=&monate=`.
   `eventEingabeSchema` bekommt optional `schulungId` (nur beim Anlegen; Prüfung `darfSchulung`, Kategorie muss Teilnahme sein).
   Die Zeile in `schulung_termine` entsteht in derselben Transaktion wie das Event. Muster: Verknüpfung auf der Gegenseite wie
   `privatpartys.eventId`, kein FK auf `events`.
8. **Event-Regeln** solange nicht abgeschlossen: normales Event, Löschen löscht die Verknüpfung mit. **Nach Abschluss:** Löschen,
   Absagen, Datum ändern und Wechsel der Art antworten 409 („Die Schulung ist abgeschlossen.“); Teilnahme-Antworten ebenfalls 409.
   Titel/Beschreibung bleiben änderbar.
9. **Abschluss:** Auf der Event-Seite Abschnitt „Schulung: <Name>“ (für alle sichtbar, Aktionen nur mit `darfSchulung`).
   Button „Schulung abschließen“ ab Event-Beginn, nicht bei abgesagten Events. Dialog: Liste der effektiv Teilnehmenden
   (`teilnehmend`) vorausgewählt (Checkboxen), dazu Auswahl weiterer nicht deaktivierter Mitglieder (jeder Status; geändert 03.12.2026 nach User-Vorgabe); Hinweis „Kann nicht rückgängig gemacht
   werden. Die Ausgewählten werden gebeten, ihre Teilnahme zu bestätigen.“ Ergebnis: Ketteneintrag `abschluss`. Mindestens eine
   Person.
10. **Nachtragen:** Auf einem abgeschlossenen Termin „Teilnehmende nachtragen“ (vergessene Personen, gleicher Dialog ohne die
    schon Enthaltenen): Ketteneintrag `nachtrag` mit gleichem Datum und `gueltig_bis` wie der Abschluss. Wer zu Unrecht
    aufgeführt ist, lehnt selbst ab; es gibt kein Entfernen.
11. **Bestätigen / Ablehnen:** Nur für sich selbst, einmalig und endgültig (Dialog mit Hinweis). Buttons „Ich habe
    teilgenommen“ / „Ich war nicht dabei“ auf „Meine Schulungen“ und im Abschnitt der Event-Seite. Ketteneintrag `bestaetigung`
    bzw. `ablehnung`. Zweite Antwort 409. Alle aufgeführten nicht Deaktivierten können antworten (geändert 03.12.2026 nach User-Vorgabe); Deaktivierte nicht; ihre offenen Bestätigungen fallen aus den Listen.
    Keine Frist: offen bleibt offen, Zuständige sehen es.
12. **Push:** Art `schulungen.bestaetigen` (Bereich „Schulungen“, standardmäßig an, nicht abschaltbar), Titel „Schulung
    bestätigen“, Text „Bitte bestätige deine Teilnahme an der Schulung <Name> vom TT.MM.JJJJ.“, Ziel `/app/schulungen`. Sofort
    bei Abschluss/Nachtrag (best effort, nicht die handelnde Person ausnehmen: auch sie muss bestätigen). Erinnerung über
    `registriereAufgabe`: **täglich** ab 18 Uhr (`stundeBerlin`) an den 4 Tagen nach dem Abschluss- bzw. Nachtragstag, solange
    offen (`dedupeSchluessel: schulung-bestaetigen:<eintrag-seq>:<sub>:<datum>`), also höchstens 4 Erinnerungen.
    **Danach** (am 5. Tag ab 18 Uhr, einmal je Abschluss/Nachtrag, `dedupeSchluessel: schulung-offen:<eintrag-seq>`) bekommen
    alle Zuständigen der Schulung (Posten-Inhaber nach `rechteAktiv` an diesem Tag; ohne Zuständigkeit die Inhaber von
    `schulungen:verwalten`, Helper wie `mitgliederMitRecht`) die Art `schulungen.unbestaetigt` (Bereich „Schulungen“,
    standardmäßig an, abschaltbar): Titel „Schulung nicht bestätigt“, Text „Noch nicht bestätigt (<Name>, TT.MM.JJJJ):
    user1, user2, …“ (Usernames, Fallback Vorname Nachname; ab 5 Namen „user1, user2, user3 und n weitere“), Ziel die
    Event-Seite. Nur wenn noch jemand offen ist. Keine Push an Zuständige bei Ablehnung (sichtbar in der Übersicht).
13. **Fälligkeit** (geändert 03.12.2026 nach User-Vorgabe) (`packages/shared/src/schulungen.ts`, reine Funktionen mit Tests; bleibt bei aktiven Mitgliedern, Nachweise von EMs zählen trotzdem für „Meine Schulungen“): je aktivem Mitglied und Schulung
    `gueltigBis` = max. `gueltig_bis` der bestätigten Nachweise, Zustand `nie` / `abgelaufen` / `laeuft_ab` (innerhalb von
    `warnMonate`, fest 2 Monate) / `gueltig`, dazu `offen` (Anzahl unbestätigter Termine). Sortierung: nie, abgelaufen,
    nach `gueltigBis` aufsteigend.
14. **Hash-Kette** (eigene, unabhängig vom Journal):
    - Tabelle `schulung_eintraege`: `seq` (lückenlos ab 1, PK), `id` (uuid), `typ` (`abschluss`/`nachtrag`/`bestaetigung`/
      `ablehnung`), `termin_id`, `inhalt` (jsonb, die Fachdaten), `erstellt_von`, `erstellt_am`, `prev_hash`, `hash`.
      Zähler-Tabelle `schulung_zaehler` (`name`, `wert`, `letzter_hash`, Genesis-Zeile `kette`, 0, 64 Nullen) wie `fin_zaehler`;
      Anhängen wie `einfuegen` in `finanzen.ts:741-800` (UPDATE … RETURNING, OCC-Retry über `transaktionenWiederholen`).
    - Hash = SHA-256-hex(`prev_hash` + "\n" + `kanonischJson`(Eintrag)). Eintrag (Version 1): `v`, `seq`, `id`, `typ`,
      `termin_id`, `erstellt_von`, `erstellt_am` (ISO UTC mit ms) und je Typ:
      - `abschluss`/`nachtrag`: `schulung_id`, `schulung_name`, `event_id`, `datum`, `gueltigkeit_monate`, `gueltig_bis`,
        `teilnehmende` (Subs, sortiert)
      - `bestaetigung`/`ablehnung`: `sub`
        Nur Subs, keine Namen oder Usernames in der Kette (Archiv ist 10 Jahre nicht löschbar).
    - `kanonischJson`, `sha256Hex` und `GENESIS_HASH` wandern aus `packages/shared/src/finanzen.ts` nach
      `packages/shared/src/kette.ts`; `finanzen.ts` importiert und re-exportiert sie (Finanz-Hashes bleiben bitgleich, Tests
      in `finanzen.test.ts` müssen grün bleiben).
    - Fachliche Prüfungen vor dem Anhängen in derselben Transaktion (Termin abgeschlossen? Sub unter den Teilnehmenden? schon
      geantwortet?). Gegen Doppel-Abschluss: `schulung_termine.abgeschlossen_seq` setzen (die Verknüpfungstabelle ist die
      einzige änderbare; Zustand sonst aus den Einträgen abgeleitet).
    - Insert-only: `schulung_eintraege` und `schulung_exporte` in `finanzenNurInsert.test.ts` aufnehmen (beide Listen + Detektor-Assert).
15. **Archiv:** gleicher Bucket wie das Finanzarchiv (Object Lock, 10 Jahre), Präfix `schulungen/`:
    `schulungen/export/<datum>.jsonl` (neue Einträge als kanonische JSON-Zeilen inkl. `prev_hash`/`hash`) und
    `schulungen/anker/<datum>.json` (`{ bis_seq, kopf_hash, erstellt_am }`), Tabelle `schulung_exporte` (nur INSERT, `bis_seq`,
    Schlüssel). Täglich im bestehenden Lauf `{ c4: "finanz-export" }` (03:00) als zweiter, unabhängiger Schritt (Fehler des
    einen bricht den anderen nicht ab), **ohne** den Startstichtag 01.01.2027 der Finanzen. Keine Terraform-Änderung: die
    Lambda schreibt bereits in den Bucket (vom User bestätigt). `archivLaden` bekommt die Präfixe als Parameter.
16. **Kette prüfen:** `GET /api/schulungen/kette` (`schulungen:verwalten`), Seite `/schulungen/kette`: Lücken, `prev_hash`,
    Hash, Zähler, Abgleich mit `schulungen/export|anker` (mehrere Versionen = Fehler). Die Prüflogik aus `pruefeKette` /
    `pruefeArchiv` nur so weit verallgemeinern, wie es ohne Verbiegen geht; sonst eigene schlanke `pruefeSchulungsKette` in
    `shared/schulungen.ts`. Anzeige wie `/finanzen/kette`.
17. **Schulung archivieren** statt löschen (`archiviert`), sobald es Termine gibt; ohne Termine darf gelöscht werden.

## Datenmodell

Migrationen ab `0288` (Down-Dateien in `migrations/down/`, Indizes als eigene Dateien, kein DEFAULT bei ADD COLUMN, keine
FK-Kaskaden). Tabellen auch in `schema.ts` und `docs/datenbank.md`.

| Tabelle                     | Spalten                                                                                                         |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `schulungen`                | `id`, `name` (eindeutig), `beschreibung`, `gueltigkeit_monate` (1–120), `archiviert`, `angelegt_am`             |
| `schulung_zustaendigkeiten` | `id`, `schulung_id` → `schulungen`, `posten_id` → `posten`, `start_datum`, `end_datum`                          |
| `schulung_termine`          | `id`, `schulung_id` → `schulungen`, `event_id` (unique, kein FK), `einladen_monate`, `abgeschlossen_seq` (null) |
| `schulung_eintraege`        | siehe Entscheidung 14, Index auf `termin_id`                                                                    |
| `schulung_zaehler`          | `name` PK, `wert`, `letzter_hash`; Genesis-Zeile per Migration                                                  |
| `schulung_exporte`          | `id`, `bis_seq`, `kopf_hash`, `schluessel`, `erstellt_am`                                                       |

## Shared (`packages/shared`)

- `kette.ts`: `GENESIS_HASH`, `kanonischJson`, `sha256Hex` (aus `finanzen.ts` verschoben, dort re-exportiert).
- `status.ts`: `AKTIVE_STATI`.
- `roles.ts`: `schulungen:verwalten` in `PERMISSIONS`, `POSTEN_RECHTE`, `PERMISSION_LABELS`.
- `schulungen.ts`: Zod-Schemas (Schulung, Zuständigkeit, Abschluss `{ teilnehmende: string[] }`, Antwort), DTOs
  (`SchulungDto`, `SchulungDetailDto` mit Zuständigkeiten, Terminen, Fälligkeiten; `MeineSchulungenDto`; `EventSchulungDto`),
  `gueltigBis`, `faelligkeit`, `einladungsvorschlag`, Ketten-Eintrag-Typ + `schulungsEintragHash`, Prüfung. Tests.
- `benachrichtigungen.ts`: Arten `schulungen.bestaetigen` und `schulungen.unbestaetigt`.
- `kalender.ts`: `eventEingabeSchema.schulungId?`, `EventDto.schulung?: EventSchulungDto` (`schulungId`, `name`,
  `abgeschlossen`, `darfVerwalten`, `meineAntwort`: `offen`/`bestaetigt`/`abgelehnt`/null, für Verwalter: Teilnehmende mit Antwort).

## API (`packages/api`)

- `schulungen.ts` (Store + Logik), `schulungKette.ts` (Anhängen, Laden, Prüfen), `schulungExport.ts` (Tagesexport),
  `schulungBenachrichtigungen.ts` (Sofort-Push, Erinnerungsaufgabe), `routes/schulungen.ts`, Fakes für Tests wie bei den
  bestehenden Stores.
- Routen:
  - `GET /api/schulungen` (eingeloggt: Liste; Fälligkeitszahlen nur wo `darfSchulung`), `POST`, `PUT /:id`, `DELETE /:id`
    (`schulungen:verwalten`)
  - `GET /api/schulungen/:id` (Detail; Fälligkeiten/Termin-Antworten nur mit `darfSchulung`)
  - `POST|PUT|DELETE /api/schulungen/:id/zustaendigkeiten[/:zid]` (`schulungen:verwalten`)
  - `GET /api/schulungen/:id/einladungsvorschlag?datum=&monate=` (`darfSchulung`)
  - `GET /api/schulungen/meine` (eigene Nachweise, offene Bestätigungen)
  - `POST /api/schulungen/termine/:terminId/abschluss` und `…/nachtrag` (`darfSchulung`), `PUT …/antwort`
    `{ teilgenommen: boolean }` (selbst)
  - `GET /api/schulungen/kette` (`schulungen:verwalten`)
- Kalender: `eventAnlegen` mit `schulungId`; Sperren nach Abschluss (Entscheidung 8) in Update, Absage, Löschen, Teilnahme;
  `EventDto.schulung` in `GET /kalender/events/:id` (Liste muss es nicht tragen, höchstens ein Badge-Flag).
- Lambda: Schritt Schulungsexport im `finanz-export`-Handler (`lambda.ts`, `bootstrap.ts`).

## Web (`packages/web`)

Mobile first (alle Seiten für Mitglieder und Posten). Vor dem Bauen `docs/ui-bausteine.md` lesen (Listen als Karten, `StatusName`,
`ZahlFeld`, Dialoge, Datumsfelder).

- `AppLayout`: Menüpunkt „Schulungen“ (für alle mit Profilzeile).
- `/schulungen`: oben „Meine Schulungen“ (offene Bestätigungen mit beiden Buttons, darunter je Schulung „gültig bis TT.MM.JJJJ“
  bzw. „keine gültige Schulung“), darunter für Zuständige/Verwalter „Verwaltete Schulungen“ (Karte je Schulung: zuständiger
  Posten, Anzahl abgelaufen/läuft ab/offen), Button „Schulung anlegen“ (`schulungen:verwalten`).
- `/schulungen/neu`, `/schulungen/:id/bearbeiten`: Formular Name, Beschreibung, Gültigkeit (`ZahlFeld`, Monate).
- `/schulungen/:id`: Kopf (Gültigkeit, zuständiger Posten), Abschnitt „Fällig“ (Karten je Mitglied: `StatusName`, Zustand-Badge,
  gültig bis, offen; Filter „nur fällige“), Abschnitt „Termine“ (Datum, Event-Link, abgeschlossen ja/nein, x bestätigt / y
  abgelehnt / z offen), Abschnitt „Zuständigkeit“ (Historie, pflegen nur `schulungen:verwalten`), Button „Termin anlegen“.
- `KalenderFormular`: Schulungsabschnitt bei `?schulung=` (Entscheidung 7).
- Event-Seite: Abschnitt „Schulung“ (Entscheidungen 9–11): Zustand, Abschluss-/Nachtrag-Dialog, eigene Antwort, für Verwalter
  Liste der Teilnehmenden mit Antwort.
- `/schulungen/kette`: wie `/finanzen/kette`.
- `i18n.ts`: Bereich „Schulungen“, Art-Texte, Zustands-Labels.
- `packages/e2e/routen.ts` (+ `setup/idQuellen.ts` für `:id`).

## Doku (im selben Change)

- Neue Seite `docs/schulungen.md` (Überblick, Invarianten, Dateien, Rechte, Datenmodell, Fälligkeit, Termin und Abschluss,
  Bestätigung, Hash-Kette mit Eintragsformat und Python-Nachrechnung, Archiv, Kette prüfen, Push, API) + Zeile in `docs/README.md`.
- Ergänzen: `kalender.md` (Schulungs-Events, Sperren), `posten.md` (Zuständigkeit für Schulungen), `benachrichtigungen.md`
  (Art), `finanzen.md` (Archiv-Präfix `schulungen/`, verschobene Hash-Helfer, Export-Lauf), `datenbank.md`, `ui-bausteine.md`
  (falls neue Bausteine).

## Phasen (je ein `implementer`)

1. Shared (`kette.ts`-Verschiebung, Rechte, Status, `schulungen.ts` mit Tests) + Migrationen + Schema + Kette
   (`schulungKette.ts`, Insert-only-Test).
2. API: Store, Routen, Kalender-Integration, Push + Erinnerungsaufgabe, Export + Kette prüfen. Tests.
3. Web: Seiten, Formular, Event-Abschnitt, Menü, i18n, E2E-Routen.
4. Doku.

Danach `tester` (Unit, Typen, Lint, Build), Dev-Deploy (Migrationen, vorher `gh run list --workflow deploy.yml --limit 5`
prüfen), `tester` mit `pnpm e2e`, `browser-check` je Flow: Schulung anlegen + Zuständigkeit, Termin anlegen mit Vorschlag,
Abschluss, Bestätigen/Ablehnen auf dem Handy, Kette prüfen.

## Prüfabläufe

Abweichungen der Spec `packages/e2e/schulungen.spec.ts` (Telefon-Projekt `flows`, je Ablauf eine frisch angelegte Schulung „E2E Hygiene <Suffix>“, danach gelöscht bzw. archiviert): Push-Schutz: Es werden nur die Testkonten `Testuser2` und `Testuser` eingeladen bzw. nachgetragen; der Einladungsvorschlag wird nur auf Anzeige geprüft und vor dem Speichern auf `Testuser2` reduziert (Termin anlegen; Terminfindung: „Müssen abstimmen“ = nur Testuser2, daher „1 von 1 abgestimmt“). „Weiteres aktives Mitglied nachtragen“ ist `Testuser`. Vorbedingungen (Nachweis, abgeschlossener Termin, Termin in einer Woche) legt die Spec per API an. In der Terminfindung steigt die Monatszahl bis 13 (Maximum), die Termine liegen in 7 und 8 Tagen. „Abbrechen“ im Event-Formular führt in den Kalender.

### Schulung anlegen + Zuständigkeit

Route: /schulungen/neu · Breite: Telefon · Spec: schulungen.spec.ts
Vorbedingung: Testuser2 (Admin) eingeloggt; es gibt keine Schulung „E2E Hygiene"; mindestens zwei Posten existieren (z. B. „Buchhaltung")

1. Gehe zu /schulungen; Überschrift „Schulungen", Button „Schulung anlegen" und Button „Kette prüfen" sind sichtbar
2. Klick Button „Schulung anlegen"
3. Feld „Name" = "E2E Hygiene"
4. Feld „Beschreibung" = "Hygieneschulung für den Thekendienst"
5. Feld „Gültigkeit in Monaten" steht auf 12 (ZahlFeld)
6. Klick Button „Anlegen"
7. Erwartet: Detailseite mit Überschrift „E2E Hygiene", Text „Gültigkeit: 12 Monate", Text „Zuständig: kein Posten zugeordnet", Abschnitte „Fällig", „Termine" („Noch keine Termine."), „Zuständigkeit"; Schalter „Nur fällige anzeigen" ist an; Mitglieder mit Zustand „NIE GESCHULT"
8. Klick Button „Posten zuordnen"
9. Auswahl „Posten" = „Buchhaltung"; Feld „Start" = heutiges Datum
10. Klick Button „Speichern"
11. Erwartet: Dialog schließt; „Zuständig: Buchhaltung"; Eintrag „Buchhaltung" mit „<Start> – unbefristet" und Link „Ändern"
12. Klick Button „Posten zuordnen"; Auswahl „Posten" = ein anderer Posten; Feld „Start" = heute + 7 Tage; Klick Button „Speichern"
13. Erwartet: Dialog bleibt offen mit Meldung „Die Zuständigkeit überschneidet sich mit einer anderen dieser Schulung."; Dialog schließen (Escape)
14. Klick Button „Bearbeiten"; Klick „Erhöhen" am Feld „Gültigkeit in Monaten" (13); Klick Button „Speichern"
15. Erwartet: zurück auf der Detailseite mit „Gültigkeit: 13 Monate"
16. Gehe zu /schulungen/neu; Feld „Name" = "E2E Hygiene"; Klick Button „Anlegen"
17. Erwartet: bleibt auf /schulungen/neu mit Meldung „Es gibt schon eine Schulung mit diesem Namen."
    Nachbedingung: Schulung „E2E Hygiene" bleibt für Folgeprüfungen bestehen (Aufräumen: Bearbeiten → „Löschen" → Bestätigung „Löschen")

### Schulungstermin anlegen und Schulung abschließen

Route: /schulungen/:id → /kalender/events/neu?schulung=:id · Breite: Telefon · Spec: schulungen.spec.ts
Vorbedingung: Schulung „E2E Hygiene" (Gültigkeit 13 Monate), Login als Admin Testuser2; mindestens zwei aktive Mitglieder (Status Anwärter:in/Mitglied) in der Einladungsliste. Testuser2 ist EM und kann als nicht deaktiviertes Mitglied teilnehmen (geändert 03.12.2026 nach User-Vorgabe).

1. Öffne Schulung „E2E Hygiene", Klick „Termin anlegen"
2. Erwartet: Abschnitt „Schulung" mit „Dieses Event ist ein Termin der Schulung E2E Hygiene.", Feld „Einladen, wenn die Gültigkeit innerhalb von … Monaten abläuft" = 4
3. Feld „Kategorie" = „Sitzung · Teilnahme" (Liste enthält nur „· Teilnahme"-Kategorien)
4. Klick Button „Erhöhen" am Monatsfeld (Wert 5), danach „Verringern" (Wert 4); Feld „Einzelne Personen einladen" bleibt gefüllt
   4a. Checkbox „Auch EMs mit ablaufender Schulung einladen" anhaken: Liste „Einzelne Personen einladen" wird neu berechnet (EMs ohne bisherige Schulung bleiben draußen); wieder abwählen
5. Feld „Titel (optional)" = „E2E Hygieneschulung"; Felder „Beginn" = jetzt minus 1 Stunde, „Ende" = jetzt plus 1 Stunde; Checkbox „Bilder-Ordner in OneDrive anlegen" abwählen
6. Klick Button „Speichern"
7. Erwartet: Event-Seite „E2E Hygieneschulung" mit Abschnitt „Schulung: E2E Hygiene", Text „Noch nicht abgeschlossen." und Button „Schulung abschließen"
8. Klick Button „Schulung abschließen"; im Dialog alle nicht deaktivierten Mitglieder wählbar (auch EM, z. B. Testuser2); nur eines angehakt lassen, Text „Kann nicht rückgängig gemacht werden" sichtbar
9. Klick Button „Schulung abschließen" im Dialog
10. Erwartet: Meldung „Die Schulung ist abgeschlossen."; Text „Abgeschlossen, gültig bis <Datum + 13 Monate>."; „Teilnehmende (1)" mit Antwort „OFFEN"; Text „Das Event kann nicht mehr gelöscht, abgesagt oder verschoben werden."; Menü (Dreipunkt) enthält nur „Bearbeiten"; Hinweis „Die Schulung ist abgeschlossen, die Teilnahme kann nicht mehr geändert werden."
11. Klick Button „Teilnehmende nachtragen", ein weiteres aktives Mitglied anhaken, Klick Button „Nachtragen"
12. Erwartet: Meldung „Die Teilnehmenden wurden nachgetragen."; „Teilnehmende (2)", beide „OFFEN"
13. Menü → „Bearbeiten"
14. Erwartet: Text „Die Schulung ist abgeschlossen: Datum und Kategorie können nicht mehr geändert werden."; Felder „Kategorie" und „Datum" gesperrt, Feld „Titel (optional)" änderbar
15. Öffne Schulung „E2E Hygiene"
16. Erwartet: unter „Termine" der Eintrag „E2E Hygieneschulung" mit „ABGESCHLOSSEN" und „0 bestätigt / 0 abgelehnt / 2 offen"
    Nachbedingung: Event und Ketteneinträge bleiben (unumstößlich); Push an die echten Teilnehmenden auf dev

### Teilnahme bestätigen auf dem Handy

Route: /schulungen · Breite: Telefon · Spec: schulungen.spec.ts
Vorbedingung: Schulung „E2E Hygiene" mit abgeschlossenem Termin (Event „E2E Hygieneschulung", Kategorie Sitzung); Testuser2 (Admin, EM, nicht deaktiviert) ist noch nicht unter den Teilnehmenden

1. Öffne /kalender/events/<id des Events „E2E Hygieneschulung">
2. Klick Button „Teilnehmende nachtragen"
3. Dialog: Checkbox „Testuser2" anhaken (alle nicht deaktivierten Mitglieder wählbar, auch EM)
4. Klick Button „Nachtragen"
5. Erwartet: Liste „Teilnehmende (n)" enthält „Testuser2" mit Badge „OFFEN"; Text „Bitte bestätige deine Teilnahme." mit Buttons „Ich habe teilgenommen" und „Ich war nicht dabei"
6. Öffne /schulungen
7. Erwartet: Abschnitt „Bitte bestätigen" mit Eintrag „E2E Hygiene" und beiden Buttons
8. Klick Button „Ich habe teilgenommen"
9. Dialog „Teilnahme bestätigen?" mit Text „Deine Antwort gilt einmalig und endgültig und kann nicht geändert werden."; Klick Button „Ich habe teilgenommen" im Dialog
10. Erwartet: Abschnitt „Bitte bestätigen" verschwindet; Karte „E2E Hygiene" zeigt „gültig bis <Datum>" und Badge „GÜLTIG"
11. Öffne das Event erneut: „Deine Antwort:" Badge „BESTÄTIGT", Testuser2 in „Teilnehmende" mit „BESTÄTIGT"
12. Öffne /schulungen/<id von „E2E Hygiene">: Termin zeigt „1 bestätigt / 0 abgelehnt / n-1 offen"; Testuser2 erscheint als EM nicht in „Fällig" (nur aktive Mitglieder)
    Nachbedingung: Antwort ist endgültig; Spec braucht ein frisch angelegtes Event/Schulung mit Präfix E2E

### Einladungsvorschlag mit EMs

Route: /kalender/events/neu?schulung=:id (Einstieg über /schulungen/:id) · Breite: Telefon · Spec: schulungen.spec.ts
Vorbedingung: Schulung „E2E Hygiene" (13 Monate); Testuser2 (EM) hat einen bestätigten Nachweis bis 03.01.2028; weitere EMs ohne Nachweis; Termin-Tag + 13 Monate liegt nach dem 03.01.2028

1. Auf /schulungen/:id Klick Button „Termin anlegen"
2. Feld „Kategorie" = „Sitzung · Teilnahme"
3. Erwartet: Checkbox „Auch EMs mit ablaufender Schulung einladen" ist aus; „Einzelne Personen einladen" enthält „Testuser2" nicht
4. Klick Checkbox „Auch EMs mit ablaufender Schulung einladen"; Feld „Einladen, wenn die Gültigkeit innerhalb von … Monaten abläuft" = 13 (Maximum)
5. Feld „Datum" = 10.12.2026 (ein Tag, an dem Termin-Tag + 13 Monate nach 03.01.2028 liegt)
6. Erwartet: Liste enthält „Testuser2" (und nur diesen einen EM mehr)
7. Klick Checkbox „Auch EMs mit ablaufender Schulung einladen" (aus)
8. Erwartet: „Testuser2" verschwindet wieder; EMs ohne Nachweis erscheinen in keinem Schritt
   Nachbedingung: nicht speichern, Formular über „Abbrechen" verlassen

### Schulungen-Kette prüfen

Route: /schulungen/kette · Breite: Desktop, danach Telefon · Spec: nein
Vorbedingung: Admin-Login (Testuser2); mindestens ein Abschluss-Eintrag in der Kette

1. Klick Button „Kette prüfen"
2. Erwartet: „Kette intakt" („Alle N Einträge sind unverändert"); „Anzahl Einträge: N", „Letzte Nr.: N", „Zähler passt: ja", „Kopf-Hash" (64 Zeichen); Block „Archiv" mit Exporte, Anker, „Noch nicht exportierte Einträge" (bis der Tagesexport um 03:00 läuft); „Geprüft am"; kein horizontales Scrollen auf Phone

### Terminfindung für eine Schulung → Event

Route: /schulungen/:id → /umfragen/neu?schulung=:id · Breite: Telefon · Spec: schulungen.spec.ts
Vorbedingung: Schulung „E2E Hygiene“ (Gültigkeit 13 Monate) mit mehreren Personen ohne gültige Schulung; Testuser2 (EM) hat einen Schulungsnachweis bis 03.01.2028; Kategorie „Sitzung (Teilnahme)“ vorhanden; eingeloggt als Testuser2 (Admin).

1. Route /schulungen/:id öffnen. Erwartet: Buttons „Termin anlegen“ und „Terminfindung starten“ sichtbar.
2. Klick „Terminfindung starten“. Erwartet: Überschrift „Terminfindung für Schulung“; Feld „Titel“ = „E2E Hygiene“; Abschnitt „Schulung“ sichtbar.
3. Feld „Kategorie des Events“ = „Sitzung (Teilnahme)“ (die Optionen sind nur Teilnahme-Kategorien).
4. Klick Checkbox „Auch EMs mit ablaufender Schulung einladen“. Erwartet: „Müssen abstimmen“ enthält Testuser2 noch nicht.
5. Klick „Erhöhen“ im Feld „Einladen, wenn die Gültigkeit innerhalb von … Monaten abläuft“ bis der Wert 14 ist (Start: 4). Erwartet: „Müssen abstimmen“ enthält jetzt Testuser2 (eine Person mehr).
6. Klick „Termin hinzufügen“. Erwartet: „Termin 1“ = 10.12.2026 und „Termin 2“ = 11.12.2026 (im Test automatisch vorbelegt; später ein Datum in der nahen Zukunft eintragen).
7. Feld „Titel“ = „E2E Hygiene Terminfindung“.
8. Klick Button „Erstellen“. Erwartet: Umfrage-Seite „E2E Hygiene Terminfindung“ mit Badges „PFLICHT“ und „TERMINFINDUNG“, Text „Terminfindung für die Schulung E2E Hygiene.“ und Link „E2E Hygiene“.
9. Route /schulungen/:id öffnen. Erwartet: Bei „Termine“ eine Karte „E2E Hygiene Terminfindung“ mit „TERMINFINDUNG“ und „läuft bis …“.
10. Zurück auf die Umfrage; Checkbox „Do, 10.12.2026“ ankreuzen, Klick Button „Abstimmen“. Erwartet: „1 von 33 abgestimmt“, Testuser2 unter „Abgestimmt (1)“.
11. Menü „Aktionen zur Umfrage“ öffnen, Klick „Vorzeitig beenden“, im Dialog Klick „Beenden“. Erwartet: Badge „BEENDET“; je Termin ein Button „Als Termin festlegen“.
12. Klick „Als Termin festlegen“ beim Termin „Do, 10.12.2026“, im Dialog Klick „Event anlegen“. Erwartet: Weiterleitung auf /kalender/events/:id.
    Erwartet (Ende): Event-Seite zeigt „E2E Hygiene Terminfindung“, „Do, 10.12.2026 19:00–21:00 Uhr“, Abschnitt „Schulung: E2E Hygiene“ und „Nehmen teil (1)“ mit Testuser2. /schulungen/:id listet das Event unter „Termine“ (Status „NICHT ABGESCHLOSSEN“); die Terminfindungs-Karte ist verschwunden. Keine Konsolenfehler.
    Hinweis: Das Datum in Schritt 6 muss in der Zukunft liegen. Der Test legt jedes Mal ein Event und eine Umfrage an, die Daten müssen aufgeräumt werden oder das Datum muss variieren.

### Schulungstermin bearbeiten und absagen

Route: /kalender/events/<id> (mit /bearbeiten) · Breite: Telefon · Spec: schulungen.spec.ts
Vorbedingung: Ein Event "E2E Hygiene Terminfindung" der Kategorie "Sitzung" als Termin der Schulung "E2E Hygiene", nicht abgeschlossen, 19:00–21:00 Uhr, Testuser2 eingeladen. Eingeloggt als Admin mit events:verwalten.

1. Klick Button "Event-Aktionen"; Menüpunkte "Bearbeiten", "Absagen", "Löschen" sind sichtbar
2. Klick Menüpunkt "Bearbeiten"
3. Prüfe: Link "E2E Hygiene" (Ziel /schulungen/<id>) ist sichtbar, Text "Die Schulung lässt sich nicht ändern"; kein Abschnitt zur Schulungs-Einladung bzw. Neuberechnung
4. Klick Combobox "Kategorie wählen" (Liste öffnen): alle Optionen der Kategorien enden auf "· Teilnahme"; Escape
5. Feld "Beschreibung" = "E2E bearbeitet"
6. Feld "Ende" = "21:30"
7. Klick Button "Speichern"
8. Erwartet: Meldung "Das Event wurde gespeichert."; Event-Seite zeigt "19:00–21:30 Uhr" und "E2E bearbeitet"; Abschnitt "Schulung: E2E Hygiene" mit "Noch nicht abgeschlossen." unverändert
9. Klick Button "Event-Aktionen", Klick Menüpunkt "Absagen"
10. Dialog "Event absagen": Klick Button "Absagen"
11. Erwartet: Text "ABGESAGT" und "Dieses Event findet nicht statt."; Menü "Event-Aktionen" enthält "Bearbeiten", "Wieder aufnehmen", "Löschen"
12. Klick Menüpunkt "Wieder aufnehmen" (kein Bestätigungsdialog)
13. Erwartet: "ABGESAGT" verschwindet, "1 nimmt teil" wieder sichtbar; nicht löschen
    Aufräumen: "Ende" wieder auf "21:00" und "Beschreibung" leeren (oder nur Zielwerte prüfen).

## Offen / später

- Push an Mitglieder, deren Schulung bald abläuft (bewusst nicht: der Posten lädt ein).
- Schulungen in der Historie/Mitgliederseite anderer anzeigen.
- Mehrere Schulungen an einem Termin.

## Stand der Umsetzung

Stand 03.12.2026, Branch `schulungen`, auf dev deployt (Migrationen 0288–0299). Unit-Tests, Typen, Lint, Build und `pnpm e2e`
(220/220) grün; Browser-Checks aller Prüfabläufe oben auf dev bestanden.

**Dateien je Bereich**

- Shared: `packages/shared/src/kette.ts` (Hash-Helfer, aus `finanzen.ts` verschoben), `schulungen.ts` (+Test: Schemas, DTOs,
  Fälligkeit, `einladungsvorschlag`, `emEinladungsvorschlag`, Kettenformat, `pruefeSchulungsKette`), `status.ts` (`AKTIVE_STATI`),
  `roles.ts`, `benachrichtigungen.ts`, `kalender.ts` (`schulungId`, `schulungEinladenMonate`, `EventDto.schulung`).
- API: `schulungen.ts` (Store, reine Logik) + `schulungen.fake.ts`, `schulungAnsicht.ts` (`darfSchulung`, Event-Ansicht),
  `schulungKette.ts`, `schulungBenachrichtigungen.ts` (Sofort-Push, Aufgabe `schulungen.erinnerungen`), `schulungExport.ts`
  (`exporteAusfuehren`: Finanzen + Schulungen unabhängig, wirft danach bei Fehler), `routes/schulungen.ts`, Kalender-Integration in
  `kalender.ts`/`routes/kalender.ts`, `finanzarchiv.ts` (`archivLaden` mit Präfixen), `lambda.ts`, `bootstrap.ts`.
- Web: `pages/Schulung*.tsx`, `MeineSchulungen.tsx`, `SchulungFaelligkeiten.tsx`, `SchulungZustaendigkeit.tsx`, `EventSchulung.tsx`,
  `schulungAnzeige.tsx`, `schulungDaten.ts`, `schulungHilfen.ts`, `routes/schulungenRouten.tsx`, `EventFormularPage.tsx`,
  `EventDetailPage.tsx`, `EventTeilnahme.tsx`, `AppLayout.tsx`, `i18n.ts`; E2E-Routen in `packages/e2e/routen.ts`/`setup/idQuellen.ts`.
- Doku: `docs/schulungen.md` (neu), `kalender.md`, `posten.md`, `benachrichtigungen.md`, `finanzen.md`, `datenbank.md`,
  `ui-bausteine.md`.

**Abweichungen vom Plan**

- `schulung_eintraege.inhalt` ist `text` (JSON), nicht `jsonb` (DSQL).
- Eigene `pruefeSchulungsKette` statt Verallgemeinerung von `pruefeKette`/`pruefeArchiv`.
- Zusätzliche Route `PUT /api/schulungen/:id/archiv`; Feld `schulungEinladenMonate` im Event-Eingabeschema.
- Nach User-Vorgabe (03.12.2026): Teilnehmen/Bestätigen für jedes nicht deaktivierte Mitglied (auch EM/extern); Einladungsvorschlag
  optional mit EMs (`?em=1`, Checkbox); Fälligkeit bleibt bei aktiven Mitgliedern.
- Schulungsname eindeutig ohne Groß-/Kleinschreibung (per Sperre + Abfrage, kein DB-Index auf `lower(name)`).
- Lambda `finanz-export` liefert jetzt `{ ok, finanzen, schulungen }`.

**Feedback-Runde 1 (03.12.2026)**

- Autofill: Theme-Default `autoComplete: 'off'` für `TextInput`/`Textarea` (`theme.ts`); explizite Tokens bleiben in `ProfilPage`,
  `EmailAendern`.
- Terminfindung für eine Schulung: Migrationen 0300/0301 (`schulung_umfragen`: Umfrage ↔ Schulung, `einladen_monate`, `em`),
  `umfrageEingabeSchema.schulung`, Helfer `schulungAnsicht.schulungTerminPruefen` (Event anlegen, Umfrage anlegen, Event aus Umfrage),
  `Aufrufer.schulungen` (Zuständige sehen/bearbeiten/beenden/legen Event an; Löschen der Umfrage bleibt bei `umfragen:verwalten`),
  `SchulungDetailDto.terminfindungen`. Web: `SchulungEinladungFelder.tsx` (aus dem Event-Formular gezogen),
  `UmfrageFormularPage.tsx` mit `?schulung=`, `SchulungDetailPage.tsx`, `UmfragePage.tsx`. Eine Schulung mit Terminfindung lässt
  sich nicht löschen (409).
- Termin-Events ohne `events:verwalten`: Middleware `eventsOderTerminVerwalten` (PUT, Absage, DELETE); Kategorie bleibt Teilnahme,
  `schulungId` unveränderlich; Web: `EventDetailPage.tsx`, Guard `EventBearbeitenGeschuetzt` in `kalenderRouten.tsx`, Formular
  zeigt die Schulung fest. `eventsVerwalten` aus `routes/kontext.ts` entfernt.

**Offene Punkte (vom User akzeptiert, 03.12.2026)**

- iPhone schlägt im Feld „Name“ trotz `autoComplete="off"` weiter den eigenen Namen vor (bleibt so).
- Checkbox „Bilder-Ordner in OneDrive anlegen“ bleibt im Bearbeiten-Formular eines Schulungstermins (bleibt so).

**Hinweise**

- Grenze Einladungsvorschlag: `gueltig_bis` gleich Termin-Tag + N Monate zählt nicht als ablaufend (strikt `<`, wie im Plan).
- Flow-Specs: `packages/e2e/schulungen.spec.ts` (Projekt `flows`, Helfer in `packages/e2e/helfer/`) deckt alle Prüfabläufe mit
  `Spec: schulungen.spec.ts` ab; Abweichungen unter `## Prüfabläufe`. Lauf gegen den lokalen Stack: 6/6 grün, Gesamtsuite grün.
- Testdaten auf dev: archivierte Schulungen „E2E Hygiene <Suffix>“ mit Ketteneinträgen aus den Spec-Läufen sowie die Daten aus
  der Umsetzung („E2E Hygiene“, Events „E2E Hygieneschulung“/„E2E Hygiene Terminfindung“); bis zum ersten Prod-Release löschbar.

**Branch/PR/Deploy:** Branch `schulungen`, PR https://github.com/jSebestyen590/C4/pull/124, zum Merge freigegeben (03.12.2026).
Nach dem Merge wird dev von `main` neu deployt.
