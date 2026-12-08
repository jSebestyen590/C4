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
- `/anleitungen` – `AnleitungenPage`: Suchfeld (Client-Filter über Titel, Beschreibung, Schritttitel; Muster Suche in `ProtokollePage`), `KartenOderTabelle` + `KlickKarte`; Spalten Titel, Schritte, zuletzt geändert (`StatusName`). Button "Neue Anleitung" bei `can('anleitungen:schreiben')`.
- `/anleitungen/neu` – Titel + Beschreibung → POST → weiter zu `/bearbeiten`.
- `/anleitungen/:id` – Übersicht: Titel, Beschreibung, erstellt/geändert von (`StatusName`, `mitgliedLink`), Schrittliste (Titel + Vorschau), großer Button "Lesemodus starten" (auch je Schritt "ab hier lesen"), `AktionsMenue` mit Bearbeiten/Löschen (`LoeschenDialog`), `ZurueckLink`.
- `/anleitungen/:id/bearbeiten` – Formular: Titel, Beschreibung, Schritt-Karten (Titel optional, schlanker TipTap-Editor: StarterKit + Link, Toolbar Fett/Kursiv/Listen/Link; neue Komponente `RichTextEditor` in `packages/web/src/`, unabhängig vom Protokoll-Editor), Bilder je Schritt: Mehrfach-Upload über `bildSkalieren`/`bildPut` aus `web/src/protokoll/bildLogik.ts` (nach `web/src/bildLogik.ts` verschieben, da nun allgemein), Vorschaubilder mit Entfernen. Schritte hinzufügen/entfernen, Reihenfolge per ↑/↓-Buttons (≥42px). Speichern → PUT; bei 409 Hinweis "Inzwischen geändert – neu laden". Warnung bei ungespeicherten Änderungen beim Verlassen.
- `/anleitungen/:id/lesen?schritt=n` – Lesemodus `AnleitungLesenPage`: festes Overlay über dem AppShell (`position: fixed; inset: 0; height: 100dvh`, zIndex über Header/Navbar, Safe-Area-Insets), kein App-Header. Oben schmale Leiste: Schließen (X → Übersicht), Titel, "3 / 7"; Fortschrittsbalken. Mitte scrollbar: Schritttitel, Rich-Text groß (lesend gerendert mit TipTap `editable: false` bzw. `generateHTML`), Bilder volle Breite; Tippen auf Bild → Vollansicht (Mantine `Modal fullScreen`). Unten fest: große Buttons "Zurück" / "Weiter" (letzter Schritt: "Fertig" → Übersicht). Zusätzlich Wischgesten (touchstart/touchend, horizontal) und Pfeiltasten. Schritt in URL (`?schritt=`) → Zurück-Taste des Browsers/Deep-Link funktionieren. `navigator.wakeLock` hält Bildschirm an (still ignorieren, wenn nicht verfügbar).
- Bilder-Hook analog `protokoll/bilderDaten.ts` (URL-Erneuerung) nur falls presigned URLs ablaufen, bevor die Seite verlassen wird; sonst Neuladen der Anleitung.

## Docs & E2E

- Neue Seite `docs/anleitungen.md` (Überblick, Rechte, Datenmodell, Bilder, Lesemodus) + Zeile in `docs/README.md`; `docs/ui-bausteine.md`: `RichTextEditor`, Lesemodus-Overlay, verschobene `bildLogik`; Rechte in `docs/members.md` ("Rechte").
- `packages/e2e/routen.ts`: alle fünf Pfade (`art: 'mobil'`); `setup/idQuellen.ts`: `/anleitungen/:id*` mit `api: '/api/anleitungen'`. Ggf. `ausnahmen.ts` für Overlay.
- Prüfabläufe in `docs/plans/anleitungen.md` (`## Prüfabläufe`): siehe `## Prüfabläufe` (Anlegen/Bearbeiten, Löschen als Spec; Lesemodus und Suche nur lesend).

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

## Stand der Umsetzung

Branch `feature/anleitungen`, PR https://github.com/jSebestyen590/C4/pull/139 (Auto-fix an), auf dev deployt.

Wichtige Dateien:

- API: `packages/api/src/anleitungen.ts` (+ `.fake.ts`), `anleitungsbilder.ts` (über `createPrefixBilder` in `protokollbilder.ts`), `routes/anleitungen.ts` (+ Test); Migrationen `0324_anleitungen`, `0325_anleitung_schritte`, `0326_anleitung_schritte_idx`.
- Shared: `packages/shared/src/anleitungen.ts`, Rechte in `roles.ts` (auch `POSTEN_RECHTE`).
- Web: `pages/AnleitungenPage.tsx`, `AnleitungNeuPage.tsx`, `AnleitungPage.tsx`, `AnleitungBearbeitenPage.tsx`, `AnleitungLesenPage.tsx`; `RichTextEditor.tsx` (`RichTextEditor`, `RichTextAnzeige`); `anleitungDaten.ts`, `anleitungLogik.ts`, `lesemodusLogik.ts`; `bildLogik.ts` (aus `protokoll/` verschoben); Route in `routes/anleitungenRouten.tsx`, Menü nach „Schulungen“.
- Docs: `docs/anleitungen.md`; E2E: `routen.ts`, `setup/idQuellen.ts`.

Abweichungen vom Plan:

- Drei Migrationen statt einer (ein Statement je Datei).
- Löschen über `BestaetigenDialog` statt `LoeschenDialog` (kein Archivieren).
- Button „Neue Anleitung“ statt „Anleitung anlegen“ (wurde am Handy abgeschnitten).
- `routen.ts`: `/` wieder eingetragen und im Smoke übersprungen (reiner Redirect auf `/kalender`; #137 hatte den Eintrag entfernt, `routen-vollstaendig` schlug auf `main` fehl).

Offen / bekannt:

- Prüfablauf „Extern sieht keinen Anlegen-Button“ nicht im Browser geprüft (kein Testuser mit Status `extern`); API-Test deckt Rechte ab.
- Leerer Absatz am Ende des Editors nach einer Aufzählung (kosmetisch).
- Hochgeladene, nie gespeicherte Bilder bleiben bis zum Löschen der Anleitung im Bucket (wie bei Protokollen).
- Testdatensatz auf dev: „E2E Bar aufbauen“ (`a844c0ca-d154-4a50-99aa-07e2332879e1`).
- Flow-Specs geschrieben: `packages/e2e/anleitungen.spec.ts` (Anlegen/Bearbeiten mit Bildern, Löschen; JPEG-Helfer `jpegDatei` in `helfer/testbild.ts`). Abweichung: Suchfeld wird über den Platzhalter gefunden; der erwartete 404 nach dem Löschen wird aus der Konsolenprüfung ausgenommen.
- Pinch-Zoom im Lesemodus (`touch-action: pan-y` bei Zoom 1) nur auf echten Handys prüfbar (iOS Safari, Android).

Feedback-Runde 1:

- Lesemodus nicht mehr in der Browser-History: Schrittwechsel per `replace`; Einstieg von der Übersicht mit `state.vonUebersicht`, Schließen dann per `navigate(-1)`, sonst `replace` auf die Übersicht. Browser-Zurück im Lesemodus führt zur Übersicht.
- Bilder zoombar über neuen Baustein `ZoomBild.tsx` (`react-zoom-pan-pinch`): Vollbildansicht mit Pinch/Mausrad/Doppeltipp, X bleibt frei; im Lesemodus Pinch nur auf dem Foto im eigenen Rahmen, gezoomt verschiebt ein Finger das Foto statt zu blättern.
- Abschnitt `## Stand der Umsetzung` aus dem Absatz „Docs & E2E“ gelöst (war hineingerutscht).
- Außerhalb dieses PRs gemeldet: Badge „Benachrichtigungsverlauf“ im Nutzermenü bei mehr als 9 ungelesenen abgeschnitten (eigener Fix nötig).

## Prüfabläufe

### Anleitung mit Bildern anlegen und bearbeiten

Route: /anleitungen/neu · Breite: Telefon · Spec: packages/e2e/anleitungen.spec.ts
Vorbedingung: eingeloggt als Admin (Testuser2); Testbild-JPEG (800x600) wird in der Spec per Datei-Upload erzeugt. Die Anleitung wird nicht gelöscht, die Spec räumt selbst auf oder nutzt den Präfix "E2E".

1. Öffne /anleitungen; erwartet: Feld "Suchen in Titel, Beschreibung und Schritten" und Button "Neue Anleitung" sichtbar
2. Klick Button "Neue Anleitung"
3. Feld "Titel" = "E2E Bar aufbauen"
4. Feld "Beschreibung" = "Testanleitung"
5. Klick Button "Anlegen und Schritte erfassen"; erwartet: URL /anleitungen/:id/bearbeiten, Überschrift "Anleitung bearbeiten", Text "Noch kein Schritt."
6. Dreimal Klick Button "Schritt hinzufügen"
7. Schritt 1: Feld "Titel (optional)" = "Kühlschrank"; Klick in Textbox "Text von Schritt 1"; Klick Button "Fett"; tippe "fett"; Klick Button "Fett"; tippe " normal"; Enter; Klick Button "Aufzählung"; tippe "Punkt A"; Enter; tippe "Punkt B"
8. Schritt 2: Feld "Titel (optional)" = "Zapfanlage"; Textbox "Text von Schritt 2" = "Zapfanlage anschließen"
9. Schritt 3: Titel leer; Textbox "Text von Schritt 3" = "Fertig, Schritt ohne Titel"
10. Schritt 1: zwei JPEGs in das Datei-Input von Button "Bilder hinzufügen (0/10)" setzen; erwartet: Button heißt "Bilder hinzufügen (2/10)", 2 Vorschaubilder, 2 Buttons "Bild entfernen"
11. Schritt 2: ein JPEG in das Datei-Input setzen; erwartet: "Bilder hinzufügen (1/10)", 1 Vorschaubild
12. Klick Button "Schritt 3 nach oben"; erwartet: Textbox-Reihenfolge Kühlschrank-Text, "Fertig, Schritt ohne Titel", "Zapfanlage anschließen"
13. Klick Button "Schritt 2 nach unten"; erwartet: ursprüngliche Reihenfolge
14. Erwartet (Layout): alle Buttons/Inputs ≥42px, Input-Schrift ≥16px, kein horizontaler Seitenscroll
15. Klick Button "Speichern"; erwartet: URL /anleitungen/:id mit "E2E Bar aufbauen", "Testanleitung", "Erstellt von Testuser2", "Zuletzt geändert von Testuser2", Button/Link "Lesemodus starten", "1. Kühlschrank" mit "2 Bilder", "2. Zapfanlage" mit "1 Bild", "3. Schritt 3"; Klick Button "Aktionen" zeigt Menüpunkte "Bearbeiten" und "Löschen"
16. Klick Menüpunkt "Bearbeiten"; erwartet: 3 Vorschaubilder geladen
17. Klick ersten Button "Bild entfernen"; Klick Button "Speichern"
    Erwartet: Übersicht zeigt bei "1. Kühlschrank" jetzt "1 Bild", bei "2. Zapfanlage" weiterhin "1 Bild"; keine Konsolenfehler, keine 4xx/5xx-Netzwerkantworten

### Lesemodus am Handy blättern

Route: /anleitungen/a844c0ca-d154-4a50-99aa-07e2332879e1 (dann /lesen) · Breite: Telefon · Spec: nein (nur lesend, Layout-Smoke deckt die Route ab)
Vorbedingung: Anleitung "E2E Bar aufbauen" mit 3 Schritten. Schritt 1 "Kühlschrank" mit fett, Aufzählung und einem Bild. Schritt 2 "Zapfanlage" mit einem Bild. Schritt 3 ohne Titel und ohne Bild.

1. Klick Button "Lesemodus starten"
2. Erwartet: URL endet auf /lesen. Sichtbar sind Button "Lesemodus schließen", Titel "E2E Bar aufbauen", Text "1 / 3", Überschrift "Kühlschrank". Button "Zurück" ist deaktiviert, Button "Weiter" ist aktiv. Der Burger "Menü" ist verdeckt.
3. Klick Button "Weiter"
4. Erwartet: Text "2 / 3", URL enthält ?schritt=2
5. Browser-Zurück. Erwartet: Übersicht der Anleitung (Schritte erzeugen keine History-Einträge). Erneut Klick Button "Lesemodus starten"; erwartet "1 / 3"
6. Taste ArrowRight. Erwartet: "2 / 3". Taste ArrowRight erneut. Erwartet: "3 / 3", Button "Fertig" statt "Weiter".
7. Taste ArrowLeft. Erwartet: "2 / 3"
8. Klick auf das Bild. Erwartet: Vollbild-Dialog mit Button "Bild schließen". Taste ArrowRight bleibt bei "2 / 3". Klick Button "Bild schließen", danach wechselt ArrowRight wieder zu "3 / 3".
9. Klick Button "Fertig". Erwartet: URL /anleitungen/a844c0ca-d154-4a50-99aa-07e2332879e1 (Übersicht). Browser-Zurück führt nicht in den Lesemodus, sondern zur Seite vor der Übersicht.
10. Aufruf /anleitungen/a844c0ca-d154-4a50-99aa-07e2332879e1/lesen?schritt=99. Erwartet: "3 / 3". Taste Escape führt zur Übersicht; Browser-Zurück danach führt nicht in den Lesemodus.
    Erwartet insgesamt: kein horizontaler Scroll, keine Konsolenfehler. Wischen (touchstart x=300 und touchend x=50) wechselt zum nächsten Schritt, umgekehrt zum vorherigen.

### Anleitungen suchen

Route: /anleitungen · Breite: Telefon · Spec: nein (nur lesend, Layout-Smoke deckt die Route ab)
Vorbedingung: Anleitung „E2E Bar aufbauen“ mit einem Schritt, der „zapf“ enthält, existiert

1. Klick Button „Menü“ (Burger), dann Link „Anleitungen“
2. Feld „Anleitungen durchsuchen“ = „zapf“
3. Feld „Anleitungen durchsuchen“ = „xyz123“
4. Feld „Anleitungen durchsuchen“ leeren
5. Klick auf die Karte „E2E Bar aufbauen“
   Erwartet: Schritt 2 zeigt „E2E Bar aufbauen“. Schritt 3 zeigt „Keine Anleitung passt zur Suche.“ Schritt 4 zeigt wieder die Liste. Schritt 5 öffnet die Übersicht der Anleitung. Die Karte zeigt „3 Schritte · zuletzt geändert von <Username>, <Datum>“.

### Anleitung löschen

Route: /anleitungen · Breite: Telefon · Spec: packages/e2e/anleitungen.spec.ts
Vorbedingung: eingeloggt als Admin (Testuser2)

1. Klick Link „Neue Anleitung“
2. Feld „Titel“ = „E2E Löschtest“
3. Klick Button „Anlegen und Schritte erfassen“
4. Klick Button „Schritt hinzufügen“
5. Feld „Text von Schritt 1“ = „Weg damit“
6. Bild hochladen über das Dateifeld „Bilder hinzufügen“ (JPEG 800x600; Zähler „Bilder hinzufügen (1/10)“)
7. Klick Button „Speichern“
8. Klick Button „Aktionen“, Menüeintrag „Löschen“
9. Im Dialog „Anleitung löschen“ Klick Button „Abbrechen“
10. Klick Button „Aktionen“, Menüeintrag „Löschen“, im Dialog Klick Button „Löschen“
11. Aufruf der alten Anleitungs-URL
    Erwartet: Nach 7 zeigt die Übersicht „E2E Löschtest“ mit dem Schritt „Weg damit“ und „1 Bild“. Nach 8 erscheint „Möchtest du „E2E Löschtest“ mit allen Schritten und Bildern endgültig löschen?“. Nach 9 schließt der Dialog und man bleibt auf der Übersicht. Nach 10 liegt man auf /anleitungen und „E2E Löschtest“ steht nicht mehr in der Liste. Nach 11 steht „Die Anleitung konnte nicht geladen werden.“ (kein White-Screen).
