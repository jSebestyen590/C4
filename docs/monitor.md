# Monitor

## Überblick

Ein Monitor im Verein (Raspberry Pi, Browser im Kioskmodus) zeigt Werbung und Infos. Alles wird in der App unter
`/monitor` gepflegt (Recht `monitor:verwalten`): **Ressourcen** (Bild oder QR-Code), **Typen** (Gruppen von Ressourcen),
**Pläne** (Ablauf aus Typen und Ressourcen) und **Monitore** (Seitenverhältnis, geheimer Link, aktiver Plan). Die
Kiosk-Seite `/monitor/anzeige/:token` braucht keinen Login; der Token im Link ist der Zugang.

Abschnitte: Ressourcen, QR-Layout, Typen, Pläne, Monitore, Kiosk-Seite, Raspberry Pi, Rechte, Dateien.

## Ressourcen

- Art (`art`, nach dem Anlegen fest): `bild` (ein hochgeladenes Bild, Pflicht) oder `qr` (QR-Code, siehe nächster Abschnitt). Jede Ressource hat Titel, Typ, optional Start und Ablauf.
- Gültigkeit: `start_am`/`ablauf_am` sind Kalendertage (`YYYY-MM-DD`) und gelten mit Berlin-Tagesgrenzen (Start 00:00, Ablauf bis 23:59:59 Berlin). Status: `geplant` (vor dem Start), `aktiv`, `abgelaufen`. Die Liste filtert nach Status (u. a. „Ohne Abgelaufene“).
- Ablauf ohne Start oder Start ohne Ablauf ist erlaubt; Ablauf vor Start nicht.
- Bilder: Beim Auswählen öffnet sich der Zuschnitt (`BildZuschnitt`) im Seitenverhältnis eines angelegten Monitors (vorbelegt das häufigste, ohne Monitore 16:9) oder „Nicht zuschneiden“. Das Bild wird im Browser verkleinert (JPEG, lange Kante max. 3840 px, max. 10 MB) und beim Speichern per presigned PUT nach `monitorbilder/…` hochgeladen. „Neu zuschneiden“ arbeitet mit dem aktuellen Bild (das Original wird nicht aufbewahrt). Das alte S3-Objekt wird nach erfolgreichem Speichern gelöscht.
- Löschen ist hart (inkl. S3-Objekt); Plan-Einträge dieser Ressource entfernt der Store mit.
- Die Vorschau (`MonitorVorschau`) spielt eine Ressource im gewählten Monitor-Seitenverhältnis ab.

## QR-Layout

- Inhalt `qr_inhalt` (1–2000 Zeichen, meist eine URL; das Formular warnt, wenn er wie eine URL ohne `https://` aussieht). Der Code wird im Browser mit `qr-code-styling` erzeugt, nicht gespeichert.
- **Seitenbild** (optional): Querformat Bild links, QR-Bereich rechts; Hochformat Bild oben, QR unten. Das Bild füllt die kurze Seite, seine Länge ergibt sich aus dem **Bildformat** (`qr_bild_format`, Breite/Höhe, 0,2–5), der QR-Bereich bekommt den Rest. Ist der Rest kleiner als 25 % der kurzen Seite, wird das Bild verkleinert (`contain`). Auf Monitoren mit anderem Verhältnis ändert sich nur der QR-Bereich.
- Bildformat im Formular: Slider „Anteil Bild“ (20–80 %, 5er-Schritte) gekoppelt mit Breite:Höhe-`ZahlFeld`ern, bezogen auf ein wählbares Monitor-Verhältnis, plus Schnellwahl „Hälfte“ und Live-Vorschau. Nach einer Formatänderung muss ein vorhandenes Bild neu zugeschnitten werden. Logik in `qrLayout` (Shared) und `ressourcenLogik.ts`.
- **Linktext**: Ist der Inhalt ein Link (`http(s)://` oder `www.`), steht er unter dem Code, ohne `https://` und ohne abschließenden `/`, max. 2 Zeilen, Umbruch auch mitten im Link.
- **Stil** (`qr_stil`, als JSON-Text gespeichert, per zod geprüft): Punkte, Eckquadrate und Eckpunkte, mit deutschen Labels und Mini-Vorschau je Option (`QrStilAuswahl`). Standard alles `square`. Code und Linktext stehen schwarz auf weißer Fläche mit Ruhezone, Rest des Bildschirms schwarz.
- **Code-Logo** (`qr_logo`): `keins`, `c4` (fest im Web-Build, `assets/logo-rechnung.png`) oder `eigenes` (`qr_logo_key`, quadratisch zugeschnitten, max. 512 px). Mit Logo Fehlerkorrektur `H` und ausgeblendeten Punkten hinter dem Logo, sonst `M`. Hinweis im Formular bei Inhalt über 300 Zeichen mit Logo.

## Typen

Flache, verwaltbare Liste (Tab „Typen“): anlegen, umbenennen, archivieren/reaktivieren. Seed: „Eventwerbung“, „Externe Werbung“, „Vereinsinfo“. Archivierte Typen lassen sich nicht neu in Pläne aufnehmen und blenden in der Wiedergabe **alle** ihre Ressourcen aus, auch einzeln in einen Plan eingetragene.

## Pläne

- Ein Plan hat Namen, `modus` (`reihenfolge` oder `zufall`) und eine Standard-Dauer (`standard_dauer_s`, 1–3600 s, Vorgabe 10 s).
- Einträge: entweder ein **Typ** (alle zum Zeitpunkt der Anzeige gültigen Ressourcen dieses Typs, neue kommen automatisch dazu, älteste zuerst) oder eine **einzelne Ressource**; je Eintrag optional eigene Dauer. Speichern ersetzt alle Einträge des Plans.
- Playlist-Berechnung (`monitorPlaylist.ts`, reine Funktion mit Tests): Typen werden aufgelöst, nur `aktive` Ressourcen mit nicht archiviertem Typ bleiben, eine mehrfach vorkommende Ressource steht nur an ihrer ersten Position, die Dauer fällt auf die Standard-Dauer zurück. Im Zufallsmodus mischt der Abspieler (`abspielLogik.ts`), die Reihenfolge der Einträge gilt dann nicht.
- Die Vorschau eines Plans (`GET /monitor/plaene/:id/vorschau`) liefert dieselbe Playlist wie der Kiosk; `MonitorVorschauModal` spielt sie im Vollbild.

## Monitore

- Name, Seitenverhältnis (Pflicht; Vorgaben 16:9, 16:10, 4:3, 21:9, 9:16, 3:4 oder „Eigenes“, gekürzt gespeichert) und aktiver Plan. Mehrere Monitore sind möglich.
- Der Kiosk-Link `…/app/monitor/anzeige/<token>` steht dauerhaft im Bearbeiten-Modal (Feld „Link für den Monitor“ mit Kopier-Knopf, `MonitorLink`) und als Kopier-Knopf in der Liste. Das Token liegt im Klartext in der DB und wird nur mit `monitor:verwalten` ausgeliefert. „Link erneuern“ macht den alten Link ungültig; das Feld zeigt danach den neuen. Nach dem Anlegen öffnet das Modal direkt den neuen Monitor.
- Bearbeiten öffnet ein Modal über `?monitor=<id>` (überlebt Neuladen, Karten sind normale Links).
- „Zuletzt online“: Jeder Abruf der Kiosk-Seite setzt `zuletzt_gesehen_am` (höchstens einmal pro Minute geschrieben); als „Online“ gilt ein Abruf in den letzten 15 Minuten (`MONITOR_ONLINE_S`), sonst Datum oder „noch nie“.

## Kiosk-Seite

- Öffentlich (`GET /api/monitor/anzeige/:token`, `no-store`, eigene API-Gateway-Route ohne Authorizer), liegt in `main.tsx` außerhalb des Layouts. Schwarz, ohne Cursor und Scrollbars; rechnet mit dem echten Viewport, Bilder mit `object-fit: contain` (nie verzerrt oder abgeschnitten).
- Neu-Laden: alle 5 Minuten und beim letzten Element einer Runde (mindestens 15 s Abstand zum vorigen Laden); bei Fehler oder leerer Playlist alle 60 s.
- Bilder werden per `fetch` als Blob geladen und als Object-URL im Speicher gehalten (`bildSpeicher.ts`). Fällt das Netz aus oder antwortet die API mit 5xx, läuft die letzte Playlist weiter.
- Hinweise (kleiner grauer Text auf Schwarz): „Link ungültig“ bei unbekanntem Token (404), bei leerer Playlist bzw. ohne Plan ein Hinweis, dass nichts anzuzeigen ist; es wird weiter regelmäßig neu versucht.

## Raspberry Pi

Keine Software im Repo, nur Einrichtung: Raspberry Pi OS Lite ohne Desktop, darauf startet `cage` (Wayland-Kiosk-Compositor
für genau ein Programm im Vollbild) Chromium mit dem Kiosk-Link.

**Mindestanforderung:** Raspberry Pi Zero 2 W oder Pi 3B+ und neuer (Pi 4, Pi 5). Ältere Modelle mit ARMv6 (Pi Zero W,
Pi 1) reichen nicht: Für sie gibt es unter aktuellem Raspberry Pi OS kein Chromium mehr, und CPU/RAM sind für die
Kiosk-Seite zu schwach. Der Zero 2 W hat 512 MB RAM; das reicht für Bilder in Full HD, wird aber knapp, deshalb ohne Desktop.

**Speicherkarte:** mindestens 8 GB (System mit Chromium belegt rund 3 GB, Updates brauchen Platz), empfohlen 16 GB, Marke,
Klasse A1/A2. Für den Dauerbetrieb am besten eine „High Endurance“-Karte.

**WLAN** (am Einsatzort gibt es kein Netzwerkkabel):

- Alle genannten Modelle haben WLAN eingebaut; der Zero 2 W nur 2,4 GHz, das Netz muss also 2,4 GHz anbieten.
- Normales WPA2/WPA3-Netz mit Passwort. Gäste-WLAN mit Anmeldeseite (Captive Portal) oder WPA-Enterprise mit Benutzername
  funktioniert im Kioskmodus nicht.
- WLAN-Energiesparmodus dauerhaft ausschalten, sonst bricht die Verbindung im Dauerbetrieb gern ab:
  `sudo nmcli connection modify <Verbindung> 802-11-wireless.powersave 2` (Name aus `nmcli -t -f NAME connection show`,
  bei im Imager eingetragenem WLAN meist `preconfigured`).
- Empfang vor Ort prüfen (Metallhalterung hinter dem Monitor dämpft). Kurze Aussetzer überbrückt die Kiosk-Seite selbst:
  Sie spielt den letzten Plan mit den geladenen Bildern weiter.

**Einrichtung:**

1. Raspberry Pi Imager: „Raspberry Pi OS Lite (64-bit)“. In den Einstellungen Hostname, Benutzer mit Passwort, WLAN (Land
   `DE`), SSH, Zeitzone und Tastatur vorgeben.
2. Per SSH: `sudo apt update && sudo apt full-upgrade -y && sudo apt install -y cage chromium` (auf Bookworm heißt das
   Paket `chromium-browser`, dann auch im Befehl unten).
3. Automatische Anmeldung auf der Konsole: `sudo raspi-config nonint do_boot_behaviour B2`.
4. Link aus der App kopieren (Monitor bearbeiten oder Kopier-Knopf in der Liste) und an `~/.bash_profile` anhängen:

   ```bash
   if [ -z "$WAYLAND_DISPLAY" ] && [ "$(tty)" = "/dev/tty1" ]; then
     export WLR_LIBINPUT_NO_DEVICES=1
     exec cage -s -- chromium --kiosk --incognito --noerrdialogs --disable-infobars \
       --ozone-platform=wayland --password-store=basic --check-for-update-interval=31536000 \
       "<Link>"
   fi
   ```

5. Übersetzungsangebot abschalten (Chromium läuft auf Englisch, die Seite ist deutsch; `--lang` wirkt unter Linux nicht):
   `sudo mkdir -p /etc/chromium/policies/managed && echo '{"TranslateEnabled": false}' | sudo tee /etc/chromium/policies/managed/kiosk.json`.
6. Cursor ausblenden: Die HDMI-CEC-Eingabegeräte (`vc4-hdmi-0/1`) melden sich als Maus, deshalb zeichnet `cage` sonst
   einen Cursor in die Mitte. Für die Eingabe ignorieren:
   `echo 'ACTION=="add|change", KERNEL=="event*", ATTRS{name}=="vc4-hdmi-[01]", ENV{LIBINPUT_IGNORE_DEVICE}="1"' | sudo tee /etc/udev/rules.d/99-kiosk-ignore-cec.rules`.
   Ohne Eingabegerät startet `cage` nur mit `WLR_LIBINPUT_NO_DEVICES=1` (steht oben in `~/.bash_profile`), sonst bleibt
   der Bildschirm schwarz mit blinkendem Konsolen-Cursor.
7. An die einzige Zeile von `/boot/firmware/cmdline.txt` `consoleblank=0` anhängen. Bei 4K-Fernsehern zusätzlich
   `video=HDMI-A-1:1920x1080@60`, sonst ist vor allem der Zero 2 W überfordert. `cage` schaltet den Bildschirm nicht ab.
8. Optional nächtlicher Neustart gegen Speicherprobleme im Dauerbetrieb: `0 5 * * * /sbin/reboot` in `sudo crontab -e`.
9. `sudo reboot`. In der App muss der Monitor danach „Online“ zeigen.

- In der App das Seitenverhältnis des Monitors passend eintragen (z. B. 16:9 für Full HD), damit Zuschnitt, Vorschau und QR-Layout stimmen.
- Bei neuem Link (Erneuern) den Link in `~/.bash_profile` ersetzen.

## Rechte

`monitor:verwalten` („Monitor verwalten“) für alle `/api/monitor/*`-Routen außer dem öffentlichen Kiosk-Abruf, die Route `/monitor` und den Menüpunkt. Gruppe `admin` hat es; Posten bekommen es über `POSTEN_RECHTE` (siehe [posten.md](./posten.md)).

## Dateien

| Bereich     | Dateien                                                                                                                                                                                                                                                                                                     |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared      | `packages/shared/src/monitor.ts` (Schemas, DTOs, Gültigkeit, Seitenverhältnis, `qrLayout`, QR-Stil, Bild-Key), Recht in `roles.ts`                                                                                                                                                                          |
| API         | `packages/api/src/monitor.ts` (Store, räumt Plan-Einträge und Monitor-Plan selbst auf), `monitor.fake.ts`, `monitorPlaylist.ts`, `monitorBilder.ts` (S3), Routen in `routes/monitor.ts`                                                                                                                     |
| Migrationen | `0310`–`0323` (Typen, Ressourcen, Pläne, Plan-Einträge, Monitore, Indizes, Seed; `0320`–`0323` legen `monitore` mit `token` im Klartext statt `token_hash` neu an). DSQL ohne Fremdschlüssel und ohne `jsonb`: Verweise sind weiche Referenzen, `qr_stil` ist JSON-Text                                     |
| Web         | `packages/web/src/monitor/` (`MonitorPage` mit Tabs, `RessourcenTab`/`MonitorRessourcePage`, `PlaeneTab`/`MonitorPlanPage`, `MonitoreTab`/`MonitorFormular`/`MonitorLink`, `TypenTab`, `MonitorAnzeigeSeite`, Abspieler/Folie/Vorschau, `bildSpeicher.ts`), `routes/monitorRouten.tsx`, Route in `main.tsx` |
| Infra       | `infra/modules/app/main.tf`: Prefix `monitorbilder/*` im Profilbilder-Bucket, API-Gateway-Route `GET /api/monitor/anzeige/{token}`                                                                                                                                                                          |
| Tests       | `packages/api/src/routes/monitor.test.ts`, `monitorPlaylist.test.ts`, `packages/web/src/monitor/*.test.ts`, `packages/shared/src/roles.test.ts`                                                                                                                                                             |
