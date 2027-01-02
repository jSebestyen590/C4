# Benachrichtigungen (Web Push)

Allgemeines Modul für Push-Nachrichten. Es kennt keinen Feature-Bereich; Nutzer sind der Kalender, Geburtstage, die
Schlüssel, die Umfragen, die Todos, die Privatpartys und die Getränke-Kontingente (je ein Modul `*Benachrichtigungen.ts` in `packages/api/src`). Einstellungen liegen auf der Seite `/benachrichtigungen` (Profilmenü, Eintrag „Benachrichtigungen“).

Tabellen (`push_abos`, `benachrichtigung_einstellungen`, `push_versand`, `push_schluessel`): Migrationen `0066`–`0070`;
`benachrichtigung_verlauf`: `0137`–`0140` (siehe [Verlauf](#verlauf)).

## Überblick

Allgemeines Modul für Web-Push-Nachrichten, das keinen Feature-Bereich kennt: Kalender, Geburtstage, Schlüssel, Umfragen, Todos, Privatpartys, Kontingente, Rechte-Überlassungen und Schulungen nutzen es über je ein Modul `*Benachrichtigungen.ts`. Arten stehen in der Registry `BENACHRICHTIGUNGS_ARTEN` (`packages/shared/src/benachrichtigungen.ts`); pro Person wird je Art gespeichert, ob sie aktiv ist, und jedes Gerät muss Push selbst aktivieren. Versand und Job liegen in `packages/api/src/benachrichtigungen.ts`, die Einstellungen auf der Seite `/benachrichtigungen`.

Abschnitte: Dateien, Konzept, Tabellen, API, Versand und Job, Verlauf, Kalender-Arten, Umfragen, Privatpartys, Feedback, Schulungen, Todos, Geburtstage, Kontingente, Web, iOS, Kosten und Betrieb, Schlüssel-Anfragen: stündliche Wiederholung

## Dateien

| Bereich | Dateien                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API     | `packages/api/src/benachrichtigungen.ts` (Versand, Job), `benachrichtigungen.fake.ts`; je Bereich `kalenderBenachrichtigungen.ts`, `geburtstagBenachrichtigungen.ts`, `schluesselBenachrichtigungen.ts`, `umfrageBenachrichtigungen.ts`, `todoBenachrichtigungen.ts`, `privatpartyBenachrichtigungen.ts`, `feedbackBenachrichtigungen.ts`, `schulungBenachrichtigungen.ts`, `kontingentBenachrichtigungen.ts`, `rechteUeberlassungBenachrichtigung.ts`, `mitgliedAktiviertBenachrichtigung.ts`; Registrierung in `bootstrap.ts` |
| Shared  | `packages/shared/src/benachrichtigungen.ts` (`BENACHRICHTIGUNGS_ARTEN`, `effektiveEinstellung`)                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Web     | `pages/BenachrichtigungenPage.tsx`, `pages/BenachrichtigungsVerlaufPage.tsx`, `benachrichtigungVerlauf.ts`, `verlaufFilter.ts`, `PushAbfrage.tsx`, `pushGeraet.ts`, `usePushGeraet.ts`, `public/sw.js`                                                                                                                                                                                                                                                                                                                          |
| Tests   | `packages/api/src/benachrichtigungen.test.ts`, die `*Benachrichtigungen.test.ts` der Bereiche; `packages/shared/src/benachrichtigungen.test.ts`; `packages/web/src/pushGeraet.test.ts`, `packages/web/src/verlaufFilter.test.ts`                                                                                                                                                                                                                                                                                                |

## Konzept

- **Arten** stehen in der Registry `BENACHRICHTIGUNGS_ARTEN` (`packages/shared/src/benachrichtigungen.ts`):
  `key` (`<bereich>.<name>`), `bereich`, `standardAktiv` (`boolean` oder je Status `Record<MitgliedStatus, boolean>`),
  `minuten` (`{ standard, optionen }` oder `null`), optional `abschaltbar` (Standard `true`).
- **Nicht abschaltbar** (`abschaltbar: false`): die Art ist immer aktiv, gespeicherte Zeilen werden ignoriert,
  `PUT /api/me/benachrichtigungen` mit `aktiv: false` gibt 400; die Seite `/benachrichtigungen` zeigt den Schalter gesperrt („Immer aktiv.“).
- **Pro Person** wird je Art gespeichert, ob sie aktiv ist (und ggf. wie viele Minuten). Fehlt eine Zeile, gilt der
  Standard (`effektiveEinstellung(art, status, gespeichert)`).
- **Push pro Gerät**: jedes Gerät muss Push selbst aktivieren (Berechtigungsabfrage des Browsers); die Arten-Einstellungen
  gelten für alle Geräte der Person.
- Deaktivierte Mitglieder bekommen keine Pushes (siehe [members.md](./members.md)).
- Aktuelle Arten:

| Art                             | Wann                                                                                                                                                                                                                                                                                                                                                                                                                     | Standard                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| `kalender.erinnerung`           | X Minuten vor Beginn der eigenen Schicht (15/30/60/120/1440)                                                                                                                                                                                                                                                                                                                                                             | an, 30 Minuten                   |
| `kalender.fehlende_dienste`     | Globaler Zeitpunkt (`/kalender/einrichtung` → Erinnerungen) erreicht und Event noch rot; je Event und Zeitpunkt einmal, an alle außer Personen, die für das Event nicht verfügbar sind (auch die verantwortliche Person)                                                                                                                                                                                                 | an, **für EM aus** (Externe: an) |
| `kalender.aenderung`            | Eigener Dienst betroffen: Event verschoben/abgesagt/wieder aktiv, Schicht geändert/entfernt, von anderen ein- oder ausgetragen; auch Teilnehmende und Verantwortliche bei Verschiebung/Absage; neu Verantwortliche                                                                                                                                                                                                       | an                               |
| `kalender.teilnahme_erinnerung` | X Minuten vor Beginn eines Events, an dem man teilnimmt (15/30/60/120/1440)                                                                                                                                                                                                                                                                                                                                              | an, 60 Minuten                   |
| `geburtstag.erinnerung`         | Ein Mitglied hat Geburtstag: am Tag selbst oder 1/2/3/5/7 Tage vorher (`minuten` = Tage in Minuten: 0/1440/2880/4320/7200/10080), ab 9 Uhr (Berlin)                                                                                                                                                                                                                                                                      | an, am Tag selbst                |
| `schluessel.uebergabe`          | Jemand anderes trägt eine Übergabe an dich oder von dir ein (siehe [schluessel.md](./schluessel.md))                                                                                                                                                                                                                                                                                                                     | an, nicht abschaltbar            |
| `schluessel.bedarf`             | Jemand braucht einen Schlüssel und du hast ihn oder sollst ihn bekommen; stündlich wiederholt, bis du antwortest (siehe [schluessel.md](./schluessel.md))                                                                                                                                                                                                                                                                | an, nicht abschaltbar            |
| `schluessel.abgabe`             | Jemand möchte einen Schlüssel abgeben und du wohnst im Wohnheim; stündlich wiederholt, bis du antwortest                                                                                                                                                                                                                                                                                                                 | an, nicht abschaltbar            |
| `schluessel.antwort`            | Antwort auf deine Schlüssel-Anfrage (Zusage, Ablehnung, Gegenvorschlag) oder „hat sich erledigt“                                                                                                                                                                                                                                                                                                                         | an, nicht abschaltbar            |
| `schluessel.planung`            | Eine geplante Übergabe, die dich betrifft (Halter, Vorgänger, Empfänger), wurde angelegt, geändert oder gelöscht                                                                                                                                                                                                                                                                                                         | an, nicht abschaltbar            |
| `umfrage.neu`                   | Eine Umfrage wurde erstellt, bei der du abstimmen musst oder darfst (siehe [umfragen.md](./umfragen.md))                                                                                                                                                                                                                                                                                                                 | an                               |
| `umfrage.erinnerung`            | Ab 9 Uhr an den gewählten Tagen vor Ende einer Umfrage, ohne gültige Stimme; im Pflicht-Kreis unabhängig von der Einstellung                                                                                                                                                                                                                                                                                             | an                               |
| `umfrage.erneut_abstimmen`      | Eine Änderung an der Umfrage macht deine Stimme ungültig; bei einer Privatparty-Umfrage auch: die Termine haben sich geändert, oder (an alle im Kreis und Abstimmende außerhalb, ohne Ungültige) „Die Termine haben sich geändert.“; Dedupe je Umfrage, Terminstand und Person                                                                                                                                           | an, nicht abschaltbar            |
| `umfrage.termin`                | Aus einer Terminumfrage wurde ein Event angelegt; sagt, ob du eingetragen bist                                                                                                                                                                                                                                                                                                                                           | an                               |
| `belege.eingereicht`            | Ein Mitglied hat einen Beleg eingereicht; an alle mit `finanzen:buchen` außer dem Einreicher (siehe [finanzen.md](./finanzen.md), „Belege“)                                                                                                                                                                                                                                                                              | an                               |
| `belege.status`                 | Ein eingereichter Beleg wurde gebucht, verworfen (mit Grund) oder erstattet; an die einreichende Person, Link `/app/belege`                                                                                                                                                                                                                                                                                              | an                               |
| `belege.posteingang`            | Neue Rechnungen per Mail im Posteingang; ein Push je Abruf mit der Anzahl, an alle mit `finanzen:buchen`, Link `/app/finanzen/belege?reiter=posteingang` (siehe [finanzen.md](./finanzen.md), „Belege“)                                                                                                                                                                                                                  | an                               |
| `todo.frist`                    | Ein offenes Todo ist heute oder in den nächsten 2 Tagen fällig; ab 9 Uhr (Berlin), einmal je Todo, Deadline und Person; überfällige offene Todos täglich („Todo überfällig“, siehe [todos.md](./todos.md))                                                                                                                                                                                                               | an, nicht abschaltbar            |
| `buch.ueberzug`                 | Nach einer Buch-Abrechnung liegt dein Buch unter dem erlaubten Überzug (Text: „Du bist mit 30,50 € in der Barzahlung“); Link auf `/app/buch` (siehe [buch.md](./buch.md))                                                                                                                                                                                                                                                | an                               |
| `privatpartys.anfrage`          | Neue Privatparty-Anfrage; nur Inhaber:innen von `privatpartys:verwalten` (siehe [privatpartys.md](./privatpartys.md))                                                                                                                                                                                                                                                                                                    | an                               |
| `schulungen.bestaetigen`        | Bitte, die Teilnahme an einer Schulung zu bestätigen (Abschluss/Nachtrag, dann täglich ab 18 Uhr an 4 Tagen); (siehe [schulungen.md](./schulungen.md#push))                                                                                                                                                                                                                                                              | an, nicht abschaltbar            |
| `schulungen.unbestaetigt`       | Wer eine Schulung noch nicht bestätigt hat (am 5. Tag, an die Zuständigen der Schulung)                                                                                                                                                                                                                                                                                                                                  | an                               |
| `privatpartys.nachricht`        | Weitere Nachricht zu einer bestehenden Privatparty; nur Inhaber:innen von `privatpartys:verwalten`                                                                                                                                                                                                                                                                                                                       | an                               |
| `feedback.neu`                  | Neues Feedback; an alle mit `feedback:verwalten` außer der Ersteller:in (siehe [feedback.md](./feedback.md))                                                                                                                                                                                                                                                                                                             | an                               |
| `feedback.kommentar`            | Neuer Kommentar zu einem Feedback; an alle mit `feedback:verwalten` und die Ersteller:in, ohne die kommentierende Person                                                                                                                                                                                                                                                                                                 | an                               |
| `feedback.status`               | Feedback wurde von einer anderen Person abgeschlossen oder wieder geöffnet; an die Ersteller:in                                                                                                                                                                                                                                                                                                                          | an                               |
| `rechte.ueberlassen`            | Dir wurden Rechte überlassen (nur beim Anlegen, nicht beim Ändern); Text nennt Posten und Rechte, Link `/app/profil` (siehe [posten.md](./posten.md#rechte-überlassen))                                                                                                                                                                                                                                                  | an                               |
| `mitglieder.aktiviert`          | Ein neues Mitglied hat zum ersten Mal seinen Username gespeichert (einmalig, `PUT /api/me/username`; die Profilseite speichert den Namen vorher); an alle anderen aktiven Mitglieder; Text nennt Status in der Anrede-Form, Username und Namen (oder was davon gesetzt ist), z. B. „Anwärter FraWa (Franz Wandner) ist jetzt dabei.“, Link auf die Mitgliederseite (siehe [members.md](./members.md#mitglieder-anlegen)) | an, nicht abschaltbar            |
| `kontingente.abschliessen`      | Nach Event-Ende und am Folgetag 12:00 (Berlin), solange ein Kontingent des Events offen ist; an die Mitglieder der letzten Schicht und die verantwortliche Person (siehe [Kontingente](#kontingente))                                                                                                                                                                                                                    | an                               |
| `kontingente.finanzen`          | Täglich ab 9:00: neue Kontingente, die nach Event-Ende offen oder per Rechnung ohne Rechnungsentwurf sind; an Inhaber:innen von `finanzen:buchen`                                                                                                                                                                                                                                                                        | an                               |

## Tabellen

| Tabelle                          | Inhalt                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `push_abos`                      | Ein Abo je Gerät (`endpoint` eindeutig, `p256dh`, `auth`, `mitglied_sub`).                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `benachrichtigung_einstellungen` | `(mitglied_sub, art)` → `aktiv`, `minuten`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `push_versand`                   | Dedupe-Schlüssel bereits gesendeter Nachrichten.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `benachrichtigung_verlauf`       | Verlauf je Mitglied: `id`, `mitglied_sub`, `art`, `titel`, `text`, `url`, `schluessel` (Dedupe, eindeutig je Mitglied, kann `NULL` sein), `erstellt`, `gelesen` (`NULL` = ungelesen).                                                                                                                                                                                                                                                                                                                                         |
| `push_schluessel`                | Veraltet und leer (Migration 0328): Das VAPID-Schlüsselpaar steht im Secret `c4-<env>-secrets`, Abschnitt `vapid` (`{ publicKey, privateKey }`, von Hand mit `npx web-push generate-vapid-keys` erzeugt, die Lambda liest nur; siehe `datenbank.md`, „Geheimnisse“). Fehlt der Abschnitt, ist Push aus: Versand wird übersprungen, `GET /api/push/schluessel` liefert `publicKey: null` und die Seite zeigt „Push-Benachrichtigungen sind nicht eingerichtet.“ Lokal ohne `SECRETS_ARN` erzeugt die API ein Paar im Speicher. |

## API

- `GET /api/push/schluessel` → `{ publicKey }`; `POST /api/push/abos` (Abo des Browsers, Upsert per `endpoint`);
  `DELETE /api/push/abos` `{ endpoint }`; `GET /api/push/abos/status?endpoint=` → `{ registriert }` (nur eigene Abos).
- `GET /api/me/benachrichtigungen` → alle Arten mit `bereich`, wirksamem `aktiv`/`minuten`, `abschaltbar` und `minutenOptionen`;
  `PUT /api/me/benachrichtigungen` `{ art, aktiv, minuten? }`.
- `POST /api/push/test` → `{ geraete, ok, fehler }`: Testnachricht an die eigenen Geräte (ohne Dedupe und ohne
  Einstellungsfilter).
- Verlauf (siehe unten):
  `GET /api/me/benachrichtigungen/verlauf?art=&bereich=&ungelesen=true&vor=` → `{ eintraege, weiter }` (30 je Seite, neueste
  zuerst, `weiter` ist der `vor`-Cursor; `erstellt` setzt die API in JS, weil DB-`now()` Mikrosekunden hat, der Cursor nur Millisekunden); `GET …/verlauf/ungelesen` → `{ anzahl }`; `POST …/verlauf/:id/gelesen` → 204
  (fremde oder unbekannte id: 404); `POST …/verlauf/gelesen` `{ art?, bereich? }` → 204, markiert alle zum Filter passenden.
- Alle brauchen `profil:bearbeiten` und eine Profilzeile.
- `GET /api/mitglieder…` liefert Admins (`users:manage`) zusätzlich `pushGeraete`, die Anzahl der Abos je Mitglied.

## Versand und Job

`packages/api/src/benachrichtigungen.ts`:

- `senden({ subs | 'alle', art, titel, text, url, dedupeSchluessel? })` filtert Empfänger nach ihrer wirksamen
  Einstellung, versendet an alle Geräte (`web-push`, VAPID-Subject = App-URL), löscht Abos bei 404/410 und
  belegt den Dedupe-Schlüssel **erst nach dem Versand** (vorher wird nur geprüft, ob er belegt ist): Ein Abbruch mitten im Versand
  (z. B. Lambda-Timeout) führt höchstens zu einem doppelten Push im nächsten Lauf, nie zu einem verlorenen. Ohne Gerät der
  Empfänger wird nichts gesendet und der Schlüssel **nicht** belegt (sonst käme eine Erinnerung nie mehr, wenn Push erst
  später aktiviert wird); bei reinem Übertragungsfehler bleibt er ebenfalls frei. Push-Fehler werden mit Statuscode und Body geloggt (CloudWatch).
  Ist der Dedupe-Schlüssel schon belegt, endet `senden` sofort (vor Empfänger- und Geräteabfrage).
- `sendenAlle(sendungen)`: dieselbe Logik für viele Nachrichten mit einer festen Zahl an DB-Statements (Dedupe-Schlüssel,
  Empfänger je Art, Geräte, Verlauf, Schlüssel belegen je eine Abfrage). **Job-Aufgaben sammeln ihre Nachrichten und rufen
  `sendenAlle` einmal auf**, statt `senden` pro Eintrag und Person (sonst kostet jeder Lauf mehrere Statements je offener
  Erinnerung, siehe „Kosten und Betrieb“). Gleiche Schlüssel in einem Aufruf zählen nur einmal.
- `einmalBelegen`/`einmalGesetzt`: ein belegter Schlüssel wird im Prozess gemerkt, folgende Läufe derselben Lambda-Instanz
  fragen die DB nicht mehr. Gibt eine andere Instanz einen Schlüssel nach einem Fehler frei, wiederholt nur diese die Aufgabe.
- `registriereAufgabe(name, fn)` / `pushJob(jetzt)`: der Job führt alle registrierten Aufgaben aus; eine fehlerhafte
  Aufgabe stoppt die anderen nicht.
- Aufräumen (täglich, `registriereVerlaufAufraeumen`): Verlauf nach 90 Tagen (`verlauf-aufraeumen`) und Dedupe-Schlüssel in
  `push_versand` nach 90 Tagen (`versand-aufraeumen`, Spalte `gesendet`).
- `bestEffort(fn)`: für direkten Versand in Routen; Fehler und Timeout (5 s) machen den Request nie kaputt.
- Der Job läuft alle 5 Minuten: EventBridge Scheduler `c4-<env>-push-job` ruft die API-Lambda mit
  `{"c4":"push-job"}` auf (`lambda.ts`).

### Neue Art ergänzen

1. Eintrag in `BENACHRICHTIGUNGS_ARTEN` (Standard, ggf. Minuten).
2. Deutsche Texte in `packages/web/src/i18n.ts` (`BENACHRICHTIGUNG_ART_LABELS`, ggf. `BENACHRICHTIGUNG_BEREICH_LABELS`).
3. Senden: direkt aus einer Route (`bestEffort(() => benachrichtigungen.senden(...))`, die handelnde Person nicht
   benachrichtigen) oder über eine Job-Aufgabe: eigene Datei mit `registriereAufgabe(...)`, in `bootstrap.ts`
   registrieren (Vorbild: `kalenderBenachrichtigungen.ts`). Für wiederholte Jobs einen `dedupeSchluessel` wählen,
   der sich ändert, wenn erneut benachrichtigt werden soll (z. B. neuer Beginn).
4. Tests mit `createFakeBenachrichtigungenStore` (`benachrichtigungen.fake.ts`) und einem Fake-Sender.

## Verlauf

Jede Sendung (`senden`) schreibt für jeden Empfänger, für den die Art aktiv ist (bei `ohneEinstellung` für jeden), einen
Eintrag in `benachrichtigung_verlauf`, **auch ohne registriertes Gerät** (der Verlauf ist so auch ein In-App-Postfach).
`testSenden` schreibt keinen Eintrag. Ein Fehler beim Schreiben wird nur geloggt, der Push geht trotzdem raus (dann ohne `id`).

- **Dedupe:** Mit `dedupeSchluessel` ist der Eintrag je Mitglied eindeutig (Unique-Index auf `(mitglied_sub, schluessel)`).
  Ohne Gerät wird nur der Verlauf geschrieben und der Schlüssel nicht belegt (der Eintrag entsteht beim späteren Lauf nicht
  doppelt). Mit Gerät wird zuerst der Schlüssel belegt; ist er schon belegt, passiert nichts.
- **Payload:** Die Push-Nachricht enthält die `id` des Eintrags des jeweiligen Mitglieds.
- **Aufbewahrung:** 90 Tage. Der Job-Task `verlauf-aufraeumen` (einmal je Tag, per `einmalBelegen`) löscht ältere Einträge in
  Batches.
- **Gelesen** ist ein Eintrag, wenn man auf den Push klickt, auf den Eintrag im Verlauf klickt, ihn nach links oder rechts
  wischt (am Desktop: Knopf „Als gelesen markieren“) oder „Alle als gelesen markieren“ wählt. Das bloße Öffnen der Seite
  markiert nichts.
- **Service Worker:** Beim Klick auf einen Push hängt er `?benachrichtigung=<id>` an die Ziel-URL (er hat kein Token); die
  App markiert den Eintrag als gelesen und entfernt den Parameter (`usePushGelesenParam` im `AppLayout`). Eingehende Pushs
  melden sich per `postMessage({ typ: 'push' })` bei offenen Fenstern, damit Badge und Liste sich aktualisieren.
- **Web:** Das Profilbild-Menü zeigt am Avatar und am Eintrag „Benachrichtigungsverlauf“ die Zahl der ungelesenen Einträge
  (alle 60 s und beim Fokus aktualisiert). Die Seite `/benachrichtigungen/verlauf` zeigt standardmäßig nur Ungelesene
  (Umschalter „Alle“), filtert nach Bereich oder Art (in der URL: `art`, `bereich`, `alle=1`) und lädt mit „Mehr laden“ nach.

## Kalender-Arten

`packages/api/src/kalenderBenachrichtigungen.ts`: Erinnerungen (Schichten der nächsten 24 h, je Person nach ihrer
Minutenangabe; Schlüssel `kalender.erinnerung:<dienstId>:<beginn>`), Teilnahme-Erinnerungen (Events mit effektiver Teilnahme,
nicht abgesagt; Schlüssel `kalender.teilnahme_erinnerung:<eventId>:<sub>:<beginn>`), fehlende Dienste (Events bis zum größten globalen Zeitpunkt; je Event der kleinste bereits erreichte
Zeitpunkt `m` in Minuten, ältere werden nicht nachgeholt; Schlüssel `kalender.fehlende_dienste:<eventId>:<m>`; die verantwortliche Person bekommt den Hinweis unabhängig von ihrer Einstellung mit Schlüssel `…:<m>:verantwortlich`, siehe `Sendung.ohneEinstellung`/`ausser`) und die Änderungsmeldungen aus den Routen (Event ändern, Absage,
Dienst durch andere eingetragen oder entfernt, `meldeDienstDurchAndere`).

## Umfragen

`packages/api/src/umfrageBenachrichtigungen.ts`: neue Umfrage und erneut abstimmen direkt aus den Routen, Erinnerungen als
Job-Aufgabe (in `bootstrap.ts` registriert). Details in [umfragen.md](./umfragen.md).

## Privatpartys

Bereich „Privatpartys“, Arten `privatpartys.anfrage` (neue Anfrage) und `privatpartys.nachricht` (weitere Nachricht zu einer
bestehenden Privatparty); beide an alle mit dem Recht `privatpartys:verwalten`. Empfänger liefert `mitgliederMitRecht`
(`packages/api/src/privatpartyBenachrichtigungen.ts`): Inhaber:innen von Posten mit dem Recht (`PostenStore.inhaberMitRecht`,
gleiche Regeln wie `rechteVon`) plus Admins aus den Cognito-Rollen. Verschickt werden sie vom Mail-Abruf-Job
(siehe [privatpartys.md](./privatpartys.md)), Dedupe-Schlüssel ist die `Message-ID`. Die Nachricht beim Event aus der Umfrage ist `umfrage.termin` (alle Mitglieder
sind im Kreis der Umfrage).

## Feedback

Bereich „Feedback“ (`packages/api/src/feedbackBenachrichtigungen.ts`, Details in [feedback.md](./feedback.md)). Verschickt wird sofort im
Request (`bestEffort`, kein Job), Link `/app/feedback/<id>`, alle Arten `standardAktiv`. Die Einstellungsseite zeigt alle drei Arten, auch
Personen ohne das Recht. Empfänger (ohne die handelnde Person, dedupliziert; `mitgliederMitRecht` liefert die Inhaber:innen von
`feedback:verwalten`):

- `feedback.neu`: neues Feedback, an alle mit `feedback:verwalten`, außer die Ersteller:in. Titel „Neues Feedback: <Titel>“.
- `feedback.kommentar`: neuer Kommentar, an alle mit `feedback:verwalten` und die Ersteller:in. Titel „Kommentar zu „<Titel>““, Text mit Username und gekürztem Kommentar.
- `feedback.status`: Abschluss oder Wiederöffnung durch eine andere Person, an die Ersteller:in. Titel „Feedback abgeschlossen“ bzw. „Feedback wieder geöffnet“, Text mit optionalem Kommentar.

## Schulungen

Bereich „Schulungen“ (`packages/api/src/schulungBenachrichtigungen.ts`, Details in [schulungen.md](./schulungen.md#push)):

- `schulungen.bestaetigen` (an, **nicht abschaltbar**): Bitte, die Teilnahme zu bestätigen, sofort nach Abschluss/Nachtrag an alle
  Aufgeführten und als tägliche Erinnerung ab 18 Uhr an den 4 Tagen danach, solange offen. Schlüssel
  `schulung-bestaetigen:<seq>:<sub>:<datum>`, Link `/app/schulungen`.
- `schulungen.unbestaetigt` (an): am 5. Tag ab 18 Uhr einmal an die Zuständigen der Schulung (ohne Zuständigkeit: Inhaber von
  `schulungen:verwalten`), wer noch offen ist. Schlüssel `schulung-offen:<seq>`, Link auf die Event-Seite.

Die Erinnerungen laufen als Job-Aufgabe `schulungen.erinnerungen` (`registriereAufgabe`, in `bootstrap.ts` registriert). Sie lädt alle
Termine der heute fälligen Einträge in einem Aufruf (`termineHolen`) und sendet gesammelt über `sendenAlle`.

## Todos

`packages/api/src/todoBenachrichtigungen.ts` (Job-Aufgabe `todo.erinnerungen`, in `bootstrap.ts` registriert): Bereich „Todos“, Art
`todo.frist` (`abschaltbar: false`, immer aktiv). Ab 09:00 Uhr Berliner Zeit bekommt jede Person, für die ein Todo noch offen ist und dessen
Deadline zwischen heute und heute + 2 Tagen liegt, die Nachricht „„Titel“ ist am Fr, 14.11. fällig.“ (Titel „Todo bald fällig“, öffnet
`/app/todos`). Auch ein erst kurz vor der Deadline angelegtes Todo wird erfasst. Dedupe-Schlüssel `todo.frist:<todoId>:<faelligAm>:<sub>`: einmal
je Todo, Deadline und Person; eine verschobene Deadline erinnert erneut. Überfällige offene Todos bekommen ab 09:00 täglich „„Titel“ ist seit n Tagen überfällig.“
(Titel „Todo überfällig“, Schlüssel `todo.frist.ueberfaellig:<todoId>:<datum>:<sub>`). Push kommt nur auf Geräten an, auf denen Benachrichtigungen aktiviert
sind.

## Geburtstage

`packages/api/src/geburtstagBenachrichtigungen.ts` (Job-Aufgabe, in `bootstrap.ts` registriert): Text „<Name> wird heute/morgen/in n
Tagen y Jahre alt.“, Dedupe-Schlüssel `geburtstag.erinnerung:<geburtstagsSub>:<datum>:<empfaengerSub>`. Die Empfänger werden
einmal pro Berlin-Tag berechnet (ab 09:00): Danach setzt die Aufgabe die Tagesmarke `geburtstag.erinnerung:tag:<datum>` und tut nichts
mehr; bei einem Sendefehler bleibt die Marke frei und der nächste Lauf versucht es erneut. Wer erst nach dem ersten Lauf Push oder
die Einstellung aktiviert, bekommt für diesen Tag nichts mehr. Keine Nachricht, wenn das Mitglied
seinen Geburtstag ausblendet (`geburtstag_im_kalender` aus), und nie an die Person selbst. Die Einstellung „Am Tag selbst“ ist `minuten` = 0.

## Kontingente

`packages/api/src/kontingentBenachrichtigungen.ts` (zwei Job-Aufgaben, in `bootstrap.ts` registriert), Details in [kontingente.md](./kontingente.md#benachrichtigungen).

- `kontingente.abschliessen`: je Event zwei Stufen, `ende` ab Event-Ende und `folgetag` ab 12:00 Berlin am Tag nach dem letzten Event-Tag
  (`abschlussStufe`); `folgetag` ersetzt `ende`, danach nichts mehr. Schlüssel `kontingente.abschliessen:<eventId>:<ende>:<stufe>`.
  Empfänger: Mitglieder der Schicht(en) mit dem spätesten Ende plus die verantwortliche Person; nur wenn ein Kontingent des Events offen ist.
  Ist nichts offen, wird der Schlüssel trotzdem belegt, damit spätere Läufe das Event nicht erneut abfragen.
- `kontingente.finanzen`: ab 9:00 einmal pro Berlin-Tag (Tagesmarke `kontingente.finanzen:tag:<datum>`) ein Push an `finanzen:buchen`,
  nur über noch nicht gemeldete Kontingente (Marker `kontingente.finanzen:<kontingentId>:offen` bzw. `…:rechnung:<abschlussId>`).
  Marker werden auch ohne erreichtes Gerät belegt (wie Geburtstage). `versand-aufraeumen` löscht Marker nach 90 Tagen: Ein Kontingent,
  das so lange offen bzw. ohne Rechnungsentwurf bleibt, wird dann noch einmal gemeldet.

## Web

`public/sw.js` (Scope `/app/`, in `main.tsx` nur in Produktions-Builds registriert) zeigt Nachrichten an und öffnet
bei Klick die App (`url` der Nachricht). `deploy-env.yml` lädt `sw.js` mit `Cache-Control: no-cache` hoch.
`pushGeraet.ts` (Browser-API) und der Hook `usePushGeraet` steuern Aktivieren/Deaktivieren je Gerät.

- Seite `pages/BenachrichtigungenPage.tsx`: Gerät aktivieren/deaktivieren, Button „Testbenachrichtigung senden“ (zeigt
  Erfolg, „Kein Gerät aktiviert“ oder Fehler), Schalter/Minuten je Art.
- Dialog nach dem Login (`PushAbfrage.tsx`, einmal in `App.tsx`): erscheint, wenn das Profil-Gate bestanden ist, auf
  diesem Gerät kein Push aktiv ist, die Erlaubnis nicht blockiert ist und nicht entschieden wurde. „Aktivieren“ fragt die
  Erlaubnis direkt im Klick (iOS braucht die Nutzergeste), „Später“ merkt sich das nur für die Sitzung
  (`sessionStorage`), „Nein danke“ dauerhaft (`localStorage`, `c4.push.nein`). Auf iOS außerhalb des Home-Bildschirm-Modus
  erscheint stattdessen der Hinweis „Zum Home-Bildschirm hinzufügen“ („Verstanden“ = Entscheidung). Nicht auf
  `/benachrichtigungen` selbst.

### Abgleich Gerät und Server

Das Browser-Abo kann den Server überleben (Datenbank zurückgesetzt, Abo nach 410 gelöscht, neue VAPID-Schlüssel). Darum:

- Einmal pro App-Start (nach dem Profil-Gate, `usePushAbgleichBeimStart`): gibt es lokal ein Abo und ist die Erlaubnis
  erteilt, wird der Server-Schlüssel mit `applicationServerKey` des Abos verglichen (`gleicherSchluessel`). Gleich: Abo
  erneut per `POST` senden (Upsert). Anders: altes Abo löschen, mit neuem Schlüssel abonnieren, senden. Scheitert das
  (z. B. iOS verlangt eine Geste), bleibt das Gerät ohne Abo und der Status zeigt „nicht aktiv“. Fehler werden nur geloggt.
- Der Status „aktiv“ gilt nur, wenn lokales Abo **und** Server-Eintrag (`/push/abos/status`) existieren.
- „Testbenachrichtigung senden“: meldet der Server 0 Geräte, obwohl lokal ein Abo existiert, läuft der Abgleich und der
  Test wird einmal wiederholt.

## iOS

Push geht auf iPhone/iPad erst ab iOS 16.4 und nur, wenn C4 über „Zum Home-Bildschirm“ hinzugefügt und von dort
geöffnet wurde. Die Seite „Benachrichtigungen“ und der Dialog zeigen dazu einen Hinweis. Ist Benachrichtigungen im Browser blockiert, muss das in den
Browser-/Geräteeinstellungen wieder erlaubt werden.

## Kosten und Betrieb

≈ 0 €: EventBridge Scheduler alle 5 Minuten ≈ 8.600 Aufrufe/Monat (Free Tier), Push-Dienste der Browser sind kostenlos.

Kostentreiber ist Aurora DSQL (DPU je Statement): Der Job läuft auch im Leerlauf 288-mal am Tag. Gemessen auf dev
(7.12.2026, 21 Uhr, viele offene Schulungs-Bestätigungen und Todos): vorher 670 Statements je Lauf (Schulungen 513, Todos 131),
nach dem Umbau auf `sendenAlle` und Sammelabfragen 39, im Folgelauf 32 (messen: `pnpm db:statements push`, `datenbank.md`). Neue Aufgaben deshalb: keine Abfrage pro Eintrag in einer
Schleife, sondern gesammelt laden (z. B. `termineHolen(ids)`) und über `sendenAlle` senden. Aufgaben mit langem Intervall
merken sich ihren letzten Lauf im Prozess (`onedrive.token` höchstens stündlich; `bilder.freigaben` überspringt den Abgleich,
solange sich der Ordner-Snapshot seit dem letzten vollständigen Lauf nicht geändert hat).
Vor dem ersten Deploy einmal `infra/bootstrap` neu anwenden (`scheduler:*` für die Deploy-Rolle).

## Schlüssel-Anfragen: stündliche Wiederholung

Aufgabe `schluessel.anfragen` (`registriereSchluesselAufgaben` in `bootstrap.ts`, Code in
`schluesselBenachrichtigungen.ts`) läuft im 5-Minuten-Job. Sie sendet `schluessel.bedarf` bzw. `schluessel.abgabe` erneut an
alle, die noch **nicht** geantwortet haben, solange die Anfrage `offen` ist, ihr Tag (und ein `bis` am heutigen Tag) nicht
vorbei ist und nicht alle Angefragten abgelehnt haben. Höchstens einmal pro Stunde (`schluessel_anfragen.erinnert`),
nicht zwischen 22 und 8 Uhr Berlin. Kein Dedupe-Schlüssel; der Zeitstempel in der Zeile ersetzt ihn. Gelesen werden nur offene
Anfragen ab heute, deren letzte Erinnerung lang genug her ist (`offeneFuerErinnerung`, Filter in SQL).
