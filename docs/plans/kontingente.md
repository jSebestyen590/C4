# Plan: Getränke-Kontingente je Event

Für manche Events vereinbart eine Gastgeberin vorab ein **Kontingent**: Sie zahlt die Getränke aller Gäste bis zu einer
Summe. Bisher auf Papier, mit abgestrichenen Beträgen. Neu: Kontingente am Event anlegen, am Handy abstreichen,
abschließen.

## Entscheidungen (mit dir geklärt am 10.12.2026)

- **Nebenbuch wie das Buch**: keine Journalbuchungen, keine Konten. Alles Geld läuft **bar über die Eventkasse** und landet
  so in deren Kassenabrechnung als Einnahme (Vorauszahlung, Aufstocken, Rest-Auszahlung, Barzahlung am Ende).
  „Per Rechnung“ markiert das Kontingent; die Finanzer:in legt daraus einen vorbefüllten Rechnungsentwurf an.
- **Rechte**: alles (anlegen, aufstocken, abstreichen, stornieren, abschließen) für alle mit `kasse:zaehlen`.
  Lesen der Finanzen-Übersicht `finanzen:lesen`, Betragsliste pflegen `finanzen:verwalten`, Rechnungsentwurf anlegen
  `finanzen:buchen` (wie bisher).
- **Vorgefertigte Beträge**: eine globale Liste (Bezeichnung optional, Betrag), gepflegt unter Finanzen.
- **Vorauszahlung erschöpft**: Abstreichen über den Rest hinaus ist gesperrt (API 409, UI-Hinweis mit „Aufstocken“ bzw.
  „Nur Rest abstreichen (X €)“; den Rest zahlt der Gast selbst).
- Mehrere Kontingente je Event (je Empfänger eins, Empfänger nicht eindeutig erzwungen).

Eigene Festlegungen (ohne Rückfrage, Standard-Muster im Repo):

- **Empfänger**: Mitglied (`mitglied_sub`) oder externer Name (`extern_name`), genau eins, wie `buch_seiten`
  (`SegmentedControl` + `MitgliedSelect`/`TextInput` aus `FinanzenBuchPage.tsx:38–130`).
- **Nur INSERT** für Kontingente, Einträge und Abschlüsse (Guard `finanzenNurInsert.test.ts`). Korrektur per Storno
  (Gegeneintrag, `storno_von`, Begründung Pflicht, im Dialog vorbelegt mit „Vertippt“). Ein Abschluss lässt sich
  stornieren (Begründung) → Kontingent wieder offen. Einzige änderbare Tabelle: die Betragsliste (Konfiguration, keine
  Finanzdaten).
- **Abstreichen bucht sofort** (geklärt 10.12.2026): jeder Tipp auf eine Betrags-Taste ist ein eigener Eintrag, wie ein
  Strich auf Papier (`formel` = Bezeichnung und Betrag der Taste, z. B. „Bier 1,50“). Deutliches Feedback: grünes
  Aufleuchten der Taste und des Stands, Vibration (wo unterstützt), Meldung „1,50 € abgestrichen“ mit „Rückgängig“
  (einige Sekunden; storniert ohne Dialog mit Begründung „Rückgängig“). Die freie Eingabe (`BetragFeld` mit `rechnen`,
  Ergebnis „= 4,50 €“ immer daneben) hat einen eigenen Knopf „Abstreichen“ und bucht ebenfalls einen Eintrag mit
  Formeltext.
- **Event löschen** mit Kontingent: 409 („Event hat Kontingente, sag es stattdessen ab“). Absagen bleibt möglich.
  Abgesagte Events: keine neuen Kontingente, vorhandene bleiben bedienbar (Abschluss).
- Kein Push.

## Fachlicher Ablauf

**Vorauszahlung** (`art = 'vorauszahlung'`):

1. Anlegen mit Empfänger und erster Einzahlung (Pflicht, > 0), Bestätigung „200,00 € bar in die Eventkasse erhalten?“.
2. Abstreichen (Verbrauch). Rest = Σ Einzahlungen − Σ Verbrauch, immer ≥ 0 (Prüfung in der Transaktion mit
   `sperreBeruehren(tx, 'kontingent:<id>')`).
3. Aufstocken = weitere Einzahlung (Bestätigung wie 1.).
4. Abschluss „Rest auszahlen“: Betrag = Rest (auch 0), Bestätigung „X € bar aus der Eventkasse an <Name> zurückgeben?“.

**Nachträglich** (`art = 'nachtraeglich'`):

1. Anlegen mit Empfänger, ohne Betrag.
2. Abstreichen ohne Grenze. Summe = Σ Verbrauch.
3. Abschluss „Bar bezahlt“ (Betrag = Summe, Bestätigung „X € bar in die Eventkasse erhalten?“) oder „Per Rechnung“
   (optional Notiz für weitere Posten).

Nach dem Abschluss sind Einzahlung, Verbrauch und Storno von Einträgen gesperrt (409), bis der Abschluss storniert ist.
Abschluss-Betrag wird beim Abschluss gespeichert (Snapshot); weicht der aktuelle Stand ab (paralleles Abstreichen), 409
„Stand hat sich geändert“ (Client schickt den erwarteten Betrag mit).

**Rechnung**: `/finanzen/kontingente` listet „Per Rechnung“-Kontingente ohne Rechnungsentwurf. „Rechnungsentwurf anlegen“
(`finanzen:buchen`) ruft `POST /api/finanzen/rechnung-entwuerfe` mit `daten`: Empfänger vorbelegt bei Mitglied
(`{typ:'mitglied',sub}`), sonst leer (Finanzer:in wählt/legt externen Empfänger im Entwurf an); `leistungVon/Bis` =
Event-Datum; ein Freitext-Posten `Getränkekontingent <Eventtitel> (<Datum>)`, `anzahlMilli: 1000`,
`einzelpreisCent` = Summe, Steuersatz/Erlöskonto aus den Rechnungs-Einstellungen (Vorbelegung Waren) bzw. leer;
dann Navigation zu `/finanzen/rechnungen/entwurf/:id`. Die Entwurfs-Id wird im Abschluss vermerkt
(`kontingent_rechnungsentwuerfe`, nur INSERT, `kontingent_id` unique) → nicht doppelt.

## Datenmodell (Migrationen ab `0333`, je ein Statement + `down/`, Indizes `ASYNC` in eigener Datei)

| Tabelle                         | Spalten                                                                                                                                                                                                                |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kontingent_betraege`           | `id`, `bezeichnung text null`, `betrag_cent bigint`, `position int`, `erstellt_am` (änderbar; `PUT` ersetzt die ganze Liste in einer Transaktion)                                                                      |
| `kontingente`                   | `id`, `event_id`, `art text` (`vorauszahlung`/`nachtraeglich`), `mitglied_sub null`, `extern_name null`, `notiz null`, `idempotenz_schluessel`, `erstellt_von`, `erstellt_am`                                          |
| `kontingent_eintraege`          | `id`, `kontingent_id`, `typ text` (`einzahlung`/`verbrauch`), `betrag_cent` (Storno negativ), `formel text null`, `storno_von null`, `storno_begruendung null`, `idempotenz_schluessel`, `erstellt_von`, `erstellt_am` |
| `kontingent_abschluesse`        | `id`, `kontingent_id`, `art text` (`rest_ausgezahlt`/`bar_bezahlt`/`rechnung`), `betrag_cent`, `notiz null`, `storno_von null`, `storno_begruendung null`, `idempotenz_schluessel`, `erstellt_von`, `erstellt_am`      |
| `kontingent_rechnungsentwuerfe` | `id`, `kontingent_id`, `abschluss_id`, `entwurf_id`, `erstellt_von`, `erstellt_am`                                                                                                                                     |

Indizes: `kontingente(event_id)`, `kontingent_eintraege(kontingent_id)`, `kontingent_abschluesse(kontingent_id)`, je
unique `idempotenz_schluessel` (Kontingente, Einträge, Abschlüsse), unique `kontingent_eintraege(storno_von)`,
unique `kontingent_abschluesse(storno_von)`, unique `kontingent_rechnungsentwuerfe(abschluss_id)`.
Drizzle in `api/src/db/schema.ts`. Neue Tabellen außer `kontingent_betraege` in `TABELLEN` und `SQL_TABELLEN` von
`finanzenNurInsert.test.ts`.

Gültiger Abschluss = neuester ohne Storno-Gegenzeile. Muster für Storno/Idempotenz: `api/src/buch.ts` (Abrechnung
Z. 114–200, 455–500; Storno 495–512, `stornoEintrag()` Z. 176).

## Reine Logik (`packages/shared/src/kontingente.ts`, mit Unit-Tests)

- Zod-Schemas: `kontingentEingabeSchema` (art, Empfänger, Einzahlung bei Vorauszahlung Pflicht, `idempotenzSchluessel`),
  `kontingentEintragEingabeSchema` (typ, betragCent > 0, formel ≤ 500), `kontingentStornoSchema` (Begründung 1–500),
  `kontingentAbschlussEingabeSchema` (art passend zur Kontingent-Art, `erwartetCent`, notiz),
  `kontingentBetraegeSchema` (Liste ≤ 30, betragCent > 0, Bezeichnung ≤ 40).
- `kontingentStand(eintraege, abschluesse)` → `{ eingezahltCent, verbrauchtCent, restCent, abschluss | null }`.
- `formelAusAuswahl(auswahl, frei)` baut Betrag und Formeltext aus Tasten-Zählern + freiem Ausdruck.
- DTOs: `KontingentDto` (mit Empfänger `username`/`status` für `StatusName`, Stand), `KontingentEintragDto`
  (mit `erstelltVon` als Mitglied), `KontingentBetragDto`, `KontingentUebersichtDto` (Finanzen-Liste mit Event).

## API (`api/src/routes/kontingente.ts`, Store `api/src/kontingente.ts` + `.fake.ts`, eingehängt über `routes/kontext.ts`)

| Methode | Pfad                                                     | Recht                | Zweck                                                   |
| ------- | -------------------------------------------------------- | -------------------- | ------------------------------------------------------- |
| GET     | `/api/kontingente?eventId=`                              | `kasse:zaehlen`      | Kontingente eines Events mit Stand                      |
| GET     | `/api/kontingente/:id`                                   | `kasse:zaehlen`      | Kontingent mit Einträgen und Abschlüssen                |
| POST    | `/api/kontingente`                                       | `kasse:zaehlen`      | anlegen (Event nicht abgesagt)                          |
| POST    | `/api/kontingente/:id/eintraege`                         | `kasse:zaehlen`      | Einzahlung/Verbrauch                                    |
| POST    | `/api/kontingente/eintraege/:id/storno`                  | `kasse:zaehlen`      | Eintrag stornieren                                      |
| POST    | `/api/kontingente/:id/abschluss`                         | `kasse:zaehlen`      | abschließen                                             |
| POST    | `/api/kontingente/abschluesse/:id/storno`                | `kasse:zaehlen`      | Abschluss stornieren (nicht bei Rechnungsentwurf → 409) |
| GET     | `/api/kontingent-betraege`                               | `kasse:zaehlen`      | Betragsliste                                            |
| PUT     | `/api/kontingent-betraege`                               | `finanzen:verwalten` | Betragsliste ersetzen                                   |
| GET     | `/api/finanzen/kontingente?status=offen\|rechnung\|alle` | `finanzen:lesen`     | Übersicht über alle Events                              |
| POST    | `/api/finanzen/kontingente/:id/rechnungsentwurf`         | `finanzen:buchen`    | Entwurf anlegen (Store ruft `rechnungEntwurfAnlegen`)   |

Fehler: 409 bei Überzug (Rest + Hinweis im Body `restCent`), abgeschlossen, Stand geändert, doppeltem Storno; 400 bei
falscher Abschluss-Art. Idempotenz: gleicher Schlüssel → 200 mit Vorhandenem. Event-Löschen in `api/src/kalender.ts`
prüft Kontingente (409). Optional `EventKasseDto` bzw. `GET /api/kassen/zaehlungen?eventId=` nicht ändern; die
Kontingent-Summe holt sich der Web-Abschnitt selbst.

## Web (mobile first; Finanzen-Übersicht desktop first)

- **Event-Seite** (`EventDetailPage.tsx`, nach `EventKasse` Z. 441, `can('kasse:zaehlen')`): neuer Abschnitt
  `EventKontingente.tsx` „Kontingente“: Karten je Kontingent (Empfänger mit `StatusName` bzw. Name, Art, groß „Rest
  150,00 €“ bzw. „Summe 82,50 €“, Badge abgeschlossen/per Rechnung), ganze Karte klickbar; „Kontingent anlegen“ (Modal:
  Art als `SegmentedControl`, Empfänger, bei Vorauszahlung `BetragFeld`, Bestätigung). Darunter Hinweis „Bar über die
  Kasse: +200,00 € / −50,00 €“ (Summe Einzahlungen/Auszahlungen bzw. Barzahlung), damit die Zählung nachvollziehbar ist.
- **Kontingent-Seite** `/kalender/events/:eventId/kontingente/:id` (Pfadschema der Event-Detailseite übernehmen), in
  `routen.ts` (+ `setup/idQuellen.ts`) eintragen:
  - Kopf: Empfänger, Event, Stand groß (Vorauszahlung: Rest grün, 0 rot; Nachträglich: Summe).
  - **Abstreichen**: `SimpleGrid cols={{ base: 3, sm: 4 }}` große Betrags-Tasten (mind. 64 px hoch, Bezeichnung +
    Betrag). Ein Tipp sendet sofort `POST …/eintraege` (eigener Idempotenz-Schlüssel je Tipp). Tipps werden im Client
    **nacheinander** gesendet (Warteschlange), damit Reihenfolge und Rest-Prüfung stimmen; schnelles Mehrfachtippen
    geht trotzdem.
    - Sofort beim Tipp: gedrückter Zustand + `navigator.vibrate(15)`.
    - Erfolg: Taste und Stand leuchten ~600 ms grün auf (CSS-Keyframes, `prefers-reduced-motion` → nur Farbwechsel
      ohne Skalierung), `navigator.vibrate(40)`, Meldung „1,50 € abgestrichen“ mit „Rückgängig“ (Mantine
      Notification oder feste Leiste unten über der Safe-Area, ~5 s; mehrere Tipps zählen hoch: „3 × abgestrichen,
      4,50 €“, „Rückgängig“ storniert nur den letzten).
    - Fehler (Netz, 409): Taste leuchtet rot und wackelt kurz, `navigator.vibrate([60, 40, 60])`, Meldung mit Grund;
      nichts gebucht.
    - Vibration: Android/Chrome ja; iOS Safari kennt `navigator.vibrate` nicht → dort nur die Animation (Aufruf per
      `'vibrate' in navigator` absichern). Helfer `feedback.ts` (`vibrieren(muster)`), Animation im Baustein.
    - Darunter `BetragFeld rechnen` mit „= x €“ daneben und Knopf „Abstreichen“ (gleiches Feedback).
    - Vorauszahlung: Tasten mit Betrag > Rest sind ausgegraut; Tipp darauf → Hinweis „Nur noch 3,00 € übrig“ mit
      „Rest abstreichen (3,00 €)“ und „Aufstocken“. Rest 0 → alle Tasten ausgegraut, Hinweis groß.
  - „Aufstocken“ (nur Vorauszahlung), „Abschließen“ (Modal je Art, Bestätigungstext wie oben).
  - Verlauf als Karten (neueste oben): Betrag, Formel, wer (`StatusName`), Uhrzeit, Storno-Menü (Begründung, vorbelegt
    „Vertippt“); stornierte grau durchgestrichen. Abschluss mit „Abschluss aufheben“.
  - Idempotenz-Schlüssel je Erfassung wie `EventKasse.tsx` (`schluesselFuer` aus `buchungFormular`); Invalidierung
    der Kontingent-Keys (neu in `finanzenDaten` oder eigener `kontingentDaten.ts`).
- **Finanzen** `/finanzen/kontingente` (Kachel in `FinanzenPage.tsx`, `finanzen:lesen`): Tabelle ab `md`, Karten darunter
  (Event, Datum, Empfänger, Art, Stand, Status), Filter offen / per Rechnung / alle, „Rechnungsentwurf anlegen“ bzw.
  Link zum Entwurf. Knopf „Beträge“ → `/finanzen/kontingente/betraege` (`finanzen:verwalten`): Liste mit Bezeichnung,
  `BetragFeld`, Reihenfolge (Pfeile hoch/runter), Speichern ersetzt die Liste. Vorbelegung per Migration nicht; leere
  Liste → Hinweis auf der Kontingent-Seite „Noch keine Beträge hinterlegt, frei eingeben“.
- Hilfetexte in `finanzenHilfe.ts` (`HILFE.kontingente`).
- Prüfen, ob `BetragFeld` das Ergebnis schon neben dem Ausdruck anzeigt; sonst dort als Option ergänzen und in
  `docs/ui-bausteine.md` eintragen. Die Betrags-Tasten mit Feedback (Aufleuchten, Vibration) als `BetragTasten.tsx` in `ui-bausteine.md` eintragen.

## Phasen (je ein frischer `implementer`)

1. Shared (`kontingente.ts` + Tests), Migrationen, Drizzle-Schema, Store + Fake, Routen, API-Tests, Guard-Listen,
   Event-Löschsperre.
2. Web: `EventKontingente.tsx`, Kontingent-Seite, `BetragTasten.tsx`, Routen, `routen.ts`/`idQuellen.ts`.
3. Web Finanzen: Übersicht, Betragsliste, Rechnungsentwurf-Knopf, Kachel, Hilfe.
4. Doku: neue `docs/kontingente.md` (+ Zeile in `docs/README.md`), Verweis in `docs/kalender.md` („Kasse am Event“) und
   `docs/finanzen.md` (Barkassen: Kontingent-Bargeld läuft über die Kasse), `docs/ui-bausteine.md`.

Branch: `claude/kontingente` (nicht der automatische Worktree-Name), PR gegen `main`.

## Verifikation

- `tester`: Unit/API-Tests, Typecheck, Lint, Build; `pnpm e2e` lokal (Layout-Smoke inkl. neuer Routen, 375 px).
- `browser-check` nacheinander: (a) Kontingent Vorauszahlung anlegen, abstreichen mit Tasten + Formel, Überzug-Sperre,
  Aufstocken, Rest auszahlen, am Handy; (b) Nachträglich, per Rechnung, Finanzen-Übersicht, Rechnungsentwurf öffnet
  vorbefüllt; (c) Betragsliste pflegen. Prüfabläufe nach `## Prüfabläufe` unten (datenändernd → `Spec: ja`).

## Prüfabläufe
