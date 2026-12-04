# Themen

Alle Mitglieder sammeln Themen für die nächsten Sitzungen und kommentieren sie. Offene Themen landen als Baustein
„Eingereichtes Thema“ im nächsten Protokoll, werden dort besprochen und ggf. abgeschlossen. Am Thema sieht man, was in
welchem Protokoll dazu notiert wurde. Plan: [plans/themen.md](./plans/themen.md).

## Überblick

Themen sind Vorschläge für die Tagesordnung (Titel, Beschreibung, Abschnitt „Gegenwärtiges“ oder „Sonstiges“). Die Seite `/themen`
steht allen angemeldeten Mitgliedern mit Profil offen, ein Leserecht ist nicht nötig (wie bei Todos). Ändern, Schließen und
Löschen dürfen die Einreicher:in und wer `themen:verwalten` hat. Notizen je Protokoll werden **nicht** am Thema gespeichert, sondern
aus den abgeschlossenen Protokollen abgeleitet (Verlauf).

Abschnitte: Invarianten, Dateien, Datenmodell, Seiten, Rechte, API, Verlauf, Zusammenspiel mit Protokollen

## Invarianten

- Ein Thema hat genau einen Abschnitt (`gegenwaertiges` oder `sonstiges`, Label „Gegenwärtiges“ / „Sonstiges“) und einen Status
  (`offen` / `geschlossen`). Einen Abschnitt „Allgemeines“ gibt es nicht.
- Bearbeiten (Titel, Beschreibung, Abschnitt) geht nur, solange das Thema offen ist (sonst 409).
- Geschlossen wird ein Thema am Thema selbst (`geschlossen_durch = NULL`, „außerhalb geschlossen“) oder beim Abschließen eines
  Protokolls (Aktion `thema.schliessen`, `geschlossen_durch` = Protokoll-Id). Wieder öffnen leert `geschlossen_*`.
- Löschen (samt Kommentaren) geht nur, wenn kein abgeschlossenes normales Protokoll das Thema enthält (`verlauf` leer, sonst 409).
- Kommentare sind eine flache Liste: keine Antworten, keine Reaktionen, keine Push-Benachrichtigungen.
- Keine Fremdschlüssel (DSQL): `erstellt_von`, `geschlossen_von`, `verfasst_von` sind Cognito-Subs, `geschlossen_durch` und
  `thema_id` weiche Verweise.

## Dateien

| Bereich | Dateien                                                                                                                                                                                                                                                                                                         |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API     | `packages/api/src/themen.ts` (Store), `themen.fake.ts`, Routen in `routes/themen.ts`; Schließen aus Protokollen in `protokollAktionen.ts`; Vorbelegung in `routes/protokolle.ts` (`protokollVorschlagFuer`)                                                                                                     |
| Shared  | `packages/shared/src/themen.ts` (Schemas, DTOs, `themaVerlauf`), Baustein, Vorbelegung und Einfügen in `protokolle.ts`, Aktion in `protokollAktionen.ts`, Recht in `roles.ts`                                                                                                                                   |
| Web     | Seiten `pages/ThemenPage.tsx`, `ThemaDetailPage.tsx`, `ThemaFormularPages.tsx`, Routen `routes/themenRouten.tsx`; `themen/` (`ThemaFormular`, `ThemaAnzeige`, `KommentarListe`, `ThemaVerlauf`, `themenDaten.ts`); Protokoll: `protokoll/SitzungsthemaBaustein.tsx`, `ThemenDrawer.tsx`, `ThemenNachziehen.tsx` |
| Tests   | `packages/shared/src/themen.test.ts`, `packages/api/src/routes/themen.test.ts`, `protokolle.test.ts` (Aktion, Vorschlag), `web/src/protokoll/bausteinLogik.test.ts`, `dokumentAnsicht.test.tsx`                                                                                                                 |

## Datenmodell

Migrationen `0302`–`0306` (je mit Down-Datei, Schema in `packages/api/src/db/schema.ts`):

- `0302_themen`: Tabelle `themen`: `id`, `titel`, `beschreibung` (Klartext mit Zeilenumbrüchen, darf leer sein), `abschnitt`, `status`,
  `geschlossen_von`, `geschlossen_am`, `geschlossen_durch` (Protokoll-Id, `NULL` = außerhalb eines Protokolls), `erstellt_von`,
  `erstellt_am`, `geaendert_von`, `geaendert_am`. `0303`: Index auf `status`.
- `0304_thema_kommentare`: `id`, `thema_id`, `verfasst_von`, `text`, `erstellt_am`, `geaendert_am` (`NULL` = nie bearbeitet, die
  UI zeigt sonst „bearbeitet“). `0305`: Index auf `thema_id`.
- `0306_themen_verwalten_rechte`: Recht `themen:verwalten` für `vorstandsvorsitz`, `stellvertretender-vorstandsvorsitz`, `buchhaltung`
  und jeden Posten mit `protokolle:schreiben` (es gibt keinen festen Posten „Protokoll“); idempotent (`ON CONFLICT DO NOTHING`).

Grenzen: Titel höchstens 200, Beschreibung 5000, Kommentar 2000 Zeichen (`THEMA_TITEL_MAX` usw.).

## Seiten

Navigation „Themen“ neben Protokolle und Todos (`AppLayout`, für alle angemeldeten Mitglieder), Routen in `routes/themenRouten.tsx`.

- **`/themen`:** Umschalter „Offen“ / „Geschlossen“; Karten auf dem Handy, Tabelle ab `sm`, ganze Karte klickbar: Titel,
  Abschnitt-Badge, Einreicher:in (`StatusName`), Datum, Kommentar-Anzahl; geschlossene zusätzlich „durch Protokoll vom …“ bzw.
  „außerhalb geschlossen“. Button „Thema einreichen“.
- **`/themen/neu`, `/themen/:id/bearbeiten`:** Titel, Beschreibung (`Textarea`, wächst mit), Abschnitt (Gegenwärtiges/Sonstiges,
  Standard Gegenwärtiges). Nach dem Speichern ersetzt (`replace`) die Detailseite das Formular.
- **`/themen/:id`:** Kopf (Titel, Status, Abschnitt, Einreicher:in, Beschreibung), Aktionen je Recht (Bearbeiten, Schließen / Wieder
  öffnen, Löschen mit Bestätigung; die Flags `kannBearbeiten`, `kannStatusAendern`, `kannLoeschen` kommen vom Server), Abschnitt
  „In Protokollen“ (Verlauf, siehe unten), darunter die Kommentare (`KommentarListe`, siehe [ui-bausteine.md](./ui-bausteine.md)).

## Rechte

| Aktion                                   | Wer                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------ |
| Themen ansehen, einreichen, kommentieren | alle angemeldeten Mitglieder mit Profil                                        |
| Thema bearbeiten (nur offen)             | Einreicher:in, `themen:verwalten`                                              |
| Thema schließen / wieder öffnen          | Einreicher:in, `themen:verwalten`                                              |
| Thema löschen                            | Einreicher:in, `themen:verwalten`; nur ohne abgeschlossenes Protokoll          |
| Eigenen Kommentar bearbeiten / löschen   | Verfasser:in                                                                   |
| Fremden Kommentar löschen                | `themen:verwalten`                                                             |
| Thema im Protokoll abhaken / übernehmen  | `protokolle:schreiben` (wie jeder Baustein; Schließen ohne `themen:verwalten`) |

`themen:verwalten` („Themen verwalten“) ist ein Posten-Recht ([posten.md](./posten.md)), Admins haben es immer.

## API

Routen in `packages/api/src/routes/themen.ts`, Zugriff wie `/api/me/todos` (angemeldet mit Profil). Einreichen und Kommentieren
brauchen ein eigenes Profil.

| Methode | Pfad                                    | Inhalt                                                                                              |
| ------- | --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| GET     | `/api/themen?status=offen\|geschlossen` | Liste (`ThemaListeDto`: Felder, `erstelltVon` mit `username`/`status`, Kommentar-Anzahl, Protokoll) |
| POST    | `/api/themen`                           | einreichen (`titel`, `beschreibung`, `abschnitt`)                                                   |
| GET     | `/api/themen/:id`                       | Detail (`ThemaDetailDto`) mit Kommentaren und `verlauf`                                             |
| PUT     | `/api/themen/:id`                       | bearbeiten (nur offen, sonst 409)                                                                   |
| POST    | `/api/themen/:id/schliessen`            | außerhalb eines Protokolls schließen                                                                |
| POST    | `/api/themen/:id/oeffnen`               | wieder öffnen                                                                                       |
| DELETE  | `/api/themen/:id`                       | löschen samt Kommentaren; 409, wenn der Verlauf nicht leer ist                                      |
| POST    | `/api/themen/:id/kommentare`            | kommentieren                                                                                        |
| PUT     | `/api/themen/:id/kommentare/:kid`       | eigenen Kommentar ändern                                                                            |
| DELETE  | `/api/themen/:id/kommentare/:kid`       | eigenen oder (mit `themen:verwalten`) fremden Kommentar löschen                                     |

Fremde Berechtigung ändern/schließen/löschen: 403.

## Verlauf

`themaVerlauf(protokolle, themaId)` (Shared, getestet) durchsucht **abgeschlossene normale** Protokolle (`fassung = normal`; Entwürfe und
offizielle Kopien zählen nicht) nach dem Baustein `bausteinSitzungsthema` mit dieser `themaId` (auch in Notizen anderer Bausteine) und
liefert je Treffer `protokollId`, Sitzungsdatum und -titel, `erledigt` und die Notizen (TipTap-Knoten des Freitexts), ältestes zuerst.
Die API lädt dafür alle Protokolle (`deps.protokolle.alle()`, dann nur die, deren Inhalt die Id enthält) und liefert es in
`GET /api/themen/:id` mit. Die Detailseite zeigt „In Protokollen“: je Eintrag das Sitzungsdatum als Link aufs Protokoll, Badge
„hier abgeschlossen“ und die Notizen (`ThemaVerlauf`, gerendert mit `ProtokollNotizenAnsicht`); geschlossene Themen nennen „Geschlossen
durch Protokoll vom …“ bzw. „außerhalb geschlossen von … am …“.

## Zusammenspiel mit Protokollen

- **Baustein** „Eingereichtes Thema“ (`bausteinSitzungsthema`): [protokolle/bausteine.md](./protokolle/bausteine.md#eingereichtes-thema-bausteinsitzungsthema).
- **Vorbelegung** neuer Protokolle und **Nachziehen** später eingereichter Themen: [protokolle.md](./protokolle.md#vorbelegung-eines-neuen-protokolls).
- **Schließen** beim Abschließen (`thema.schliessen`): [protokolle/aktionen.md](./protokolle/aktionen.md).
- **Dokumentansicht, PDF und Themen-Drawer:** [protokolle/ansicht-pdf.md](./protokolle/ansicht-pdf.md).
- Themen ohne Haken bleiben offen und kommen ins nächste Protokoll. Wieder öffnen eines Protokolls öffnet geschlossene Themen nicht.
