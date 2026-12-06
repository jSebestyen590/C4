# Plan: Monitor (Werbung auf dem Vereinsmonitor)

Ein Monitor im Verein (später an einem Raspberry Pi, Browser im Kioskmodus) zeigt Werbung u. Ä. an. Gepflegt wird
alles in der App: Ressourcen (zunächst hochgeladene Bilder), Ressourcentypen, Pläne (Ablauf aus Ressourcen) und
Anzeigen (Monitore mit geheimem Link und aktivem Plan). Die Anzeige-Seite braucht keinen Login.

## Entscheidungen

- **Anzeigen mit Geheim-Link**: Verwalter:innen legen Anzeigen an (Name, aktiver Plan). Jede hat einen geheimen Token
  in der URL (in der DB nur als Hash, Muster wie ICS-Abo `kalender/feed/:token` bzw. `vcard`); „Link erneuern“
  macht den alten ungültig. Mehrere Monitore ohne Umbau möglich.
- **Plan-Einträge dynamisch + einzeln**: Ein Eintrag ist entweder ein Ressourcentyp (alle zum Zeitpunkt der Anzeige
  gültigen Ressourcen dieses Typs, neue kommen automatisch dazu) oder eine einzelne Ressource.
- **Ressourcentypen sind eine verwaltbare Liste** (anlegen, umbenennen, archivieren), Vorbild flache Stammdaten wie
  IFCO-Typen / Kalender-Event-Kategorien. Seed: „Eventwerbung“, „Externe Werbung“, „Vereinsinfo“.
- **Keine Event-Verknüpfung** in v1; Start-/Ablaufdatum manuell.
- **Ressourcenart**: Spalte `art` mit CHECK, v1 nur `bild`. Spätere Arten (Website, OneDrive-Foto, …) erweitern
  `art` + Inhaltsfelder; Shared-Schema als discriminated union auf `art`, damit das ohne Umbau geht.
- **Gültigkeit**: `start_am`/`ablauf_am` (timestamptz, beide optional, Eingabe als Datum, Ablauf = Ende des Tages
  Europe/Berlin). Abgelaufene Ressourcen bleiben bestehen (Liste zeigt Status „Geplant“/„Aktiv“/„Abgelaufen“), werden
  nur beim Ausspielen gefiltert. Kein Cleanup-Job.
- **Recht** `monitor:verwalten` („Monitor verwalten“), Admin automatisch, an Posten vergebbar (`POSTEN_RECHTE`).
- **Bilder**: S3-Bucket `profilbilder`, neuer Prefix `monitorbilder/`, presigned PUT/GET wie Feedback-Bilder.
  Browser verkleinert auf max. 3840 px Kante (4K-Monitor), JPEG; Limit 10 MB. Anzeige: `object-fit: contain`
  auf schwarzem Hintergrund.
- **Ausspielen**: Server berechnet die Playlist (Einträge expandiert, nur gültige, nicht archivierte Ressourcen,
  Duplikate entfernt, erste Position gewinnt), liefert presigned GET-URLs (1 h). Modus `reihenfolge` oder `zufall`
  (Client mischt jede Runde neu). Dauer je Eintrag optional, sonst Standarddauer des Plans (Default 10 s).
- **Kiosk-Robustheit**: Seite lädt die Playlist alle 5 min und nach jeder Runde neu, lädt Bilder per `fetch` als
  Blob (Object-URL) und hält sie im Speicher. Fällt das Netz aus, läuft die letzte Playlist mit den geladenen Blobs
  weiter. Bucket-CORS erlaubt die App-Origin bereits (Kiosk-Seite liegt unter derselben Domain). Leere Playlist /
  ungültiger Token / keine Anzeige: schlichter schwarzer Bildschirm mit kleinem Hinweis (Token ungültig: „Link
  ungültig“), weiter regelmäßig neu versuchen. Cursor ausblenden, keine Scrollbars.
- **Online-Status**: Abruf setzt `zuletzt_gesehen_am` (höchstens einmal pro Minute schreiben); Verwaltung zeigt
  „zuletzt online“.
- **Vorschau**: In der Verwaltung kann ein Plan (authentifiziert) als Vorschau abgespielt werden; nutzt dieselbe
  Abspiel-Komponente wie der Kiosk.

## Datenmodell (Migrationen ab `0305`, je mit Down-Datei)

- `monitor_typen`: `id` text PK, `name` text unique (case-insensitiv), `archiviert_am` timestamptz null, `erstellt_am`.
- `monitor_ressourcen`: `id`, `titel` text, `typ_id` → `monitor_typen`, `art` text CHECK (`art in ('bild')`),
  `bild_key` text (CHECK: bei `art='bild'` not null), `start_am`/`ablauf_am` timestamptz null
  (CHECK `ablauf_am > start_am`), `erstellt_von` (Cognito-sub), `erstellt_am`, `geaendert_am`. Löschen = hart löschen
  inkl. S3-Objekt (keine GoBD-Relevanz); Plan-Einträge auf die Ressource fallen mit weg (ON DELETE CASCADE).
- `monitor_plaene`: `id`, `name` unique, `modus` CHECK (`reihenfolge`,`zufall`), `standard_dauer_s` int CHECK 1–3600,
  `erstellt_am`, `geaendert_am`.
- `monitor_plan_eintraege`: `plan_id` (CASCADE), `position` int, `ressource_id` null (CASCADE), `typ_id` null,
  `dauer_s` int null; CHECK genau eins von `ressource_id`/`typ_id`; PK (`plan_id`,`position`). Speichern ersetzt alle
  Einträge eines Plans.
- `monitor_anzeigen`: `id`, `name` unique, `plan_id` null (ON DELETE SET NULL), `token_hash` text unique,
  `zuletzt_gesehen_am` timestamptz null, `erstellt_am`.
- Seed-Migration der drei Typen.
- Vorbild: `0302_feedback.sql`; Typen-Vorbild `0026_ifco_typen.sql`, Token-Vorbild `0061_kalender_tokens.sql`.

## API (`packages/api/src/routes/monitor.ts`, Store `monitor.ts` + `monitor.fake.ts`, `monitorBilder.ts`)

Alle Verwaltungsrouten `requirePermission('monitor:verwalten')`:

- Typen: `GET/POST /monitor/typen`, `PATCH /monitor/typen/:id` (Name, archivieren/reaktivieren).
- Ressourcen: `GET /monitor/ressourcen` (mit Typ, Status, Anzeige-URL), `GET /:id`, `POST`, `PATCH /:id`,
  `DELETE /:id`, `POST /monitor/bilder/upload` (presigned PUT, Muster `feedbackBilder.ts`, Key-Prüfung `bildKeyPruefen`).
  Bild ersetzen möglich; altes S3-Objekt wird nach erfolgreichem Speichern gelöscht.
- Pläne: `GET/POST /monitor/plaene`, `GET/PATCH/DELETE /monitor/plaene/:id` (inkl. Einträge),
  `GET /monitor/plaene/:id/vorschau` (Playlist wie Kiosk).
- Anzeigen: `GET/POST /monitor/anzeigen`, `PATCH/DELETE /monitor/anzeigen/:id`, `POST /monitor/anzeigen/:id/token`
  (neuer Token; Klartext nur in dieser Antwort und bei `POST` anlegen, danach nicht mehr abrufbar → UI zeigt den Link
  direkt nach Anlegen/Erneuern zum Kopieren an).
- **Öffentlich** (ohne `auth`): `GET /monitor/anzeige/:token` → `{ name, plan: { modus } | null, eintraege: [{ id,
  art, url, dauerS }], abgerufenAm }`. Token-Hash-Lookup wie `vcard`/ICS. `Cache-Control: no-store`.
- Playlist-Berechnung als reine Funktion in Shared oder API (`monitorPlaylist.ts`) mit Unit-Tests (Gültigkeit,
  Dedupe, Typ-Expansion, archivierte Typen/Ressourcen, Dauer-Fallback).
- Registrierung in `app.ts` (`AppDeps`: `monitor: MonitorStore; monitorbilder: Monitorbilder`), `bootstrap.ts`.
- Tests: Route-Tests mit Fake-Store wie bei Feedback (Rechte, Validierung, Token-Flow, öffentlicher Endpunkt).

## Shared (`packages/shared/src/monitor.ts`)

zod-Schemas + DTOs (Typ, Ressource als union auf `art`, Plan, Eintrag, Anzeige, Playlist), `MONITOR_BILD_MAX_BYTES`
(10 MB), Bild-Key-Prüfung. Recht in `roles.ts`: `PERMISSIONS`, `POSTEN_RECHTE`, `PERMISSION_LABELS`
(„Monitor verwalten“), Admin-Mapping; `roles.test.ts` anpassen.

## Infra (`infra/modules/app/main.tf`)

- Lambda-IAM: Prefix `monitorbilder/*` ergänzen (neben `feedbackbilder/*`, ~Z.168).
- API Gateway: neue Route ohne Authorizer `GET /api/monitor/anzeige/{token}` (analog `kalender/feed/{token}`, ~Z.311).

## Web

- Navigation (`AppLayout`): „Monitor“, sichtbar mit `monitor:verwalten`. Mobile first.
- `/monitor` mit Tabs **Ressourcen** | **Pläne** | **Anzeigen** | **Typen** (Tab in URL wie bei anderen Tab-Seiten).
  - Ressourcen: `KartenOderTabelle`, Karte mit Vorschaubild, Titel, Typ, Zeitraum, Status-Badge; Filter Typ + Status
    (Standard: ohne Abgelaufene). Ganze Karte klickbar.
  - `/monitor/ressourcen/neu` und `/monitor/ressourcen/:id`: Formular Titel, Typ (Select), Bild (Upload mit
    Verkleinerung, Muster `protokoll/bildLogik.ts`, max. Kante als Parameter), Start/Ablauf (`DatumFeld`), Löschen mit
    `BestaetigenDialog`. Nach Speichern `replace` auf die Detailseite.
  - Pläne-Liste → `/monitor/plaene/neu`, `/monitor/plaene/:id`: Name, Modus (SegmentedControl Reihenfolge/Zufall),
    Standarddauer (`ZahlFeld`, Sekunden), Einträge als `SortierbareListe` (Griff zum Sortieren; bei Zufall ohne
    Bedeutung, Hinweis); „Typ hinzufügen“ / „Ressource hinzufügen“ (Select, gruppiert nach Typ), je Eintrag optionale
    Dauer und Entfernen; Anzeige der aktuell daraus resultierenden Ressourcenzahl; Button „Vorschau“ (Vollbild-Modal
    mit Abspiel-Komponente). Welche Anzeigen den Plan nutzen, steht im Plan.
  - Anzeigen: Liste (Name, Plan, zuletzt online). Anlegen/Bearbeiten im Modal (Name, Plan); nach Anlegen/„Link
    erneuern“ Link mit Kopier-Button anzeigen (einmalig), Hinweis, dass der alte Link ungültig wird.
  - Typen: flache Liste mit Archivierung nach Vorbild `IfcoTypenTab.tsx` / `KalenderStammdatenTab.tsx`.
- **Kiosk-Seite** `/monitor/anzeige/:token`: außerhalb von `AppLayout`, ohne `Protected`; in `App.tsx` vor dem Layout
  abzweigen (es gibt bisher keine Seite ohne Layout). Vollbild schwarz, Bilder mit sanfter Überblendung, nächstes Bild
  vorgeladen. Abspiel-Logik in eigener Komponente `MonitorAbspieler` (Playlist rein, Bilder raus), die auch die Vorschau
  nutzt; Mischen/Weiterschalten als reine Funktion mit Unit-Tests. Kein Service Worker nötig.
- Query-Keys in `monitorDaten.ts`. Alle Texte deutsch.
- E2E: Routen in `packages/e2e/routen.ts` (+ `setup/idQuellen.ts` für `:id`); die Kiosk-Route als Ausnahme
  (öffentlich, keine Touch-Ziele) bzw. mit Token aus einer Test-Anzeige.

## Raspberry Pi (nur Doku)

Abschnitt in `docs/monitor.md`: Chromium mit `--kiosk --noerrdialogs --disable-infobars --incognito <Link>`,
Autostart, Bildschirmschoner/DPMS aus. Keine Software im Repo.

## Docs

Neue Seite `docs/monitor.md` (Überblick, Ressourcen, Typen, Pläne, Anzeigen, Kiosk/Pi, Rechte, Dateien) + Zeile in
`docs/README.md`; `docs/posten.md` Rechteliste; `docs/ui-bausteine.md` falls `MonitorAbspieler` oder die
Bildverkleinerung allgemein nutzbar gemacht wird; `docs/e2e.md` für die Kiosk-Ausnahme.

## Phasen (je ein frischer `implementer`)

1. Shared (Schemas, Recht) + DB-Migrationen + Store/Fake + Playlist-Funktion + API-Routen + Tests + Terraform.
2. Web-Verwaltung (Navigation, Tabs, Ressourcen-, Plan-, Anzeigen-, Typen-UI) inkl. Upload.
3. Kiosk-Seite + `MonitorAbspieler` + Vorschau, Unit-Tests der Abspiel-Logik.
4. Docs + E2E-Routen; `tester` (`pnpm e2e` gegen lokalen Stack), dann `browser-check` je Flow (Ressource anlegen,
   Plan anlegen + Vorschau, Anzeige anlegen + Kiosk-Link öffnen), Prüfabläufe hierher übernehmen.

Hinweis: Migrationen und die neue API-Gateway-Route wirken erst nach Deploy auf dev (lokal gegen dev-DB nie
`pnpm db:migrate`); der öffentliche Endpunkt lässt sich lokal direkt testen.

## Prüfabläufe

(wird bei der Umsetzung gefüllt)
