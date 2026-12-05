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
