# Plan: Feedback

Mitglieder geben schnell Rückmeldung oder melden Probleme. Alle Mitglieder legen Feedback an, lesen und kommentieren es.
Wer das neue Recht `feedback:verwalten` hat, bekommt Push bei neuem Feedback und neuen Kommentaren und kann Feedback
abschließen und wieder öffnen. Der Einstieg steht im Menü direkt über „Abmelden“.

## Entscheidungen (mit dem User geklärt, 2026-12-05)

- **Recht statt Rolle:** neues Recht `feedback:verwalten`, Label „Feedback verwalten“. In `POSTEN_RECHTE` (Posten zuweisbar,
  auch per Überlassung) und `ROLE_PERMISSIONS.admin`. **Kein** neuer Posten, keine Migration für `posten_rechte`.
- **Lesen, Anlegen, Kommentieren:** alle angemeldeten Mitglieder mit Username, ohne eigenes Recht (wie Todos:
  `show: !!user`, API nur Auth).
- **Felder:** Art (`problem` | `idee` | `sonstiges`, Labels „Problem“, „Idee“, „Sonstiges“), Titel, Text, optional ein
  Screenshot/Foto. Automatisch: die Seite, von der aus das Formular geöffnet wurde (`seite`, Pfad + Query ohne `/app`), und
  das Gerät (`geraet`: `navigator.userAgent` + Fensterbreite×-höhe), beide nur Anzeige im Detail.
- **Bearbeiten/Löschen:** Ersteller:in bearbeitet und löscht eigenes Feedback, solange es offen ist. Löschen entfernt
  Kommentare und Bild (hart, kein Archiv). Eigene Kommentare bearbeiten/löschen, ebenfalls nur solange das Feedback offen ist. Bearbeitete Einträge zeigen „bearbeitet“.
- **Abschließen** (nur `feedback:verwalten`): optional mit Kommentar. **Wieder öffnen** (nur `feedback:verwalten`),
  ebenfalls optional mit Kommentar. Beides erscheint als Ereignis im Verlauf des Feedbacks.
- **Push** (sofort im Request, `bestEffort`, nicht per Job), eigene Bereich „Feedback“:
  - `feedback.neu`: an alle mit `feedback:verwalten` (`mitgliederMitRecht`), außer Ersteller:in.
  - `feedback.kommentar`: an alle mit `feedback:verwalten` **und** Ersteller:in, jeweils ohne die kommentierende Person,
    Empfänger dedupliziert.
  - `feedback.status`: an Ersteller:in, wenn jemand anderes abschließt oder wieder öffnet (Text mit optionalem Kommentar).
  - Alle `standardAktiv: true`, `minuten: null`. Die Einstellungsseite zeigt (wie bei Privatpartys) alle Arten; keine
    Filterung nach Recht.
- **Menü:** in `AppLayout.tsx` eine `NavLink` „Feedback geben“ (Icon `IconMessageReport`) in der unteren
  `AppShell.Section` direkt über „Abmelden“ (Navbar = Burger-Menü auf dem Handy, Sidebar ab `md`). Ziel `/feedback/neu`,
  mit der aktuellen Seite im Router-State (`{ seite: pathname + search }`). Kein weiterer Eintrag im `links`-Array; die Liste
  erreicht man über den Link „Alle Feedbacks“ oben im Formular und über die Detailseiten.
- **Mobile first** (keine Finanzen-Arbeitsseite).

## Datenmodell (Migration `0302_feedback.sql` + `down/0302_feedback.down.sql`)

Vor dem Schreiben `docs/datenbank.md` lesen (DSQL: keine Foreign Keys, Index-Regeln, Down-Dateien).

- `feedback`: `id uuid pk`, `art text`, `titel text`, `text text`, `seite text null`, `geraet text null`,
  `bild_key text null`, `erstellt_von text` (sub), `erstellt_am timestamptz`, `bearbeitet_am timestamptz null`,
  `status text` (`offen` | `abgeschlossen`, Default `offen`), `abgeschlossen_von text null`,
  `abgeschlossen_am timestamptz null`, `letzte_aktivitaet timestamptz` (für Sortierung; bei Kommentar/Status aktualisieren).
- `feedback_eintraege` (Verlauf): `id uuid pk`, `feedback_id uuid`, `typ text` (`kommentar` | `abgeschlossen` |
  `wiedergeoeffnet`), `autor text` (sub), `text text null` (bei `kommentar` Pflicht), `erstellt_am`, `bearbeitet_am null`.
  Index auf `feedback_id`.
- Drizzle-Schema in `packages/api/src/db/schema.ts`.

## Shared (`packages/shared/src/feedback.ts`, Export in `index.ts`)

- `FEEDBACK_ARTEN`, `FeedbackArt`, `FeedbackStatus`, zod: `feedbackAnlegenSchema` (art, titel 1–120, text 1–5000, seite,
  geraet, bildKey optional), `feedbackBearbeitenSchema`, `feedbackKommentarSchema` (text 1–5000), `feedbackStatusSchema`
  (`{ status, kommentar? }`), `feedbackBildUploadSchema` (Content-Type jpeg/png/webp).
- DTOs: `FeedbackListenEintragDto` (id, art, titel, status, ersteller `ProtokollMitglied`, erstelltAm, letzteAktivitaet,
  anzahlKommentare), `FeedbackDto` (+ text, seite, geraet, bildUrl (presigned GET), abgeschlossenVon/-Am, bearbeitetAm,
  eintraege mit autor `ProtokollMitglied`, `darfBearbeiten`, `darfVerwalten`).
- `roles.ts`: Recht in `PERMISSIONS`, `POSTEN_RECHTE`, `PERMISSION_LABELS`, `ROLE_PERMISSIONS.admin`; Test `roles.test.ts`.
- `benachrichtigungen.ts`: drei Arten, Bereich `feedback`; Test anpassen.

## API

Vorbilder: `todos.ts`/`todos.fake.ts`/`routes/todos.ts` (Store, Fake, Router), `privatpartys.ts` (Thread),
`rechteUeberlassungBenachrichtigung.ts` (`senden` sofort), `privatpartyBenachrichtigungen.ts:13-45` (`mitgliederMitRecht`),
`privatpartyMail.ts:104-114` (`bestEffort`), `routes/todos.ts:20-45` (Mitglied im DTO).

- `packages/api/src/feedback.ts` (`createFeedbackStore`, `FeedbackStore`) + `feedback.fake.ts`.
- `packages/api/src/feedbackBilder.ts` nach `protokollbilder.ts` (gleicher Bucket wie Profilbilder, Prefix
  `feedbackbilder/<feedbackId>/<uuid>.jpg`): `uploadVorbereiten`, `anzeigeUrl`, `loeschen`. Fake für Tests.
  **Infra:** `infra/modules/app/main.tf` (ca. Z. 169 und 190) um den Prefix `feedbackbilder/*` erweitern (Put/Get/Delete,
  List-Condition) analog `protokollbilder/*`.
- `packages/api/src/feedbackBenachrichtigungen.ts`: `meldeNeuesFeedback`, `meldeKommentar`, `meldeStatus`; URL
  `/app/feedback/<id>`; Titel z. B. „Neues Feedback: <Titel>“, „Kommentar zu „<Titel>““, „Feedback abgeschlossen“ /
  „Feedback wieder geöffnet“, Text mit Username der handelnden Person (+ Kommentaranfang, gekürzt).
- `packages/api/src/routes/feedback.ts`:
  - `GET /api/feedback?status=offen|abgeschlossen` (Default `offen`), sortiert nach `letzte_aktivitaet` absteigend.
  - `GET /api/feedback/:id`
  - `POST /api/feedback/bild` → `{ uploadUrl, key }` (vor dem Anlegen; Key wird beim Anlegen/Bearbeiten auf Prefix
    geprüft)
  - `POST /api/feedback` → Push `feedback.neu`
  - `PATCH /api/feedback/:id`, `DELETE /api/feedback/:id` (nur Ersteller:in, nur `offen`, sonst 403/409; Bild beim Löschen
    bzw. Ersetzen entfernen)
  - `POST /api/feedback/:id/kommentare` (nur `offen`) → Push `feedback.kommentar`
  - `PATCH|DELETE /api/feedback/:id/kommentare/:eintragId` (nur Autor:in, nur `typ=kommentar`, nur `offen`)
  - `POST /api/feedback/:id/status` (`feedback:verwalten`) → Eintrag `abgeschlossen`/`wiedergeoeffnet`, Push
    `feedback.status`
- Registrierung: `app.ts` (Deps-Interface, `.route`), `bootstrap.ts` (Store + Bilder), `test/appTestHelfer.ts`.
- Tests `routes/feedback.test.ts`: Rechte (Verwalten nur mit Recht, Bearbeiten nur eigenes/offen), Push-Empfänger je Art
  (ohne handelnde Person, dedupliziert), Löschen räumt Einträge und Bild ab, Sortierung.

## Web

Vor dem Bauen `docs/ui-bausteine.md` lesen: `KartenOderTabelle`/`KlickKarte` (Liste), `ZurueckLink`, `AktionsMenue`,
`StatusName` + `mitgliedLink`, Dialog-Bausteine, Auswahlfelder, Entwürfe. Datei-Feld: `BelegDatei.tsx`
(`BelegDateiFeld`, `BelegVorschau`) bzw. `protokoll/BildHochladen.ts` (Verkleinern vor dem Upload) wiederverwenden.

- `feedbackDaten.ts` (`feedbackKeys`, Hooks), Test in `queryKeys.test.ts` falls dort üblich.
- `pages/FeedbackFormularPage.tsx` (`/feedback/neu`, `/feedback/:id/bearbeiten`): Art als `SegmentedControl` (oder
  vorhandener Auswahl-Baustein), Titel, Text (`Textarea autosize`), Bild optional; oben Link „Alle Feedbacks“. Seite aus
  Router-State, Gerät beim Absenden. Nach dem Speichern `replace` auf die Detailseite.
- `pages/FeedbackListePage.tsx` (`/feedback`): Umschalter Offen/Abgeschlossen, Button „Feedback geben“, Karten (Titel,
  Art-Badge, Ersteller:in als `StatusName`, Datum, Anzahl Kommentare).
- `pages/FeedbackPage.tsx` (`/feedback/:id`): Kopf (Art, Status, Ersteller:in, Datum, Seite als Link, Gerät klein), Text,
  Bild (antippen = groß), `AktionsMenue` (Bearbeiten/Löschen für Ersteller:in; Abschließen/Wieder öffnen für Verwalter, mit
  Dialog und optionalem Kommentar), Verlauf (Kommentare + Ereignisse, eigene bearbeiten/löschen), Kommentarfeld unten
  (nur offen).
- `routes/feedbackRouten.tsx`, eingehängt in `routes/appRouten.tsx` (`RequireUsername`, kein `permission`).
- `AppLayout.tsx`: NavLink über „Abmelden“ (siehe Entscheidungen).
- `i18n.ts`: Labels der drei Push-Arten, Bereich „Feedback“, Recht kommt über `PERMISSION_LABELS`.

## E2E

- `packages/e2e/routen.ts`: `/feedback`, `/feedback/neu`, `/feedback/:id`, `/feedback/:id/bearbeiten` (`art: 'mobil'`).
- `packages/e2e/setup/idQuellen.ts`: `{ routen: ['/feedback/:id', '/feedback/:id/bearbeiten'], param: 'id',
abfragen: [{ api: '/api/feedback' }, { api: '/api/feedback?status=abgeschlossen' }], feld: 'id' }` (bearbeiten braucht
  ein offenes eigenes; ggf. `filter` oder `ueberspringen` mit Begründung).
- Flow-Specs erst in der letzten Feedback-Runde (CLAUDE.md); Prüfabläufe hier unter `## Prüfabläufe` sammeln.

## Doku

- Neue Seite `docs/feedback.md` (Überblick, Invarianten, Dateien, Datenmodell, Rechte, Push, API) + Zeile in
  `docs/README.md`.
- `docs/benachrichtigungen.md`: Bereich Feedback, Dateien-Tabelle, Abschnitt.
- `docs/members.md` (Rechte-Absatz: Liste der Features mit Verwaltungsrecht) und `docs/posten.md`, falls dort Rechte
  aufgezählt sind.
- `docs/ui-bausteine.md` nur, falls ein Baustein neu oder allgemein gemacht wird.

## Phasen (je ein frischer `implementer`)

1. Shared + DB-Migration + API + Infra-Prefix + API-Tests.
2. Web (Seiten, Daten, Routen, Menü, i18n) + E2E-Routen; Dateien aus Phase 1 im Prompt nennen.
3. Doku. Danach `tester` (Typecheck, Lint, Unit, `pnpm e2e` lokal gegen dev), `browser-check` für Anlegen mit Bild am
   Handy, Kommentieren, Abschließen/Wieder öffnen (Testuser2 mit Recht über Admin, Testuser3 als Ersteller:in).

Branch: `feedback`. Danach PR, Dev-Deploy (Migration + Infra), `## Stand der Umsetzung` ergänzen.

## Prüfabläufe

### Feedback mit Bild am Handy anlegen und bearbeiten

Route: /feedback/neu · Breite: Telefon · Spec: packages/e2e/feedback.spec.ts
Vorbedingung: Eingeloggt als Testuser3, ein Hinweis-Dialog "Zum Home-Bildschirm hinzufügen" ist ggf. mit Button "Verstanden" geschlossen; Start auf Seite /todos; kleines PNG (z. B. 64x64) zum Hochladen vorhanden

1. Klick Button "Menü" (Burger)
2. Klick Eintrag "Feedback geben"
3. Erwartet: URL /feedback/neu, Überschrift "Feedback geben", Link "Alle Feedbacks" sichtbar, Menü geschlossen, Art "Problem" vorausgewählt
4. Klick "Problem" (Umschalter Art)
5. Feld "Titel" = "E2E Feedback Testbild"
6. Feld "Beschreibung" = "Automatischer Test mit Bild."
7. Datei-Input (hinter Button "Bild wählen") = PNG-Datei setzen
8. Erwartet: Bildvorschau sichtbar, Buttons "Anderes Bild wählen" und "Bild entfernen"
9. Klick Button "Absenden"
   Erwartet: URL /feedback/<id>; Überschrift "E2E Feedback Testbild"; Badges "Problem" und "Offen"; Text "Testuser3"; Link "/todos" (Seite); Text "Automatischer Test mit Bild."; Zeile "Gerät: ..."; Bild sichtbar; Abschnitt "Verlauf" mit "Noch keine Kommentare."
10. Klick Button "Bild groß anzeigen"
    Erwartet: Dialog mit großem Bild; Escape schließt ihn
11. Klick Link "Zurück" bzw. über das Formular "Alle Feedbacks"
    Erwartet: URL /feedback; Umschalter "Offen" / "Abgeschlossen"; Karte "E2E Feedback Testbild" mit "PROBLEM", "Testuser3", "0 Kommentare"
12. Klick "Abgeschlossen"
    Erwartet: "Noch kein abgeschlossenes Feedback." (sofern keins existiert)
13. Klick "Offen", dann Klick auf die Karte "E2E Feedback Testbild" (ganze Karte)
    Erwartet: URL /feedback/<id>
14. Klick Button "Feedback-Aktionen", dann Menüeintrag "Bearbeiten"
    Erwartet: URL /feedback/<id>/bearbeiten, Überschrift "Feedback bearbeiten", Felder vorbelegt, "Anderes Bild wählen" und "Bild entfernen" sichtbar
15. Feld "Titel" = "E2E Feedback Testbild bearbeitet"
16. Klick Button "Speichern"
    Erwartet: URL /feedback/<id>; Überschrift "E2E Feedback Testbild bearbeitet"; Text "bearbeitet" neben Ersteller/Datum; Bild weiterhin sichtbar

Hinweis für die Spec: Login, dann nur über die UI navigieren (harter Seitenaufruf verliert die Sitzung). Am Ende über "Feedback-Aktionen" > "Löschen" aufräumen.

### Feedback kommentieren, bearbeiten, löschen

Route: /feedback/<id> (Zugang über Menü „Feedback geben“, Link „Alle Feedbacks“, Klick auf Eintrag) · Breite: Telefon · Spec: packages/e2e/feedback.spec.ts
Vorbedingung: Offenes E2E-Feedback von Testuser3 ohne Kommentare. Testuser2 ist Admin mit `feedback:verwalten`, Testuser3 normales Mitglied.

1. Als Testuser2 anmelden; Menü „Feedback geben“, Link „Alle Feedbacks“, Eintrag öffnen (Liste zeigt „0 Kommentare“)
2. Feld „Kommentar schreiben“ = „E2E Kommentar Testuser2“
3. Klick Button „Kommentieren“
4. Erwartet: Im Verlauf steht „Testuser2 · <Datum, Uhrzeit>“ mit Text „E2E Kommentar Testuser2“; das Feld „Kommentar schreiben“ ist leer
5. Klick Menü „…“ am Kommentar, Menüeintrag „Bearbeiten“
6. Textfeld im Kommentar = „E2E Kommentar Testuser2 geändert“, Klick Button „Speichern“
7. Erwartet: Kommentar zeigt „· bearbeitet“ und den neuen Text
8. Feld „Kommentar schreiben“ = „E2E Kommentar zum Löschen“, Klick Button „Kommentieren“
9. Klick Menü „…“ am zweiten Kommentar, Menüeintrag „Löschen“
10. Erwartet: Dialog „Kommentar löschen?“ („Der Kommentar wird endgültig gelöscht.“); Klick Button „Löschen“ im Dialog
11. Erwartet: „E2E Kommentar zum Löschen“ verschwindet; der erste Kommentar bleibt
12. Link „Alle Feedbacks“: Eintrag zeigt „1 Kommentar“
13. Abmelden, als Testuser3 anmelden, Menü „Feedback geben“, Link „Alle Feedbacks“, Eintrag öffnen
14. Erwartet: Beim Kommentar von Testuser2 gibt es kein „…“-Menü
15. Feld „Kommentar schreiben“ = „E2E Antwort Testuser3“, Klick Button „Kommentieren“
16. Erwartet: Verlauf enthält „Testuser3 · <Datum, Uhrzeit>“ mit „E2E Antwort Testuser3“ und dort ein „…“-Menü; Liste zeigt „2 Kommentare“

### Feedback abschließen und wieder öffnen

Route: /feedback/:id · Breite: Telefon · Spec: packages/e2e/feedback.spec.ts
Vorbedingung: Ein offenes E2E-Feedback von Testuser3. Testuser2 hat `feedback:verwalten`. Menüeinträge per Rolle (`menuitem`) abwarten, nicht per Koordinaten klicken (Fade-Animation).

1. Als Testuser3 Feedback über Menü "Feedback geben", Link "Alle Feedbacks" und Karte öffnen
2. Klick Button "Feedback-Aktionen"
   Erwartet: Menüeinträge "Bearbeiten" und "Löschen" vorhanden, "Abschließen" nicht
3. Als Testuser2 anmelden, Feedback über Menü "Feedback geben", Link "Alle Feedbacks" und Karte öffnen
4. Klick Button "Feedback-Aktionen"
   Erwartet: Menüeintrag "Abschließen" vorhanden, "Bearbeiten" und "Löschen" nicht
5. Klick Menüeintrag "Abschließen"
   Erwartet: Dialog "Feedback abschließen?" mit Feld "Kommentar (optional)"
6. Feld "Kommentar (optional)" = "E2E erledigt"
7. Klick Button "Abschließen" (im Dialog)
   Erwartet: Badge "Abgeschlossen"; Text "Abgeschlossen von Testuser2"; Verlauf enthält "Testuser2 hat das Feedback abgeschlossen" und "E2E erledigt"; Text "Das Feedback ist abgeschlossen. Zum Kommentieren muss es wieder geöffnet werden." statt Button "Kommentieren"; keine Kommentar-Menüs
8. Link "Alle Feedbacks", Tab "Abgeschlossen"
   Erwartet: Karte des Feedbacks vorhanden. Tab "Offen": Karte nicht vorhanden.
9. Karte öffnen, Klick Button "Feedback-Aktionen", Menüeintrag "Wieder öffnen", Button "Wieder öffnen" (im Dialog, Kommentar leer)
   Erwartet: Badge "Offen"; Verlauf enthält "Testuser2 hat das Feedback wieder geöffnet"; Feld "Kommentar schreiben" und Button "Kommentieren" sichtbar
10. Klick Button "Feedback-Aktionen", Menüeintrag "Abschließen", Button "Abschließen" (Kommentar leer)
    Erwartet: Badge "Abgeschlossen"; Verlauf enthält ein weiteres "Testuser2 hat das Feedback abgeschlossen" ohne Kommentar
11. Als Testuser3 anmelden, Feedback über Menü "Feedback geben", Link "Alle Feedbacks", Tab "Abgeschlossen" öffnen
    Erwartet: Badge "Abgeschlossen"; kein Button "Feedback-Aktionen"; kein Feld "Kommentar schreiben"

## Stand der Umsetzung

Stand 2026-12-05, Branch `feedback`, PR https://github.com/jSebestyen590/C4/pull/135, auf dev deployt (Run 47496387271, grün).

Wichtige Dateien:

- Shared: `packages/shared/src/feedback.ts` (Konstanten, Schemas, DTOs), `roles.ts` (`feedback:verwalten`), `benachrichtigungen.ts` (drei Arten, Bereich `feedback`).
- DB: Migrationen `0302_feedback.sql`, `0303_feedback_eintraege.sql`, `0304_feedback_eintraege_feedback_idx.sql` (+ `down/`), Schema in `packages/api/src/db/schema.ts`.
- API: `packages/api/src/feedback.ts` (+ `.fake.ts`), `feedbackBilder.ts`, `feedbackBenachrichtigungen.ts`, `routes/feedback.ts` (+ `.test.ts`); Infra `infra/modules/app/main.tf` (Prefix `feedbackbilder/*`).
- Web: `packages/web/src/feedbackDaten.ts`, `FeedbackAnzeige.tsx`, `FeedbackVerlauf.tsx`, `pages/FeedbackFormularPage.tsx`, `FeedbackListePage.tsx`, `FeedbackPage.tsx`, `routes/feedbackRouten.tsx`, NavLink in `AppLayout.tsx`, Labels in `i18n.ts`.
- E2E: `packages/e2e/routen.ts`, `setup/idQuellen.ts`. Doku: `docs/feedback.md`, `benachrichtigungen.md`, `members.md`, `posten.md`.

Abweichungen vom Plan:

- Drei Migrationen statt einer (eine Anweisung pro Datei), IDs `text` statt `uuid` (ungültige ID → 404 statt 500).
- Migrationsnummern 0302–0304 kollidieren mit PR #134 (Themen, 0302–0309, ebenfalls auf der Dev-DB angewendet). Absprache: Wer als Zweites nach `main` mergt, nummeriert beim Rebase um; alle Migrationen sind idempotent (`IF NOT EXISTS`), der Runner merkt sich Namen.
- Bild-Key `feedbackbilder/<sub>/<uuid>.<ext>`, beim Anlegen/Bearbeiten auf eigenen Prefix geprüft. Bild wird erst beim Absenden hochgeladen (vorher mit `bildSkalieren` verkleinert); `BelegDateiFeld` nicht genutzt (an Belege gebunden).
- Bearbeiten-Route zeigt bei fremdem/abgeschlossenem Feedback nur einen Hinweis.
- Kein Entwurfsspeicher (kurze Formulare).

Geprüft: Typecheck, Lint, Unit-Tests (shared/api/web), `pnpm e2e` gegen dev (Feedback-Routen grün; `:id`-Routen waren mangels Daten übersprungen, jetzt existiert ein abgeschlossenes E2E-Feedback), Browser-Checks der drei Prüfabläufe am Handy ohne Fehler.

Offen / bekannt:

- Umschalter (`SegmentedControl size="md"`) ca. 40px hoch, wie im übrigen Repo.
- Listenkarte zeigt keinen Status-Badge (Status ergibt sich aus dem Tab).
- Push-Zustellung nicht im Browser geprüft (nur Unit-Tests der Empfänger).
- Flow-Specs: `packages/e2e/feedback.spec.ts` (geschrieben).
