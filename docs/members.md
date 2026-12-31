# Mitglieder

Ein Mitglied ist eine Person mit einem Cognito-Konto **und** einer Profilzeile in der Datenbank.
Cognito verwaltet die Anmeldedaten (Username, E-Mail, Passwort), die Datenbank alles andere.

## Überblick

Ein Mitglied ist eine Person mit einem Cognito-Konto und einer Profilzeile in der Datenbank; Cognito verwaltet Username, E-Mail und Passwort, die Datenbank alles andere. Der Status ist aus `mitglied_status_verlauf` abgeleitet, die Rechte werden bei jedem Request aus Status, Gruppen und aktuellen Posten neu berechnet. Server-Code in `packages/api/src/mitglieder.ts`; die Seite beschreibt auch Kontaktkanäle, Profilbilder und Deaktivierung.

Abschnitte: Invarianten, Dateien, Datenmodell, Was andere Mitglieder sehen, Statuswechsel, Status-Historie, Mitglieder anlegen, Rechte, Accounts deaktivieren, Gegenderte Texte, Kontaktkanäle, Benachrichtigungen im Profil, Ungespeicherte Änderungen, Profilbilder, Username und URLs, E-Mail ändern, Anmeldung (Code, Passwort, Passkey), Seiten und API, Datenbank zurücksetzen (nur dev)

## Invarianten

- `mitglieder.status` ist **abgeleitet** aus `mitglied_status_verlauf` (jüngster Eintrag, `statusAbgleichen` in `packages/api/src/mitglieder.ts`);
  geändert wird der Verlauf, nie die Spalte allein.
- Username und E-Mail liegen nur in Cognito, nie in der Datenbank. Die Mitgliederliste ist die Vereinigung aus Profilzeilen und aktivierten
  Cognito-Konten (Username gesetzt); eine Selbstregistrierung gibt es nicht.
- Die Rechte werden bei jedem Request neu berechnet (Status ∪ Gruppen ∪ Rechte der aktuellen Posten ∪ wirksame Überlassungen); ohne Profilzeile gilt `anwaerter`. Status und Posten kommen dabei aus der Datenbank, die Gruppen aus dem Access-Token (bis zu 60 Minuten alt, siehe [querschnitt.md](./querschnitt.md#auth-modell)).
- `deaktiviert_am` ist die Wahrheit über einen deaktivierten Account (403 auf jeder Route); sein Status und seine Historie sind gesperrt (409),
  neue Einträge für ihn (Dienst, Trichter, Schlüsselübergabe …) lehnt die API mit 400 ab. Das eigene Konto lässt sich nicht deaktivieren
  und die eigene Admin-Rolle nicht entziehen.
- Der Status-Verlauf hat nie zwei Einträge mit demselben Datum (409) und verliert nie seinen letzten Eintrag (400); Daten liegen nicht in der Zukunft.
- **Jedes** Mitglied mit `mitglieder:lesen` (alle Status) sieht alle Profilfelder aller Mitglieder (siehe
  [Was andere Mitglieder sehen](#was-andere-mitglieder-sehen)). Neue Profilfelder sind damit automatisch für alle sichtbar, solange man das nicht ändert.
- Profilbild-Keys müssen unter `profilbilder/<eigene sub>/` liegen; wer WhatsApp, Signal oder Telegram wählt, braucht eine lesbare Telefonnummer.

## Dateien

| Bereich | Dateien                                                                                                                                                                                                                                                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API     | `packages/api/src/mitglieder.ts` (Store, Status-Verlauf), `admin.ts` (Cognito-Verwaltung), `auth.ts` (Rechte, Deaktivierung), `profilbilder.ts`, `emailaenderung.ts`, `passwortaenderung.ts`; Routen in `routes/me.ts`, `routes/mitglieder.ts`, `routes/admin.ts`, `alsMitglied` in `routes/kontext.ts` |
| Shared  | `packages/shared/src/roles.ts` (Rechte), `status.ts`, `statusVerlauf.ts`, `kontakt.ts` (Kanäle, Telefon, vCard)                                                                                                                                                                                         |
| Web     | Seiten `pages/MitgliederPage.tsx`, `MitgliedPage.tsx`, `ProfilPage.tsx`, `PasswortAendern.tsx`; `auth.tsx`, `StatusAnzeige.tsx` (`StatusName`), `KontaktkanalIcons.tsx`, `vcard.ts`, `i18n.ts`                                                                                                          |
| Tests   | `packages/shared/src/status.test.ts`, `statusVerlauf.test.ts`, `kontakt.test.ts`, `roles.test.ts`; `packages/api/src/mitglieder.test.ts`, `profilbilder.test.ts`                                                                                                                                        |

## Datenmodell

Tabelle `mitglieder`, Schlüssel ist die Cognito-`sub` (Migrationen `0002`–`0005`). Aurora DSQL erlaubt
pro Migration nur ein DDL-Statement und kein `ALTER ... SET NOT NULL`. Fremdschlüssel sind erlaubt. Später
hinzugefügte Spalten sind deshalb nullable.

| Spalte                             | Hinweise                                                                                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `vorname`, `nachname`              | Pflicht (bei eingeladenen Mitgliedern leer, bis sie ihr Profil ausfüllen).                                                                                               |
| `status`                           | `anwaerter` (Standard), `mitglied`, `em`, `extern`. Nur Admins ändern ihn.                                                                                               |
| `anrede`                           | `maennlich`, `weiblich`, `neutral`; null gilt als neutral.                                                                                                               |
| `adresse`, `telefon`, `ueber_mich` | Optionaler Freitext.                                                                                                                                                     |
| `kontaktkanaele`                   | Kommaseparierte Kanäle, z. B. `whatsapp,mail` (siehe unten).                                                                                                             |
| `discord_name`                     | Discord-Username, nur zur Anzeige.                                                                                                                                       |
| `profilbild_key`                   | S3-Key des großen Bildes; null ohne Bild.                                                                                                                                |
| `geburtsdatum`                     | Optional, `YYYY-MM-DD` (Migration `0071`); nicht in der Zukunft, nicht vor 1900.                                                                                         |
| `geburtstag_im_kalender`           | Boolean, null = an (Migration `0072`). Aus: nicht im Kalender, keine Erinnerung.                                                                                         |
| `wohnheim`                         | Boolean, null = nein (Migration `0130`). Wer „Ich wohne im Wohnheim“ setzt, wird gefragt, wenn jemand einen Schlüssel abgeben möchte ([schluessel.md](./schluessel.md)). |
| `deaktiviert_am`                   | Zeitstempel, null = aktiv (Migration `0097`), siehe „Accounts deaktivieren“.                                                                                             |

**Weitere Tabellen:** `mitglied_status_verlauf` (siehe „Status-Historie“) und `vcard_tokens` (Migrationen `0118`, `0119`; `mitglied_sub` als Schlüssel,
`token_hash`, `ablauf`, `erstellt`: der kurzlebige Token für die vCard-Links, siehe „Kontaktkanäle“).

## Was andere Mitglieder sehen

`GET /api/mitglieder` und `GET /api/mitglieder/:kennung` (Recht `mitglieder:lesen`, das **alle** Status haben) liefern für jedes Mitglied denselben
Datensatz (`alsMitglied` in `packages/api/src/routes/kontext.ts`): Vorname, Nachname, Anrede, Username, **E-Mail**, **Adresse**, **Telefon**, Über mich,
Kontaktkanäle, Discord-Name, Profilbild-URLs (klein und groß), **Geburtsdatum**, `geburtstagImKalender`, `wohnheim`, Status, `deaktiviert`, `aktiviert` und die aktuellen Posten.
Das ist die **geltende Regel**, nicht ein Versehen: Es gibt keine Freigabe pro Feld und keine Einschränkung nach Status (beim Geburtsdatum
steht im Code ausdrücklich „Always visible“). Ausnahmen: `rollen` bekommen nur Admins (`users:manage`), und Deaktivierte stehen nur auf Anfrage (`?deaktivierte=1`, Admins) in der
Liste (die Detailroute liefert sie weiter). Wer ein neues Profilfeld ergänzt, gibt es damit allen Mitgliedern frei; soll es privat bleiben, muss `alsMitglied` es
für Nicht-Admins weglassen.

**Wohnheim:** Schalter im Profil (`/profil`), `PUT /api/me/mitglied` sendet wie alle Felder auch `wohnheim`.

**Geburtstag:** Im Profil (`/profil`, `DatumFeld` + Schalter „Geburtstag im Kalender anzeigen“, ohne Datum
deaktiviert) pflegbar. `PUT /api/me/mitglied` muss immer beide Felder senden, sonst werden sie zurückgesetzt. Andere
Mitglieder bekommen `geburtsdatum` immer (Profil und Detailseite zeigen „Geburtstag“, sobald gesetzt);
`geburtstag_im_kalender` steuert nur Kalender und Erinnerung. Drei Stufen: kein Datum / nur im Profil / Profil, Kalender
und Erinnerung. Kalender und Erinnerung:
`docs/kalender.md`, `docs/benachrichtigungen.md`.

**Username** (Cognito `preferred_username`) und **E-Mail** kommen aus Cognito und werden nicht
gespeichert. Die Mitgliederliste ist die Vereinigung aller Profilzeilen und aller aktivierten
Cognito-Konten. Mitglieder, die ihre Aktivierung noch nicht abgeschlossen haben oder noch keine Zeile
haben, erscheinen also ebenfalls.

## Statuswechsel

Üblich ist Anwärter:in → Mitglied → EM, Schritt für Schritt. Zu Externe:r kann man jederzeit wechseln, und Externe
können als Anwärter:in einsteigen (`statusUebergangUeblich` in `packages/shared/src/status.ts`). Jeder andere Wechsel
(Stufe übersprungen, zurück) ist erlaubt, aber das Statusfeld fragt vorher mit einer Warnung nach. Das API prüft die
Reihenfolge nicht.

Statuswechsel und Einladungen entstehen auch aus **Protokollen**: Beim Abschließen laden Anwärter:in-Bausteine ein (Konto plus
Profil als Anwärter:in), Aufnahme und Austritt (früher Neues EM) setzen den Status (`mitglied`, `em` bzw. `extern`), jeweils ab dem Sitzungsdatum (liegt es in der Zukunft, ab heute).
Das läuft mit dem Recht `protokolle:schreiben`, ohne `users:manage`; siehe [protokolle/aktionen.md](./protokolle/aktionen.md).

## Status-Historie

Jeder Statuswechsel steht mit Datum in der Tabelle `mitglied_status_verlauf` (Migrationen `0098`–`0100`; Code in
`packages/shared/src/statusVerlauf.ts`). Die Spalte `mitglieder.status` ist davon **abgeleitet**: Sie zeigt den jüngsten
Eintrag und wird bei jeder Änderung des Verlaufs nachgezogen.

- **Altbestand:** Die Migration legt für jedes Mitglied einen Eintrag mit dem bisherigen Status ohne Datum an. Das Datum
  ist unbekannt und erscheint als „seit ?“; Admins können es nachtragen.
- **Anzeige:** Auf der Detailseite (und im eigenen Profil) zeigt „Status-Historie“ eine Timeline („ab 09.10.2012“ + Status)
  und die **Dauer der Mitgliedschaft**: alle Tage mit Status „Mitglied“ bis heute bzw. bis zur Deaktivierung (Zeiträume
  ohne Datum zählen nicht, „1 Tag“ im Singular). Der Link „Im Zeitstrahl ansehen“ öffnet [die Historie](./historie.md).
- **Bearbeiten (Admins, `users:manage`):** Je Eintrag Bearbeiten und Löschen, dazu „Eintrag hinzufügen“ (Status, Datum
  Pflicht und nicht in der Zukunft). Bei deaktivierten Accounts ist die Historie gesperrt (409). Das API lehnt ein
  doppeltes Datum ab (409) sowie das Löschen des letzten Eintrags (400).
- **Statusfeld:** Nach der Wahl eines neuen Status fragt der Dialog „Status ändern“ nach dem Datum „Ab“ (Standard heute)
  und zeigt dort auch die Warnung bei ungewöhnlichen Wechseln. Gibt es an dem Tag schon einen Eintrag, ersetzt der neue
  Status ihn (kein 409, anders als „Eintrag hinzufügen“); das gilt auch für Protokoll-Aktionen.
- **Keine Zukunft:** Kein Eintrag beginnt nach heute, daher ist der jüngste Eintrag immer der aktuelle Status. Die Routen
  prüfen das, Protokoll-Aktionen nehmen bei einer künftigen Sitzung heute, und der Store wirft als letzte Absicherung.

## Mitglieder anlegen

Ein Admin lädt ein Mitglied per E-Mail ein (`POST /api/admin/users`). Dabei entstehen das Cognito-Konto
**und** die Profilzeile mit dem gewählten Anfangsstatus. Beim ersten Login wird das Mitglied auf
`/profil` geleitet, bis Username und Name gesetzt sind. Eine Selbstregistrierung gibt es nicht.
Sobald das neue Mitglied zum ersten Mal seinen Username speichert (die Profilseite speichert vorher das Profil, die
Nachricht nennt also den aktuellen Namen), bekommen alle anderen aktiven Mitglieder
einmalig die nicht abschaltbare Push-Benachrichtigung `mitglieder.aktiviert` („Neues Mitglied“, siehe
[benachrichtigungen.md](./benachrichtigungen.md)).

Die Einladung enthält kein Passwort: `AdminCreateUser` läuft ohne `TemporaryPassword`, das Konto ist sofort `CONFIRMED`. Die Mail
(Absender `C4 <no-reply@c4-leipzig.de>` über SES) enthält nur den Link „Zur App“; die Anmeldung siehe
[Anmeldung](#anmeldung-code-passwort-passkey). „Aktiviert“ heißt `preferred_username` gesetzt (Username bei der ersten Anmeldung
im Profil gewählt), nicht der Cognito-Status.

## Rechte

Die effektiven Rechte berechnet das API bei jedem Request (`packages/shared/src/roles.ts`,
`packages/api/src/auth.ts`):

```
Rechte = STATUS_PERMISSIONS[Status]  ∪  ROLE_PERMISSIONS[Cognito-Gruppen]  ∪  Rechte der aktuellen Posten  ∪  wirksame Überlassungen
```

Berechnet wird das in `effektiveRechte(sub)` (`packages/api/src/routes/kontext.ts`); es gilt auch für vCard-Link und Kalender-Feed.
Für Requests wird das Ergebnis 30 s je Lambda-Instanz zwischengespeichert ([querschnitt.md](./querschnitt.md#rechteberechnung)).
`mitgliederMitRecht` vereinigt die Empfänger:innen wirksamer Überlassungen (Privatparty-Benachrichtigungen, Finanzexport, Finanzen).

- Der `status` kommt aus der Profilzeile. Ohne Zeile gilt `anwaerter`.
- Die einzige Cognito-Gruppe ist `admin` (`users:manage`). Alles andere folgt aus dem Status.
- Die Web-App liest das Ergebnis von `GET /api/me` (`can()` in `auth.tsx`). Die Gruppen aus dem
  Token werden für die Oberfläche nicht verwendet.
- **Externe** (`extern`) haben vorerst dieselben Rechte wie Anwärter:innen (eigene Liste in `STATUS_PERMISSIONS`, damit sie sich später ändern lässt).
- Welche Rechte ein Status, die Gruppe `admin` und ein Posten vergeben können, steht in `packages/shared/src/roles.ts` (`PERMISSIONS`,
  `STATUS_PERMISSIONS`, `ROLE_PERMISSIONS`, `POSTEN_RECHTE`). Aktuell bekommen alle Status dieselben Lese- und Buchungsrechte; sobald Features
  unterschiedliche Rechte brauchen, trägt man sie in `STATUS_PERMISSIONS` ein. Die Verwaltungsrechte haben nur Admins und Posten; sie sind bei den
  Features beschrieben: [waren.md](./waren.md), [inventar.md](./inventar.md), [kalender.md](./kalender.md), [schluessel.md](./schluessel.md),
  [umfragen.md](./umfragen.md), [trichter.md](./trichter.md), [protokolle.md](./protokolle.md), [privatpartys.md](./privatpartys.md), [feedback.md](./feedback.md), [anleitungen.md](./anleitungen.md#rechte) (`anleitungen:lesen` für alle Status, `anleitungen:schreiben` für Anwärter:innen, Mitglieder und EMs, nicht für Externe; auch über Posten vergebbar).
- Zusätzliche Rechte kommen über Posten: Wer einen Posten aktuell innehat, erhält dessen Rechte
  (siehe [posten.md](./posten.md)).
- **Überlassungen** sind die vierte Quelle: Einzelne Rechte, die ein Mitglied von einem Posten oder direkt von `rechte:vergeben`
  bekommt, optional befristet (siehe [posten.md](./posten.md#rechte-überlassen)). Sie stehen auf `/profil` („Mir überlassene Rechte“,
  mit „Zurückgeben“) und in `/mitglieder/<name>` (Vergabe, Ändern, Beenden).
- **`rechte:vergeben`** steuert die direkte Vergabe und die Verwaltung fremder Überlassungen. Es haben Admins und die Vorstandsposten
  `vorstandsvorsitz`, `stellvertretender-vorstandsvorsitz` und `buchhaltung` (Migration `0287`). Die Labels aller Rechte
  (`PERMISSION_LABELS`) liegen in `@c4/shared` und werden von `packages/web/src/i18n.ts` re-exportiert.
- Web: `rechteNeuLaden()` in `auth.tsx` lädt nach Mutationen `/api/me` neu.

## Accounts deaktivieren

Admins (`users:manage`) können Accounts deaktivieren und wieder aktivieren (Detailseite `/mitglieder/<name>`, Buttons
„Account deaktivieren“ / „Account wieder aktivieren“). Das eigene Konto lässt sich nicht deaktivieren (400).

- **Wahrheit ist die Spalte `deaktiviert_am`.** Das API prüft sie bei jedem Request, denn Cognito-Access-Tokens bleiben bis zu
  1 h gültig. Ein deaktivierter Account bekommt auf jeder Route 403 `{ error, deaktiviert: true }`; die Web-App zeigt dann
  statt der App die Seite „Account deaktiviert“ (`DeaktiviertSeite`, nur „Abmelden“).
- Zusätzlich wird der Cognito-Nutzer deaktiviert (`AdminDisableUser`) und überall abgemeldet (`AdminUserGlobalSignOut`);
  Aktivieren ruft `AdminEnableUser`.
- Der **Status** eines deaktivierten Accounts ist eingefroren: `PUT /api/admin/mitglieder/:sub/status` antwortet mit 409,
  das Statusfeld ist gesperrt, bis der Account wieder aktiv ist.
- **Herausgefiltert** werden Deaktivierte aus der Mitgliederliste (außer `?deaktivierte=1` für Admins, Schalter „Deaktivierte
  anzeigen“, ausgegraut mit Badge „Deaktiviert“), allen Auswahlfeldern, den Personenkreisen (Kalender, Umfragen), den
  Pushes und den Geburtstagen. `GET /api/mitglieder/:kennung` liefert sie weiter, damit Links aus der Historie funktionieren.
- Alte Einträge (Dienste, Trichter, Verlauf, Umfragen) behalten den Namen.
- Der Bestätigungsdialog lädt die Vorschau und listet „Noch offen“: künftige Dienste, Posten, gehaltene Schlüssel und offene Buch-Salden (Link zur Seite unter Finanzen).
  **Automatisch ändert sich nichts**; die Admins räumen das selbst auf.
- Neue Einträge für Deaktivierte (Dienst, Trichter-Teilnahme, Schlüsselübergabe) lehnt das API mit 400 ab.

## Gegenderte Texte

Texte, die eine Person bezeichnen (Status, Rollen), gibt es in männlicher, weiblicher und neutraler
Form (`Gegendert` in `packages/web/src/i18n.ts`). Man wählt die Form mit
`labelFuer(labels, value, anrede)` und nimmt die `anrede` der Person, über die der Text spricht.

## Kontaktkanäle

Kanäle: WhatsApp, Telegram, Signal, Discord, Mail. Überall als Icons dargestellt (ausgegraut, wenn
nicht gewählt). Im Profil werden sie über Toggle-Buttons bearbeitet. Gewählte Kanäle verlinken auf die
App:

| Kanal    | Link                             | Quelle           |
| -------- | -------------------------------- | ---------------- |
| WhatsApp | `https://wa.me/<nummer>`         | Telefonnummer    |
| Signal   | `https://signal.me/#p/+<nummer>` | Telefonnummer    |
| Telegram | `https://t.me/+<nummer>`         | Telefonnummer    |
| Mail     | `mailto:<adresse>`               | E-Mail (Cognito) |
| Discord  | kein Link (Name nur angezeigt)   | `discord_name`   |

Die Telefonnummer ist Freitext und wird mit `telefonNormalisieren` umgewandelt (bei führender `0`
gilt `+49`, nicht lesbare Nummern ergeben keinen Link). Code: `packages/shared/src/kontakt.ts`.

Wer WhatsApp, Signal oder Telegram wählt, muss im Profil eine lesbare Telefonnummer angeben (Schema
`mitgliedAktualisierenSchema`, gilt auch im API: `PUT /api/me/mitglied` → 400). Bestehende Daten ohne
Nummer bleiben, die Prüfung greift beim nächsten Speichern.

**Als Kontakt speichern:** Auf der Detailseite (Button „Als Kontakt speichern“) und in der Mitgliederliste (Icon nach den
Kanal-Icons, in Karten und Tabelle) öffnet ein Link die vCard 3.0 des Mitglieds, sodass Handy-Kontakte-Apps „Neuer Kontakt“
anbieten (iOS öffnet Blob-Downloads der PWA nicht, deshalb eine echte URL). Nicht für deaktivierte Mitglieder und nicht für den eigenen Eintrag.

- `POST /api/me/vcard-token` (`mitglieder:lesen`) erzeugt einen Token für den Betrachter (24 h gültig, ersetzt den alten;
  Tabelle `vcard_tokens`, nur der SHA-256-Hash wird gespeichert). Der Hook `useVcardToken()` (`packages/web/src/vcard.ts`)
  holt ihn und erneuert ihn vor dem Ablauf; solange er fehlt, gibt es kein Icon bzw. der Button ist deaktiviert.
- `GET /api/vcard/:token/<username oder sub>.vcf` ist **öffentlich** (eigene API-Gateway-Route ohne Authorizer, Muster wie
  `GET /api/kalender/feed/:token`). Unbekannter oder abgelaufener Token, deaktivierter Token-Inhaber (oder ohne
  `mitglieder:lesen`) und deaktivierte oder unbekannte Mitglieder ergeben 404. Antwort: `Content-Type: text/vcard`,
  `Content-Disposition: inline`, `Cache-Control: no-store`.
- Inhalt (`vcardErstellen`, `packages/shared/src/kontakt.ts`): Name, Username (Nickname), Organisation C4, Telefon
  (normalisiert), E-Mail, Geburtstag, Adresse, Discord-Name (Notiz) und das kleine Profilbild (serverseitig über
  `Profilbilder.lesen`, bei Fehlern ohne Foto).

Discord lässt sich nicht über den Username verlinken. Ein Bot auf dem Vereinsserver könnte Namen in
User-IDs auflösen (`GET /guilds/{id}/members/search`). Das ist nicht gebaut und braucht ein Bot-Token
sowie den Server Members Intent.

## Benachrichtigungen im Profil

Die Profilseite enthält keine Benachrichtigungs-Einstellungen mehr. Sie liegen auf der eigenen Seite
`/benachrichtigungen` (Profilmenü, Eintrag „Benachrichtigungen“); siehe [benachrichtigungen.md](./benachrichtigungen.md).
Nur Admins (`users:manage`; die API liefert `pushGeraete` sonst nicht) sehen in der Mitgliederliste (Badge „Keine
Benachrichtigungen“, Filter „Benachrichtigungen“) und auf der Mitgliedsseite, ob Push auf mindestens einem Gerät aktiv ist.

## Ungespeicherte Änderungen

Das Profilformular merkt sich die zuletzt geladenen/gespeicherten Werte. Weicht es davon ab, fragt ein Dialog
„Änderungen verwerfen?“ („Verwerfen“ / „Weiter bearbeiten“) bei jeder Navigation (Menü, Links, Zurück), und der Browser
warnt beim Schließen/Neuladen. Nach dem Speichern (auch beim Wechsel des Benutzernamens) ist das Formular nicht mehr
„dirty“. Dafür läuft die App mit `createBrowserRouter` + `RouterProvider` (`useBlocker`).

## Profilbilder

Das Bild wird im Profil gewählt und im Browser auf ein Quadrat zugeschnitten (`react-easy-crop`).
Zwei Dateien gehen per Presigned URL direkt nach S3:

- **groß:** der gewählte Ausschnitt in voller Auflösung (PNG bleibt PNG, sonst JPEG mit 95 %), bis
  20 MB. Wird nur im vergrößerten Overlay der Detailseite gezeigt.
- **klein:** der Ausschnitt mit höchstens 256 px (JPEG), Key = Key des großen Bildes mit `-klein.jpg`.
  Wird überall sonst gezeigt.

Gespeichert wird nur `profilbild_key` (groß), der kleine Key wird abgeleitet (`kleinKey`). Beim Ersetzen
oder Entfernen werden beide Dateien gelöscht. Keys müssen unter `profilbilder/<eigene sub>/` liegen.

## Username und URLs

Der Username wird auf der Profilseite gewählt (Cognito-Alias, eindeutig, 3–64 Zeichen aus
`A-Za-z0-9._-`, darf nicht wie eine UUID aussehen). Die Detailseite liegt unter
`/mitglieder/<username>`. Wo ein Mitglied in anderen Seiten (Posten, Verlauf, Ausleihen) erwähnt wird, steht sein Username, fett in der Statusfarbe (`StatusName`) und möglichst verlinkt (`mitgliedLink`); nur ohne Username erscheint „Vorname Nachname“, ohne beides „Ohne Namen“ (in der Liste davor die E-Mail-Adresse). Mitglieder ohne Username sind über ihre `sub` erreichbar. Ändert man auf der
eigenen Detailseite den Username, zieht die URL mit.

## E-Mail ändern

`PUT /api/me/email` startet die Änderung mit dem Access-Token des Nutzers (Cognito
`UpdateUserAttributes`), `POST /api/me/email/bestaetigen` bestätigt den per E-Mail gesendeten Code.
Dafür braucht es den Scope `aws.cognito.signin.user.admin`. Wer sich vor dessen Einführung angemeldet
hat, muss sich neu anmelden.

## Anmeldung (Code, Passwort, Passkey)

Die Anmeldung läuft im Cognito Managed Login (v2, deutsch über `lang=de`): E-Mail-Adresse plus Code per Mail (`EMAIL_OTP`),
alternativ Passwort oder Passkey (`allowed_first_auth_factors` PASSWORD, EMAIL_OTP, WEB_AUTHN). Den Text der Code-Mail setzt
`email_mfa_configuration` (dafür steht MFA auf `OPTIONAL`; die App bietet kein MFA an). Mails gehen über die SES-Identität
`c4-leipzig.de` (`infra/bootstrap`, Pool-Konfiguration in `infra/modules/app`).

Im Profil (`/profil`, Abschnitt „Anmeldung“): E-Mail ändern (s. o.), „Passwort festlegen oder ändern“ und „Passkey hinzufügen“.
`PUT /api/me/passwort` (`passwortaenderung.ts`, UI `PasswortAendern.tsx`) nimmt `{ aktuellesPasswort?, neuesPasswort }`; das aktuelle
Passwort bleibt leer, solange noch keins existiert. Fehler: 400 falsches Passwort oder Regelverstoß, 403 erneute Anmeldung nötig,
429 zu viele Versuche. „Passkey hinzufügen“ ist ein Link auf die Managed-Login-Seite
`https://<cognitoDomain>/passkeys/add?client_id=…&redirect_uri=<origin>/app/profil` (nur angemeldet; `/app/profil` steht deshalb in den Callback-URLs).
Der Passkey steht im Profil vor dem Passwort und zeigt „Du hast N Passkeys“. `GET /api/me/passkeys` (`passkeys.ts`, `ListWebAuthnCredentials` mit dem
Access-Token) liefert `{ anzahl }` (nur die erste Seite). Hat ein Mitglied keinen Passkey, fragt `PasskeyAbfrage.tsx` nach der Anmeldung einmal
„Passkey einrichten?“ (Details: `docs/ui-bausteine.md`, „Erst-Abfragen nach der Anmeldung“).

## Seiten und API

| Seite                | Wer                | Zweck                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/profil`            | jedes Mitglied     | Eigenes Profil bearbeiten (auch Gate beim ersten Login)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/mitglieder`        | `mitglieder:lesen` | Übersicht „Anzahl je Status“ (ohne Deaktivierte), Liste (Kacheln auf dem Handy, sortierbare Tabelle ab `sm`) mit den aktuellen Posten als Links, ohne Berechtigungen; ein Klick auf eine Status-Kachel nimmt den Status in den Filter auf bzw. entfernt ihn (mehrere möglich, keiner = alle; gilt zusätzlich zur Suche und den übrigen Filtern, die Zahlen bleiben die Gesamtzahlen); Admins laden ein und kopieren über das Icon in der Kachel die E-Mail-Adressen der aktiven Mitglieder dieses Status, eine pro Zeile (für den Mailverteiler bei netcup; netcup hat dafür keine API) |
| `/mitglieder/<name>` | `mitglieder:lesen` | Detail; die eigene Seite ist bearbeitbar; Admins ändern Status, Rollen, Account und die Status-Historie                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/historie`          | `mitglieder:lesen` | Zeitstrahl von Status und Posten, siehe [historie.md](./historie.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

| Route                                                                         | Hinweise                                                                                                                             |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `GET/PUT /api/me/mitglied`                                                    | Eigenes Profil                                                                                                                       |
| `PUT /api/me/username`, `PUT /api/me/email`, `POST /api/me/email/bestaetigen` | Über Cognito                                                                                                                         |
| `PUT /api/me/passwort`                                                        | Passwort festlegen oder ändern, siehe [Anmeldung](#anmeldung-code-passwort-passkey)                                                  |
| `POST /api/me/vcard-token`, `GET /api/vcard/:token/:datei`                    | vCard-Link; die GET-Route ist öffentlich (Token in der URL), 404 bei ungültigem Token                                                |
| `POST /api/me/profilbild`                                                     | Presigned Upload-URLs (groß und klein)                                                                                               |
| `GET /api/mitglieder`, `GET /api/mitglieder/:kennung`                         | `rollen` und `pushGeraete` (Anzahl Push-Geräte) nur für Admins; `posten` für alle; `?deaktivierte=1` (Admin) nimmt Deaktivierte dazu |
| `GET /api/admin/mitglieder/:sub/deaktivieren-vorschau`                        | Admin; offene Dienste, Posten, Schlüssel, Buch-Salden                                                                                |
| `PUT /api/admin/mitglieder/:sub/aktiv`                                        | Admin; Body `{ aktiv }`, 400 bei sich selbst                                                                                         |
| `PUT /api/admin/mitglieder/:sub/status`                                       | Admin; Body `{ status, ab? }` (`ab` Standard heute, nicht in der Zukunft)                                                            |
| `GET /api/mitglieder/:kennung/historie`                                       | `mitglieder:lesen`; Status-Verlauf, Besetzungen, `deaktiviertAm` (auch für Deaktivierte)                                             |
| `POST /api/admin/mitglieder/:sub/status-verlauf`                              | Admin; `{ status, ab }`, 201 mit dem Verlauf                                                                                         |
| `PUT/DELETE /api/admin/mitglieder/:sub/status-verlauf/:id`                    | Admin; 409 bei deaktiviertem Account oder doppeltem Datum, 400 beim letzten Eintrag                                                  |
| `PUT /api/admin/mitglieder/:sub/rollen`                                       | Admin; die eigene Admin-Rolle bleibt erhalten                                                                                        |
| `POST /api/admin/users`                                                       | Admin; Einladung samt Profilzeile                                                                                                    |
| `GET /api/rechte-ueberlassungen?mitglied=<sub>`                               | `mitglieder:lesen` oder eigene `sub`; Überlassungen an ein Mitglied (weitere Routen: [posten.md](./posten.md#rechte-überlassen))     |

Die Lambda braucht die Cognito-Berechtigungen aus `infra/modules/app/main.tf`, darunter
`ListUsersInGroup` für die Rollenspalte.

## Datenbank zurücksetzen (nur dev)

`pnpm db:reset` löscht alle Tabellen (braucht `CONFIRM_DB_RESET=yes`). Der Deploy-Workflow hat dafür
die Eingabe `reset_db`, die nur für `dev` funktioniert. Einzelne Migrationen zurückzunehmen steht in
[datenbank.md](./datenbank.md).
