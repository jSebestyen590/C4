# Anleitungen

## Context

Club braucht selbstgeschriebene Anleitungen (z. B. Bar aufbauen, Technik anschalten). Eine Anleitung = Titel + kurze Beschreibung + geordnete Schritte; jeder Schritt hat Rich-Text und optional mehrere Bilder. Lesen: alle Status; Anlegen/Bearbeiten/Löschen: alle außer `extern`. Übersicht durchsuchbar (Karten am Handy, Tabelle ab `sm`). Lesemodus ("Kochmodus"): ein Schritt füllt den ganzen Bildschirm inkl. Header, Blättern zwischen Schritten.

Entscheidungen (mit User geklärt): kein Bereich/keine Kategorie; Schritttext Rich-Text (TipTap, schlank); Löschen = gleiches Recht wie Schreiben (mit Bestätigung, Bilder mitgelöscht); Anzeige "erstellt / zuletzt geändert von" (Mitglied + Datum), keine Versionshistorie.

## Datenmodell & API (Vorlage: `todos` für CRUD, `protokollbilder` für Bilder)

- Migration `0324_anleitungen.sql` (+ `down/`), Schema in `packages/api/src/db/schema.ts`:
  - `anleitungen`: `id` uuid, `titel` text, `beschreibung` text null, `erstellt_von`, `erstellt_am`, `geaendert_von`, `geaendert_am`.
  - `anleitung_schritte`: `id`, `anleitung_id`, `position` int, `titel` text null, `inhalt` (TipTap-JSON, gleiche Speicherart wie Protokoll-Inhalt – DSQL, kein jsonb falls dort nicht genutzt), `bilder` (Liste S3-Keys, Reihenfolge = Anzeige; Speicherart wie bestehende Listen im Schema).
- Shared `packages/shared/src/anleitungen.ts`: zod-Schemas (Titel 1–200, max. ~50 Schritte, max. 10 Bilder je Schritt), DTOs `AnleitungListeEintrag` (id, titel, beschreibung, schrittTitel[], schrittAnzahl, geaendertAm, geaendertVon {username,status,…}), `Anleitung` (inkl. erstellt/geaendert von mit `username`+`status`, Schritte), `ANLEITUNG_BILD_MAX_BYTES`, `anleitungBildPrefix(id)` = `anleitungsbilder/<id>/`. Export in `index.ts`.
- Rechte in `packages/shared/src/roles.ts`: `anleitungen:lesen` (alle vier Status), `anleitungen:schreiben` (`anwaerter`, `mitglied`, `em`, nicht `extern`) + `PERMISSION_LABELS`; Gruppen-/Posten-Bündel prüfen. Konstanten in `packages/api/src/routes/kontext.ts`.
- Store `packages/api/src/anleitungen.ts` + `anleitungen.fake.ts`; Bilder-Store `anleitungsbilder.ts` analog `protokollbilder.ts` (uploadVorbereiten, anzeigeUrl, loeschen; Prefix-Delete). Ggf. `protokollbilder.ts` parametrisieren statt kopieren, wenn trivial.
- Routen `packages/api/src/routes/anleitungen.ts`, verdrahtet in `app.ts`:
  - `GET /api/anleitungen` (lesen) – Liste, sortiert nach Titel.
  - `GET /api/anleitungen/:id` (lesen) – inkl. presigned GET-URLs je Bild.
  - `POST /api/anleitungen` (schreiben) – Titel/Beschreibung, leere Schritte → id.
  - `PUT /api/anleitungen/:id` (schreiben) – ganze Anleitung inkl. Schritte ersetzen; Body enthält `geaendertAm` der geladenen Version → 409 bei Konflikt (optimistisch). Bild-Keys müssen unter Prefix der Anleitung liegen; nicht mehr referenzierte Keys der alten Version löschen.
  - `DELETE /api/anleitungen/:id` (schreiben) – Zeilen + Prefix-Delete.
  - `POST /api/anleitungen/:id/bilder` (schreiben) – presigned PUT (Größe prüfen), wie Protokoll-Bildroute.
- Tests `routes/anleitungen.test.ts`: Rechte (extern darf lesen, nicht schreiben), CRUD, 409, Bild-Key-Validierung, Löschen räumt Bilder ab.

## Infra

`infra/modules/app/main.tf`: IAM der API-Lambda um `anleitungsbilder/*` (Put/Get/Delete, Z. ~164–170) und ListBucket-Prefix (Z. ~186–191) erweitern. Bucket, CORS bleiben.

## Web

- Routen `packages/web/src/routes/anleitungenRouten.tsx` (Muster `protokolleRouten.tsx`, `Protected` + `RequireUsername`), eingebunden in `appRouten.tsx`; Nav-Eintrag "Anleitungen" in `AppLayout.tsx` mit `show: can('anleitungen:lesen')`.
- `/anleitungen` – `AnleitungenPage`: Suchfeld (Client-Filter über Titel, Beschreibung, Schritttitel; Muster Suche in `ProtokollePage`), `KartenOderTabelle` + `KlickKarte`; Spalten Titel, Schritte, zuletzt geändert (`StatusName`). Button "Anleitung anlegen" bei `can('anleitungen:schreiben')`.
- `/anleitungen/neu` – Titel + Beschreibung → POST → weiter zu `/bearbeiten`.
- `/anleitungen/:id` – Übersicht: Titel, Beschreibung, erstellt/geändert von (`StatusName`, `mitgliedLink`), Schrittliste (Titel + Vorschau), großer Button "Lesemodus starten" (auch je Schritt "ab hier lesen"), `AktionsMenue` mit Bearbeiten/Löschen (`LoeschenDialog`), `ZurueckLink`.
- `/anleitungen/:id/bearbeiten` – Formular: Titel, Beschreibung, Schritt-Karten (Titel optional, schlanker TipTap-Editor: StarterKit + Link, Toolbar Fett/Kursiv/Listen/Link; neue Komponente `RichTextEditor` in `packages/web/src/`, unabhängig vom Protokoll-Editor), Bilder je Schritt: Mehrfach-Upload über `bildSkalieren`/`bildPut` aus `web/src/protokoll/bildLogik.ts` (nach `web/src/bildLogik.ts` verschieben, da nun allgemein), Vorschaubilder mit Entfernen. Schritte hinzufügen/entfernen, Reihenfolge per ↑/↓-Buttons (≥42px). Speichern → PUT; bei 409 Hinweis "Inzwischen geändert – neu laden". Warnung bei ungespeicherten Änderungen beim Verlassen.
- `/anleitungen/:id/lesen?schritt=n` – Lesemodus `AnleitungLesenPage`: festes Overlay über dem AppShell (`position: fixed; inset: 0; height: 100dvh`, zIndex über Header/Navbar, Safe-Area-Insets), kein App-Header. Oben schmale Leiste: Schließen (X → Übersicht), Titel, "3 / 7"; Fortschrittsbalken. Mitte scrollbar: Schritttitel, Rich-Text groß (lesend gerendert mit TipTap `editable: false` bzw. `generateHTML`), Bilder volle Breite; Tippen auf Bild → Vollansicht (Mantine `Modal fullScreen`). Unten fest: große Buttons "Zurück" / "Weiter" (letzter Schritt: "Fertig" → Übersicht). Zusätzlich Wischgesten (touchstart/touchend, horizontal) und Pfeiltasten. Schritt in URL (`?schritt=`) → Zurück-Taste des Browsers/Deep-Link funktionieren. `navigator.wakeLock` hält Bildschirm an (still ignorieren, wenn nicht verfügbar).
- Bilder-Hook analog `protokoll/bilderDaten.ts` (URL-Erneuerung) nur falls presigned URLs ablaufen, bevor die Seite verlassen wird; sonst Neuladen der Anleitung.

## Docs & E2E

- Neue Seite `docs/anleitungen.md` (Überblick, Rechte, Datenmodell, Bilder, Lesemodus) + Zeile in `docs/README.md`; `docs/ui-bausteine.md`: `RichTextEditor`, Lesemodus-Overlay, verschobene `bildLogik`; Rechte in `docs/members.md` ("Rechte").
- `packages/e2e/routen.ts`: alle fünf Pfade (`art: 'mobil'`); `setup/idQuellen.ts`: `/anleitungen/:id*` mit `api: '/api/anleitungen'`. Ggf. `ausnahmen.ts` für Overlay.
- Prüfabläufe in `docs/plans/anleitungen.md` (`## Prüfabläufe`): Anlegen mit Bildern (Spec: ja), Bearbeiten/Reihenfolge (ja), Löschen (ja), Lesemodus blättern am Handy (nein – nur lesend, Layout-Smoke deckt ab), Extern sieht keinen Anlegen-Button (ja, Testuser mit Status extern falls vorhanden).

## Phasen der Umsetzung (je ein frischer `implementer`)

1. Shared + Rechte + Migration + Store + Routen + Tests + Infra.
2. Web: Liste, Neu, Übersicht, Bearbeiten (inkl. RichTextEditor, Bild-Upload).
3. Web: Lesemodus.
4. Docs + E2E-Routen.

## Verifikation

- `tester`: `pnpm -r typecheck`, `pnpm test` (API-Tests), lint, build.
- Lokal gegen dev-Ressourcen (`pnpm dev:env`, `preview_start` api+web) – Achtung: neue Migration braucht Infra/DB auf dev → Deploy des Branches nach dev (`gh workflow run deploy.yml --ref feature/anleitungen -f env=dev`, vorher prüfen, dass dev auf `main` steht), dann `tester` mit `pnpm e2e` (Layout-Smoke aller neuen Routen).
- `browser-check` nacheinander: (1) Anleitung mit 3 Schritten + Bildern anlegen (375px), (2) Lesemodus am Handy blättern (Buttons, Wischen, Header weg, Safe-Area), (3) Liste/Suche Handy + Desktop.
- PR öffnen, Auto-fix an, dev-Deploy, danach `## Stand der Umsetzung` + Feedback-Session.

## Hinweise für die Umsetzung

- Eigener Worktree `/Users/jan.sebestyen/Repositories/C4-anleitungen`, Branch `feature/anleitungen`.
- Letzte Migration auf `main` beim Planen: `0323_monitore_token_idx.sql` → neue Nummer `0324` (vor dem Anlegen erneut prüfen).
- Lesemodus braucht Login, daher nicht wie `/monitor/anzeige/:token` außerhalb von `App` in `main.tsx` registrieren, sondern als Overlay innerhalb von `AppLayout`.
- Vor UI-Arbeit `docs/ui-bausteine.md` lesen; vor Bild-Arbeit `docs/protokolle/ansicht-pdf.md` Abschnitt `## Bilder`.
- Kommunikation mit Agents auf Deutsch; Phasen je frischer `implementer` (siehe oben).

## Prüfabläufe

(werden während der Umsetzung von `browser-check` geliefert und hier eingefügt)
