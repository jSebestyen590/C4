# Themen

Alle Mitglieder sammeln Themen für die nächsten Sitzungen und kommentieren sie. Offene Themen landen als Baustein
„Eingereichtes Thema“ im nächsten Protokoll, werden dort besprochen und ggf. abgeschlossen. Am Thema sieht man, was in
welchem Protokoll dazu notiert wurde. Plan: [plans/themen.md](./plans/themen.md).

## Überblick

Themen sind Vorschläge für die Tagesordnung (Titel, Beschreibung). Die Seite `/themen`
setzt das Recht `protokolle:lesen` voraus (wie die Protokolle), Einreichen und Kommentieren zusätzlich ein eigenes Profil. Ändern, Abschließen und
Löschen dürfen die Einreicher:in und wer `themen:verwalten` hat. Notizen je Protokoll werden **nicht** am Thema gespeichert, sondern
aus den abgeschlossenen Protokollen abgeleitet (Verlauf).

Abschnitte: Invarianten, Dateien, Datenmodell, Seiten, Rechte, API, Verlauf, Zusammenspiel mit Protokollen

## Invarianten

- Ein Thema hat einen Status (`offen` / `geschlossen`), aber keinen Abschnitt: Wo es im Protokoll steht, bestimmt, wer es dort einfügt.
- Bearbeiten (Titel, Beschreibung) geht nur, solange das Thema offen ist (sonst 409).
- Abgeschlossen wird ein Thema am Thema selbst (`geschlossen_durch = NULL`, „außerhalb abgeschlossen“) oder beim Abschließen eines
  Protokolls (Aktion `thema.schliessen`, `geschlossen_durch` = Protokoll-Id). Wieder öffnen leert `geschlossen_*`.
- Löschen (samt Kommentaren) geht nur, wenn kein abgeschlossenes normales Protokoll das Thema enthält (`verlauf` leer, sonst 409).
- Kommentare sind eine flache Liste: keine Antworten, keine Reaktionen, keine Push-Benachrichtigungen.
- Keine Fremdschlüssel (DSQL): `erstellt_von`, `geschlossen_von`, `verfasst_von` sind Cognito-Subs, `geschlossen_durch` und
  `thema_id` weiche Verweise.

## Dateien

| Bereich | Dateien                                                                                                                                                                                                                                                                                                     |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API     | `packages/api/src/themen.ts` (Store), `themen.fake.ts`, Routen in `routes/themen.ts`; Abschließen aus Protokollen in `protokollAktionen.ts`; keine Vorbelegung neuer Protokolle                                                                                                                             |
| Shared  | `packages/shared/src/themen.ts` (Schemas, DTOs, `themaVerlauf`), Baustein (`sitzungsthemaBaustein`) in `protokolle.ts`, Aktion in `protokollAktionen.ts`, Recht in `roles.ts`                                                                                                                               |
| Web     | Seiten `pages/ThemenPage.tsx`, `ThemaDetailPage.tsx`, `ThemaFormularPages.tsx`, Routen `routes/themenRouten.tsx`; `themen/` (`ThemaFormular`, `ThemaAnzeige`, `KommentarListe`, `ThemaVerlauf`, `themenDaten.ts`); Protokoll: `protokoll/SitzungsthemaBaustein.tsx`, `ThemenDrawer.tsx`, `OffeneThemen.tsx` |
| Tests   | `packages/shared/src/themen.test.ts`, `packages/api/src/routes/themen.test.ts`, `protokolle.test.ts` (Aktion, Vorschlag), `web/src/protokoll/bausteinLogik.test.ts`, `dokumentAnsicht.test.tsx`                                                                                                             |

## Datenmodell

Migrationen `0305`–`0309` (je mit Down-Datei, Schema in `packages/api/src/db/schema.ts`):

- `0305_themen`: Tabelle `themen`: `id`, `titel`, `beschreibung` (Klartext mit Zeilenumbrüchen, darf leer sein), `status`,
  `geschlossen_von`, `geschlossen_am`, `geschlossen_durch` (Protokoll-Id, `NULL` = außerhalb eines Protokolls), `erstellt_von`,
  `erstellt_am`, `geaendert_von`, `geaendert_am`. `0306`: Index auf `status`.
- `0307_thema_kommentare`: `id`, `thema_id`, `verfasst_von`, `text`, `erstellt_am`, `geaendert_am` (`NULL` = nie bearbeitet, die
  UI zeigt sonst „bearbeitet“). `0308`: Index auf `thema_id`.
- `0309_themen_verwalten_rechte`: Recht `themen:verwalten` für `vorstandsvorsitz`, `stellvertretender-vorstandsvorsitz`, `buchhaltung`
  und jeden Posten mit `protokolle:schreiben` (es gibt keinen festen Posten „Protokoll“); idempotent (`ON CONFLICT DO NOTHING`).

Grenzen: Titel höchstens 200, Beschreibung 5000, Kommentar 2000 Zeichen (`THEMA_TITEL_MAX` usw.).

## Seiten

Navigation: „Themen“ steht mit „Protokolle“ unter dem ausklappbaren Eintrag „Sitzungen“ (`AppLayout`, `navigation.ts`; die Gruppe nur mit `protokolle:lesen`, Klick auf „Sitzungen“ führt zu `/protokolle`), Routen `/themen…` mit `protokolle:lesen` geschützt, Routen in `routes/themenRouten.tsx`.

- **`/themen`:** Umschalter „Offen“ / „Abgeschlossen“; Karten auf dem Handy, Tabelle ab `sm`, ganze Karte klickbar: Titel,
  Einreicher:in (`StatusName`, ohne Link), Datum, Kommentar-Anzahl; abgeschlossene zusätzlich „durch Protokoll vom …“ bzw.
  „außerhalb abgeschlossen“. Button „Thema einreichen“, darunter ein Satz zur Seite; ohne offene Themen lädt der Leertext zum Einreichen ein.
- **`/themen/neu`, `/themen/:id/bearbeiten`:** Titel, Beschreibung (`Textarea`, wächst mit). Nach dem Speichern ersetzt (`replace`) die Detailseite das Formular.
- **`/themen/:id`:** Kopf (Titel, Status, Einreicher:in ohne Link, Beschreibung), Aktionen je Recht (Bearbeiten, Abschließen / Wieder
  öffnen, Löschen mit Bestätigung; die Flags `kannBearbeiten`, `kannStatusAendern`, `kannLoeschen` kommen vom Server), Abschnitt
  „In Protokollen“ (Verlauf, siehe unten), darunter die Kommentare (`KommentarListe`, siehe [ui-bausteine.md](./ui-bausteine.md)).

## Rechte

| Aktion                                   | Wer                                                                              |
| ---------------------------------------- | -------------------------------------------------------------------------------- |
| Themen ansehen, einreichen, kommentieren | `protokolle:lesen` (Einreichen und Kommentieren zusätzlich eigenes Profil)       |
| Thema bearbeiten (nur offen)             | Einreicher:in, `themen:verwalten`                                                |
| Thema abschließen / wieder öffnen        | Einreicher:in, `themen:verwalten`                                                |
| Thema löschen                            | Einreicher:in, `themen:verwalten`; nur ohne abgeschlossenes Protokoll            |
| Eigenen Kommentar bearbeiten / löschen   | Verfasser:in                                                                     |
| Fremden Kommentar löschen                | `themen:verwalten`                                                               |
| Thema im Protokoll abhaken / übernehmen  | `protokolle:schreiben` (wie jeder Baustein; Abschließen ohne `themen:verwalten`) |

`themen:verwalten` („Themen verwalten“) ist ein Posten-Recht ([posten.md](./posten.md)), Admins haben es immer.

## API

Routen in `packages/api/src/routes/themen.ts`, alle Endpunkte verlangen `protokolle:lesen` (403 sonst). Einreichen und Kommentieren
brauchen zusätzlich ein eigenes Profil.

| Methode | Pfad                                    | Inhalt                                                                                              |
| ------- | --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| GET     | `/api/themen?status=offen\|geschlossen` | Liste (`ThemaListeDto`: Felder, `erstelltVon` mit `username`/`status`, Kommentar-Anzahl, Protokoll) |
| POST    | `/api/themen`                           | einreichen (`titel`, `beschreibung`)                                                                |
| GET     | `/api/themen/:id`                       | Detail (`ThemaDetailDto`) mit Kommentaren und `verlauf`                                             |
| PUT     | `/api/themen/:id`                       | bearbeiten (nur offen, sonst 409)                                                                   |
| POST    | `/api/themen/:id/schliessen`            | außerhalb eines Protokolls abschließen                                                              |
| POST    | `/api/themen/:id/oeffnen`               | wieder öffnen                                                                                       |
| DELETE  | `/api/themen/:id`                       | löschen samt Kommentaren; 409, wenn der Verlauf nicht leer ist                                      |
| POST    | `/api/themen/:id/kommentare`            | kommentieren                                                                                        |
| PUT     | `/api/themen/:id/kommentare/:kid`       | eigenen Kommentar ändern                                                                            |
| DELETE  | `/api/themen/:id/kommentare/:kid`       | eigenen oder (mit `themen:verwalten`) fremden Kommentar löschen                                     |

Fremde Berechtigung ändern/abschließen/löschen: 403.

## Verlauf

`themaVerlauf(protokolle, themaId)` (Shared, getestet) durchsucht **abgeschlossene normale** Protokolle (`fassung = normal`; Entwürfe und
offizielle Kopien zählen nicht) nach dem Baustein `bausteinSitzungsthema` mit dieser `themaId` (auch in Notizen anderer Bausteine) und
liefert je Treffer `protokollId`, Sitzungsdatum und -titel, `erledigt` und die Notizen (TipTap-Knoten des Freitexts), ältestes zuerst.
Die API lädt dafür alle Protokolle (`deps.protokolle.alle()`, dann nur die, deren Inhalt die Id enthält) und liefert es in
`GET /api/themen/:id` mit. Die Detailseite zeigt „In Protokollen“: je Eintrag das Sitzungsdatum als Link aufs Protokoll, Badge
„hier abgeschlossen“ und die Notizen (`ThemaVerlauf`, gerendert mit `ProtokollNotizenAnsicht`); abgeschlossene Themen nennen „Abgeschlossen
durch Protokoll vom …“ bzw. „außerhalb abgeschlossen von … am …“.

## Zusammenspiel mit Protokollen

- **Baustein** „Eingereichtes Thema“ (`bausteinSitzungsthema`): [protokolle/bausteine.md](./protokolle/bausteine.md#eingereichtes-thema-bausteinsitzungsthema).
- **Offene Themen einfügen:** Neue Protokolle bekommen keine Themen-Bausteine mehr. Im Editor (Entwurf, Modus „Bearbeiten“, nur mit
  `protokolle:schreiben`) steht **unter der Gliederung** (ab `lg` die sticky Seitenleiste, darunter der Gliederungs-Drawer) der Bereich
  „Offene Themen“ (`protokoll/OffeneThemen.tsx`, Daten `GET /api/themen?status=offen`): je Thema der Titel (öffnet den `ThemenDrawer` mit
  Tab „Beschreibung“ und dem Button „An aktueller Position einfügen“) und der Button „Einfügen“. Steht das Thema schon im Dokument,
  zeigt die Zeile statt dessen das Badge „Im Protokoll“ (Tipp springt zum Baustein); je `themaId` höchstens ein Baustein. Kein Link zum Einreichen:
  Kommt beim Schreiben ein neues Thema auf, wird es direkt als normales Thema (Baustein „Thema“) protokolliert.
- **Einfügeposition:** am Cursor (letzte Editor-Selektion, bleibt beim Klick in die Seitenleiste erhalten) nach den Regeln eines Thema-Bausteins
  (`einfuegeStelle`, `sitzungsthemaEinfuegen` in `protokoll/einfuegen.ts`): auch verschachtelt (in den Notizen jedes Bausteins mit Freitext,
  auch in einem Thema), nur nicht direkt in den Notizen eines anderen „Eingereichten Themas“; dann hinter den umschließenden Block. Danach
  steht der Cursor in den Notizen des neuen Bausteins, auf dem Handy schließt der Drawer. War der Editor nie fokussiert
  (`themaEinfuegePosition`): Ende des Abschnitts „Gegenwärtiges“. Ein Klick auf eine
  Abschnittsüberschrift setzt den Cursor in die erste eigene Textzeile dieses Abschnitts (`titelKlick` in `protokoll/schema.ts`). Kein Slash-Befehl.
- **Namen ohne Link:** Einreicher:in, „abgeschlossen von …“ und Kommentar-Verfasser:innen sind in der Themen-UI (Liste, Detail, Drawer, Baustein-Karte)
  nur `StatusName` (fett, Statusfarbe), kein Link zur Mitgliederseite.
- **Thema abschließen** beim Abschließen des Protokolls (`thema.schliessen`): [protokolle/aktionen.md](./protokolle/aktionen.md).
- **Dokumentansicht, PDF und Themen-Drawer:** [protokolle/ansicht-pdf.md](./protokolle/ansicht-pdf.md).
- Themen ohne Haken bleiben offen und kommen ins nächste Protokoll. Wieder öffnen eines Protokolls öffnet abgeschlossene Themen nicht.
