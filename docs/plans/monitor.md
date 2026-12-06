# Plan: Monitor (Werbung auf dem Vereinsmonitor)

Ein Monitor im Verein (später an einem Raspberry Pi, Browser im Kioskmodus) zeigt Werbung u. Ä. an. Gepflegt wird
alles in der App: Ressourcen (Bild, QR-Code), Ressourcentypen, Pläne (Ablauf aus Ressourcen) und Monitore
(Seitenverhältnis, geheimer Link, aktiver Plan). Die Anzeige-Seite des Monitors braucht keinen Login.

## Entscheidungen

- **Monitore direkt verwalten**: Verwalter:innen legen Monitore an: Name, **Seitenverhältnis** (Pflicht), aktiver Plan.
  Seitenverhältnis als Breite:Höhe in ganzen Zahlen; Auswahl aus Vorgaben 16:9, 16:10, 4:3, 21:9, 9:16, 3:4 oder
  „Eigenes“ (zwei `ZahlFeld`er), wird gekürzt gespeichert. Jeder Monitor hat einen geheimen Token in der URL (in der DB nur
  als Hash, Muster wie ICS-Abo `kalender/feed/:token` bzw. `vcard`); „Link erneuern“ macht den alten ungültig.
  Mehrere Monitore ohne Umbau möglich. (Monitor und „Anzeige“ sind ein Objekt; der Begriff „Anzeige“ entfällt in der
  UI, nur die Kiosk-Route heißt `/monitor/anzeige/:token`.)
- **Seitenverhältnis wirkt auf**: Bild-Zuschnitt beim Hochladen (Ziel-Verhältnisse = die Verhältnisse der angelegten
  Monitore, vorbelegt das häufigste; ohne Monitore 16:9; zusätzlich „Nicht zuschneiden“), den Vorschau-Rahmen und das
  Layout der QR-Ressource. Auf dem Monitor selbst rechnet die Kiosk-Seite mit dem echten Viewport; abweichende Bilder
  werden mit `object-fit: contain` schwarz gerahmt, nie verzerrt oder abgeschnitten.
- **Plan-Einträge dynamisch + einzeln**: Ein Eintrag ist entweder ein Ressourcentyp (alle zum Zeitpunkt der Anzeige
  gültigen Ressourcen dieses Typs, neue kommen automatisch dazu) oder eine einzelne Ressource.
- **Ressourcentypen sind eine verwaltbare Liste** (anlegen, umbenennen, archivieren), Vorbild flache Stammdaten wie
  IFCO-Typen / Kalender-Event-Kategorien. Seed: „Eventwerbung“, „Externe Werbung“, „Vereinsinfo“.
- **Keine Event-Verknüpfung** in v1; Start-/Ablaufdatum manuell.
- **Ressourcenarten** (Spalte `art` mit CHECK): `bild` und `qr`. Spätere Arten (Website, OneDrive-Foto, …) erweitern
  `art` + Inhaltsfelder; Shared-Schema als discriminated union auf `art`.
  - `bild`: ein hochgeladenes Bild (Pflicht).
  - `qr`: `qr_inhalt` (Pflicht, Text bis 2000 Zeichen, meist eine URL; Formular warnt, wenn es wie eine URL ohne
    `https://` aussieht) und optional ein Bild.
- **QR-Layout** (reine Funktion `qrLayout(breite, hoehe, mitBild)` in Shared, mit Unit-Tests, genutzt von Zuschnitt,
  Vorschau und Kiosk):
  - Ohne Bild: QR-Code zentriert, Kantenlänge 80 % der kurzen Seite.
  - Mit Bild: Querformat → QR-Spalte rechts, Hochformat → QR-Zeile unten. Die Spalte/Zeile ist
    `QR_SPALTE_ANTEIL = 0,5` × kurze Seite dick, QR-Code darin 80 % davon, zentriert. Das Bild bekommt die übrige
    Fläche. Beispiel 16:9 → Bildfläche (16 − 4,5) : 9 = 23:18.
  - **Zulässiges Seitenverhältnis des Bildes** = Verhältnis dieser übrigen Fläche; der Zuschnitt beim Hochladen einer
    QR-Ressource bietet deshalb die je Monitor-Verhältnis verringerten Verhältnisse an.
  - QR-Code immer schwarz auf weißer Fläche mit Ruhezone (4 Module), Fehlerkorrektur `M`; Rest des Bildschirms schwarz.
  - Erzeugung im Browser (SVG) mit der Bibliothek `qrcode` (neue Abhängigkeit in `packages/web`), nicht gespeichert.
- **Gültigkeit**: `start_am`/`ablauf_am` (timestamptz, beide optional, Eingabe als Datum, Ablauf = Ende des Tages
  Europe/Berlin). Abgelaufene Ressourcen bleiben bestehen (Liste zeigt Status „Geplant“/„Aktiv“/„Abgelaufen“), werden
  nur beim Ausspielen gefiltert. Kein Cleanup-Job.
- **Recht** `monitor:verwalten` („Monitor verwalten“), Admin automatisch, an Posten vergebbar (`POSTEN_RECHTE`).
- **Bilder**: S3-Bucket `profilbilder`, neuer Prefix `monitorbilder/`, presigned PUT/GET wie Feedback-Bilder. Zuschnitt
  im Browser (Muster `ProfilbildZuschnitt.tsx`, mit festem Seitenverhältnis), dann Verkleinerung auf max. 3840 px Kante
  (Muster `protokoll/bildLogik.ts`), JPEG; Limit 10 MB.
- **Ausspielen**: Server berechnet die Playlist (Einträge expandiert, nur gültige, nicht archivierte Ressourcen,
  Duplikate entfernt, erste Position gewinnt), liefert je Eintrag `art`, ggf. presigned GET-URL (1 h) und `qrInhalt`.
  Modus `reihenfolge` oder `zufall` (Client mischt jede Runde neu). Dauer je Eintrag optional, sonst Standarddauer des
  Plans (Default 10 s).
- **Kiosk-Robustheit**: Seite lädt die Playlist alle 5 min und nach jeder Runde neu, lädt Bilder per `fetch` als Blob
  (Object-URL) und hält sie im Speicher. Fällt das Netz aus, läuft die letzte Playlist weiter. Bucket-CORS erlaubt die
  App-Origin bereits (Kiosk-Seite liegt unter derselben Domain). Leere Playlist / ungültiger Token / kein Plan:
  schwarzer Bildschirm mit kleinem Hinweis (Token ungültig: „Link ungültig“), weiter regelmäßig neu versuchen. Cursor
  ausblenden, keine Scrollbars.
- **Online-Status**: Abruf setzt `zuletzt_gesehen_am` (höchstens einmal pro Minute schreiben); Verwaltung zeigt
  „zuletzt online“.
- **Vorschau**: Ressource und Plan lassen sich in der Verwaltung (authentifiziert) als Vorschau abspielen, in einem
  Rahmen mit wählbarem Monitor-Seitenverhältnis; dieselbe Abspiel-Komponente wie der Kiosk.

## Datenmodell (Migrationen ab `0305`, je mit Down-Datei)

- `monitor_typen`: `id` text PK, `name` text unique (case-insensitiv), `archiviert_am` timestamptz null, `erstellt_am`.
- `monitor_ressourcen`: `id`, `titel` text, `typ_id` → `monitor_typen`, `art` text CHECK (`art in ('bild','qr')`),
  `bild_key` text null, `qr_inhalt` text null; CHECKs: `art='bild'` → `bild_key` not null und `qr_inhalt` null;
  `art='qr'` → `qr_inhalt` not null (1–2000 Zeichen). `start_am`/`ablauf_am` timestamptz null (CHECK
  `ablauf_am > start_am`), `erstellt_von` (Cognito-sub), `erstellt_am`, `geaendert_am`. Löschen = hart löschen inkl.
  S3-Objekt; Plan-Einträge auf die Ressource fallen mit weg (ON DELETE CASCADE). `art` ist nach dem Anlegen fest.
- `monitor_plaene`: `id`, `name` unique, `modus` CHECK (`reihenfolge`,`zufall`), `standard_dauer_s` int CHECK 1–3600,
  `erstellt_am`, `geaendert_am`.
- `monitor_plan_eintraege`: `plan_id` (CASCADE), `position` int, `ressource_id` null (CASCADE), `typ_id` null,
  `dauer_s` int null; CHECK genau eins von `ressource_id`/`typ_id`; PK (`plan_id`,`position`). Speichern ersetzt alle
  Einträge eines Plans.
- `monitore`: `id`, `name` unique, `seitenverhaeltnis_breite`/`_hoehe` int CHECK 1–100 (gekürzt gespeichert), `plan_id`
  null (ON DELETE SET NULL), `token_hash` text unique, `zuletzt_gesehen_am` timestamptz null, `erstellt_am`.
- Seed-Migration der drei Typen.
- Vorbild: `0302_feedback.sql`; Typen-Vorbild `0026_ifco_typen.sql`, Token-Vorbild `0061_kalender_tokens.sql`.

## API (`packages/api/src/routes/monitor.ts`, Store `monitor.ts` + `monitor.fake.ts`, `monitorBilder.ts`)

Alle Verwaltungsrouten `requirePermission('monitor:verwalten')`:

- Typen: `GET/POST /monitor/typen`, `PATCH /monitor/typen/:id` (Name, archivieren/reaktivieren).
- Ressourcen: `GET /monitor/ressourcen` (mit Typ, Status, Bild-URL), `GET /:id`, `POST`, `PATCH /:id`, `DELETE /:id`,
  `POST /monitor/bilder/upload` (presigned PUT, Muster `feedbackBilder.ts`, Key-Prüfung `bildKeyPruefen`). Bild
  ersetzen/entfernen (bei `qr`) möglich; altes S3-Objekt wird nach erfolgreichem Speichern gelöscht.
- Pläne: `GET/POST /monitor/plaene`, `GET/PATCH/DELETE /monitor/plaene/:id` (inkl. Einträge),
  `GET /monitor/plaene/:id/vorschau` (Playlist wie Kiosk).
- Monitore: `GET/POST /monitor/monitore`, `PATCH/DELETE /monitor/monitore/:id`, `POST /monitor/monitore/:id/token`
  (neuer Token; Klartext nur in dieser Antwort und bei `POST` anlegen, danach nicht mehr abrufbar → UI zeigt den Link
  direkt nach Anlegen/Erneuern zum Kopieren an).
- **Öffentlich** (ohne `auth`): `GET /monitor/anzeige/:token` → `{ name, seitenverhaeltnis, plan: { modus } | null,
eintraege: [{ id, art, bildUrl?, qrInhalt?, dauerS }], abgerufenAm }`. Token-Hash-Lookup wie `vcard`/ICS.
  `Cache-Control: no-store`.
- Playlist-Berechnung als reine Funktion (`monitorPlaylist.ts`) mit Unit-Tests (Gültigkeit, Dedupe, Typ-Expansion,
  archivierte Typen, Dauer-Fallback, beide Arten).
- Registrierung in `app.ts` (`AppDeps`: `monitor: MonitorStore; monitorbilder: Monitorbilder`), `bootstrap.ts`.
- Tests: Route-Tests mit Fake-Store wie bei Feedback (Rechte, Validierung je Art, Token-Flow, öffentlicher Endpunkt).

## Shared (`packages/shared/src/monitor.ts`)

zod-Schemas + DTOs (Typ, Ressource als union auf `art`, Plan, Eintrag, Monitor, Playlist), Seitenverhältnis-Vorgaben +
Kürzen (ggT), `qrLayout` + `QR_SPALTE_ANTEIL`, `MONITOR_BILD_MAX_BYTES` (10 MB), `MONITOR_QR_MAX_ZEICHEN` (2000),
Bild-Key-Prüfung. Recht in `roles.ts`: `PERMISSIONS`, `POSTEN_RECHTE`, `PERMISSION_LABELS` („Monitor verwalten“),
Admin-Mapping; `roles.test.ts` anpassen.

## Infra (`infra/modules/app/main.tf`)

- Lambda-IAM: Prefix `monitorbilder/*` ergänzen (neben `feedbackbilder/*`, ~Z.168).
- API Gateway: neue Route ohne Authorizer `GET /api/monitor/anzeige/{token}` (analog `kalender/feed/{token}`, ~Z.311).

## Web

- Navigation (`AppLayout`): „Monitor“, sichtbar mit `monitor:verwalten`. Mobile first.
- `/monitor` mit Tabs **Ressourcen** | **Pläne** | **Monitore** | **Typen** (Tab in URL wie bei anderen Tab-Seiten).
  - Ressourcen: `KartenOderTabelle`, Karte mit Vorschaubild (bei QR: kleiner QR-Code + Bild), Titel, Art, Typ,
    Zeitraum, Status-Badge; Filter Typ + Status (Standard: ohne Abgelaufene). Ganze Karte klickbar.
  - `/monitor/ressourcen/neu` (erst Art wählen: Bild / QR-Code) und `/monitor/ressourcen/:id`: Titel, Typ (Select),
    bei `bild` Bild (Pflicht), bei `qr` Inhalt (Textfeld) + optionales Bild; Bild-Upload mit Zuschnitt auf ein
    Ziel-Verhältnis (bei `qr` das verringerte, siehe QR-Layout) und Verkleinerung; Start/Ablauf (`DatumFeld`);
    Live-Vorschau im Monitor-Rahmen (Verhältnis wählbar, falls mehrere); Löschen mit `BestaetigenDialog`. Nach
    Speichern `replace` auf die Detailseite.
  - Pläne-Liste → `/monitor/plaene/neu`, `/monitor/plaene/:id`: Name, Modus (SegmentedControl Reihenfolge/Zufall),
    Standarddauer (`ZahlFeld`, Sekunden), Einträge als `SortierbareListe` (bei Zufall Hinweis, dass die Reihenfolge
    nicht gilt); „Typ hinzufügen“ / „Ressource hinzufügen“ (Select, gruppiert nach Typ), je Eintrag optionale Dauer und
    Entfernen; Anzahl der aktuell daraus resultierenden Ressourcen; Button „Vorschau“ (Vollbild-Modal). Liste der
    Monitore, die den Plan nutzen.
  - Monitore: Liste (Name, Seitenverhältnis, Plan, zuletzt online). Anlegen/Bearbeiten im Modal (Name,
    Seitenverhältnis als Select der Vorgaben + „Eigenes“, Plan); nach Anlegen/„Link erneuern“ Link mit Kopier-Button
    anzeigen (einmalig), Hinweis, dass der alte Link ungültig wird. Löschen mit `BestaetigenDialog`.
  - Typen: flache Liste mit Archivierung nach Vorbild `IfcoTypenTab.tsx` / `KalenderStammdatenTab.tsx`.
- **Kiosk-Seite** `/monitor/anzeige/:token`: außerhalb von `AppLayout`, ohne `Protected`; in `App.tsx` vor dem Layout
  abzweigen (es gibt bisher keine Seite ohne Layout). Vollbild schwarz, sanfte Überblendung, nächstes Element
  vorgeladen. Abspiel-Logik in `MonitorAbspieler` (Playlist + Rahmengröße rein), Darstellung je Art in
  `MonitorFolie` (Bild bzw. QR-Layout), beides auch für Vorschauen genutzt; Mischen/Weiterschalten als reine Funktion
  mit Unit-Tests. Kein Service Worker nötig.
- Query-Keys in `monitorDaten.ts`. Alle Texte deutsch.
- E2E: Routen in `packages/e2e/routen.ts` (+ `setup/idQuellen.ts` für `:id`); die Kiosk-Route als Ausnahme
  (öffentlich, keine Touch-Ziele) bzw. mit Token eines Test-Monitors.

## Raspberry Pi (nur Doku)

Abschnitt in `docs/monitor.md`: Chromium mit `--kiosk --noerrdialogs --disable-infobars --incognito <Link>`,
Autostart, Bildschirmschoner/DPMS aus, Seitenverhältnis des Monitors in der App passend eintragen. Keine Software im Repo.

## Docs

Neue Seite `docs/monitor.md` (Überblick, Ressourcen inkl. QR-Layout, Typen, Pläne, Monitore, Kiosk/Pi, Rechte, Dateien)

- Zeile in `docs/README.md`; `docs/posten.md` Rechteliste; `docs/ui-bausteine.md` falls Zuschnitt mit festem
  Seitenverhältnis oder `MonitorAbspieler` allgemein nutzbar werden; `docs/e2e.md` für die Kiosk-Ausnahme.

## Phasen (je ein frischer `implementer`)

1. Shared (Schemas, Seitenverhältnis, `qrLayout`, Recht) + DB-Migrationen + Store/Fake + Playlist-Funktion +
   API-Routen + Tests + Terraform.
2. Web-Verwaltung (Navigation, Tabs, Ressourcen- inkl. QR-Formular und Zuschnitt, Plan-, Monitore-, Typen-UI).
3. Kiosk-Seite + `MonitorAbspieler`/`MonitorFolie` (inkl. QR via `qrcode`) + Vorschauen, Unit-Tests der Abspiel-Logik.
4. Docs + E2E-Routen; `tester` (`pnpm e2e` gegen lokalen Stack), dann `browser-check` je Flow (Bild-Ressource anlegen,
   QR-Ressource mit und ohne Bild anlegen, Plan anlegen + Vorschau, Monitor anlegen + Kiosk-Link öffnen in 16:9 und
   9:16), Prüfabläufe hierher übernehmen.

Hinweis: Migrationen und die neue API-Gateway-Route wirken erst nach Deploy auf dev (lokal gegen dev-DB nie
`pnpm db:migrate`); der öffentliche Endpunkt lässt sich lokal direkt testen.

## Prüfabläufe

(wird bei der Umsetzung gefüllt)
