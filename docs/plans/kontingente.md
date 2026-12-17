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

## Datenmodell (Migrationen ab `0337`, je ein Statement + `down/`, Indizes `ASYNC` in eigener Datei)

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
    „Vertippt“); stornierte grau durchgestrichen. Abschluss mit „Abschluss stornieren“.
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
  vorbefüllt; (c) Betragsliste pflegen. Prüfabläufe nach `## Prüfabläufe` unten (datenändernd → Flow-Spec).

## Stand der Umsetzung

Stand 14.12.2026, Branch `claude/kontingente`, PR #150, auf dev deployt (nach Feedback-Runde 6; `main` mit hono 5
hineingemergt).

Feedback-Runde 7 (14.12.2026):

- Feld weiter oben: iOS scrollt ein angetipptes Feld selbst (auch mit `inputMode="none"`), „Abstreichen“ landete unter dem
  Tastenfeld. Ein Nachscrollen nach dem Browser-Scroll (Commit `4e08886`) machte es am iPhone schlimmer (Tastenfeld mitten im
  Bild) und ist zurückgenommen. Stattdessen: `BetragFeld` fokussiert ein unfokussiertes Feld bei Touch-Tipp (< 10 px
  Bewegung) selbst (`preventDefault` in `touchend`, `focus({ preventScroll: true })`), Drags bleiben unberührt; bereits
  fokussiert bleibt der native Tipp (Cursor). `RechenTastatur` verankert sich am `visualViewport` (`bottom` aus
  `innerHeight - vv.height - vv.offsetTop`, bei `resize`/`scroll`) und rechnet die Sichtbarkeit mit dessen Unterkante.
  Spec ergänzt (Tipp, Unterkante == Viewport, Feld oben). Am echten iPhone noch zu prüfen (WebKit lokal nicht verfügbar).

Fehlerbehebung vor dem Merge (14.12.2026, aus den Flow-Specs):

- Rechnungsentwurf verwerfen (`DELETE /finanzen/rechnung-entwuerfe/:id`) vermerkt insert-only in `kontingent_entwurf_verworfen`
  (Migrationen `0353`–`0355`, Unique-Index auf `abschluss_id` entfällt); `zeilenLaden` blendet verworfene Vermerke aus → neuer
  Entwurf anlegbar, Abschluss stornierbar, kein toter Link. Gestellte Entwürfe zählen weiter. Ein direkt in der DB gelöschter
  Entwurf ist nicht abgedeckt (nur der API-Weg).
- `RechenTastatur`: Scroll rechnet mit der Endlage (`innerHeight - Höhe`) statt der einfahrenden Oberkante; Container
  `data-rechentastatur-ziel` erweitert den sichtbaren Bereich (Kontingent-Seite: Feld + „Abstreichen“). `body`-Padding bleibt
  nach dem Schließen bis zum `click` (Fallback 600 ms) → ein Tipp auf einen Knopf außerhalb löst aus.
- Specs: beide Rechentastatur-Punkte streng geprüft, neuer Ablauf „Rechnungsentwurf verwerfen“; `kontingente.spec.ts` lokal
  13/13 grün. Handy-Check (375 px) Kontingent-Seite und Beleg einreichen ok. Bei „Beleg einreichen“ gibt es (wie bisher) keine
  Ergebniszeile, weil dort `ergebnisAnzeigen` nicht gesetzt ist.

Feedback-Runde 6 (14.12.2026):

- Zwei neue Push-Arten (`kontingente.abschliessen`, `kontingente.finanzen`, siehe [kontingente.md](../kontingente.md#benachrichtigungen)).
  (a) Empfänger: Mitglieder der letzten Schicht plus verantwortliche Person; Zeitpunkte: Event-Ende und Folgetag 12:00.
  (b) Täglich ab 9:00 an `finanzen:buchen`, nur noch nicht gemeldete Kontingente (offen nach Event-Ende oder per Rechnung ohne
  Entwurf). `KontingentEventInfo` trägt dafür `ende`.

Feedback-Runde 5 (14.12.2026):

- Kontingent-Seite lädt den Stand selbst neu, damit ein zweites Gerät den aktuellen Rest sieht: `useKontingent(id, pausiert)`
  mit `refetchInterval` 10 s (nur sichtbare Seite) und `refetchOnWindowFocus: 'always'` (wegen globaler `staleTime` 30 s;
  nur diese Query, global unverändert, Event-Liste nicht). Kein Intervall nach gültigem Abschluss und solange eigene Tipps
  offen sind (`kontingentNeuladenIntervall`, Test in `kontingentDaten.test.ts`; `KontingentInhalt` meldet
  `abstreichen.offen` per `onOffen` an `KontingentPage`). `buchen` ruft `cancelQueries` auf den Detail-Key vor dem Invalidieren.
- Getestet: Unit/Typecheck/Lint/Build grün, `pnpm e2e --grep kontingent` lokal grün; Prüfablauf „Zwei Geräte“ lokal mit zwei
  Playwright-Kontexten grün (Temp-Spec, nicht eingecheckt).

Feedback-Runde 4 (14.12.2026):

- Hinweis bei abgeschlossenem Kontingent: „Du kannst das Kontingent wieder öffnen, indem du den Abschluss stornierst.“;
  Menüpunkt, Dialog und Button heißen jetzt „Abschluss stornieren“ / „Stornieren“ (vorher „aufheben“).
- Eigene Rechentastatur `RechenTastatur.tsx` (+ `.module.css`) in `BetragFeld` mit `rechnen`, nur bei `(pointer: coarse)`:
  Feld `inputMode="none"`, festes Tastenfeld unten per `Portal` (z-index 300, Safe-Area), `body` bekommt unten Padding in
  Tastenfeld-Höhe, Feld wird darüber gescrollt; „Fertig“/Tipp außerhalb = Blur. Gilt für alle Aufrufer (Kontingent,
  Beleg einreichen, Beleg- und Rechnungsposten der Finanzen; dort am Desktop unverändert). Option `rechenTasten` entfällt.
  Test `BetragFeld.test.tsx`.

Feedback-Runde 3 (13.12.2026):

- Schnelles Mehrfachtippen auf dieselbe Betrags-Taste zeigt eine Blase „2×“, „3×“ … auf der Oberkante der Taste
  (`useTippSerie` in `BetragTasten.tsx`, Klassen `.serie*` im CSS): zählt optimistisch je Tipp, Pause > 1,5 s oder andere
  Taste → wieder 1; poppt je Tipp, blendet nach der Pause aus. Keine Meldung unter den Tasten; Fehler weiter nur im Dialog.

Feedback-Runde 2 (13.12.2026):

- Rückgängig-Meldung unter den Tasten entfernt (verwirrend); Korrektur nur über Storno im ⋯-Menü des Verlaufs.
  Aufleuchten, Vibration, Fehlerdialog und Rest-Hinweis bleiben.
- Mitglieder auf den Kontingent-Seiten nicht mehr verlinkt (`StatusName` ohne `mitgliedLink`).
- Rechentasten der freien Eingabe: jetzt eigene Rechentastatur auf Touch-Geräten (native Handy-Tastaturen haben keine Rechenzeichen).

Feedback-Runde 1 (13.12.2026):

- Tasten leuchten sofort beim Tipp grün (optimistisch), ohne Drück-Animation; Stand blinkt erst nach Server-Bestätigung.
  Fehler → großer Dialog „Nicht abgestrichen“ (schließt nur mit „OK“, mehrere Fehler in einem Dialog), Rest-Hinweis bei 409
  bleibt danach stehen (`useAbstreichen` in `BetragTasten.tsx`).
- ⋯-Menü im Verlauf: die feste Rückgängig-Leiste verdeckte es (Tipp traf „Rückgängig“). Meldung steht jetzt inline unter
  den Tasten in einem reservierten Slot.
- Preise je Kontingent: Betragsliste ist ein Pool; Auswahl beim Anlegen (`BetragAuswahl.tsx`), Anpassen nur aus dem Pool
  („Beträge anpassen“, `PUT /kontingente/:id/tasten`), Kopie in `kontingent_tasten` (Migrationen `0351`, `0352`). Veraltete
  Werte bleiben, bis man sie abwählt.
- Freie Eingabe: `BetragFeld` mit `rechnen` zeigt auf Touch-Geräten die `RechenTastatur` (statt Option `rechenTasten`); Parser kennt × ÷ − und `:`.
  Ergebniszeile hält ihren Platz frei.

- **Shared**: `packages/shared/src/kontingente.ts` (Schemas, `kontingentStand`, `kontingentAbschlussBetragCent`, `formelAusAuswahl`, DTOs).
- **API/DB**: Migrationen `0337`–`0350` (nach Merge mit `main` umnummeriert, `0333`–`0336` belegt das Protokoll-Archiv),
  Store `packages/api/src/kontingente.ts` + `.fake.ts`, Routen `packages/api/src/routes/kontingente.ts`, Event-Löschsperre in
  `routes/kontext.ts` (`eventLoeschenMitPruefung`).
- **Web**: `EventKontingente.tsx`, `pages/KontingentPage.tsx` (Route `/kalender/events/:id/kontingente/:kontingentId`),
  `BetragTasten.tsx` + `.module.css`, `abstreichLogik.ts`, `haptik.ts`, `kontingentDaten.ts`
  (`kontingentStandAnzeige`), `pages/FinanzenKontingentePage.tsx`, `pages/FinanzenKontingentBetraegePage.tsx`,
  `BetragFeld` Option `ergebnisAnzeigen`.
- **Doku**: `docs/kontingente.md`, Verweise in README, kalender, finanzen, datenbank, e2e, ui-bausteine.

Abweichungen vom Plan:

- Route-Param des Events heißt `:id` (wie die Event-Detailroute), nicht `:eventId`.
- Vibrations-Helfer heißt `haptik.ts` (`feedback` ist im Repo schon belegt).
- Rechnungsentwurf-Endpunkt ohne Idempotenz-Schlüssel; doppelt → 409 mit `rechnungsentwurfId`, die Seite navigiert dorthin.
- Keine Rückgängig-Meldung nach dem Abstreichen (Runde 2 entfernt); Korrektur per Storno im Verlauf.
- Nach „Rest ausgezahlt“ zeigt der Stand „Rest 0,00 €“ und „X € ausgezahlt“.

Bekannte offene Punkte:

- Wird ein Rechnungsentwurf von Hand gelöscht, bleibt der Vermerk: Abschluss nicht mehr stornierbar, kein neuer Entwurf.
- Validierungsfehler der Betragsliste stehen unten bei „Speichern“, nicht an der betroffenen Zeile.
- Pool-Zeilen ohne Bezeichnung sind erlaubt (Anzeige „Ohne Bezeichnung“); ggf. Pflichtfeld machen.
- Escape schloss im Browser-Check das ⋯-Menü nicht (evtl. Werkzeug-Artefakt), am Gerät prüfen.
- Flow-Specs: geschrieben in `packages/e2e/kontingente.spec.ts` (acht Abläufe, inkl. Zwei Geräte); Hinweise zu Abweichungen und Mängeln stehen in `docs/e2e.md`.

Getestet: Unit/API/Web-Tests, Typecheck, Lint, Build grün; `pnpm e2e` lokal grün für die Kontingent-Routen (Gesamtlauf:
`/belege` Phone scheitert an verschachteltem `<p>` aus `main`, nicht Teil dieses Features); Browser-Checks (a)–(c) lokal
gegen dev, Befunde behoben und nachgeprüft. Testdaten auf dev: Event „E2E Nachweis“ mit drei E2E-Kontingenten, ein
Rechnungsentwurf, Betragsliste mit „E2E“-Beträgen.

## Prüfabläufe

### Betragsliste pflegen

Route: /finanzen/kontingente/betraege · Breite: Desktop (danach Telefon 375×812 nur Layout) · Spec: kontingente.spec.ts (ändert Daten, Finanzen)
Vorbedingung: Benutzer mit Finanzrecht (Testuser2); die Betragsliste ist leer oder wird vorher geleert.

1. Öffne `/finanzen`, Klick auf Kachel "Kontingente"; Erwartet: URL `/finanzen/kontingente`, Filter "Offen", "Per Rechnung", "Alle" und Knopf "Beträge" sichtbar
2. Klick Knopf "Beträge"; Erwartet: URL `/finanzen/kontingente/betraege`, Überschrift "Beträge"
3. Klick Button "Betrag hinzufügen" viermal; Erwartet: 4 Zeilen mit Feldern "Bezeichnung" (Platzhalter "z. B. Bier") und "Betrag" (Platzhalter "0,00")
4. Klick Button "Speichern" (alle Beträge leer); Erwartet: Meldung "Der Betrag muss größer als 0 sein.", nichts gespeichert
5. Zeile 1: Bezeichnung = "E2E Bier", Betrag = "1,50"; Zeile 2: "E2E Wasser", "1,00"; Zeile 3: "E2E Wein", "3,50"; Zeile 4: Bezeichnung leer, Betrag = "0"
6. Klick Button "Speichern"; Erwartet: Meldung "Der Betrag muss größer als 0 sein."
7. Zeile 4: Betrag = "0,50"
8. Klick Button "Nach oben" in Zeile 3 (E2E Wein); Erwartet: Reihenfolge Bier, Wein, Wasser, (leer)
9. Klick Button "Entfernen" in Zeile 4, danach Button "Betrag hinzufügen", Zeile 4: Betrag = "0,50"
10. Klick Button "Speichern"
    Erwartet: Meldung "Die Beträge sind gespeichert."; nach Neuladen der Seite stehen die Zeilen in der Reihenfolge "E2E Bier" 1,50 · "E2E Wein" 3,50 · "E2E Wasser" 1,00 · (ohne Bezeichnung) 0,50. Telefon 375 px: kein horizontaler Scroll, Felder und Buttons mindestens 42 px hoch, Eingabeschrift 16 px, keine Konsolenfehler.
    Hinweis für die Spec: Die Liste ist ein einziger Datensatz, Speichern überschreibt sie. Aufräumen: alle Zeilen entfernen und Speichern, oder den Zustand vor dem Test wiederherstellen. Die Zeile ohne Bezeichnung ist erlaubt.

### Kontingent Vorauszahlung: anlegen, abstreichen, stornieren, abschließen

Route: /kalender/events/:id (Abschnitt „Kontingente“) → /kalender/events/:id/kontingente/:kontingentId · Breite: Telefon · Spec: kontingente.spec.ts (ändert Daten, Finanzweg Eventkasse)
Vorbedingung: Event ohne Kontingent (z. B. „E2E Nachweis“), Betragsliste gepflegt: „E2E Bier“ 1,50 · „E2E Wein“ 3,50 · „E2E Wasser“ 1,00 · (ohne Bezeichnung) 0,50. Beim Handy-UA ggf. zuerst Dialog „Zum Home-Bildschirm hinzufügen“ mit Button „Verstanden“ schließen.

1. Klick Button „Kontingent anlegen“ (Abschnitt „Kontingente“)
2. Im Dialog „Kontingent anlegen“ Art „Vorauszahlung“ (Standard), Umschalter „Extern“ wählen
3. Feld „Externer Name“ = „E2E Gastgeberin“; Feld „0,00“ (Einzahlung) = „10,00“; im Abschnitt „Beträge (optional)“ Zeilen „E2E Bier“, „E2E Wein“, „E2E Wasser“ und „Ohne Bezeichnung 0,50 €“ antippen
4. Klick Button „Weiter“
5. Bestätigung „10,00 € bar in die Eventkasse erhalten?“ und „4 Beträge gewählt.“: Klick Button „Ja, erhalten“
6. Erwartet: Weiterleitung auf Kontingent-Seite; Überschrift „E2E Gastgeberin“, „Vorauszahlung“, Rest „10,00 €“, „Eingezahlt 10,00 €“, „Abgestrichen 0,00 €“, Verlauf: „10,00 € Einzahlung“
7. Klick 3× Taste „E2E Bier“. Erwartet: Rest „5,50 €“, Verlauf 3 Einträge „Abgestrichen · E2E Bier 1,50“, keine Meldung unter den Tasten; jede Taste leuchtet schon beim Tipp grün, vor der Antwort
8. Klick Taste „E2E Bier“, dann im ⋯-Menü des neuesten Verlaufseintrags „Stornieren“ mit Begründung. Erwartet: nur dieser Eintrag storniert (Eintrag „Storno Abgestrichen“), Rest „5,50 €“
9. Im Verlauf bei einem „Abgestrichen“-Eintrag Menü „Eintrag-Aktionen“ → „Stornieren“. Dialog „Eintrag stornieren“, Feld „Begründung“ = „Vertippt“ (vorbelegt) → Klick „Stornieren“. Erwartet: Eintrag durchgestrichen mit „STORNIERT“, Rest steigt um 1,50 €. Wiederholen bis Rest „7,00 €“
10. Feld „z. B. 3 × 1,50“: „2“ tippen, „×“ tippen (am Desktop über die Tastatur, auf Touch-Geräten über das Tastenfeld; Feld bleibt fokussiert), „1,25“ tippen. Erwartet: Anzeige „= 2,50 €“. Klick Button „Abstreichen“. Erwartet: Rest „4,50 €“, Verlaufseintrag „2,50 € Abgestrichen“ mit Text „2×1,25“
11. Klick Taste „E2E Wein“. Erwartet: Rest „1,00 €“; Tasten „E2E Bier“ und „E2E Wein“ deaktiviert, „E2E Wasser“ und „0,50 €“ aktiv
12. Klick (gesperrte) Taste „E2E Wein“. Erwartet: Hinweis „Nur noch 1,00 € übrig“ mit Buttons „Rest abstreichen (1,00 €)“ und „Aufstocken“
13. Klick Button „Aufstocken“ (im Hinweis). Dialog „Aufstocken“, Feld „0,00“ = „5,00“ → „Weiter“ → Bestätigung „5,00 € bar in die Eventkasse erhalten?“ → „Ja, erhalten“. Erwartet: Rest „6,00 €“, Eingezahlt „15,00 €“
14. Klick Button „Abschließen“. Dialog „Abschließen“ mit „Rest zurückgeben: 6,00 €“ → Klick „Weiter“ → Bestätigung „6,00 € bar aus der Eventkasse an E2E Gastgeberin zurückgeben?“ → Klick „Ja, zurückgegeben“
15. Erwartet: Badge „REST AUSGEZAHLT“, Text „Rest ausgezahlt, 6,00 €. Du kannst das Kontingent wieder öffnen, indem du den Abschluss stornierst.“, Tasten (E2E Bier/Wein/Wasser, Freie Eingabe) nicht mehr sichtbar, Verlauf-Eintrag „Abschluss: Rest ausgezahlt“
16. Menü „Abschluss-Aktionen“ → „Abschluss stornieren“. Dialog „Abschluss stornieren“ („Abschluss „Rest ausgezahlt“ über 6,00 € stornieren?“), Feld „Begründung“ = „Vertippt“ (vorbelegt) → Klick „Stornieren“. Erwartet: Kontingent wieder offen, Tasten „E2E Bier“, „E2E Wein“, „E2E Wasser“ aktiv, „Abschließen“ sichtbar
17. Erneut „Abschließen“ → „Weiter“ → „Ja, zurückgegeben“ (Rest auszahlen)
18. Link „Zurück zum Event“. Erwartet: Abschnitt „Kontingente“ enthält klickbare Karte „E2E Gastgeberin“, „Vorauszahlung“, Badge „REST AUSGEZAHLT“, „Rest 6,00 €“ und „Bar über die Kasse: +15,00 € / −6,00 €“; Klick auf die Karte öffnet die Kontingent-Seite
    Erwartet (durchgehend): kein horizontaler Scroll bei 375 px, Tasten 64 px hoch, Buttons/Eingaben ≥ 42 px, Eingabeschrift 16 px, keine Konsolenfehler. Hinweis für die Spec: Die Beträge hängen von der Zahl der Storno-Schritte ab. Die Rest-Beträge nach jedem Schritt prüfen.

### Kontingent nachträglich, per Rechnung abschließen und Rechnungsentwurf anlegen

Route: /kalender/events/:id → /kalender/events/:id/kontingente/:kontingentId → /finanzen/kontingente · Breite: Telefon, dann Desktop (ab Schritt 14) · Spec: kontingente.spec.ts (ändert Daten, Finanzen-Pfad)
Vorbedingung: Event "E2E Nachweis", Pool mit "E2E Bier", "E2E Wein", "E2E Wasser", Mitglied Testuser3 (ohne Adresse reicht für die Anzeige), Benutzer Testuser2 (Admin). Es dürfen schon andere Kontingente am Event existieren.

1. Öffne die Event-Seite, Abschnitt "Kontingente"
2. Klick Button "Kontingent anlegen"
3. Klick Tab "Nachträglich"
4. Klick Tab "Mitglied"
5. Feld "Mitglied" = "Testuser3", Option "Testuser3 (Testuser Drei)" wählen
6. Erwartet: kein Feld "Einzahlung" sichtbar. Im Abschnitt "Beträge (optional)" Zeilen "E2E Wein" und "E2E Wasser" antippen. Klick Button "Weiter"
7. Dialog "Kontingent anlegen?" ("Kontingent „Nachträglich“ für Testuser3 anlegen?"): Klick Button "Anlegen"
8. Erwartet: Kontingent-Seite mit "Summe 0,00 €" und "Testuser3" (fett, Statusfarbe)
9. Klick Taste "E2E Wein" zweimal, Klick Taste "E2E Wasser" einmal
10. Erwartet: "Summe 8,00 €", keine Taste deaktiviert
11. Klick Button "Abschließen". Tab "Bar bezahlt" ist vorgewählt: Klick Button "Weiter", Erwartet Text "8,00 € bar in die Eventkasse erhalten?", Klick Button "Zurück"
12. Klick Tab "Per Rechnung", Feld "Notiz für die Rechnung (optional, z. B. weitere Posten)" = "E2E plus Snacks", Klick Button "Weiter", Erwartet Text "Per Rechnung über 8,00 € abschließen?", Klick Button "Abschließen"
13. Erwartet: Badge "PER RECHNUNG", Text "Abgeschlossen" und "Per Rechnung, 8,00 €", Verlauf enthält "Abschluss: Per Rechnung" und "E2E plus Snacks"
14. Wechsle zu Desktop-Breite, öffne /finanzen/kontingente
15. Tab "Offen": Erwartet Text "Keine Kontingente gefunden." (das Kontingent ist nicht enthalten)
16. Tab "Per Rechnung": Erwartet eine Zeile mit "E2E Nachweis", Datum "03.12.2026", "Testuser3", "Nachträglich", "8,00 €", Badge "PER RECHNUNG", Button "Rechnungsentwurf anlegen"
17. Tab "Alle": Erwartet zwei Zeilen zum Event "E2E Nachweis" (Vorauszahlung und Nachträglich)
18. Klick auf die Zeile von Testuser3, Erwartet: Kontingent-Seite des Kontingents. Zurück zur Liste, Tab "Per Rechnung"
19. Klick Button "Rechnungsentwurf anlegen"
20. Erwartet: Route /finanzen/rechnungen/entwurf/:id; Empfänger "Testuser3 · Testuser Drei"; Leistungsdatum "03.12.2026"; Betreff "Getränkekontingent E2E Nachweis"; Posten "Getränkekontingent E2E Nachweis (03.12.2026)" mit Anzahl 1, Einzelpreis "8,00", Steuer % 19; Summe "8,00 €"; Einleitung "E2E plus Snacks". Nicht stellen
21. Zurück zu /finanzen/kontingente, Tab "Per Rechnung": Erwartet Link "Zum Entwurf" (Ziel /finanzen/rechnungen/entwurf/:id), kein Button "Rechnungsentwurf anlegen" mehr; Kontingent-Seite bietet "Abschluss stornieren" nicht mehr an
22. Öffne die Event-Seite: Erwartet "Bar über die Kasse: +15,00 € / −6,00 €" (unverändert durch das Rechnungs-Kontingent)
    Erwartet (Gesamt): Das Kontingent ist per Rechnung abgeschlossen und hat genau einen Entwurf; keine Konsolenfehler. Aufräumen: Entwurf verwerfen ("Entwurf verwerfen"), Testdaten mit Präfix E2E.

### Rechnungsentwurf verwerfen

Route: /finanzen/kontingente → /finanzen/rechnungen/entwurf/:id → /kalender/events/:id/kontingente/:kontingentId · Breite: Desktop (Finanzen), dann Telefon für die Kontingent-Seite · Spec: kontingente.spec.ts (ändert Daten, Finanzen-Pfad)
Vorbedingung: Event "E2E Verwerfen" mit Kontingent "Nachträglich" (extern "E2E Verworfen"), 7,00 € verbraucht und per Rechnung abgeschlossen (per API), Benutzer Testuser2 (Admin).

1. Öffne /finanzen/kontingente, Tab "Per Rechnung"
2. Erwartet: Zeile "E2E Verwerfen" mit Button "Rechnungsentwurf anlegen", kein Link "Zum Entwurf"
3. Klick Button "Rechnungsentwurf anlegen"
4. Erwartet: Route /finanzen/rechnungen/entwurf/:id
5. Klick Button "Entwurf verwerfen", im Dialog "Entwurf verwerfen?" Klick Button "Verwerfen"
6. Erwartet: Route /finanzen/rechnungen
7. Öffne /finanzen/kontingente, Tab "Per Rechnung"
8. Erwartet: Zeile "E2E Verwerfen" ohne Link "Zum Entwurf", mit Button "Rechnungsentwurf anlegen"
9. Klick Button "Rechnungsentwurf anlegen", dann wieder "Entwurf verwerfen" und "Verwerfen"
10. Erwartet: Route /finanzen/rechnungen
11. Öffne die Kontingent-Seite des Kontingents: Erwartet Text "Per Rechnung, 7,00 €"
12. Klick Button "Abschluss-Aktionen", Menüpunkt "Abschluss stornieren", Feld "Begründung" = "E2E Entwurf verworfen", Klick Button "Stornieren"
13. Erwartet: Dialog zu, Button "Abschließen" sichtbar (Kontingent wieder offen)
    Erwartet (Gesamt): Nach dem Verwerfen verhält sich das Kontingent wie "per Rechnung ohne Entwurf"; keine Konsolenfehler. Aufräumen: Testdaten mit Präfix E2E.

### Kontingent mit Preisauswahl anlegen und Beträge anpassen

Route: /finanzen/kontingente/betraege, danach /kalender/events/<id> und die Kontingent-Seite · Breite: Telefon (Pool-Teil Desktop) · Spec: kontingente.spec.ts (ändert Daten, Finanzen)
Vorbedingung: Ein Event "E2E Preis-Event" existiert. Der Pool enthält "E2E Wasser" 1,00. Angemeldet als Testuser2 (Admin).

1. Route /finanzen/kontingente/betraege öffnen. Klick Button "Betrag hinzufügen". Feld "z. B. Bier" (neue Zeile) = "E2E Bier Mitglied", Feld "0,00" = "1,10".
2. Klick Button "Betrag hinzufügen". Feld "z. B. Bier" = "E2E Bier extern", Feld "0,00" = "1,50". Klick Button "Speichern".
3. Seite neu laden. Erwartet: Die Zeilen "E2E Bier Mitglied" 1,10 und "E2E Bier extern" 1,50 sind vorhanden.
4. Event "E2E Preis-Event" öffnen. Klick Button "Kontingent anlegen". Klick Tab "Vorauszahlung". Klick Tab "Extern". Feld "Externer Name" = "E2E Preis". Feld "Einzahlung" = "10,00".
5. Im Abschnitt "Beträge (optional)" ist keine Zeile angehakt (aria-checked=false). Klick auf Zeile "E2E Wasser 1,00 €", Klick auf Zeile "E2E Bier Mitglied 1,10 €". Erwartet: beide angehakt, Zeilen ≥ 42 px hoch und volle Breite, kein horizontaler Scroll.
6. Klick Button "Weiter". Erwartet: "10,00 € bar in die Eventkasse erhalten?" und "2 Beträge gewählt.". Klick Button "Ja, erhalten".
7. Erwartet: Kontingent-Seite "E2E Preis", "Rest 10,00 €", unter "Abstreichen" genau die Tasten "1,00 € E2E Wasser" und "1,10 € E2E Bier Mitglied".
8. Klick Button "Beträge anpassen". "E2E Wasser" und "E2E Bier Mitglied" sind angehakt. Zeile "E2E Bier extern 1,50 €" anhaken, Zeile "E2E Wasser 1,00 €" abwählen, Klick "Speichern".
9. Erwartet: Dialog schließt, Tasten genau "1,10 € E2E Bier Mitglied" und "1,50 € E2E Bier extern".
10. Route /finanzen/kontingente/betraege (Desktop). Zeile "E2E Bier Mitglied" Betrag = "1,20", Klick "Speichern".
11. Kontingent-Seite "E2E Preis" neu laden. Erwartet: Taste zeigt weiter "1,10 € E2E Bier Mitglied". Klick "Beträge anpassen". Erwartet: Zeile "E2E Bier Mitglied 1,20 €" (nicht angehakt) und Zeile "E2E Bier Mitglied 1,10 €" mit Zusatz "nicht mehr in den Vorgaben" (angehakt). Klick "Abbrechen".
12. Aufräumen: Pool "E2E Bier Mitglied" wieder auf "1,10", "Speichern".
    Erwartet: alle Schritte ohne Fehlermeldung, keine Konsolenfehler.

### Abstreichen scheitert (Fehlerdialog)

Route: /kalender/events/<Event>/kontingente/<Kontingent> · Breite: Telefon · Spec: kontingente.spec.ts (ändert Daten, Fehler per `page.route`)
Vorbedingung: Kontingent "E2E Preis" (Vorauszahlung) mit Rest ≥ 3,00 € und Taste "E2E Bier Mitglied" 1,10; POST …/eintraege per `page.route` mit Status 500 beantworten.

1. Klick Taste "E2E Bier Mitglied". Erwartet: Taste leuchtet sofort grün, danach Dialog "Nicht abgestrichen" mit "1,10 € (E2E Bier Mitglied 1,10)", Text "Das hat nicht geklappt. Bitte versuch es noch einmal.", Button "OK"; Rest unverändert; Dialog schließt nicht von selbst, nicht per Klick außerhalb, nicht per Escape.
2. Klick "OK". Erwartet: Dialog geschlossen.
3. Zwei Tasten kurz hintereinander tippen. Erwartet: ein Dialog "2 Buchungen fehlgeschlagen".
4. `page.route` entfernen, Taste "E2E Bier Mitglied" tippen. Erwartet: Rest sinkt um 1,10 €, keine Meldung unter den Tasten, Layout darunter springt nicht; Storno über das ⋯-Menü des Eintrags (mit Begründung) → Rest wieder wie vorher, Verlauf "Storno".

### Freie Eingabe mit Rechentastatur (Touch)

Route: /kalender/events/:id/kontingente/:kontingentId · Breite: Telefon mit Touch-Emulation (`hasTouch`, `isMobile`, `(pointer: coarse)`) · Spec: kontingente.spec.ts (ändert Daten in Schritt 9)
Vorbedingung: offenes Kontingent mit Rest ≥ 0,20 € (z. B. Vorauszahlung „E2E Preis“ im Event „E2E Nachweis“)

1. Kontingent-Seite öffnen. Erwartet: unter „Freie Eingabe“ keine Reihe + − × ÷
2. Klick Feld „z. B. 3 × 1,50“. Erwartet: Feld `inputMode=none`; Tastenfeld unten mit „(“, „)“, „⌫“, „÷“, „7“…„9“, „×“, „4“…„6“, „−“, „1“…„3“, „+“, „,“, „0“, „Fertig“; jede Taste ≥ 48 px hoch; Feld, Ergebniszeile und Button „Abstreichen“ liegen ohne Hand-Scroll über dem Tastenfeld (die Seite scrollt selbst); `body` hat `padding-bottom` in Tastenfeld-Höhe, am Seitenende liegt der letzte Verlaufseintrag über dem Tastenfeld; kein horizontaler Scroll
3. Klick „2“, „,“, „5“, „×“, „3“. Erwartet: Feld „2,5×3“, Ergebniszeile „= 7,50 €“
4. Klick „⌫“ einmal. Erwartet: Feld „2,5×“
5. Langer Druck auf „⌫“ (≥ 1 s). Erwartet: Feld leer
6. Klick „(“, „1“, „+“, „2“, „)“, „×“, „2“. Erwartet: Feld „(1+2)×2“, „= 6,00 €“
7. Klick „Fertig“. Erwartet: Tastenfeld weg, Feld behält „(1+2)×2“ und „= 6,00 €“, `body` ohne `padding-bottom`
   7a. Seite so scrollen, dass das Feld im oberen Drittel liegt, Feld antippen (`tap`), „2“, „×“, „3“. Erwartet: Tastenfeld liegt mit der Unterkante am Viewport-Rand (auch nach Scroll), Feld, „= 6,00 €“ und „Abstreichen“ darüber; „Fertig“
8. Klick Feld erneut, dann Klick auf leere Fläche außerhalb. Erwartet: Tastenfeld schließt, Wert bleibt
9. Feld leeren (lang „⌫“), „2“, „×“, „0“, „,“, „1“, ein einziger Klick „Abstreichen“. Erwartet: Tastenfeld schließt und es wird gebucht (kein zweiter Klick nötig), Verlauf „0,20 € Abgestrichen 2×0,1“, Feld leer, Rest um 0,20 € niedriger; Eintrag danach stornieren
10. Desktop ohne Touch (`(pointer: coarse)` false): Fokus auf das Feld. Erwartet: kein Tastenfeld (`[data-rechentastatur]` fehlt), `inputMode=decimal`, „2*3“ über die Tastatur ergibt „= 6,00 €“

### Mehrfachtipp-Zähler

Route: /kalender/events/<id>/kontingente/<kontingentId> · Breite: Telefon · Spec: kontingente.spec.ts (ändert Daten: Abstreichen und Storno)
Vorbedingung: Ein Event (z. B. „E2E Nachweis“) mit einem offenen Kontingent der Art Vorauszahlung, das mindestens zwei Betrags-Tasten in der obersten Reihe hat (hier „1,10 € E2E Bier Mitglied“ und „1,50 € E2E Bier extern“) und mindestens 3,70 € Rest. Der Rest wird bei jedem Abstreichen kleiner, deshalb zwischen den Teilen stornieren.

1. Klick Button „1,10 € E2E Bier Mitglied“ dreimal direkt nacheinander (je unter 1,5 s Abstand)
2. Prüfen: Direkt danach ist auf der Taste eine Blase mit Text „3×“ sichtbar (Element mit Klasse `serie` und `aria-hidden`; falls nötig per `data-testid` ergänzen). Die Position der Taste (Bounding Box) hat sich im Vergleich zu vorher nicht verschoben (Pop-Skalierung um ±2 px ist erlaubt).
3. Warten 2 Sekunden (`expect` mit Timeout)
4. Prüfen: Die Blase ist nicht mehr vorhanden
5. Für jeden der 3 neuen Einträge im Verlauf: Klick Button „Eintrag-Aktionen“ am Eintrag „Abgestrichen“ (nicht Storno, nicht STORNIERT) → Klick Menüeintrag „Storno“ → Feld „Begründung“ = „E2E Test“ → Klick Button „Stornieren“
6. Klick Button „1,10 € E2E Bier Mitglied“ zweimal direkt nacheinander
7. Prüfen: Blase „2×“ ist sichtbar
8. Klick Button „1,50 € E2E Bier extern“ einmal
9. Prüfen: Es gibt keine Blase mehr (weder „2×“ noch „1×“)
10. Wie in Schritt 5 alle 3 neuen Einträge stornieren
    Erwartet: Zu keinem Zeitpunkt eine Blase mit „1×“. Keine neue Meldung unter den Tasten, keine Konsolenfehler, kein horizontaler Scroll. Am Ende sind Rest und „Abgestrichen“ wieder auf dem Stand vor dem Test.

### Zwei Geräte, ein Kontingent

Route: /kalender/events/:id/kontingente/:kontingentId · Breite: Telefon, zwei Browser-Kontexte · Spec: kontingente.spec.ts (ändert Daten: Abstreichen)
Vorbedingung: offene Vorauszahlung mit der Taste „E2E Bier Mitglied“ 1,10 € und 5,00 € Rest; dasselbe Kontingent auf Gerät A und Gerät B geöffnet.

1. Gerät A: Taste „E2E Bier Mitglied“ viermal tippen. Erwartet auf A: Rest „0,60 €“
2. Gerät B (ohne Eingabe): Erwartet: Rest wird nach höchstens einem Reload-Intervall (10 s) „0,60 €“, die Taste „E2E Bier Mitglied“ ist gesperrt (`aria-disabled`)
3. Gerät A: Erwartet: der angezeigte Rest springt beim Neuladen nie wieder auf einen höheren Stand zurück
4. Gerät B lädt das Kontingent in kurzer Zeit mindestens zweimal selbst nach (Abruf `GET /api/kontingente/:id`)

### Beleg einreichen: Rechentastatur

Route: /belege/einreichen · Breite: Telefon mit Touch (`pointer: coarse`) · Spec: nein (liest nur, es wird nichts eingereicht; Tastatur-Geometrie deckt der Kontingent-Ablauf „Freie Eingabe mit Rechentastatur“ ab)
Vorbedingung: Mitglied angemeldet (Testuser2)

1. Klick Link "Beleg einreichen" auf der Seite "Meine Belege"
2. Klick Feld "Preis je Gebinde (brutto)" in "Posten 1"
3. Erwartet: Rechentastatur erscheint; Feld liegt vollständig über dem Tastenfeld (ohne Hand-Scroll)
4. Taste "3", Taste "Mal", Taste "1", Taste "Komma", Taste "5" tippen
5. Erwartet: Feld zeigt "3×1,5" (keine Ergebniszeile, `ergebnisAnzeigen` ist hier nicht gesetzt)
6. Klick Button "+" bei "Anzahl Gebinde" (ein Tipp)
   Erwartet: Tastenfeld schließt sich und "Anzahl Gebinde" steht auf 1 (ein Tipp genügt); nicht einreichen
