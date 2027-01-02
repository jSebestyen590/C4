# E2E-Tests (Playwright)

## Überblick

Das Paket `packages/e2e` (`@c4/e2e`) prüft die App automatisiert im Browser (Playwright, nur Chromium) gegen
`https://dev.c4-leipzig.de/app/` oder gegen den lokalen Stack mit dev-Ressourcen (siehe Einrichtung). Der Lauf ist deutlich billiger als ein `browser-check` im eingebauten Browser und
wird vom `tester`-Agenten ausgeführt. Es gibt einen **Layout-Smoke-Test über alle Routen** und **Flow-Specs** (`schulungen.spec.ts`, `rechte-ueberlassen.spec.ts`, `feedback.spec.ts`, `themen.spec.ts`, `passkey-abfrage.spec.ts`, `eingabeverlust.spec.ts`, `e-rechnung-zuordnung.spec.ts`, `warengruppen-kategorie.spec.ts`, weitere siehe Testdaten). Die Tests laufen **nicht in CI**.

Abschnitte: Einrichtung, Aufruf, Projekte und Prüfungen, Routen pflegen, Ausnahmen, Flow-Specs, Testdaten, Grenzen.

## Einrichtung

Einmalig lokal: `pnpm install`, `pnpm --filter @c4/e2e e2e:install` (lädt Chromium), dann
`packages/e2e/.env.e2e` nach dem Muster von `.env.e2e.example` anlegen. Die Datei ist gitignored und fehlt
daher in jedem neuen Worktree; Claude legt sie bei Bedarf selbst an (Passwort aus dem Memory des Users). Das
Passwort steht nie im Repo, im Chat oder in Testausgaben. Optional
`E2E_BASE_URL` für ein anderes Ziel.

**Lokal gegen dev** (ohne Deploy): `pnpm dev:env` (einmal je Worktree) und `pnpm dev` starten, dann
`E2E_BASE_URL=http://localhost:5173/app/ pnpm e2e` (bei parallelen Sessions den Port des eigenen Slots, siehe README). Web und API laufen lokal mit dem Code des Branches, nutzen aber
dev-Datenbank, -Buckets, -Secrets und -Cognito. Ein Deploy ist nur nötig, wenn der Branch Migrationen oder Secrets
ändert.

Das Setup-Projekt meldet sich über die Managed Login an (`setup/login.setup.ts`) und schreibt `.auth/state.json`.
Gespeicherte Anmeldungen (auch `.auth/benutzer/`) verwendet es wieder, weil jede Managed-Login-Anmeldung eine Code-Mail
verschickt und Cognito dabei drosselt. Neu angemeldet wird, wenn die Datei fehlt, das Access-Token (60 Minuten) in
weniger als 20 Minuten abläuft oder die `baseURL` einen anderen Origin hat (lokal ↔ dev); `E2E_NEU_ANMELDEN=1`
erzwingt es. Das Setup hat keine Retries. Außerdem löst es per API-Aufruf IDs für Routen mit Parametern auf (`setup/idQuellen.ts`) und legt
sie in `.auth/ids.json` ab, Schlüssel ist der Router-Pfad. Ist eine Liste leer, wird die Route mit Begründung
übersprungen.

Weitere Testkonten (gleiches Passwort wie `E2E_USER`) meldet das Setup parallel mit an, aber nur die aus `WEITERE_BENUTZER`
(derzeit nur `Testuser3` für `feedback.spec.ts`; jede Anmeldung verschickt eine Code-Mail und zählt zur Drosselung,
`Testuser4` und `Testuser5` sind deshalb nicht dabei). Ein weiteres Konto nimmst du erst mit der ersten Spec auf, die sich damit anmeldet. Das Setup
legt ihren Zustand in `.auth/benutzer/<name>.json` ab. Specs mit mehreren Beteiligten öffnen dafür einen eigenen
Kontext: `const { context, page } = await alsBenutzer(browser, 'Testuser3', baseURL!)` aus `helfer/benutzer.ts`, am
Ende `context.close()`. Selbst anmelden (`fill` mit Passwort) nur im Setup-Projekt, dort ist der Trace aus.

## Aufruf

- Alles: `pnpm e2e 2>&1 | tail -40`
- Eine Route: `pnpm e2e --grep "finanzen/konten" 2>&1 | tail -40` (Testtitel = Router-Pfad)
- Nur ein Projekt: `pnpm e2e --project phone`
- Wackeltest nachstellen: `pnpm e2e protokoll-suche.spec.ts --project flows --repeat-each=20 --workers=1`. Ohne
  `--workers=1` laufen die Wiederholungen einer Datei parallel und kollidieren an festen dev-Testdaten (z. B. den
  Archiv-Einträgen der Protokoll-Suche).
- Fehler erscheinen als eine Zeile je Verstoß, z. B. `[phone] /finanzen/konten touch: button "Konto anlegen" 36x36`.
  Screenshots und Traces liegen in `packages/e2e/test-results/`, der HTML-Report in `playwright-report/`.

## Projekte und Prüfungen

Projekte: `setup`, `phone` (375x812, Touch), `desktop` (1440x900) und `flows` (Telefon-Viewport, nur die Flow-Specs, ohne Retry, 90 s je Test, Tests nacheinander); alle hängen von `setup` ab.
`phone` und `desktop` führen den Smoke-Test aus (`smoke.spec.ts`, `pruefungen.ts`; `desktop` zusätzlich `routen-vollstaendig.spec.ts`), `flows` die Flow-Specs. `flows` nimmt jede neue `*.spec.ts` automatisch auf (außer den beiden Smoke-Dateien). Aufruf: `pnpm e2e --project=flows`. Je Route und Projekt prüft der Smoke-Test:

- keine horizontale Seitenscroll
- keine Console-Fehler, Page-Errors oder 5xx-Antworten
- Seite rendert (kein „Kein Zugriff“, kein Redirect)
- nur `phone`: Touch-Ziele mindestens 42 px, Input-Schrift mindestens 16 px. Bei Inputs zählt die Fläche des umgebenden
  Feldes bzw. der Beschriftung (Schalter, Zeit-Segmente, Suchinput in Mehrfachauswahlen); bei Umschaltern (`SegmentedControl`) und Chips zählt die Beschriftung; Links im Fließtext (inline,
  Textblock enthält weiteren Text) sind ausgenommen, eigenständige Links (Logo, Zurück-Link) nicht

Der Smoke-Test liest nur und legt nichts an.

## Routen pflegen

`routen.ts` listet alle Routen der App. `routen-vollstaendig.spec.ts` vergleicht sie mit dem Router von `packages/web`
und schlägt fehl, wenn eine Route fehlt oder überzählig ist. Eine neue Route braucht deshalb einen Eintrag in
`routen.ts`; hat sie einen Parameter (z. B. `:id`), zusätzlich einen Eintrag in `setup/idQuellen.ts`, der die ID per
API ermittelt. Braucht eine Route mehrere Parameter (z. B. `/kalender/events/:id/kontingente/:kontingentId`), füllt `IdQuelle.zusatz` die weiteren Parameter aus Feldern desselben Listenelements (`zusatz: { id: 'eventId' }`).

Nicht erfasst ist die öffentliche Kiosk-Seite `/monitor/anzeige/:token`: Sie steht in `main.tsx` (nicht in `App.tsx` oder
`routes/*Routen.tsx`), braucht keinen Login, das Token steht im Bearbeiten-Modal eines Monitors, und sie hat keine
Touch-Ziele. Sie steht deshalb bewusst nicht in `routen.ts`; geprüft wird sie über den `browser-check` (siehe `docs/monitor.md`).

## Ausnahmen

Erlaubte Verstöße stehen zentral in `ausnahmen.ts` (Route, Prüfung, Treffer, Begründung), nicht im App-Code. Jeder
Eintrag braucht eine Begründung; bei offenen Mängeln verweist sie auf `docs/refactoring.md`. Sekundäre Ziele (Mitgliedsnamen als Link in Listen, Termin-Einträge im Monat, `mailto:`-Links, Pill-Entfernen-Knöpfe) sind über
`touchAusnahmeSelektoren` für alle Routen ausgenommen (WCAG 2.5.8, Ausnahme "Abstand"; Mindestgröße 24 px). Bisher: `/protokolle/:id`
meldet einen 409-Console-Fehler, weil Phone- und Desktop-Projekt denselben Entwurf öffnen und der zweite Tab die
Bearbeitungssperre nicht bekommt (erwartet).

## Flow-Specs

Fachliche Abläufe werden erst zur Spec, wenn das Feature stabil ist (letzte Feedback-Runde). Bis dahin stehen sie als
`Prüfablauf` (Text vom `browser-check`) unter `## Prüfabläufe` im Plan des Features; Ablauf siehe `CLAUDE.md`
("E2E tests"). Regeln für die Specs:

- Eine Datei je Feature (`<feature>.spec.ts`), ein `test` je Prüfablauf, Testname = Name des Ablaufs.
- Elemente nur über `getByRole`/`getByLabel`/`getByText` mit dem sichtbaren deutschen Namen, keine CSS-Selektoren.
- Keine festen Wartezeiten (`waitForTimeout`), sondern `expect(...).toBeVisible()` u. ä.
- Wiederkehrende Bedienung (z. B. `ZahlFeld`, Mitglied wählen, Bestätigungsdialog) als Helfer in `packages/e2e/helfer/`;
  vor einer neuen Spec dort nachsehen, neue Helfer dort ablegen. Bisher: `bedienung.ts` (`zahlFeld`, `waehle` für
  Mantine-Selects, `waehleMitglied`/`leereMehrfachauswahl` für Mitglieder-Mehrfachauswahlen, `dialog`, `berlinZeit`, `mitgliedWaehlen` für `MitgliedSelect`, `bestaetigen`, `meldungenSchliessen`, `schliessenKreuz`, `keinHorizontalScroll`, `alsDesktop` für einen 1440x900-Kontext als Testuser2, `schreibeNotiz` für die Notizen eines Protokoll-Bausteins) und
  `inApp.ts` (`inAppOeffnen` öffnet eine Seite per In-App-Navigation, damit `page.goBack()` in der App bleibt und den Router-Blocker auslöst; `startseiteOeffnen`) und
  `api.ts` (`api(request, zustandsDatei?)` mit dem Login-Token aus `.auth/state.json` bzw. dem eines weiteren Testusers, Schulungs-Fabriken, Themen-Fabriken `legeThemaAn`/`raeumeThemenAuf`, `legeSitzungAn`/`raeumeSitzungAuf` (Sitzung samt Protokoll), `suffix()`, `datumIso()`) und
  `kontingente.ts` (Kontingente: `holeBetraege`/`setzeBetraege`, `legeEventAn`, `legeKontingentAn`, `raeumeEventAuf`, `standFeld`, `taste`, `storniereNeuestenEintrag`) und
  `angebote.ts` (`legeWareAn`/`raeumeWareAuf`: E2E-Ware mit Warengruppe und 1-l-Flaschen-Gebinde, `erwarteGespeichert`) und
  `rechnungen.ts` (`legeEmpfaengerAn`, `archiviereEmpfaenger`, `waehleEmpfaenger`, `stelleRechnung`: Rechnung per API stellen; das PDF entsteht erst im Browser über „PDF erzeugen“) und
  `rechnungsmail.ts` (`rechnungsmailFinden`: sucht die versendete Mail per IMAP über den Header `X-C4-Rechnungsversand` in `Sent`, `INBOX` und `Verarbeitet`).
  Optionen und Pillen einer Mehrfachauswahl unterscheidet nur die Sichtbarkeit (`getByText(...).filter({ visible: true })`).
- Vorbedingungen möglichst per API anlegen statt über die Oberfläche (schneller, weniger anfällig).
- Fehler aus der Playwright-Ausgabe und `test-results/**/error-context.md` (Seitenbaum zum Fehlerzeitpunkt) beheben,
  nicht im Browser-Pane.

## Testdaten

Der Smoke-Test legt nichts an. Flow-Specs legen Daten mit Präfix `E2E` und eindeutigem Suffix an (Läufe sind wiederholbar) und räumen sie am Ende auf
(löschen oder archivieren). Die Tests laufen gegen echte dev-Daten: Beim Abschließen oder Einladen gehen Pushs raus, deshalb
werden nur die Testkonten `Testuser2` und `Testuser` eingeladen bzw. eingetragen, nie echte Mitglieder. Bis zum ersten
Prod-Release darf der dev-Bestand gelöscht werden.

`themen.spec.ts`: Themen und Sitzungen (Event nur für Testuser2 eingeladen, ohne Teilnehmerkreis) tragen Präfix `E2E` und Suffix. Aufgeräumt wird per API: abgeschlossene Protokolle werden wieder geöffnet und gelöscht, danach Events und Themen (ein Thema mit Verlauf lässt sich erst ohne abgeschlossenes Protokoll löschen). Bricht ein Lauf ab, während ein Tab den Entwurf sperrt, bleiben Protokoll und Sitzung stehen (Sperre läuft nach 2 Minuten ab) und müssen von Hand gelöscht werden. Die Protokoll-Abläufe laufen im Desktop-Kontext (`alsDesktop`) und geben die Bearbeitungssperre vor dem nächsten Test frei; beim Abschließen laufen nur Aktionen mit Haken, die Spec hakt nur das Thema.

`beschluesse-wahlen.spec.ts`: Listen Beschlüsse und Wahlen (Telefon, Desktop, unbekannter Baustein). Rein lesend und datenunabhängig: nimmt den ersten Eintrag der Liste auf dev (abgeschlossene Protokolle lassen sich nicht löschen, deshalb wird nichts angelegt); bei leerer Liste übersprungen.

`protokoll-suche.spec.ts`: Protokoll-Suche, Treffer-Vorschau und Archiv-Pflege laufen gegen feste E2E-Archivdaten auf dev („E2E Sitzung 12.03.2008“, „E2E Mitgliederversammlung 05.06.2009“, bleiben stehen); App-Treffer werden generisch geprüft (irgendein abgeschlossenes Protokoll mit „Vorstand“, sonst Schritt übersprungen). Es gibt keine Upload-Route fürs Archiv: „Archiv löschen“ legt „E2E Löschtest 31.01.2010“ selbst an (`helfer/protokollArchiv.ts`: Minimal-PDF, dann `pnpm protokolle:archiv lesen/importieren` mit `AWS_PROFILE=C4` gegen dev, braucht also `packages/api/.env.local` und AWS-Zugang auf dem Rechner) und löscht es in `finally` per API (auch Reste älterer Läufe). „Archiv-Metadaten ändern“ stellt Titel, Datum und Art in `finally` wieder her. Auf den Suchindex wird per API-Poll (bis 60 s) gewartet.

`protokoll-bearbeiten.spec.ts`: „Protokoll-Autosave beim Verlassen“ und „Abschließen gesperrt“ (Desktop-Kontext über `alsDesktop`, Seitenleiste mit „Kalender“). Jeder Ablauf legt per API eine eigene Sitzung „E2E …“ samt Entwurf an und räumt sie in `finally` mit `raeumeSitzungAuf` auf. Autosave: tippt in den letzten Absatz („Sonstiges“), klickt sofort „Kalender“ und prüft, dass das `PUT` mit 200 vor dem `DELETE …/sperre` abgeschickt wurde. Gesperrt: die fremde Sperre kommt per API mit `x-tab-id: E2E-fremd` (wird am Ende freigegeben), die künftige Sitzung per `page.route`, das `sitzung.beginn` in der GET-Antwort verschiebt. Der Editor ist die `textbox` mit der Überschrift „Vergangenes“.

`monitor.spec.ts`: Monitore, Pläne, Ressourcen und Typen tragen Präfix `E2E` und Suffix. Vorbedingungen (Plan, Bild- und QR-Ressourcen, Monitore) legen die Specs per API an (`helfer/monitor.ts`, Testbilder als PNG aus `helfer/testbild.ts`, Upload über die Upload-URL der API). Aufgeräumt wird per API in `finally` über das Suffix (Monitore, Pläne, Ressourcen löschen, Typen archivieren; Typen lassen sich nicht löschen). Das Kopieren in die Zwischenablage wird mit `context.grantPermissions(['clipboard-read','clipboard-write'])` samt Inhalt geprüft. Der Kiosk läuft in einer zweiten Seite des Kontexts mit eigenem Viewport (1280x720, 720x1280); gewartet wird auf den Folienwechsel (Plan mit 5 s je Folie), Layout-Details der Folien prüft weiter der `browser-check`.

`anleitungen.spec.ts`: Anleitungen tragen Präfix `E2E` und Suffix; Bilder sind im Browser erzeugte JPEGs (`jpegDatei` in `helfer/testbild.ts`). Aufgeräumt wird per API in `finally` (`DELETE /api/anleitungen/:id`).

`bon-scan.spec.ts`: Belege-Datei-Upload (Bon-Scan, Foto, PDF) auf `/belege/einreichen`; Testbilder sind im Browser erzeugte JPEGs (`jpegDatei`), das PDF ein Minimal-Buffer. Es wird nichts eingereicht, jede Datei wird mit „Entfernen" wieder gelöst (die hochgeladenen Dateien liegen im Archiv). Ohne Kamera: `getUserMedia` wird per `addInitScript` entfernt, damit der Scanner auf den Datei-Input zurückfällt. Der Zuschnitt-Rahmen wird über die Griffe von `react-image-crop` (CSS-Klasse, keine Rolle) gezogen.

`kontingente.spec.ts`: Events und Kontingente tragen Präfix `E2E` und Suffix; Vorbedingungen (Event, Kontingent, Betragsliste) legt die Spec per API an. Die Betragsliste ist ein einziger Datensatz: jede Spec merkt sich den Stand, setzt die Liste, die sie braucht, und stellt den alten Stand in `finally` wieder her. Ein Event mit Kontingenten lässt sich nicht löschen (die Buchungen bleiben), deshalb schließt `raeumeEventAuf` offene Kontingente ab (Rest ausgezahlt bzw. bar bezahlt), verwirft Rechnungsentwürfe, storniert noch gültige Rechnungen und sagt das Event ab. „Kontingent per Rechnung“ stellt je Lauf zwei Rechnungen an einen eigenen Empfänger „E2E Empfänger Kontingent …“ (wird archiviert) und storniert beide; Rechnungen samt Stornorechnungen bleiben (GoBD, Nummernkreis). Der Ablauf navigiert nach dem Abschluss nur über Links und Menü (prüft die Aktualisierung ohne Neuladen) und wechselt dabei zwischen Telefon- und Desktop-Viewport. Dazu kurz: Vorauszahlung ohne Rest (keine Rückfrage) und Verlauf mit mehr als 10 Einträgen samt Diagramm. Die abgeschlossenen E2E-Kontingente bleiben stehen. Das Chromium dieser Umgebung meldet auch ohne Touch `(pointer: coarse)`; für den Desktop-Teil der Rechentastatur überschreibt die Spec `matchMedia` im Kontext. Nicht geprüft: das grüne Aufleuchten der Taste vor der Serverantwort (CSS-Klasse mit Hash) und Web-Push (Erinnerungen, Tageshinweis). Bekannte Mängel der App, die die Spec nur vermerkt (Annotation „Mangel“) statt zu scheitern: das Tastenfeld scrollt das Feld beim ersten Öffnen nicht über sich, und ein Tipp auf „Abstreichen“ bei offenem Tastenfeld schließt zunächst nur das Tastenfeld.

`beleg-einreichen.spec.ts` (Telefon): Beleg einreichen mit verlorener Antwort (die erste Antwort wird per `page.route` verworfen, der Request kommt an), Beleg-Entwurf verwerfen, eingereichten Beleg mit Grund verwerfen. Einreichungen werden an ihren Ids und der Notiz (`E2E … <suffix>`) erkannt; offene werden in `finally` zurückgezogen. Nach dem Verwerfen folgt die nächste offene Einreichung (auch eine fremde), die Spec ändert dort nichts. „Beleg-Entwurf verwerfen“ (sofort, während und nach dem Autospeichern) prüft am Netzwerk, dass kein zusätzliches `POST` und kein fehlgeschlagenes `PUT` entsteht, und löscht nur die eigenen Entwürfe.

`finanzen-korrektheit.spec.ts` (Desktop): Auslagen-Beleg erstatten und stornieren, Konto mit Saldo archivieren, SumUp-Tag buchen und stornieren, zwei Kassenabrechnungen für ein Event. Die Specs stornieren ihre Buchungen und archivieren Konten, Kassen und Rechnungssteller. Der SumUp-Ablauf nimmt nur einen offenen Tag eines Events „E2E Nachweis“ und wird übersprungen, wenn es keinen gibt. Die Kassen-Spec verwendet das Sonderevent „E2E Kassenabrechnung“ wieder (Zählungen machen ein Event unlöschbar) und legt es nur an, wenn zwischen 180 Tagen zurück und 30 Tagen voraus keines existiert; sie prüft deshalb nur die Zeile der eigenen Kasse, nicht die Summe des Events. Warnungen zu Kontoständen erscheinen in Storno-Dialogen erst nach dem Laden der Konten, Häkchen und Klick werden deshalb gemeinsam wiederholt. Helfer: `helfer/finanzen.ts` (Beleg-Bild hochladen, Buchung per API stornieren). „Rückfrage bei leerer Kasse“ und „Kasse am Event erneut zählen“ (Telefon) legen eigene Kassen ohne Grundbestand per API an und archivieren sie, gebucht wird nichts. Die zweite nutzt je parallelem Worker ein Event „E2E Kassenzählung <n>“ (die Kassen-Festlegung gehört dem ganzen Event) und setzt die Festlegung danach zurück.

`e-rechnung.spec.ts`: E-Rechnung im Beleg-Eingang (Upload per `setInputFiles` mit Buffer, Dateien aus den Fixtures in `packages/shared/src/eRechnung/fixtures/` über `helfer/eRechnung.ts`). Rechnungssteller, USt-IdNr. und Rechnungsnummer sind je Lauf eindeutig (Prefix `E2E`), die Tests laufen seriell: der erste bucht einen Teilbeleg, die anderen erkennen ihn als Dublette. Gebuchte Belege bleiben (GoBD, nicht löschbar); in `afterAll` werden nur die selbst hochgeladenen Entwürfe gelöscht (`raeumeHochgeladeneAuf`, nie alle: parallele Specs und echte Nutzer:innen haben eigene) und die Rechnungssteller archiviert. Die ZUGFeRD-PDF wird mit `pdf-lib` erzeugt (devDependency von `packages/e2e`). Mantine-Switches brauchen `setChecked(..., { force: true })` (die Spur verdeckt das Input); Selects mit Info-Knopf im Label (Zahlweg, Rechnungssteller, Mitglied) werden über den Platzhalter gefunden.

`rechnungen.spec.ts`: Ausgangsrechnungen (A1): Rechnungs-Einstellungen, Rechnungsempfänger, Rechnung mit Freitext-Einheit stellen (Helfer `helfer/rechnungen.ts`). Tests laufen seriell im Desktop-Viewport. Empfänger tragen Präfix `E2E` und Suffix und werden in `afterAll` archiviert, Entwürfe gelöscht; die gestellte Rechnung bleibt (GoBD, Nummernkreis). Die Einstellungen bleiben auf gültigen Werten (Musterstraße 1, 04109 Leipzig, Ansprechpartner „E2E Kontakt“), weil andere Rechnungs-Flows sie brauchen. Der Button „Von Buchhaltung übernehmen“ wird nur geprüft, wenn der Posten besetzt ist (Vergleich mit den Daten aus der API). Die grüne Meldung „Die Einstellungen sind gespeichert.“ verschwindet nach dem Neuladen der Einstellungen sofort, deshalb wartet die Spec per API-Poll. „Mail-Dialog Rückfrage“ sendet nichts (der Versand-`POST` wird abgefangen) und verwendet eine vorhandene gestellte E2E-Rechnung mit PDF; nur ohne eine legt sie eine an. „Rechnung als versendet markieren“ braucht den Mail-Eintrag aus „Rechnung per Mail senden“ und läuft nicht ohne diesen Test.

`posteingang.spec.ts`: Posteingang der E-Rechnung (Mail-Eingang, übernehmen, buchen, verwerfen, Ansichten, Geschwister-Einträge, Mail ohne Anhang, doppelte Rechnungsnummer). Die Testmails legt `helfer/rechnungsmail.ts` per IMAP APPEND direkt in die INBOX des dev-Rechnungspostfachs (kein SMTP, `imapflow` und `nodemailer` als devDependencies). Die Zugangsdaten liest der Helfer zur Laufzeit mit der AWS-CLI aus dem Secret `c4-dev-secrets`, Abschnitt `rechnungsmail` (`AWS_PROFILE=C4`, also nur dev und nur mit AWS-Zugang auf dem Rechner; sie werden nie geloggt oder gespeichert). Der Abruf überspringt Dateien, deren SHA-256 schon als Entwurf oder Beleg existiert: Jede PDF und jedes XML trägt deshalb die Lauf-Kennung (PDF-Text, Rechnungssteller und Rechnungsnummer im XML), Betreff und Dateinamen tragen Präfix `E2E`. Danach löst `posteingangAbrufen` den Abruf aus (`POST /api/finanzen/posteingang/abrufen`; 409 „läuft gerade schon“, z. B. vom 5-Minuten-Job, wird wiederholt), und `eingangFinden` wartet per API auf die Einträge zum Betreff. Die Tests laufen seriell und bauen aufeinander auf (Mail A wird gebucht, die Mail mit gleicher Rechnungsnummer erkennt sie als Dublette). Gebuchte Belege bleiben (GoBD); in `afterAll` werden die übrigen Einträge des Laufs verworfen und der Rechnungssteller archiviert, mit `E2E_POSTEINGANG_BEHALTEN=1` bleiben sie für einen Sichtcheck offen. Die Liste zeigt den Betreff nicht, Zeilen werden über den Dateinamen gefunden; „Zum Beleg-Entwurf“, „Zum Posteingang-Eintrag“ und „Im Posteingang verwerfen“ sind Links, keine Buttons. „Posteingang in der Liste“ (Desktop und Telefon) setzt den gebuchten Beleg aus dem ersten Test voraus (mit `-g` beide wählen). Parallele Wiederholungen (`--repeat-each` mit mehreren Workern) stören den globalen Zähler des Reiters im ersten Test, deshalb dann `--workers=1`.

`e-rechnung-zuordnung.spec.ts`: Waren-Zuordnung bei E-Rechnungen (Ware zuordnen, Zuordnung merken und Vorbelegung, private Position, Zuordnungen am Rechnungssteller löschen, Ware und Gebinde von der Belegseite bearbeiten). Rechnungssteller (per API), Ware (`legeWareAn` mit Kategorie „Getränke“ an der Warengruppe), Rechnungsnummern (`E2E-E3-<suffix>-001/002/010`, XML aus `grosshandelXml` mit eigener Kennung) und das Gebinde „<n> x 1l Flasche“ (n zufällig, Gebinde sind eindeutig) sind je Lauf eindeutig. Die Tests laufen seriell und bauen aufeinander auf (die Zuordnungen aus dem ersten löscht der zweite). Gebuchte Belege bleiben (GoBD); aufgeräumt werden die eigenen Entwürfe (`raeumeHochgeladeneAuf`), Zuordnungen, Ware, Gebinde und Warengruppe (löschen, sonst archivieren) und der Rechnungssteller (archiviert).

`warengruppen-kategorie.spec.ts`: Kategorie der Warengruppe (Ware-Formular und Standardkategorie im Beleg, Warengruppen-Formular). Ware und Warengruppen tragen Präfix `E2E` und Suffix, die Kategorie der Test-Warengruppe wird in jedem Ablauf zurückgesetzt, Entwürfe verwirft der Ablauf selbst. Das Kreuz eines Mantine-`Select` ist `aria-hidden`; Felder, deren Kreuz ein Spec bedient, setzen `clearButtonProps` mit eigenem Namen und `'aria-hidden': false` (Beispiel Kategorie-Feld: Button „Kategorie leeren“).

`angebote.spec.ts`: Waren im Angebotsvergleich. Jeder Test legt per API eine Ware `E2E Cola <suffix>` (bzw. `E2E Saft`) mit Suchbegriff „Coca Cola“ an (`helfer/angebote.ts`; Warengruppe `… Gruppe` und das vorhandene 1-l-Flaschen-Gebinde, das stehen bleibt) und löscht sie in `finally` samt Warengruppe. Die echten Waren („Coca Cola“, „Apfelsaft“) werden nie verändert. Treffer hängen am täglichen Abruf: Titel und Preise werden nie fest erwartet, die Treffer-Titel kommen aus `GET /api/angebote/merkliste/:wareId/treffer`; „Kuratieren“ und „Fest zuordnen“ werden übersprungen, wenn zu wenige Märkte bzw. Treffer im Angebot sind. Mantine-Switches und Segmented-Controls: Switch mit `setChecked(..., { force: true })` bzw. `click({ force: true })`, Segmented-Controls über den Labeltext (`getByText(..., { exact: true })`, das Radio liegt außerhalb des Viewports).

`eingabeverlust.spec.ts`: „Eingabe verwerfen?“ je Formular (unverändert, zurückgeändert, geändert mit Weiter bearbeiten/Verwerfen), Erfolgsmeldungen nach Speichern/Löschen, gesperrte Privatparty-Knöpfe mit Sperrgrund und die globale Ladefehler-Meldung (per `page.route`). Testdaten (Schulung, Thema, Privatparty samt Person, Feedback von Testuser3, zwei Sitzungen) legt `beforeAll` per API an, `afterAll` löscht sie. Umfrage und Ausleihe werden nie abgesendet, ein Protokoll wird nie angelegt.

`privatparty.spec.ts`: Person im Dialog anlegen (Verlustschutz über X, Escape, Klick außerhalb, „Abbrechen“, Browser-Zurück), bearbeiten, löschen. Die Person `E2E Dialog <Suffix>` wird in `finally` per API gelöscht (samt etwaigen Privatpartys von ihr). Das X eines Mantine-Modals hat keinen Namen und wird als erster Button des Dialogs gefunden (`schliessenKreuz`).

`auswahl-tastatur.spec.ts`: Mitgliederliste neben der Handytastatur (rein lesend); die iOS-Tastatur wird über einen verkleinerten `visualViewport` nachgestellt.

`profil.spec.ts`: Vergebener Benutzername (Testuser2 gegen „Testuser3“). Eine Route lässt nur den Wunschnamen „Testuser3“ zum Server durch, sodass Testuser2 nie umbenannt wird; „Über mich“ wird in `finally` auf den Ausgangswert gesetzt.

`umfragen.spec.ts`: Umfrage anlegen und löschen. Einziger Kreis ist Testuser2; eine Route bricht jedes Anlegen mit anderem Kreis ab (Pushs). Reste werden in `finally` über den Titel gelöscht. „Typwechsel mit und ohne Eingaben“ sendet nie ab.

`ausleihen.spec.ts`: „Ausleihe: Beginn nach Rückgabe“ (abgelehnt), „Verleihen mit Vormerkung“ (die Vormerkung ist eine per API angelegte Ausleihe mit Beginn in der Zukunft) und „Zurück nach dem Verleihen“. Eigene Lagerorte, Inventar-Kategorie und Gegenstände (Präfix `E2E`) entstehen per API; in `finally` werden Ausleihen (am Kommentar bzw. Empfänger „E2E Test …“ erkannt), Plätze, Gegenstände, Kategorie und Lagerorte gelöscht.

`ware-buchen.spec.ts`: Ware einlagern und entnehmen. Ware, Warengruppe und Lagerort (Präfix `E2E`) entstehen per API, ein vorhandenes Kasten-Gebinde wird mitbenutzt. In `finally` werden die Buchungen (`DELETE /api/bestand/vorgaenge/:id`), dann Ware, Warengruppe und Lagerort gelöscht.

`protokoll-aktionen.spec.ts`: Protokoll abschließen und Aktionen später ausführen. Sitzung samt Entwurf per API; der Inhalt der Vorlage wird per API durch ein Thema mit zwei Todos (nur Testuser2) ersetzt, damit keine Aktionen aus früheren Sitzungen dazukommen. Sitzung und Protokoll werden in `finally` gelöscht. Die beiden Todos lassen sich nicht löschen (Herkunft Protokoll): Sie werden abgehakt und bleiben bei Testuser2 stehen.

`inventur.spec.ts`: Inventur starten und verwerfen auf einem eigenen Lagerort oberster Ebene, ohne aufblitzende Fehlermeldung. Fremde offene Inventuren stören nicht (gesperrt sind nur über- und untergeordnete Orte) und werden nie angefasst.

`kalender.spec.ts`: Eintragen (auch in abgesagte und beendete Events) und Event anlegen samt „Eingabe verwerfen?“. Die Events (Präfix `E2E` und Suffix, Kategorie „Barabend“ oder die erste eintägige Dienste-Kategorie) entstehen relativ zu heute per API; in `finally` werden erst die Dienste, dann die Events gelöscht, auch das über das Formular angelegte. Die Serien-Frage beim Anlegen erscheint nur an Tagen mit Serien-Event und wird dann mit „Zusätzlich anlegen“ beantwortet.

`buch-anfangssaldo.spec.ts` (Desktop): Anfangssaldo einer Buchseite beim Anlegen und nachgetragen samt Storno. Die externen Seiten `E2E Anfangssaldo … <suffix>` werden im Ablauf storniert und archiviert, nach einem Fehlschlag per API (Einträge stornieren, Seite archivieren). Die archivierten Seiten bleiben (Einträge sind nicht löschbar).

## Testmails

E2E-Specs und `browser-check`-Agents senden Rechnungs-Mails nie an vorbelegte Adressen: dev sendet wie prod an die
eingegebenen Adressen (keine Umleitung). Vor dem Senden werden „An“ und „CC“ geleert und nur das dev-Postfach
`rechnungen-dev@c4-leipzig.de` eingetragen; Specs prüfen vor dem Klick auf „Senden“ in der Vorschau, dass keine andere
Adresse drinsteht. Testempfänger (Rechnungsempfänger) bekommen als E-Mail dieses Postfach (Konstante `E2E_MAILADRESSE` in
`helfer/rechnungen.ts`).

## Grenzen

Nur dev, nur Chromium (kein WebKit/iOS-Safari), nicht in CI. Visuelle Urteile (Überlappung, Farben) und neue, noch nicht
als Spec geschriebene Flows prüft weiter der `browser-check`-Agent.

Zurückbleibende Daten der Finanz-Specs: Buchungen samt Stornos, stornierte bzw. verworfene Belege, hochgeladene Dateien im Archiv, archivierte Konten, Kassen und Rechnungssteller sowie die Events „E2E Kassensperre A/B <n>“ und „E2E Kassenabrechnung“ (höchstens eins je Woche neu, denn zählen geht nur bis eine Woche nach dem Event) mit seinen Zählungen lassen sich nicht löschen (GoBD). Bricht ein Lauf zwischen dem Buchen eines Belegs und der Antwort ab, bleibt eine offene Auslage von 1,00 € eines Rechnungsstellers „E2E Laden …“: dann die Buchung im Journal stornieren.

Selektor-Ausnahme: `beschluesse-wahlen.spec.ts` prüft den Scroll zum Baustein über `[data-testid="protokoll-dokument"]` und den leeren Anker `[data-id="<bausteinId>"]`, weil es dafür keine Rolle oder Beschriftung gibt.

Flows ohne Spec: Abläufe, die Daten ändern, aber technisch nicht als Spec machbar sind (`Spec: nein` mit Grund im Plan).
Sie bleiben Handarbeit für den `browser-check`-Agent.

| Ablauf                                 | Plan                     | Grund                                                           |
| -------------------------------------- | ------------------------ | --------------------------------------------------------------- |
| Zurückgeben im Profil                  | `rechte-ueberlassen.md`  | Braucht eine Überlassung an Testuser2 von einem zweiten Account |
| Einladung und erste Anmeldung per Code | `passwortloser-login.md` | Braucht ein echtes Postfach für Einladung und Code              |
| Passkey hinzufügen                     | `passwortloser-login.md` | Braucht ein echtes Gerät mit Passkey auf der Cognito-Domain     |
| Passwort festlegen oder ändern         | `passwortloser-login.md` | Ändert echte Cognito-Zugangsdaten (Testuser4), Sperrrisiko      |
