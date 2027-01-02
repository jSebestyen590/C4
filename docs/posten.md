# Posten

Ein Posten ist eine Verantwortlichkeit im Verein (z. B. Kassenwart). Er hat einen Namen, eine
Beschreibung und beliebig viele **Besetzungen**: ein Mitglied mit Startdatum und optionalem Enddatum.

## Überblick

Ein Posten ist eine Verantwortlichkeit im Verein (z. B. Kassenwart) mit Namen, Beschreibung und beliebig vielen Besetzungen (Mitglied mit Startdatum und optionalem Enddatum). Posten können Rechte gewähren und archiviert werden; es gibt feste Vorstandsposten, und jeder Posten kann als „Vorstandsposten“ für Rechnungen markiert werden. Code in `packages/api/src/posten.ts`, Migrationen `0006`–`0009`.

Abschnitte: Datenmodell, Rechte (inkl. Rechte überlassen, Zuständigkeit für Schulungen), Seiten und API, Vorstandsposten

## Datenmodell

Migrationen `0006`–`0008` (Tabellen) und `0009` (Vorstandsposten), Code in `packages/api/src/posten.ts`.

| Tabelle              | Inhalt                                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `posten`             | `id`, `name`, `beschreibung`, `bezeichnung_maennlich/weiblich/neutral`, `vorstand` (Flag, null = false), `archiviert` |
| `posten_rechte`      | Rechte, die der Posten gewährt (`posten_id` → `posten`, `recht`)                                                      |
| `posten_besetzungen` | `posten_id` → `posten`, `mitglied_sub` → `mitglieder`, `start_datum`, `end_datum`                                     |

Weil `mitglied_sub` ein Fremdschlüssel ist, kann nur zugewiesen werden, wer schon eine Profilzeile
hat (sonst antwortet das API mit 400). Eingeladene Mitglieder bekommen ihre Zeile sofort.

**Bezeichnung:** Optional trägt ein Posten die Bezeichnung der Person, die ihn innehat, in drei Formen
(z. B. Chef / Chefin / Chef:in), nur alle drei oder keine. Mitgliederliste, Mitgliederseiten und
Profil zeigen statt des Postennamens die Form passend zur `anrede` des Mitglieds
(`bezeichnungFuer` in `packages/shared/src/posten.ts`); ohne Bezeichnung gilt der Name.

**Übergangszeit:** Die Rechte eines Postens gelten für jede Besetzung immer einen Monat vor dem Start bis einen Monat
nach dem Ende (`rechteZeitraum` in `packages/shared/src/datum.ts`, `rechteAktiv` in `posten.ts`), bei offenem Ende
unbefristet. Beispiel: Besetzung 01.01.–31.12.2026, Rechte 01.12.2025–31.01.2027. Ist der Zieltag im Zielmonat nicht
vorhanden, gilt der letzte Tag des Monats. Die Anzeige („aktuell besetzt“) und die Überschneidungsprüfung richten
sich allein nach Start und Ende; die Detailseite nennt den Rechtezeitraum je Besetzung.

**Aktuell besetzt** heißt: Posten nicht archiviert, `start_datum` ≤ heute und `end_datum` leer oder
≥ heute. „Heute“ ist der Kalendertag in Europe/Berlin (`heuteBerlin`).

## Rechte

- `posten:lesen` haben alle Status (`STATUS_PERMISSIONS`).
- `posten:bearbeiten` gewährt ein Posten über `posten_rechte`. Wer den Posten innerhalb der Übergangszeit seiner Besetzung innehat, erhält
  das Recht (`rechteVon` in `posten.ts`, bei jedem Request). Archivieren oder eine abgelaufene Übergangszeit entziehen es.
- Admins (Cognito-Gruppe `admin`) haben `posten:bearbeiten` immer und können so Posten anlegen, bearbeiten,
  archivieren und besetzen, auch ohne selbst einen Posten zu halten.
- Welche Rechte ein Posten gewährt, ändern nur Admins (`users:manage`) auf der Detailseite. Zur Wahl
  stehen die Rechte aus `POSTEN_RECHTE` (`packages/shared/src/roles.ts`: `users:manage`, `posten:bearbeiten`,
  `waren:verwalten`, `inventar:verwalten`, `events:verwalten`, `kalender:einrichten`, `schluessel:verwalten`, `umfragen:verwalten`, `trichter:verwalten`, `protokolle:schreiben`, `themen:verwalten`, `privatpartys:verwalten`, `finanzen:lesen`, `finanzen:buchen`, `finanzen:verwalten`, `finanzen:pruefen`, `schulungen:verwalten`, `feedback:verwalten`, `monitor:verwalten`); weitere Rechte
  trägt man dort ein.
- **Nur Posten mit eigenen Rechten:** Wer einen Posten besetzen will (`POST` und `PUT` einer Besetzung) oder einen archivierten
  Posten wieder aktiviert (`archiviert: false`), muss selbst alle Rechte halten, die der Posten gewährt, sonst 403
  („… gewährt Rechte, die du selbst nicht hast“). So kann sich niemand über einen Posten Rechte beschaffen, die er nicht hat.
  Besetzung löschen und archivieren bleiben mit `posten:bearbeiten` möglich. Admins halten alle Rechte.
- Das Ende einer bestehenden Besetzung lässt sich auch setzen, wenn das Mitglied inzwischen deaktiviert ist; ein anderes Mitglied
  einzusetzen, geht nur mit einem aktiven (400 sonst).
- Es gibt keine eigene Vorstandsrolle: Archivierte Posten sehen und wiederherstellen alle mit `posten:bearbeiten`.

### Zuständigkeit für Schulungen

Ein Posten kann für eine Schulung zuständig sein (Tabelle `schulung_zustaendigkeiten` mit Start- und Enddatum, Pflege auf der
Schulungsseite mit `schulungen:verwalten`). Zuständig ist, wer den Posten am jeweiligen Tag innerhalb der Übergangszeit hält
(`rechteAktiv`); das braucht kein Postenrecht und ist nicht `posten_rechte`. Details in [schulungen.md](./schulungen.md#rechte).

### Rechte überlassen

Eine vierte Rechtequelle (Tabelle `rechte_ueberlassungen`, Migrationen bis `0287`): einzelne Rechte, optional befristet, die ein Mitglied
einem anderen gibt. Wirksam wird sie bei jedem Request berechnet (`effektiveRechte(sub)`), nichts wird bei Ende aktiv gelöscht.

- **Postenüberlassung:** Wer einen Posten rechte-aktiv innehat, überlässt Rechte, die der Posten gewährt (`posten_rechte`). Sie hängt an der
  `besetzung_id` der überlassenden Person und endet mit deren Rechtezeitraum, mit dem Archivieren oder wenn der Posten das Recht nicht mehr gewährt.
  Das Löschen einer Besetzung löscht ihre Überlassungen in derselben Transaktion.
  Dasselbe gilt, wenn bei einer Besetzung das Mitglied gewechselt wird. Im Besetzungsdialog fragt vorher ein
  Bestätigungsdialog („Damit wird auch die Rechteüberlassung für X, Y gelöscht.“, Empfänger:innen per `StatusName`).
  Die Liste zeigt das effektive Ende (`wirksamBis`): das frühere von eigenem Ende und Ende der Postenrechte der
  Besetzung (inkl. Übergangsmonat, „bis … (Ende der Postenrechte)“); derselbe Wert steht im Push-Text.
- **Direkte Vergabe:** Wer `rechte:vergeben` hat, vergibt beliebige Rechte aus `POSTEN_RECHTE`, aber nur solche, die er selbst hat (sonst 403).
- **Keine Weitergabe:** Überlassene Rechte lassen sich nicht weiter überlassen; Ausnahme: wer `rechte:vergeben` überlassen bekommt, darf direkt vergeben.
- **Verwaltung:** Ändern und Beenden einer Postenüberlassung: aktuelle Posteninhaber:innen und `rechte:vergeben`; direkte Vergaben nur
  `rechte:vergeben`. Die Empfänger:in darf jede Überlassung an sich zurückgeben. Beenden = löschen, keine Historie.
- Empfänger:in muss aktiv sein und darf nicht die vergebende Person sein (400); Ende ≥ Start; Start darf in der Zukunft liegen,
  das Ende beim Anlegen nicht in der Vergangenheit. Beim Ändern werden nur neu hinzugefügte Rechte gegen Posten- bzw. eigene Rechte geprüft
  und das Ende darf in der Vergangenheit liegen. Mehrere Überlassungen an eine Person werden vereinigt.
- **Push** `rechte.ueberlassen` beim Anlegen an die Empfänger:in (siehe [benachrichtigungen.md](./benachrichtigungen.md)).
- UI: `RechteUeberlassungDialog`, `RechteUeberlassungListe` (siehe [ui-bausteine.md](./ui-bausteine.md)); auf der Postendetailseite
  für Posteninhaber:innen, auf `/mitglieder/<name>` für `rechte:vergeben`, auf `/profil` die eigenen.

## Seiten und API

| Seite          | Wer            | Zweck                                                                                                                  |
| -------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `/posten`      | `posten:lesen` | Kacheln (Handy) bzw. Tabelle (ab `sm`) mit Name und aktuellen Besetzern (Username); Editoren: Anlegen, Archiv-Schalter |
| `/posten/<id>` | `posten:lesen` | Detail; Editoren bearbeiten, archivieren, besetzen; Admins setzen die Rechte                                           |

| Route                                                | Wer                                     | Hinweise                                              |
| ---------------------------------------------------- | --------------------------------------- | ----------------------------------------------------- |
| `GET /api/posten`, `GET /api/posten/:id`             | `posten:lesen`                          | Archivierte nur mit `posten:bearbeiten` (`?archiv=1`) |
| `POST /api/posten`, `PUT /api/posten/:id`            | `posten:bearbeiten`                     |                                                       |
| `PUT /api/posten/:id/archiv`                         | `posten:bearbeiten`                     | `{ archiviert }`                                      |
| `POST/PUT/DELETE /api/posten/:id/besetzungen[/:bid]` | `posten:bearbeiten`                     | Ende darf nicht vor dem Start liegen                  |
| `PUT /api/admin/posten/:id/rechte`                   | Admin                                   | `{ rechte }`                                          |
| `GET /api/rechte-ueberlassungen?posten=<id>`         | `posten:lesen`                          | Überlassungen eines Postens                           |
| `GET /api/rechte-ueberlassungen?mitglied=<sub>`      | `mitglieder:lesen` oder eigene `sub`    | Überlassungen an ein Mitglied                         |
| `POST /api/rechte-ueberlassungen`                    | Posteninhaber:in oder `rechte:vergeben` | 201 `{ id }`; mit `postenId` oder direkt              |
| `PUT /api/rechte-ueberlassungen/:id`                 | Verwaltung (s. o.)                      | Rechte, Zeitraum                                      |
| `DELETE /api/rechte-ueberlassungen/:id`              | Verwaltung oder Empfänger:in            | Beenden bzw. Zurückgeben                              |

Mitgliederliste und -detail führen die aktuellen Posten eines Mitglieds als Links auf (Feld `posten`
in `GET /api/mitglieder`).

Wer einen Posten wann innehatte, zeigt die Posten-Ansicht der [Historie](./historie.md) (`/historie?ansicht=posten`) als Zeitstrahl.

Datumswerte erscheinen überall als `dd.MM.yyyy` (`datumAnzeigen` in `packages/shared/src/datum.ts`).

Mitglieder werden überall mit ihrem Username (ohne Username „Vorname Nachname“), fett und in der Farbe ihres Status genannt (`StatusName` in `packages/web/src/StatusAnzeige.tsx`). Auf der Postenübersicht und im Übernahme-Dialog sind die Namen nicht verlinkt (dort ist die Zeile bzw. das Feld selbst bedienbar); auf der Detailseite führen die Besetzungen zum Mitglied. Im Auswahlfeld „Mitglied“ steht „username (Vorname Nachname)“.

Die Besetzung in Kacheln und Tabelle lautet „<Name> ist seit <dd.MM.yyyy> <Bezeichnung>“ (Bezeichnung nach der `anrede` des Mitglieds, Datum = Start der Besetzung), eine Zeile pro aktueller Besetzung. In der Tabelle ist die ganze Zeile klickbar.

Besetzungen entstehen auch aus **Wahlen in Protokollen**: Beim Abschließen legt die Aktion `wahl.posten` für die Gewählten
Besetzungen ab „Gilt ab“ an, die offenen Besetzungen Nicht-Wiedergewählter enden am Vortag (Ablösung), Wiedergewählte behalten
ihre. Das läuft mit dem Recht `protokolle:schreiben`, ohne `posten:bearbeiten`; siehe
[protokolle.md](./protokolle.md#aktionen-beim-abschließen).

## Vorstandsposten

Migration `0009_vorstandsposten.sql` legt Vorstandsvorsitz (Chef / Chefin / Chef:in), Stellvertretender
Vorstandsvorsitz (Vize / Vize / Vize) und Buchhaltung (Finanzer / Finanzerin / Finanzer:in) an. Sie haben
dieselben Rechte wie die Gruppe `admin` (`users:manage`, `posten:bearbeiten`, dazu `waren:verwalten` und
`inventar:verwalten` per Migration `0024`, `events:verwalten` und `kalender:einrichten` per Migration `0065`,
`schluessel:verwalten` per Migration `0076`, `umfragen:verwalten` per Migration `0086`, `themen:verwalten` per Migration `0306`, siehe [themen.md](./themen.md)); wer sie besetzt, kann
also auch Mitglieder einladen sowie Status und Rollen ändern. Anders als bei den übrigen Rechten bekommen nicht alle
drei dasselbe: Migration `0142` gibt Buchhaltung `finanzen:lesen`, `finanzen:buchen` und `finanzen:verwalten`,
Vorstandsvorsitz und Stellvertretender Vorstandsvorsitz nur `finanzen:lesen` (siehe [finanzen.md](./finanzen.md)). Die Ids sind fest
(`vorstandsvorsitz`, `stellvertretender-vorstandsvorsitz`, `buchhaltung`), die Migration ist idempotent.

**Kassenprüfung:** Migration `0141` legt den Posten `kassenpruefung` an (Kassenprüfer / Kassenprüferin /
Kassenprüfer:in). Migration `0142` gibt ihm `finanzen:lesen` und `finanzen:pruefen`: Er liest den Kontenplan und das
Journal und prüft die Hash-Kette, kann aber nicht buchen. Die Id ist fest, die Migrationen sind idempotent.

**Flag „Vorstandsposten“:** Spalte `posten.vorstand` (Migration `0270`, nullable, weil DSQL kein `NOT NULL`/`DEFAULT` beim
`ADD COLUMN` erlaubt; `0271` setzt es für die drei Vorstandsposten oben). Im Formular eine Checkbox, in Liste und
Detailseite ein Badge „Vorstand“. Wer markierte, nicht archivierte Posten am Rechnungsdatum innehat, steht als Vorstand
auf Rechnungen (`vorstandAm` in `posten.ts`, siehe [finanzen.md](./finanzen.md), Rechnungen).

Beim Setzen des Startdatums einer Besetzung wird das Ende automatisch auf den 31.12. desselben Jahres gesetzt; es lässt sich danach ändern oder leeren.

Beim Zuweisen erscheint eine Auswahl „Übernimmt die Person den Posten?“, sobald der Posten aktuelle Besetzungen
ohne Ende hat (bei mehreren sind alle wählbar). Gewählte Besetzungen enden am Tag vor dem Start der neuen
(`ablosung` in `POST /api/posten/:id/besetzungen`, in einer Transaktion). Der Start der neuen muss nach dem
Start der abgelösten liegen.

Dieselbe Person darf einen Posten nie zweimal zugleich innehaben: Zeiträume derselben Person auf demselben
Posten dürfen sich nicht überschneiden (beide Enden inklusive, kein Ende = offen). Aufeinanderfolgende,
getrennte Zeiträume (z. B. 01.01.2020–31.12.2020 und 01.01.2024–31.12.2025) sind erlaubt. Das API prüft das beim
Anlegen und Ändern in der Transaktion (`ueberschneiden` in `posten.ts`) und antwortet sonst mit 409.
