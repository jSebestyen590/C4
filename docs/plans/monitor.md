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
    `https://` aussieht), optional ein **Seitenbild** mit einstellbarem Bildformat, optional ein **Code-Logo** in der
    Mitte des Codes, und ein **Stil**.
- **QR-Layout** (reine Funktion `qrLayout(monitorBreite, monitorHoehe, bildFormat | null, mitLinkText)` in Shared, mit
  Unit-Tests, genutzt von Formular, Zuschnitt, Vorschau und Kiosk):
  - Ohne Seitenbild: QR-Code zentriert, so groß wie möglich (Rand 10 % der kurzen Seite, Platz für den Linktext).
  - Mit Seitenbild: Querformat → Bild links, QR-Bereich rechts; Hochformat → Bild oben, QR-Bereich unten. Das Bild
    füllt die kurze Seite ganz aus; seine Länge ergibt sich aus dem **Bildformat** (Breite/Höhe), der QR-Bereich bekommt
    den Rest. Beispiel 16:9: Bildformat 8:9 → zwei Hälften; Bildformat 4:3 → Bild 12:9, QR-Bereich 4:9.
  - Gespeichert wird das **Bildformat** (`qr_bild_format` als Dezimalzahl Breite/Höhe, 0,2–5), nicht die
    Spaltendicke: So ist das Zielformat beim Zuschnitt eindeutig und das Bild wird nie gerahmt. Auf Monitoren mit
    anderem Verhältnis ändert sich nur die Größe des QR-Bereichs. Ist der Rest kleiner als 25 % der kurzen Seite, wird
    das Bild verkleinert (`contain`), bis der QR-Bereich diese Mindestgröße hat.
  - Einstellen im Formular, bezogen auf ein wählbares Monitor-Verhältnis (Vorgabe: das häufigste der Monitore): Slider
    „Anteil Bild“ (20–80 %, 5er-Schritte) **oder** direkt Bildformat als Breite:Höhe (`ZahlFeld`er, z. B. 4:3); beide
    sind gekoppelt. Angezeigt werden das resultierende Bildformat (gekürzt bzw. gerundet, z. B. „8:9“) und eine
    Live-Vorschau. Schnellwahl „Hälfte“. Ein vorhandenes Bild muss nach Änderung des Formats neu zugeschnitten werden
    (Formular fordert das an; Original wird nicht aufbewahrt).
  - **Linktext**: Ist der Inhalt ein Link (`^(https?://|www\.)`), steht er immer unter dem Code, ohne `https://` und
    ohne abschließenden `/`, Schriftgröße relativ zur Codegröße, max. 2 Zeilen, Umbruch auch mitten im Link.
  - Code und Linktext stehen auf einer weißen Fläche mit Ruhezone; Code schwarz auf weiß (keine Farbwahl, damit
    Handys ihn sicher lesen). Rest des Bildschirms schwarz.
- **QR-Erzeugung** im Browser mit der Bibliothek `qr-code-styling` (neue Abhängigkeit in `packages/web`; SVG-Ausgabe),
  nicht gespeichert. Sie bietet Stile und ein Bild in der Mitte:
  - **Stil je Ressource** (`qr_stil` jsonb, per zod geprüft): Punkte (`square`, `dots`, `rounded`, `extra-rounded`,
    `classy`, `classy-rounded`), Eckquadrate (`square`, `dot`, `extra-rounded`), Eckpunkte (`square`, `dot`); genaue
    Werte aus der installierten Version übernehmen. Deutsche Labels mit kleiner Vorschau je Option. Default: alles
    `square`.
  - **Code-Logo** (`qr_logo`: `keins` | `c4` | `eigenes`, bei `eigenes` `qr_logo_key`): Das C4-Logo ist fest im Web-Build
    hinterlegt (aus `packages/web/src/assets/`, das auf Weiß gut lesbare nehmen) und immer auswählbar; eigenes Logo wird
    hochgeladen (quadratisch zugeschnitten, max. 512 px). Mit Logo Fehlerkorrektur `H`, Logo max. 30 % der Fläche,
    Punkte dahinter ausgeblendet (`hideBackgroundDots`); ohne Logo `M`.
  - Lesbarkeit: Formular zeigt einen Hinweis, wenn der Inhalt lang ist (> 300 Zeichen) und ein Logo gewählt ist.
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

## Datenmodell (Migrationen ab `0310`, je mit Down-Datei)

- `monitor_typen`: `id` text PK, `name` text unique (case-insensitiv), `archiviert_am` timestamptz null, `erstellt_am`.
- `monitor_ressourcen`: `id`, `titel` text, `typ_id` → `monitor_typen`, `art` text CHECK (`art in ('bild','qr')`),
  `bild_key` text null, `qr_inhalt` text null, `qr_bild_format` numeric null (0,2–5), `qr_logo` text CHECK
  (`keins`,`c4`,`eigenes`) null, `qr_logo_key` text null, `qr_stil` jsonb null; CHECKs: `art='bild'` → `bild_key` not
  null und alle `qr_*` null; `art='qr'` → `qr_inhalt` not null (1–2000 Zeichen), `qr_logo` + `qr_stil` not null,
  `qr_bild_format` not null genau wenn `bild_key` not null, `qr_logo_key` not null genau wenn `qr_logo='eigenes'`. `start_am`/`ablauf_am` timestamptz null (CHECK
  `ablauf_am > start_am`), `erstellt_von` (Cognito-sub), `erstellt_am`, `geaendert_am`. Löschen = hart löschen inkl.
  S3-Objekt; Plan-Einträge auf die Ressource fallen mit weg (ON DELETE CASCADE). `art` ist nach dem Anlegen fest.
- `monitor_plaene`: `id`, `name` unique, `modus` CHECK (`reihenfolge`,`zufall`), `standard_dauer_s` int CHECK 1–3600,
  `erstellt_am`, `geaendert_am`.
- `monitor_plan_eintraege`: `plan_id` (CASCADE), `position` int, `ressource_id` null (CASCADE), `typ_id` null,
  `dauer_s` int null; CHECK genau eins von `ressource_id`/`typ_id`; PK (`plan_id`,`position`). Speichern ersetzt alle
  Einträge eines Plans.
- `monitore`: `id`, `name` unique, `seitenverhaeltnis_breite`/`_hoehe` int CHECK 1–100 (gekürzt gespeichert), `plan_id`
  null (ON DELETE SET NULL), `token` text unique (Klartext, nur mit `monitor:verwalten` sichtbar), `zuletzt_gesehen_am` timestamptz null, `erstellt_am`.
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
eintraege: [{ id, art, bildUrl?, qr?: { inhalt, bildFormat, logo, logoUrl?, stil }, dauerS }], abgerufenAm }`. Token-Hash-Lookup wie `vcard`/ICS.
  `Cache-Control: no-store`.
- Playlist-Berechnung als reine Funktion (`monitorPlaylist.ts`) mit Unit-Tests (Gültigkeit, Dedupe, Typ-Expansion,
  archivierte Typen, Dauer-Fallback, beide Arten).
- Registrierung in `app.ts` (`AppDeps`: `monitor: MonitorStore; monitorbilder: Monitorbilder`), `bootstrap.ts`.
- Tests: Route-Tests mit Fake-Store wie bei Feedback (Rechte, Validierung je Art, Token-Flow, öffentlicher Endpunkt).

## Shared (`packages/shared/src/monitor.ts`)

zod-Schemas + DTOs (Typ, Ressource als union auf `art`, Plan, Eintrag, Monitor, Playlist), Seitenverhältnis-Vorgaben +
Kürzen (ggT), `qrLayout`, Linkerkennung + Linktext, Umrechnung Anteil ↔ Bildformat, QR-Stil-Optionen, `MONITOR_BILD_MAX_BYTES`
(10 MB), `MONITOR_QR_MAX_ZEICHEN` (2000),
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
    bei `bild` Bild (Pflicht, Zuschnitt auf ein Monitor-Verhältnis oder ungeschnitten); bei `qr` Inhalt (Textfeld),
    Stil (drei Auswahlen mit Mini-Vorschau), Code-Logo (Keins / C4-Logo / Eigenes mit Upload), optionales Seitenbild
    mit Bildformat-Einstellung (Slider ↔ Breite:Höhe, siehe QR-Layout) und Zuschnitt genau auf dieses Format;
    Verkleinerung aller Uploads; Start/Ablauf (`DatumFeld`);
    Live-Vorschau im Monitor-Rahmen (Verhältnis wählbar, falls mehrere); Löschen mit `BestaetigenDialog`. Nach
    Speichern `replace` auf die Detailseite.
  - Pläne-Liste → `/monitor/plaene/neu`, `/monitor/plaene/:id`: Name, Modus (SegmentedControl Reihenfolge/Zufall),
    Standarddauer (`ZahlFeld`, Sekunden), Einträge als `SortierbareListe` (bei Zufall Hinweis, dass die Reihenfolge
    nicht gilt); „Typ hinzufügen“ / „Ressource hinzufügen“ (Select, gruppiert nach Typ), je Eintrag optionale Dauer und
    Entfernen; Anzahl der aktuell daraus resultierenden Ressourcen; Button „Vorschau“ (Vollbild-Modal). Liste der
    Monitore, die den Plan nutzen.
  - Monitore: Liste (Name, Seitenverhältnis, Plan, zuletzt online). Anlegen/Bearbeiten im Modal (Name,
    Seitenverhältnis als Select der Vorgaben + „Eigenes“, Plan); der Link steht dauerhaft im Bearbeiten-Modal (Feld mit Kopier-Knopf) und als Kopier-Knopf in der Liste;
    „Link erneuern“ mit Hinweis, dass der alte Link ungültig wird. Löschen mit `BestaetigenDialog`.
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
und Zeile in `docs/README.md`; `docs/posten.md` Rechteliste; `docs/ui-bausteine.md` falls Zuschnitt mit festem
Seitenverhältnis oder `MonitorAbspieler` allgemein nutzbar werden; `docs/e2e.md` für die Kiosk-Ausnahme.

## Phasen (je ein frischer `implementer`)

1. Shared (Schemas, Seitenverhältnis, `qrLayout`, Recht) + DB-Migrationen + Store/Fake + Playlist-Funktion +
   API-Routen + Tests + Terraform.
2. Web-Verwaltung (Navigation, Tabs, Ressourcen- inkl. QR-Formular und Zuschnitt, Plan-, Monitore-, Typen-UI).
3. Kiosk-Seite + `MonitorAbspieler`/`MonitorFolie` (inkl. QR via `qr-code-styling`, Linktext, Logo) + Vorschauen, Unit-Tests der Abspiel-Logik.
4. Docs + E2E-Routen; `tester` (`pnpm e2e` gegen lokalen Stack), dann `browser-check` je Flow (Bild-Ressource anlegen,
   QR-Ressource mit Link, Stil, C4-Logo, mit und ohne Seitenbild (Hälfte und 4:3) anlegen, Plan anlegen + Vorschau, Monitor anlegen + Kiosk-Link öffnen in 16:9 und
   9:16), Prüfabläufe hierher übernehmen.

Hinweis: Migrationen und die neue API-Gateway-Route wirken erst nach Deploy auf dev (lokal gegen dev-DB nie
`pnpm db:migrate`); der öffentliche Endpunkt lässt sich lokal direkt testen.

## Stand der Umsetzung

Branch `claude/monitor`, PR https://github.com/jSebestyen590/C4/pull/136 (Auto-fix an), auf dev deployt. Doku: `docs/monitor.md`.

Wichtige Dateien:

- Shared: `packages/shared/src/monitor.ts` (Schemas, `qrLayout`, Seitenverhältnis, Linktext, QR-Stile), Recht in `roles.ts`.
- API: `packages/api/src/monitor.ts` (Store), `monitor.fake.ts`, `monitorBilder.ts`, `monitorPlaylist.ts`, `routes/monitor.ts`;
  Migrationen `0310`–`0319`; Infra-Route `GET /api/monitor/anzeige/{token}` und IAM-Prefix in `infra/modules/app/main.tf`.
- Web `packages/web/src/monitor/`: Kiosk `MonitorAnzeigeSeite.tsx` (Route in `main.tsx`, außerhalb von `App`),
  `MonitorAbspieler`/`MonitorFolie`/`MonitorQrCode`/`MonitorVorschau`, `abspielLogik.ts`, `bildSpeicher.ts`;
  Verwaltung `MonitorPage.tsx` (Tabs), `RessourcenTab`, `MonitorRessourcePage` (+ `RessourceQrFelder`, `QrStilAuswahl`,
  `QrSeitenbildFormat`, `MonitorBildFeld`, `ressourcenLogik.ts`), `PlaeneTab`/`MonitorPlanPage`, `MonitoreTab`/
  `MonitorFormular`/`MonitorLink`, `TypenTab`; `routes/monitorRouten.tsx`. Allgemeiner Zuschnitt
  `packages/web/src/BildZuschnitt.tsx` (`ProfilbildZuschnitt` ist ein Wrapper).

Abweichungen vom Plan:

- Aurora DSQL: keine Fremdschlüssel/CASCADE und kein jsonb. Der Store entfernt Plan-Einträge einer gelöschten Ressource
  und setzt `plan_id` der Monitore beim Löschen eines Plans auf null; `qr_stil` ist JSON-Text, `qr_bild_format`
  `double precision`; Namen eindeutig per Index + case-insensitiver Prüfung im Store.
- Keine Rechte-Migration (Admin über `ROLE_PERMISSIONS`). Datumsfelder als `YYYY-MM-DD`, Berlin-Tagesgrenzen.
- Archivierter Typ blendet auch einzeln eingetragene Ressourcen dieses Typs aus.
- Eckquadrate bieten `square`, `dot`, `extra-rounded` (Label „Quadrat“, „Kreis“, „Abgerundet“); C4-Logo im Code ist
  `logo-rechnung.png`.
- Monitor-Bearbeiten-Modal über `?monitor=<id>` (KlickKarte). Zuschnitt-Ziel ist ein Feld im Formular, kein Teil des
  Dialogs. „Neu zuschneiden“ setzt auf dem bereits zugeschnittenen Bild auf (Original wird nicht aufbewahrt).
- Kiosk lädt die Playlist alle 5 min und beim letzten Element einer Runde (min. 15 s Abstand), bei Fehler/leer alle 60 s.

Geprüft: Unit-Tests, Typecheck, Lint, Build, `terraform validate`; `pnpm e2e` gegen dev grün; Browser-Checks aller
Prüfabläufe auf dev (Phone + Desktop, Kiosk 16:9 und 9:16).

Offen / bekannt:

- „Neu zuschneiden“ lädt das gespeicherte Bild mit `cache: 'no-store'` (sonst CORS-Fehler durch die gecachte
  `<img>`-Antwort ohne CORS-Header); auf dev bestätigt, ebenso Hinweis weg nach „Übernehmen“ und Handy-Filter.
- Feedback-Runde 1: Token im Klartext (Migrationen 0320–0323 legen `monitore` neu an), Link dauerhaft sichtbar mit Kopier-Knopf; auf dev deployt und geprüft (Handy + Desktop); „E2E Monitor 16:9“ (Plan „E2E Plan“) und „E2E Monitor hoch“ (9:16) neu angelegt. Kopieren in die Zwischenablage nur mit Stub geprüft (Browser-Pane ohne Clipboard-Berechtigung). Prüfablauf „Monitor anlegen und Link verwalten“.
- Raspberry-Pi-Setup nur dokumentiert, nicht auf echtem Pi getestet.
- Flow-Specs (`Spec: ja`) werden in der letzten Feedback-Runde geschrieben.
- Testdaten auf dev (nach der Migration 0320 gelöscht, E2E-Monitore müssen neu angelegt werden): Monitore „E2E Monitor 16:9“/„E2E Monitor hoch“, Plan „E2E Plan“, Ressourcen „E2E …“, Typ „E2E Testtyp 2“.

## Prüfabläufe

### Monitor anlegen + Typen verwalten

Route: /monitor · Breite: Telefon · Spec: ja
Vorbedingung: Login als Testuser2 (Admin); Seed-Typen Eventwerbung, Externe Werbung, Vereinsinfo vorhanden

1. Menü öffnen, Klick Link "Monitor"
2. Klick Tab "Typen"
3. Klick Button "Typ anlegen", Feld "Name" = "E2E Testtyp", Klick Button "Speichern"
4. Klick Button "E2E Testtyp umbenennen", Feld "Name" auf "E2E Testtyp 2" ändern, Klick Button "Speichern"
5. Klick Button "E2E Testtyp 2 archivieren"
6. Schalter "Archivierte anzeigen" einschalten
7. Klick Button "E2E Testtyp 2 reaktivieren"
8. Klick Tab "Monitore"
9. Klick Button "Monitor anlegen", Feld "Name" = "E2E Monitor 16:9", Seitenverhältnis bleibt "16:9", Plan bleibt "Kein Plan", Klick Button "Speichern"
10. Das Bearbeiten-Modal des neuen Monitors öffnet sich (`?monitor=<id>`): Feld "Link für den Monitor" mit Link, Button "Link kopieren"; Klick Button "Abbrechen"
11. Klick Button "Monitor anlegen", Feld "Name" = "E2E Monitor hoch", Auswahl "Seitenverhältnis" = "Eigenes", Feld "Breite" = "18", Feld "Höhe" = "32", Klick Button "Speichern", Klick Button "Abbrechen"
12. Klick auf die Karte "E2E Monitor hoch"
13. Klick Button "Link erneuern", im Bestätigungsdialog "Link erneuern?" Klick Button "Link erneuern"; Meldung "Neuer Link erstellt. Der alte Link ist ungültig." und das Feld "Link für den Monitor" zeigt den neuen Link
    Erwartet:

- URL enthält nach Schritt 2 `?tab=typen`, nach Schritt 8 `?tab=monitore`.
- Typen-Liste: nach Schritt 3 "E2E Testtyp", nach 4 "E2E Testtyp 2".
- Nach Schritt 5 ist "E2E Testtyp 2" aus der Liste verschwunden; nach Schritt 6 sichtbar mit Badge "ARCHIVIERT".
- Nach Schritt 7 ohne Badge.
- Monitore-Liste zeigt "E2E Monitor 16:9" mit "16:9", "Plan: kein Plan", "Zuletzt online: noch nie"; "E2E Monitor hoch" mit "9:16".
- Beim Öffnen der Karte (Schritt 12) ist die URL `?tab=monitore&monitor=<id>`, Titel "Monitor bearbeiten", Felder vorbelegt (Name, "9:16", "Kein Plan").
- Nach Schritt 13 zeigt das Feld einen neuen Link (anders als zuvor), das Modal bleibt offen. Die Liste hat je Monitor einen Knopf "Link kopieren", der die Karte nicht öffnet.

### Monitor anlegen und Link verwalten

Route: /monitor?tab=monitore · Breite: Telefon · Spec: ja (ändert Daten; die Clipboard-Berechtigung muss in Playwright per `context.grantPermissions(['clipboard-read','clipboard-write'])` gesetzt werden)
Vorbedingung: Es gibt einen Plan "E2E Plan".

1. Klick Tab "Monitore" (falls nicht aktiv)
2. Klick Button "Monitor anlegen"
3. Feld "Name" = "E2E Monitor 16:9"
4. Auswahl "Seitenverhältnis" = "16:9" (Standardwert)
5. Auswahl "Plan" = "E2E Plan"
6. Klick Button "Speichern"
   Erwartet: Dialog "Monitor bearbeiten" bleibt offen, URL enthält `monitor=<id>`. Feld "Link für den Monitor" enthält `…/app/monitor/anzeige/<token>`. Button "Link kopieren" ist im Feld sichtbar. Der Text "Nur jetzt sichtbar" fehlt.
7. Klick Button "Link kopieren"
   Erwartet: Icon wird zum Haken (Clipboard-Berechtigung nötig); Zwischenablage enthält den Link.
8. Merke den Link aus dem Feld "Link für den Monitor". Klick Button "Abbrechen"
9. Klick auf Karte "E2E Monitor 16:9"
   Erwartet: Feld "Link für den Monitor" zeigt denselben Link.
10. Klick Button "Link erneuern", dann im Dialog "Link erneuern?" Klick Button "Link erneuern"
    Erwartet: Meldung "Neuer Link erstellt. Der alte Link ist ungültig."; Feld zeigt einen anderen Link. Alter Link (`/monitor/anzeige/<token>` im neuen Tab) zeigt "Link ungültig". Neuer Link zeigt nicht "Link ungültig".
11. Klick Button "Abbrechen". In der Liste Klick Button "Link kopieren" auf der Karte "E2E Monitor 16:9"
    Erwartet: Icon wird zum Haken, es öffnet sich kein Dialog und die URL bleibt `?tab=monitore`.
12. Klick Button "Monitor anlegen", Feld "Name" = "E2E Monitor hoch", Auswahl "Seitenverhältnis" = "9:16", Klick Button "Speichern"
    Erwartet: Dialog zeigt "Link für den Monitor"; Liste enthält nach "Abbrechen" beide Monitore.

Desktop-Ergänzung (Breite: Desktop): Die Tabelle hat die Spalte "Link". Klick Button "Link kopieren" in der Zeile öffnet keinen Dialog. Klick auf die Zeile öffnet den Dialog mit Link.

### Bild-Ressource anlegen (zugeschnitten, mit Ablauf)

Route: /monitor/ressourcen/neu · Breite: Telefon · Spec: ja
Vorbedingung: Typ "Eventwerbung" existiert; Monitore 16:9 und 9:16 angelegt; Testbild 2000x1500 JPEG

1. Klick Button "Ressource anlegen" im Tab "Ressourcen" unter /monitor
2. Art "Bild" ist gewählt
3. Feld "Titel" = "E2E Bild"
4. Feld "Typ" = "Eventwerbung"
5. Datei im Bild-Upload (Button "Bild wählen") setzen; Dialog "Ausschnitt wählen" erscheint, Zuschnitt vorbelegt 16:9
6. Klick Button "Übernehmen"
7. Feld "Monitor-Seitenverhältnis" = "9:16", danach wieder "16:9"
8. Feld "Start (optional)" = in 10 Tagen und Feld "Ablauf (optional)" = vorher; Klick Button "Speichern"
9. Feld "Start (optional)" leeren, Feld "Ablauf (optional)" = in 30 Tagen
10. Klick Button "Speichern"
    Erwartet:

- Schritt 7: Vorschau bei 9:16 schwarz gerahmt, nicht verzerrt.
- Schritt 8 zeigt "Verwende <Datum> oder einen späteren Wert." und speichert nicht.
- Nach Schritt 10 URL `/monitor/ressourcen/<id>`; Zurück führt zu /monitor; Reload zeigt Bild, Titel "E2E Bild", Ablauf.
- Liste zeigt Karte "E2E Bild", "Bild · Eventwerbung", "bis <Datum>", Marke "AKTIV".

### Bild-Ressource geplant, ohne Zuschnitt

Route: /monitor/ressourcen/neu · Breite: Telefon · Spec: ja
Vorbedingung: Typ "Eventwerbung" existiert

1. Feld "Titel" = "E2E Bild geplant"
2. Feld "Typ" = "Eventwerbung"
3. Feld "Start (optional)" = in 10 Tagen
4. Feld "Zuschnitt" = "Nicht zuschneiden"
5. Datei im Bild-Upload (Button "Bild wählen") setzen (kein Dialog erscheint)
6. Klick Button "Speichern"
   Erwartet:

- URL `/monitor/ressourcen/<id>`.
- Liste zeigt "E2E Bild geplant" mit "ab <Datum>" und Marke "GEPLANT".
- Filter Status "Geplant" zeigt nur diese Karte; Filter Typ "Vereinsinfo" zeigt "Keine Ressource passt zum Filter."

### QR-Ressource mit Link anlegen

Route: /monitor/ressourcen/neu · Breite: Telefon · Spec: ja
Vorbedingung: Login als Testuser2; Typ "Vereinsinfo" existiert

1. Klick Radio "QR-Code" (Art)
2. Feld "Titel" = "E2E QR Link"
3. Auswahl "Typ" = "Vereinsinfo"
4. Feld "Inhalt des QR-Codes" = "www.c4-leipzig.de"
5. Feld "Inhalt des QR-Codes" = "https://www.c4-leipzig.de/"
6. Klick Radio "Abgerundet" (unter "Punkte"), Klick Radio "Abgerundet" (unter "Eckquadrate"), Klick Radio "Punkt" (unter "Eckpunkte")
7. Klick "C4-Logo" (unter "Logo im Code")
8. Klick Button "Speichern"
9. Logo "Eigenes Logo" wählen, Testbild 400x400 hochladen, Dialog "Ausschnitt wählen" → Button "Übernehmen"
10. Wieder "C4-Logo" wählen, Klick Button "Speichern"
11. Inhalt mit mehr als 300 Zeichen eingeben (nicht speichern)
    Erwartet:

- Nach Schritt 4 Hinweis "Das sieht wie ein Link aus, beginnt aber nicht mit https://. …"; nach Schritt 5 weg, Vorschau zeigt unter dem Code "www.c4-leipzig.de".
- Nach Schritt 8 Meldung "Gespeichert.", URL /monitor/ressourcen/<id>; nach Reload Titel, Inhalt und Stil (Abgerundet/Abgerundet/Punkt/C4-Logo) erhalten.
- Nach Schritt 9 eigenes Logo im Code sichtbar.
- Nach Schritt 11 Hinweis "Der Inhalt ist lang. Mit Logo lässt sich der Code dann schlechter scannen. …".

### QR-Ressource mit Seitenbild Hälfte

Route: /monitor/ressourcen/neu · Breite: Telefon · Spec: ja
Vorbedingung: Typ "Vereinsinfo", Monitore 16:9 und 9:16 vorhanden

1. Klick Radio "QR-Code"; Feld "Titel" = "E2E QR Hälfte"; Auswahl "Typ" = "Vereinsinfo"; Feld "Inhalt des QR-Codes" = "https://c4-leipzig.de/mitmachen"
2. Klick Switch "Seitenbild"
3. Klick Button "Hälfte"
4. Datei "Seitenbild" hochladen (Testbild 1600x1200 JPEG), Dialog "Ausschnitt wählen" → Klick "Übernehmen"
5. Auswahl "Monitor-Seitenverhältnis" = "9:16", danach "16:9"
6. Klick Button "Speichern"
   Erwartet:

- Nach Schritt 2 "Anteil Bild 50 % der langen Seite", "Bildformat: 8:9".
- Zuschnitt 8:9; Vorschau 16:9: Bild links halbe Breite, QR rechts mit Linktext "c4-leipzig.de/mitmachen"; 9:16: Bild oben, QR unten.
- Nach Schritt 6 Meldung "Gespeichert.", Detailseite.

### QR-Ressource 4:3 und Neuzuschnitt bei Formatwechsel

Route: /monitor/ressourcen/neu, dann /monitor/ressourcen/<id> · Breite: Telefon · Spec: ja
Vorbedingung: wie oben

1. Klick Radio "QR-Code"; Titel "E2E QR 4:3"; Typ "Vereinsinfo"; Inhalt "https://c4-leipzig.de/mitmachen"; Switch "Seitenbild" an
2. Feld "Bildbreite" = "4"; Feld "Bildhöhe" = "3"
3. Datei hochladen (1600x1200), "Übernehmen", Klick "Speichern"
4. Klick Button "Hälfte", Klick "Speichern"
5. Klick "Neu zuschneiden" → Dialog "Ausschnitt wählen" → Klick "Übernehmen" → Klick "Speichern"
6. Felder "Bildbreite" = "4", "Bildhöhe" = "3"; "Neu zuschneiden" → "Übernehmen" → "Speichern"
   Erwartet:

- Nach Schritt 2 "Bildformat: 4:3", "Anteil Bild 75 % der langen Seite".
- Nach Schritt 3 Vorschau 16:9: Bild 12:9 links, schmaler QR-Bereich rechts; "Gespeichert.".
- Nach Schritt 4 nicht gespeichert; Hinweis "Das Bildformat hat sich geändert. Schneide das Seitenbild neu zu."
- Schritt 5 lädt das gespeicherte Bild (kein CORS-Fehler); nach "Übernehmen" ist der Hinweis weg, der erste Klick auf "Speichern" speichert.
- Nach Schritt 6 "Gespeichert.", Bildformat 4:3.

### Ressourcenliste mit QR-Karten

Route: /monitor · Breite: Telefon · Spec: nein (reine Anzeige, vom Layout-Smoke-Test abgedeckt)
Vorbedingung: Ressourcen "E2E QR Link", "E2E QR Hälfte", "E2E QR 4:3" vorhanden
Erwartet:

- Karten zeigen Mini-QR (bei Seitenbild zusammen mit Bild), "QR-Code · Vereinsinfo", Status "AKTIV"; kein horizontaler Scroll.

### Plan anlegen + Vorschau

Route: /monitor/plaene/neu · Breite: Telefon · Spec: ja (Reihenfolge per Tastatur am Griff "Eintrag N verschieben": Leertaste, Pfeil hoch, Leertaste)
Vorbedingung: Typen "Eventwerbung" und "Vereinsinfo"; Ressourcen "E2E Bild" (Eventwerbung, aktiv), "E2E Bild geplant" (geplant), "E2E QR Link", "E2E QR Hälfte", "E2E QR 4:3" (Vereinsinfo, aktiv)

1. Gehe zu /monitor?tab=plaene, Klick "Plan anlegen"
2. Feld "Name" = "E2E Plan"; Modus "Reihenfolge"; Feld "Standarddauer (Sekunden)" = 5
3. Combobox "Typ wählen" → Option "Eventwerbung"
4. Combobox "Ressource wählen" → Option "E2E QR Link (QR-Code)" (Gruppe Vereinsinfo)
5. Combobox "Typ wählen" → Option "Vereinsinfo"
6. Feld "Dauer für E2E QR Link (QR-Code) in Sekunden" = 8
7. Griff "Eintrag 3 verschieben" fokussieren, Leertaste, Pfeil hoch zweimal, Leertaste
8. Klick Button "Speichern"
9. Klick Radio "Zufall"
10. Klick Radio "Reihenfolge", Klick "Speichern"
11. Klick Button "Vorschau", ca. 6 s warten, Schließen mit Escape
    Erwartet:

- Zähler zeigt 4 (Bild plus 3 QR; "E2E Bild geplant" nicht enthalten).
- Nach Schritt 8: Meldung "Gespeichert." und URL `/monitor/plaene/<id>`, Einträge in der Reihenfolge Vereinsinfo, Eventwerbung, E2E QR Link.
- Bei "Zufall" erscheint "Im Zufallsmodus werden die Einträge gemischt, die Reihenfolge unten gilt nicht." und verschwindet bei "Reihenfolge".
- Die Vorschau zeigt ein Modal "Vorschau", die Folien wechseln nach ca. 5 s.

### Monitor + Kiosk

Route: /monitor?tab=monitore und /monitor/anzeige/<token> · Breite: Telefon (Verwaltung), Kiosk 1280x720 und 720x1280 · Spec: ja (Token-Link aus dem Feld "Link für den Monitor" lesen; Kiosk-Größe per Playwright-Viewport)
Vorbedingung: Plan "E2E Plan"; Monitore "E2E Monitor 16:9" (16:9) und "E2E Monitor hoch" (9:16)

1. Klick "E2E Monitor 16:9"; Combobox "Plan" → "E2E Plan"; Klick "Speichern"
2. Gleiches für "E2E Monitor hoch"
3. Klick "E2E Monitor 16:9" → Button "Link erneuern" → im Dialog "Link erneuern?" Button "Link erneuern" bestätigen
4. Feld "Link für den Monitor" im Modal "Monitor bearbeiten" lesen (zeigt den neuen Link), Button "Abbrechen"
5. Gleiches für "E2E Monitor hoch"
6. Link 16:9 bei Viewport 1280x720 öffnen, ca. 25 s beobachten
7. Link hoch bei Viewport 720x1280 öffnen
8. Link mit verändertem letzten Zeichen öffnen
9. Gehe zu /monitor?tab=monitore, dann zu /monitor/plaene/<id des Plans>
   Erwartet:

- Schritt 6: schwarzer Vollbild-Kiosk ohne Navi (`cursor: none`, kein Scroll); Folien wechseln etwa alle 5 s: Bild links mit QR rechts, zentrierter QR, Vollbild-Bild. `GET /api/monitor/anzeige/<token>` liefert 200 mit `Cache-Control: no-store`, Bilder als Blob.
- Schritt 7: Bild oben, QR unten.
- Schritt 8: Text "Link ungültig".
- Schritt 9: Beide Monitore zeigen "Plan: E2E Plan" und "Online"; die Plan-Seite listet unter "Verwendet von" beide Monitore.
