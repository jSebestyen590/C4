# Schulungen

## Überblick

Schulungen (z. B. Hygiene) werden historisiert: Jede Schulung hat eine Gültigkeit in Monaten, und jedes aktive Mitglied
(Status `anwaerter` oder `mitglied`, nicht deaktiviert) soll immer eine gültige haben. Ein Posten ist für eine Schulung zuständig
(mit Historie). Er sieht, wer nachgeschult werden muss, legt Schulungstermine als Teilnahme-Events an (die Einladung
wird aus den Fälligkeiten vorgeschlagen) und schließt sie nach der Schulung ab. Danach bestätigt oder lehnt jede:r Aufgeführte die
Teilnahme selbst ab. Abschluss, Nachtrag, Bestätigung und Ablehnung sind unumstößlich: eigene Hash-Kette wie das Finanzjournal,
täglich ins Object-Lock-Archiv. Plan und Entscheidungen: [plans/schulungen.md](./plans/schulungen.md).

Abschnitte: Invarianten, Dateien, Rechte, Datenmodell, Fälligkeit, Termin anlegen, Terminfindung, Abschluss und Nachtrag, Bestätigen und
Ablehnen, Hash-Kette, Archiv, Kette prüfen, Push, Seiten, API, Bausteine, Bekannte Einschränkungen

## Invarianten

- **Insert-only:** `schulung_eintraege` und `schulung_exporte` werden nur eingefügt (Test `finanzenNurInsert.test.ts`). Von
  `schulung_termine` ändert sich nur `abgeschlossen_seq`.
- **Gültig ist nur, was bestätigt ist.** Offene Bestätigungen zählen nicht (werden aber angezeigt).
- **Gültigkeit ab Schulungsdatum:** Schulungsdatum = Kalendertag des Event-Beginns (Europe/Berlin), `gueltig_bis` = Datum plus
  Gültigkeit in Monaten, inklusive (`gueltigBis` in `shared/schulungen.ts`). Der Wert steht im Ketteneintrag des Abschlusses; eine
  spätere Änderung der Gültigkeit wirkt nur auf neue Abschlüsse, eine späte Bestätigung verlängert nichts.
- **Abschluss, Nachtrag, Bestätigung und Ablehnung sind endgültig:** kein Entfernen, kein Ändern der Antwort. Wer zu Unrecht
  aufgeführt ist, lehnt selbst ab.
- **Kein Nachtrag alter Schulungen** (ohne Event oder aus der Zeit vor der App): Anfangs sind alle aktiven Mitglieder fällig.
- **Keine Namen in der Kette:** nur Subs (das Archiv ist 10 Jahre nicht löschbar).
- Vor dem Anhängen laufen die fachlichen Prüfungen in derselben Transaktion (Termin abgeschlossen? Sub aufgeführt? schon
  geantwortet?).

## Dateien

| Bereich | Dateien                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared  | `packages/shared/src/schulungen.ts` (Schemas, DTOs, Fälligkeit, Einladungsvorschlag, Eintragsformat, Hash, `pruefeSchulungsKette`), `kette.ts` (`GENESIS_HASH`, `kanonischJson`, `sha256Hex`), `status.ts` (`AKTIVE_STATI`), `roles.ts`, `kalender.ts` (`schulungId`, `EventDto.schulung`), `benachrichtigungen.ts`                                                                                                                                             |
| API     | `schulungen.ts` (Store, Logik), `schulungen.fake.ts`, `schulungAnsicht.ts` (`darfSchulung`, Fälligkeiten, `eventSchulung`), `schulungKette.ts` (Anhängen, Laden), `schulungExport.ts` (Tagesexport, `exporteAusfuehren`), `schulungBenachrichtigungen.ts`, `routes/schulungen.ts`, Kalender-Integration in `routes/kalender.ts`                                                                                                                                 |
| Web     | `pages/SchulungenPage.tsx`, `SchulungDetailPage.tsx`, `SchulungFormularPage.tsx`, `SchulungenKettePage.tsx`, `MeineSchulungen.tsx`, `SchulungFaelligkeiten.tsx`, `SchulungZustaendigkeit.tsx`, `SchulungEinladungFelder.tsx`, `EventSchulung.tsx`, `schulungAnzeige.tsx`, `schulungDaten.ts`, `schulungHilfen.ts`, `routes/schulungenRouten.tsx`; Abschnitt „Schulung“ in `pages/EventFormularPage.tsx` und `pages/UmfrageFormularPage.tsx`; Texte in `i18n.ts` |
| DB      | Migrationen `0288`–`0299` und `0300`–`0301` (siehe [datenbank.md](./datenbank.md))                                                                                                                                                                                                                                                                                                                                                                              |

## Rechte

- **`schulungen:verwalten`** (in `PERMISSIONS` und `POSTEN_RECHTE`, Label „Schulungen verwalten“, Admins haben es): Schulungen anlegen,
  bearbeiten, archivieren, löschen, Zuständigkeit pflegen, Kette prüfen und alles, was der zuständige Posten darf.
- **Zuständig** für eine Schulung ist, wer den an diesem Tag zugeordneten Posten innerhalb der Übergangszeit hält (`rechteAktiv`
  aus `posten.ts`, siehe [posten.md](./posten.md)). Es gibt dafür kein eigenes Recht, es wird je Schulung berechnet:
  `darfSchulung(sub, permissions, schulungId)` = `schulungen:verwalten` oder zuständig. Wer darf, sieht die Fälligkeiten und die
  Antworten der Termine, legt Termine an, schließt ab und trägt nach.
- Ohne aktuelle Zuständigkeit verwaltet nur `schulungen:verwalten`.
- **Alle mit Profilzeile** sehen ihre eigenen Schulungen („Meine Schulungen“) und antworten für sich selbst. Fremde Nachweise
  sehen nur Zuständige und `schulungen:verwalten`, nicht auf Mitgliederseiten.
- `POST /api/kalender/events` verlangt sonst `events:verwalten`; mit `schulungId` genügt `darfSchulung` für diese Schulung.
- **Termine bearbeiten, absagen, wieder aufnehmen und löschen** (`PUT /kalender/events/:id`, `PUT …/absage`, `DELETE …`): bei einem
  Schulungstermin genügt ebenfalls `darfSchulung`, auch ohne `events:verwalten`. Die Sperren nach dem Abschluss bleiben (409), die Kategorie
  bleibt Teilnahme, die Schulung eines Termins ändert sich nie.
- **Terminfindung** (Umfrage mit Schulung): Wer `darfSchulung` hat, sieht, bearbeitet und beendet die verknüpfte Umfrage und legt daraus
  das Event an, auch ohne `umfragen:verwalten`; Löschen der Umfrage bleibt bei `umfragen:verwalten`. Anlegen darf jede:r mit
  `umfragen:lesen`, die Schulungsprüfung (`schulungTerminPruefen`) verlangt aber `darfSchulung`.

## Datenmodell

Migrationen `0288`–`0299` und `0300`–`0301` (`schulung_umfragen`), Schema in `packages/api/src/db/schema.ts`.

| Tabelle                     | Inhalt                                                                                                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schulungen`                | `id`, `name` (eindeutig), `beschreibung`, `gueltigkeit_monate` (1–120), `archiviert`, `angelegt_am`                                                                              |
| `schulung_zustaendigkeiten` | `schulung_id`, `posten_id`, `start_datum`, `end_datum` (inklusive, `null` = offen); je Schulung keine Überschneidung (Sperre `schulung:<id>`)                                    |
| `schulung_termine`          | `schulung_id`, `event_id` (eindeutig, kein FK auf `events`), `einladen_monate`, `abgeschlossen_seq` (`null` = offen; die einzige änderbare Spalte, schützt vor Doppel-Abschluss) |
| `schulung_umfragen`         | Terminfindung zur Schulung: `umfrage_id` (Primärschlüssel, weicher Verweis ohne FK auf `umfragen`), `schulung_id`, `einladen_monate`, `em`, `erstellt_am` (Index `schulung_id`)  |
| `schulung_eintraege`        | Hash-Kette: `seq`, `id`, `typ` (`abschluss`, `nachtrag`, `bestaetigung`, `ablehnung`), `termin_id`, `inhalt` (JSON-Text), `erstellt_von`, `erstellt_am`, `prev_hash`, `hash`     |
| `schulung_zaehler`          | Zeile `kette`: `wert` (letzte `seq`), `letzter_hash`; Genesis (0, 64 Nullen) per Migration                                                                                       |
| `schulung_exporte`          | je Tagesexport `bis_seq`, `kopf_hash`, `schluessel`, `erstellt_am`                                                                                                               |

Die Verknüpfung Termin zu Event liegt auf der Gegenseite wie bei `privatpartys.eventId`. Löschen des Events (vor dem Abschluss)
löscht die Verknüpfung mit.

## Fälligkeit

Je aktivem Mitglied und Schulung (`faelligkeit` in `shared/schulungen.ts`, reine Funktion): `gueltigBis` = größtes `gueltig_bis`
der bestätigten Nachweise, dazu `offen` = Anzahl noch nicht beantworteter Termine. Zustand:

| Zustand      | Bedeutung                                                              |
| ------------ | ---------------------------------------------------------------------- |
| `nie`        | kein bestätigter Nachweis                                              |
| `abgelaufen` | `gueltigBis` liegt vor heute                                           |
| `laeuft_ab`  | `gueltigBis` endet innerhalb von 2 Monaten (`FAELLIGKEIT_WARN_MONATE`) |
| `gueltig`    | sonst                                                                  |

Fällig sind nur aktive Mitglieder (Übersicht „Fällig“, Zähler auf Liste und Detail); Nachweise anderer Mitglieder (z. B. EM) werden trotzdem
erfasst und stehen unter „Meine Schulungen“. Erinnerungen gehen an alle nicht deaktivierten Aufgeführten ohne Antwort.

Sortierung (`sortiereFaelligkeiten`): `nie`, dann nach `gueltigBis` aufsteigend (abgelaufen vor läuft ab vor gültig). Deaktivierte
Mitglieder fallen aus allen Listen, auch ihre offenen Bestätigungen.

## Termin anlegen

Auf `/schulungen/:id` öffnet „Termin anlegen“ das Event-Formular mit `?schulung=<id>`. Das Formular zeigt dann den Abschnitt
„Schulung“: feste Schulung, Kategorie nur mit Art Teilnahme, Teilnahme-Kreis „Niemand vorab“ und ein `ZahlFeld`: „Einladen, wenn die
Gültigkeit innerhalb von … Monaten abläuft“ (Standard 4, `EINLADEN_MONATE_STANDARD`).

- **Einladungsvorschlag:** `GET /api/schulungen/:id/einladungsvorschlag?datum=&monate=` (`darfSchulung`). Eingeladen wird jedes
  aktive Mitglied ohne gültigen Nachweis oder mit `gueltig_bis` vor Termin-Tag plus N Monate (`einladungsvorschlag`). Mit `&em=1`
  kommen zusätzlich EMs (nicht deaktiviert) dazu, die mindestens einen bestätigten Nachweis haben und deren `gueltig_bis` vor
  Termin-Tag plus N Monate liegt, auch abgelaufene (`emEinladungsvorschlag`; EMs ohne Nachweis nie). Im Formular steuert das die
  Checkbox „Auch EMs mit ablaufender Schulung einladen“ (Standard aus; Änderung löst die Neuberechnung aus). Die Liste füllt
  „Einzelne Personen einladen“ vor und bleibt änderbar (Snapshot im bestehenden `eingeladen`, kein dynamischer Kreis). Bei Änderung
  von Datum oder N wird neu berechnet (Hinweis: manuelle Änderungen werden überschrieben).
- `eventEingabeSchema` hat optional `schulungId` und `schulungEinladenMonate` (nur beim Anlegen). Die API prüft `darfSchulung` und
  dass die Kategorie Teilnahme ist; die Zeile in `schulung_termine` entsteht in derselben Transaktion wie das Event.
- Bis zum Abschluss ist der Termin ein normales Event ([kalender.md](./kalender.md)).

## Terminfindung

Statt sofort einen Termin anzulegen, startet „Terminfindung starten“ auf `/schulungen/:id` (`darfSchulung`, Schulung nicht archiviert) eine
Terminumfrage ([umfragen.md](./umfragen.md)): `/umfragen/neu?schulung=<id>`.

- **Formular:** Typ fest „Terminfindung“ (keine Vorlage, keine Fragen), Kategorie nur mit Teilnahme, Titel vorbelegt mit dem Namen der
  Schulung (änderbar), Abschnitt „Schulung“ mit `SchulungEinladungFelder` (Monate wie beim Termin, EM-Checkbox; derselbe Baustein steht im
  Event-Formular).
- **Pflichtkreis aus dem Vorschlag:** „Müssen abstimmen“ wird mit dem Einladungsvorschlag (siehe „Termin anlegen“) als einzelne Personen
  vorbelegt, Status und Posten bleiben leer (statt Standard `mitglied`); der Kreis bleibt änderbar. **Bezugsdatum** ist der früheste
  eingetragene Termin der Umfrage, ohne Termin heute. Ändern sich dieser Termin, die Monate oder die EM-Checkbox, wird neu berechnet
  (Hinweis: manuelle Änderungen dort werden überschrieben). Beim Bearbeiten wird nicht neu berechnet.
- **Verknüpfung:** `POST /umfragen` mit `schulung: { schulungId, einladenMonate, em }` legt `schulung_umfragen` an. Nur mit `termin`, nur
  `kategorieId` (keine Vorlage), Kategorie Teilnahme. Beim Bearbeiten ist `schulung` unveränderlich (abweichend: 400, fehlend wird
  ignoriert), die Kategorie bleibt Teilnahme. `UmfrageListeDto.schulung` (`{ id, name }`) trägt Liste und Detail; die Umfrageseite zeigt
  „Terminfindung für die Schulung <Name>“ als Link.
- **Rechte:** siehe „Rechte“: Zuständige sehen, bearbeiten, beenden und legen das Event an.
- **Event:** `POST /umfragen/:id/event` legt bei verknüpften Umfragen einen Schulungstermin an (Eintrag in `schulung_termine`).
- **Anzeige:** `SchulungDetailDto.terminfindungen` (`umfrageId`, `titel`, `endetAm`, `beendet`, `eventId`; Umfragen ohne Event, leer ohne
  `darfVerwalten`) erscheinen auf der Schulungsseite oberhalb der Termine als Karten: „läuft bis …“ bzw. „beendet – Termin wählen“, Tipp
  öffnet `/umfragen/:id`.
- **Löschen:** Eine Schulung mit Terminfindung lässt sich nicht löschen (409), wie bei Terminen.

## Abschluss und Nachtrag

Auf der Event-Seite zeigt `EventSchulung.tsx` den Abschnitt „Schulung: <Name>“ (für alle sichtbar, Aktionen mit `darfSchulung`).

- **Abschluss:** Button „Schulung abschließen“ ab Event-Beginn, nicht bei abgesagten Events. Der Dialog listet die effektiv
  Teilnehmenden vorausgewählt (Checkboxen) und erlaubt weitere nicht deaktivierte Mitglieder (jeder Status); Hinweis „Kann nicht rückgängig gemacht werden.“
  Mindestens eine Person. `POST /api/schulungen/termine/:terminId/abschluss` `{ teilnehmende: [sub] }` hängt einen Eintrag `abschluss` an und setzt
  `abgeschlossen_seq`. Ein zweiter Abschluss antwortet 409.
- **Nachtrag:** Auf einem abgeschlossenen Termin „Teilnehmende nachtragen“ (Dialog ohne die schon Aufgeführten): Eintrag `nachtrag`
  mit gleichem Datum und `gueltig_bis` wie der Abschluss. Es gibt kein Entfernen.
- Teilnehmen können alle nicht deaktivierten Mitglieder, auch EM und Externe (400 „Nur nicht deaktivierte Mitglieder können teilnehmen.“ sonst). Danach bekommen alle Aufgeführten die Bitte zu bestätigen (siehe Push).
- **Sperren nach Abschluss:** Löschen, Absagen, Ändern von Beginn/Ende und Wechsel der Art (Kategorie) antworten 409
  („Die Schulung ist abgeschlossen.“), ebenso Teilnahme-Antworten. Titel und Beschreibung bleiben änderbar.

## Bestätigen und Ablehnen

Nur für sich selbst, einmalig und endgültig (`BestaetigenDialog` mit Hinweis). Buttons „Ich habe teilgenommen“ / „Ich war nicht
dabei“ auf „Meine Schulungen“ und im Abschnitt der Event-Seite. `PUT /api/schulungen/termine/:terminId/antwort`
`{ teilgenommen: boolean }` hängt `bestaetigung` bzw. `ablehnung` an. Bestätigen darf jedes aufgeführte, nicht deaktivierte Mitglied. Fehler: 403, wenn man nicht aufgeführt oder deaktiviert ist;
409, wenn der Termin nicht abgeschlossen ist oder schon geantwortet wurde. Es gibt keine Frist: offen bleibt offen, Zuständige sehen
es in der Übersicht. Nur die Bestätigung macht die Schulung gültig; eine Ablehnung zählt nicht.

## Hash-Kette

Eine eigene Kette, unabhängig vom Journal ([finanzen.md](./finanzen.md#hash-kette)). `seq` läuft lückenlos ab 1; das Anhängen erhöht
`schulung_zaehler` per `UPDATE … RETURNING` (parallele Anhänge geraten in einen Konflikt und wiederholen), fügt den Eintrag ein und
speichert den Hash im Zähler (`eintragAnhaengen` in `schulungKette.ts`).

```
hash = SHA-256-hex( prev_hash + "\n" + kanonisches_JSON )
```

`kanonischJson` liegt in `packages/shared/src/kette.ts` (gleiche Funktion wie bei den Finanzen). Eintrag (Format Version 1,
`schulungsEintragKanonisch`), snake_case wie in der Datenbank:

| Feld                                                                     | Wert                                             |
| ------------------------------------------------------------------------ | ------------------------------------------------ |
| `v`                                                                      | `1`                                              |
| `seq`, `id`, `typ`, `termin_id`, `erstellt_von`                          | wie in `schulung_eintraege`                      |
| `erstellt_am`                                                            | ISO-8601 UTC mit Millisekunden                   |
| nur `abschluss`/`nachtrag`: `schulung_id`, `schulung_name`, `event_id`   | Schulung und Event                               |
| nur `abschluss`/`nachtrag`: `datum`, `gueltigkeit_monate`, `gueltig_bis` | Schulungsdatum, Gültigkeit, letzter gültiger Tag |
| nur `abschluss`/`nachtrag`: `teilnehmende`                               | Subs, aufsteigend sortiert                       |
| nur `bestaetigung`/`ablehnung`: `sub`                                    | wer antwortet                                    |

`prev_hash` und `hash` gehören nicht in das JSON. Nachrechnen (Python, wie bei den Finanzen), `entry` = das Objekt wie oben:

```python
import hashlib, json, unicodedata

def nfc(v):
    if isinstance(v, str): return unicodedata.normalize("NFC", v)
    if isinstance(v, list): return [nfc(x) for x in v]
    if isinstance(v, dict): return {nfc(k): nfc(x) for k, x in v.items()}
    return v

def hash_von(prev_hash, entry):
    kanonisch = json.dumps(nfc(entry), sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256((prev_hash + "\n" + kanonisch).encode("utf-8")).hexdigest()

# eine Zeile aus schulungen/export/<datum>-<von>-<bis>.jsonl: { hash, prev_hash, eintrag }
zeile = json.loads(line)
assert hash_von(zeile["prev_hash"], zeile["eintrag"]) == zeile["hash"]
```

Die Kette beginnt mit `prev_hash` = `"0" * 64`.

## Archiv

Gleicher Bucket wie das Finanzarchiv (Object Lock, 10 Jahre), Präfix `schulungen/`:

- `schulungen/export/<JJJJ-MM-TT>-<von>-<bis>.jsonl`: alle neuen Einträge seit dem letzten Export, je Zeile das kanonische JSON
  `{ hash, prev_hash, eintrag }` (`schulungsExportZeile`). Ohne neue Einträge entfällt die Datei.
- `schulungen/anker/<JJJJ-MM-TT>-<bis>.json`: `{ bis_seq, kopf_hash, erstellt_am }`, danach eine Zeile in `schulung_exporte`.
  `von`/`bis` sind die `seq`-Grenzen; ein zweiter Lauf am selben Tag schreibt dieselben Schlüssel mit gleichem Inhalt.

Der Lauf `{ c4: "finanz-export" }` (täglich 03:00, siehe [finanzen.md](./finanzen.md)) führt `exporteAusfuehren` (`schulungExport.ts`)
mit zwei unabhängigen Schritten aus: Finanzen und Schulungen. Scheitert einer, läuft der andere trotzdem; danach wirft der Lauf
mit beiden Meldungen, damit der Fehler in der Lambda sichtbar bleibt (keine asynchronen Wiederholungen, kein doppelter Anker). Der
Schulungsschritt hat keinen Startstichtag. Keine Terraform-Änderung nötig.

## Kette prüfen

`GET /api/schulungen/kette` (`schulungen:verwalten`, Seite `/schulungen/kette`, Anzeige wie `/finanzen/kette` samt Info-Hinweisen zu Prüfung und Archiv) lädt alle Einträge und
den Zähler und prüft mit `pruefeSchulungsKette` (`shared/schulungen.ts`):

- `seq` lückenlos, `prev_hash` stimmt, gespeicherter `hash` = neu berechnet, Zähler passt zu letzter `seq` und letztem Hash
- mit Archiv: jede Zeile in `export/*.jsonl` stimmt mit der Datenbank überein (Hash, `prev_hash`, kanonischer Eintrag); eine
  `seq` im Archiv, die in der Datenbank fehlt, ist ein Fehler; `anker/*.json`: Hash bei `bis_seq` = `kopf_hash`
- alle Versionen der Objekte werden gelesen (`archivLaden` mit den Präfixen `SCHULUNG_ARCHIV_PRAEFIXE`); mehrere Versionen mit gleichem Inhalt (ohne
  `erstellt_am`) sind in Ordnung, unterschiedlicher Inhalt ist ein Fehler („Die Datei im Archiv wurde überschrieben“)
- Einträge nach dem letzten Export sind kein Fehler, das Ergebnis zählt sie (`nichtExportiert`)

Ohne Archiv-Bucket (lokal) wird nur gegen die Datenbank geprüft (`archivEingerichtet: false`). Ist das Archiv nicht erreichbar, antwortet
die Route mit 502.

## Push

Bereich „Schulungen“ in [benachrichtigungen.md](./benachrichtigungen.md), Code in `schulungBenachrichtigungen.ts`.

- **`schulungen.bestaetigen`** (standardmäßig an, nicht abschaltbar): „Bitte bestätige deine Teilnahme an der Schulung <Name> vom
  TT.MM.JJJJ.“, Ziel `/app/schulungen`. Sofort nach Abschluss/Nachtrag an alle Aufgeführten (best effort, auch an die handelnde
  Person). Erinnerung als Job-Aufgabe `schulungen.erinnerungen`: **täglich ab 18 Uhr** (Berlin) an den 4 Tagen nach dem Abschluss-
  bzw. Nachtragstag, solange die Person offen ist; Dedupe-Schlüssel `schulung-bestaetigen:<seq>:<sub>:<datum>`.
- **`schulungen.unbestaetigt`** (standardmäßig an, abschaltbar): am 5. Tag ab 18 Uhr einmal je Abschluss/Nachtrag, wenn noch jemand
  offen ist, an alle Zuständigen der Schulung (Posten-Inhaber nach `rechteAktiv`; ohne Zuständigkeit die Inhaber von
  `schulungen:verwalten`). Text „Noch nicht bestätigt (<Name>, TT.MM.JJJJ): user1, user2, …“, ab 5 Namen „user1, user2, user3 und n
  weitere“; Ziel die Event-Seite; Dedupe-Schlüssel `schulung-offen:<seq>`. Keine Push bei einer Ablehnung.

Einträge, die älter als 6 Tage sind, lösen nichts mehr aus.

## Seiten

| Seite                                 | Zweck                                                                                                                                                                                                                                                                              |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/schulungen`                         | „Meine Schulungen“ (offene Bestätigungen mit beiden Buttons, je Schulung „gültig bis“ bzw. „keine gültige Schulung“), darunter für Zuständige/Verwalter „Verwaltete Schulungen“ (Karte je Schulung mit Zahlen) und „Schulung anlegen“ (`schulungen:verwalten`)                     |
| `/schulungen/neu`, `…/:id/bearbeiten` | Name, Beschreibung, Gültigkeit (`ZahlFeld`, Monate)                                                                                                                                                                                                                                |
| `/schulungen/:id`                     | Kopf, „Fällig“ (Karten je Mitglied mit `StatusName`, Zustand-Badge, gültig bis, offen; Filter „nur fällige“), „Termine“ (mit laufenden Terminfindungen), „Zuständigkeit“ (Historie, Pflege nur mit `schulungen:verwalten`), „Termin anlegen“, „Terminfindung starten“, Archivieren |
| `/umfragen/neu?schulung=<id>`         | Terminfindung für die Schulung (siehe „Terminfindung“)                                                                                                                                                                                                                             |
| `/schulungen/kette`                   | Kette prüfen (`schulungen:verwalten`)                                                                                                                                                                                                                                              |
| `/kalender/events/:id`                | Abschnitt „Schulung“ (Abschluss, Nachtrag, eigene Antwort, für Verwalter Liste der Teilnehmenden mit Antwort)                                                                                                                                                                      |

Menüpunkt „Schulungen“ in `AppLayout` für alle mit Profilzeile; E2E-Routen in `packages/e2e/routen.ts`.

## API

Alle Routen unter `/api` in `routes/schulungen.ts`; `nurVerwalter` = `schulungen:verwalten`, `darfSchulung` siehe Rechte.

| Route                                                           | Recht                  | Hinweise                                                                                                      |
| --------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| `GET /schulungen`                                               | eingeloggt             | Liste; Fälligkeitszahlen nur, wo `darfSchulung`                                                               |
| `POST /schulungen`, `PUT /schulungen/:id`                       | `schulungen:verwalten` | 409 bei doppeltem Namen                                                                                       |
| `PUT /schulungen/:id/archiv`                                    | `schulungen:verwalten` | `{ archiviert }`                                                                                              |
| `DELETE /schulungen/:id`                                        | `schulungen:verwalten` | 409, solange Termine existieren (dann archivieren)                                                            |
| `GET /schulungen/:id`                                           | eingeloggt             | Detail; Fälligkeiten und Antworten der Termine nur mit `darfSchulung`                                         |
| `POST/PUT/DELETE /schulungen/:id/zustaendigkeiten[/:zid]`       | `schulungen:verwalten` | `{ postenId, startDatum, endDatum }`; 409 bei Überschneidung, 400 bei unbekanntem Posten                      |
| `GET /schulungen/:id/einladungsvorschlag?datum=&monate=[&em=1]` | `darfSchulung`         | Subs der Einladungsliste (`em=1`: zusätzlich EMs mit ablaufendem Nachweis)                                    |
| `GET /schulungen/meine`                                         | eingeloggt             | eigene Nachweise und offene Bestätigungen                                                                     |
| `POST /schulungen/termine/:terminId/abschluss`                  | `darfSchulung`         | `{ teilnehmende }`; 409, wenn schon abgeschlossen, Event fehlt oder abgesagt oder Beginn liegt in der Zukunft |
| `POST /schulungen/termine/:terminId/nachtrag`                   | `darfSchulung`         | `{ teilnehmende }`; 409 vor dem Abschluss oder wenn jemand schon aufgeführt ist                               |
| `PUT /schulungen/termine/:terminId/antwort`                     | eigene Person          | `{ teilgenommen }`; siehe „Bestätigen und Ablehnen“                                                           |
| `GET /schulungen/kette`                                         | `schulungen:verwalten` | Prüfergebnis (`SchulungsKettenDto`)                                                                           |

Kalender: `POST /kalender/events` mit `schulungId` (siehe oben), `GET /kalender/events/:id` trägt `schulung` (`EventSchulungDto`);
`PUT`, `PUT …/absage` und `DELETE /kalender/events/:id` genügt bei Schulungsterminen `darfSchulung`. Umfragen: `POST /umfragen` mit `schulung`,
`UmfrageListeDto.schulung`, `SchulungDetailDto.terminfindungen` (siehe „Terminfindung“).

## Bausteine

- `SchulungZustandBadge`, `SchulungAntwortBadge`, `SchulungAntwortButtons` (`schulungAnzeige.tsx`), siehe
  [ui-bausteine.md](./ui-bausteine.md). Texte und Zustands-Labels in `i18n.ts`.

## Bekannte Einschränkungen

- Offen / später: Push an Mitglieder, deren Schulung bald abläuft (bewusst nicht: der Posten lädt ein); Schulungen auf der
  Mitgliederseite und in der Historie anderer anzeigen; mehrere Schulungen an einem Termin.
