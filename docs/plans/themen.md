# Plan: Themen für Sitzungen

Alle Mitglieder sammeln Themen für die nächsten Sitzungen, kommentieren sie, und offene Themen landen automatisch als
eigener Baustein im nächsten Protokoll. Dort werden sie besprochen und ggf. abgeschlossen. Am Thema sieht man, was in
welchem Protokoll dazu notiert wurde.

## Entscheidungen (mit dem Nutzer geklärt)

- **Abschnitt:** je Thema `gegenwaertiges` (Label „Gegenwärtiges“) oder `sonstiges` (Label „Sonstiges“). Ein Abschnitt
  „Allgemeines“ entsteht nicht.
- **Übernahme:** beim Anlegen eines Protokolls über die Vorbelegung; später eingereichte Themen holt ein Hinweis mit Button
  „Themen übernehmen“ im Entwurf nach (kein automatisches Einfügen beim Öffnen).
- **Sichtbarkeit:** alle angemeldeten Mitglieder mit Profil sehen Themen, schlagen vor und kommentieren (wie Todos, kein
  Leserecht nötig).
- **Ändern:** Thema bearbeiten (Titel, Beschreibung, Abschnitt; nur offen), Kommentar bearbeiten/löschen, Thema löschen,
  Thema wieder öffnen: alles erlaubt (Rechte siehe unten).
- **Kommentare:** flache Liste, keine Antworten, keine Reaktionen, keine Push-Benachrichtigungen (später möglich).
- **Neues Recht** `themen:verwalten` („Themen verwalten“), Standard bei den Vorstandsposten und allen Posten, die
  `protokolle:schreiben` haben (es gibt keinen festen Posten „Protokoll“; siehe Migration unten). Admins immer.

## Rechte

| Aktion                                   | Wer                                                                                    |
| ---------------------------------------- | -------------------------------------------------------------------------------------- |
| Themen ansehen, einreichen, kommentieren | alle angemeldeten Mitglieder mit Profil                                                |
| Thema bearbeiten (nur offen)             | Einreicher:in, `themen:verwalten`                                                      |
| Thema schließen / wieder öffnen          | Einreicher:in, `themen:verwalten`                                                      |
| Thema löschen                            | Einreicher:in, `themen:verwalten`; nur ohne abgeschlossenes Protokoll mit diesem Thema |
| Eigenen Kommentar bearbeiten/löschen     | Verfasser:in                                                                           |
| Fremden Kommentar löschen                | `themen:verwalten`                                                                     |
| Thema im Protokoll abhaken / übernehmen  | `protokolle:schreiben` (wie jeder Baustein)                                            |

## Datenmodell

Migrationen ab **0302** (je mit `down/<name>.down.sql`, Vorbild `0114_todos.sql`, keine Fremdschlüssel wegen DSQL):

- `0302_themen.sql`: Tabelle `themen`: `id` (uuid), `titel` (text, ≤ 200), `beschreibung` (text, ≤ 5000, Klartext mit
  Zeilenumbrüchen, darf leer sein), `abschnitt` (`gegenwaertiges`/`sonstiges`), `status` (`offen`/`geschlossen`),
  `geschlossen_von` (sub), `geschlossen_am`, `geschlossen_durch` (Protokoll-Id, `NULL` = außerhalb eines Protokolls
  geschlossen), `erstellt_von` (sub), `erstellt_am`, `geaendert_von`, `geaendert_am`. Index auf `status`.
- `0303_thema_kommentare.sql`: `thema_kommentare`: `id`, `thema_id`, `verfasst_von` (sub), `text` (≤ 2000), `erstellt_am`,
  `geaendert_am` (`NULL` = nie bearbeitet, UI zeigt „bearbeitet“). Index auf `thema_id`.
- `0304_themen_verwalten_rechte.sql`: `themen:verwalten` für `vorstandsvorsitz`, `stellvertretender-vorstandsvorsitz`,
  `buchhaltung` (Muster `0086_umfragen_vorstandsposten_rechte.sql`) und per
  `INSERT … SELECT posten_id, 'themen:verwalten' FROM posten_rechte WHERE recht = 'protokolle:schreiben'`, idempotent mit
  `ON CONFLICT DO NOTHING`.

Drizzle-Schema in `packages/api/src/db/schema.ts`. **Notizen je Protokoll werden nicht gespeichert**, sondern aus den
Protokoll-Dokumenten abgeleitet (siehe „Verlauf am Thema“): keine Doppelung, Wieder-Öffnen/Ändern eines Protokolls bleibt
konsistent.

## Baustein „Eingereichtes Thema“ (`bausteinSitzungsthema`)

`bausteinThema` gibt es schon (Tagesordnungspunkt) → neuer Knotenname `bausteinSitzungsthema`, Titel in der UI
„Eingereichtes Thema“ (Gliederung: „Thema: <titel>“ wie Thema, Symbol mit Badge/anderer Farbe zur Unterscheidung).

- Daten (`z.strictObject`): `themaId` (uuid), `titel` (Schnappschuss, ≤ 200), `beschreibung` (Schnappschuss, ≤ 5000),
  `eingereichtVon` (sub, Schnappschuss für die Anzeige), `erledigt` (boolean, Standard `false`).
- Titel, Beschreibung und Einreicher:in sind im Protokoll **nicht editierbar** (Anzeige oben in der Karte); bearbeitet
  wird am Thema. Beim Öffnen eines Entwurfs aktualisiert der Editor die Schnappschüsse aus den aktuellen Themen (normale
  Transaktion, Autosave speichert sie). Im abgeschlossenen Protokoll bleibt der Schnappschuss.
- Feld im Formular: Checkbox „Im Protokoll abschließen“ (`erledigt`). Ist das Thema schon geschlossen (außerhalb), zeigt die
  Karte Badge „Bereits geschlossen“; gelöschtes Thema: Hinweis „Thema gelöscht“.
- Knopf „Kommentare (n)“ und, wenn es frühere Protokolle mit Notizen gibt, „Frühere Notizen (n)“ in der Karte → öffnet den
  **Themen-Drawer** (siehe unten). Beides auch in der Dokumentansicht (Lesende), nicht im PDF.
- Notizen: Freitext wie bei `bausteinThema`, nimmt dieselben Bausteine auf (Abstimmung, Meinungsbild, Wahl, Auswahl, Todo,
  Erscheint/Geht, verschachteltes Thema): in `istThema`-artige Gruppe bzw. `kannBausteineEnthalten` aufnehmen.
- Steht nur auf oberster Ebene eines Abschnitts (nicht verschachtelt). Je `themaId` höchstens einmal pro Dokument
  (`protokollDokumentPruefen` meldet Duplikate).
- Kein Slash-Befehl / kein Eintrag im Baustein-Button: eingefügt wird nur über Vorbelegung und „Themen übernehmen“.
  Löschen aus dem Entwurf ist erlaubt (Thema bleibt offen und taucht im Hinweis wieder auf).
- Vorschlag fürs nächste Protokoll übernimmt den Baustein aus dem alten Protokoll **nicht** (die Vorbelegung holt offene
  Themen frisch aus der Tabelle).
- PDF: Titel als Überschrift wie Thema, Beschreibung als Absatz, Notizen, bei `erledigt` Zusatz „(abgeschlossen)“.

Anzufassende Stellen (vom Explorer ermittelt, Zeilen gerundet):

- Shared `packages/shared/src/protokolle.ts`: `BAUSTEIN_TYPEN` (:58), Gruppen-Prädikate (:94-125), Schema (:297-319),
  `BAUSTEIN_DATEN_SCHEMAS`/`BausteinDatenVon` (:633-659), `bausteinLeer` (:664), Prüfung (Duplikat-`themaId`, nur oberste
  Ebene).
- Web `packages/web/src/protokoll/`: `symbole.tsx` (Symbol, Farbe, Titel), `BausteinKnoten.tsx` (:343-419, Registrierung in
  `ProtokollEditor.tsx:256`), `BausteinFormulare.tsx`, `bausteinLogik.ts` (Fokusfeld, `notizenVorlage`), `gliederung.ts`
  (:110), `dokumentUeberschriften.ts` (:96), `dokumentDaten.ts`, `ProtokollDokumentAnsicht.tsx` (:318-360, :637),
  `pdf/pdfBloecke.tsx` (:500-515, :738), `protokoll.css`; Tests `editorSchema.test.ts`, `gliederung.test.ts`.
  `slashLogik.ts` nur so weit, dass der Typ nicht im Menü auftaucht.

## Vorbelegung und Nachziehen

- `protokollVorschlag` (`packages/shared/src/protokolle.ts:1475`) bekommt Eingabe `themen?: ThemaKurz[]` (offene Themen:
  `id`, `titel`, `beschreibung`, `erstelltVon`, `abschnitt`, `erstelltAm`). Gegenwärtiges: erst Wiederholungen, dann die
  Themen mit `abschnitt = gegenwaertiges` nach `erstelltAm`; Sonstiges: Themen mit `abschnitt = sonstiges` (Sonstiges
  bleibt sonst leer). Notizen leer.
- API `protokollVorschlagFuer` (`packages/api/src/routes/protokolle.ts:150`) lädt offene Themen über den neuen Store
  (`deps.themen`, `bootstrap.ts`).
- **Nachziehen** (nur Entwurf, nur `protokolle:schreiben`, im Bearbeiten-Modus): Die Seite lädt `GET /api/themen?status=offen`
  und vergleicht mit den `themaId`s im Dokument. Fehlen welche: Hinweis (`Alert`) über dem Editor „n offene Themen fehlen im
  Protokoll“ mit Button „Themen übernehmen“ → Modal mit Checkboxen (alle vorgewählt), fügt die gewählten am Ende ihres
  Abschnitts ein (vor dem abschließenden leeren Absatz). Reine Einfüge-Logik in Shared/`bausteinLogik.ts`, getestet.

## Abschließen: Aktion `thema.schliessen`

- `packages/shared/src/protokollAktionen.ts`: neue Art `thema.schliessen` (`AKTION_ARTEN`, Plan-Union) je Baustein mit
  `erledigt = true`; Anzeige im Abschließen-Dialog „Thema schließen: <titel>“.
- `packages/api/src/protokollAktionen.ts`: Ausführung setzt `status = geschlossen`, `geschlossen_durch = protokollId`,
  `geschlossen_von/_am`. Idempotent: schon geschlossen → „Bereits erledigt“; gelöscht → „Thema gibt es nicht mehr“
  (kein Fehler). Ausführung nur mit `protokolle:schreiben` (wie die anderen Aktionen, ohne `themen:verwalten`).
- Wieder öffnen des Protokolls öffnet Themen **nicht** automatisch wieder (wie andere Aktionen); das geht am Thema.
- Themen ohne Haken bleiben offen und kommen ins nächste Protokoll.

## Verlauf am Thema (Notizen aus Protokollen)

Reine Shared-Funktion `themaVerlauf(protokolle, themaId)` (getestet): durchsucht **abgeschlossene normale** Protokolle
(`fassung = normal`) rekursiv nach `bausteinSitzungsthema` mit dieser `themaId` und liefert je Treffer `protokollId`,
Sitzungsdatum/-titel, `erledigt` und die Notizen (TipTap-JSON des Inhalts). API lädt dafür `deps.protokolle.alle()` (wenige
Dutzend pro Jahr, ok). Liefert `GET /api/themen/:id` mit.

## API (`packages/api/src/routes/themen.ts`, Store `themen.ts` + `themen.fake.ts`, Shared `packages/shared/src/themen.ts`)

| Methode | Pfad                                    | Inhalt                                                                                                                  |
| ------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| GET     | `/api/themen?status=offen\|geschlossen` | Liste (`ThemaListeDto`: Felder + `erstelltVon` mit `username`/`status`, Kommentar-Anzahl, `geschlossenDurch` mit Datum) |
| POST    | `/api/themen`                           | einreichen (`titel`, `beschreibung`, `abschnitt`)                                                                       |
| GET     | `/api/themen/:id`                       | Detail inkl. Kommentare (Verfasser:in mit `username`/`status`) und `verlauf`                                            |
| PUT     | `/api/themen/:id`                       | bearbeiten (nur offen, sonst 409)                                                                                       |
| POST    | `/api/themen/:id/schliessen`            | außerhalb eines Protokolls schließen (`geschlossen_durch = NULL`)                                                       |
| POST    | `/api/themen/:id/oeffnen`               | wieder öffnen (leert `geschlossen_*`)                                                                                   |
| DELETE  | `/api/themen/:id`                       | löschen samt Kommentaren; 409, wenn `themaVerlauf` nicht leer                                                           |
| POST    | `/api/themen/:id/kommentare`            | kommentieren                                                                                                            |
| PUT     | `/api/themen/:id/kommentare/:kid`       | eigenen Kommentar ändern                                                                                                |
| DELETE  | `/api/themen/:id/kommentare/:kid`       | eigener oder mit `themen:verwalten`                                                                                     |

Registrierung in `packages/api/src/app.ts`, Store in `bootstrap.ts`. Zugriff wie `/api/me/todos` (angemeldet mit Profil).
Recht `themen:verwalten` in `packages/shared/src/roles.ts` (`PERMISSIONS`, `POSTEN_RECHTE`, `PERMISSION_LABELS`,
`ROLE_PERMISSIONS.admin`; `roles.test.ts`). Route-Tests mit Fake-Stores wie bei Todos.

## Web

Vor dem Bauen `docs/ui-bausteine.md` lesen (Listen, Dialoge, Auswahlfelder, `TabDrawer`/`NeuerTabLink`). Mobile first.

- **Navigation:** `AppLayout.tsx` Eintrag „Themen“ neben Protokolle/Todos, `show: !!user`; Routen in `App.tsx`.
- **`/themen`:** Segmented „Offen“ / „Geschlossen“; Karten (Handy) bzw. Tabelle ab `sm`, ganze Karte klickbar: Titel,
  Abschnitt-Badge, Einreicher:in (`StatusName`), Datum, Kommentar-Anzahl; geschlossen zusätzlich „durch Protokoll vom …“
  bzw. „außerhalb geschlossen“. Button „Thema einreichen“.
- **`/themen/neu`** und **`/themen/:id/bearbeiten`:** Formular Titel, Beschreibung (`Textarea autosize`), Abschnitt
  (`SegmentedControl` Gegenwärtiges/Sonstiges, Standard Gegenwärtiges). Nach Speichern `replace` auf die Detailseite.
- **`/themen/:id`:** Kopf (Titel, Status, Abschnitt, Einreicher:in, Beschreibung mit Zeilenumbrüchen), Aktionen je Recht
  (Bearbeiten, Schließen/Wieder öffnen, Löschen mit Bestätigung), Abschnitt **„In Protokollen“**: je Eintrag Sitzungsdatum
  als `NeuerTabLink` aufs Protokoll, Badge „hier abgeschlossen“, Notizen gerendert mit dem Knoten-Renderer der
  Dokumentansicht (wiederverwenden, nicht neu bauen); „Geschlossen durch Protokoll vom …“ bzw. „außerhalb geschlossen
  von <StatusName> am …“. Darunter **Kommentare**.
- **`KommentarListe`** (neuer allgemeiner Baustein, in `docs/ui-bausteine.md` eintragen): Liste (Verfasser:in als
  `StatusName`, Zeit, „bearbeitet“), Eingabe unten (`Textarea` + „Kommentieren“), eigene bearbeiten/löschen über Menü.
- **Themen-Drawer im Protokoll:** wie die Dokument-Vorschau (`ProtokollPage.tsx:691`, `Drawer position="right"
size="min(52rem, 100%)"`), Titel = Thementitel, Tabs „Kommentare“ (`KommentarListe`, auch schreibbar) und
  „Frühere Notizen“ (Verlauf ohne das aktuelle Protokoll). Geöffnet aus der Baustein-Karte in Editor und Dokumentansicht.
- E2E: `packages/e2e/routen.ts` (`/themen`, `/themen/neu`, `/themen/:id`, `/themen/:id/bearbeiten`) und
  `setup/idQuellen.ts` (Id eines Themas, ggf. E2E-Thema anlegen).

## Doku (im selben Change)

- Neu `docs/themen.md` (Überblick, Invarianten, Datenmodell, Seiten, Rechte, API) + Zeile in `docs/README.md`.
- `docs/protokolle/bausteine.md` (neuer Baustein), `docs/protokolle.md` (Vorbelegung, Nachziehen),
  `docs/protokolle/aktionen.md` (`thema.schliessen`), `docs/protokolle/ansicht-pdf.md` (Drawer, PDF),
  `docs/posten.md` (neues Posten-Recht), `docs/datenbank.md` falls Migrationen dort gelistet werden,
  `docs/ui-bausteine.md` (`KommentarListe`).

## Phasen (je ein frischer `implementer`)

1. **Shared + API + DB:** Recht, Migrationen, Store/Fake, Routen, `themen.ts` (Shared, Schemas/DTOs), Baustein-Schema und
   Prüfung, `protokollVorschlag`-Eingabe, `themaVerlauf`, Aktion `thema.schliessen`; Unit-/Route-Tests.
2. **Web Themen-Seiten:** Navigation, Liste, Formular, Detail, `KommentarListe`, e2e-Routen.
3. **Web Protokoll:** Baustein (Knoten, Formular, Symbol, Gliederung, Dokumentansicht, PDF), Schnappschuss-Aktualisierung,
   Nachziehen-Hinweis + Modal, Themen-Drawer, Abschließen-Dialog-Anzeige.
4. **Doku** (oder je Phase mit), dann `tester` (`pnpm e2e` lokal), `browser-check` je Flow.

## Prüfabläufe

### Thema einreichen, bearbeiten, kommentieren, schließen, öffnen, löschen

Route: /themen · Breite: Telefon · Spec: ja (ändert Daten)
Vorbedingung: eingeloggt als Testuser2 (Admin); keine weitere Datenvorbereitung nötig

1. Navigiere zu `/themen` (alternativ Burger-Menü, "Sitzungen" → "Themen"); Tab "Offen" ist aktiv
2. Klick Button "Thema einreichen" (Route `/themen/neu`)
3. Feld "Titel" = "E2E Thema Flow 1"
4. Feld "Beschreibung" = "Zeile eins" Zeilenumbruch "Zeile zwei"
5. Klick Button "Thema einreichen"
   Erwartet: Weiterleitung auf `/themen/<id>`; Überschrift "E2E Thema Flow 1"; Badge "Offen"; Text
   "Eingereicht von Testuser2 am …" (fett, kein Link); Beschreibung mit zwei Zeilen; Buttons "Bearbeiten",
   "Schließen", "Löschen"; "Noch in keinem Protokoll besprochen."; "Noch keine Kommentare."
6. Klick Button "Bearbeiten" (Route `/themen/<id>/bearbeiten`, Felder vorbelegt)
7. Feld "Titel" = "E2E Thema Flow 1 geändert"
8. Klick Button "Speichern"
   Erwartet: zurück auf `/themen/<id>`; Überschrift "E2E Thema Flow 1 geändert"
9. Feld "Kommentar schreiben" = "E2E Kommentar"
10. Klick Button "Kommentieren"
    Erwartet: Kommentar erscheint mit "Testuser2 · <Datum> <Uhrzeit>" (Name ohne Link) und Text "E2E Kommentar"; Eingabefeld leer
11. Klick Button "Aktionen für den Kommentar", dann Menüeintrag "Bearbeiten"
12. Textfeld im Kommentar = "E2E Kommentar neu"; Klick Button "Speichern"
    Erwartet: Kommentar zeigt "E2E Kommentar neu" und den Zusatz "bearbeitet"
13. Klick Button "Aktionen für den Kommentar", Menüeintrag "Löschen"; im Dialog "Kommentar löschen" Klick Button "Löschen"
    Erwartet: "Noch keine Kommentare."
14. Klick Button "Schließen"
    Erwartet: Badge "Geschlossen"; Text "außerhalb eines Protokolls geschlossen von Testuser2 am …"; Button "Wieder öffnen"
    statt "Schließen"; "Bearbeiten" nicht sichtbar
15. Navigiere zu `/themen`, Klick Tab "Geschlossen"
    Erwartet: Karte "E2E Thema Flow 1 geändert" ("von Testuser2", "außerhalb eines Protokolls
    geschlossen"); die ganze Karte ist ein Link auf `/themen/<id>`
16. Klick auf die Karte, dann Klick Button "Wieder öffnen"
    Erwartet: Badge "Offen"; Buttons "Bearbeiten", "Schließen", "Löschen" wieder da
17. Klick Button "Löschen"; im Dialog "Thema löschen" (Text enthält „E2E Thema Flow 1 geändert“ … endgültig gelöscht) Klick
    Button "Löschen"
    Erwartet: Weiterleitung auf `/themen`; Tab "Offen" zeigt "E2E Thema Flow 1 geändert" nicht mehr; keine
    Konsolenfehler

### a: Offene Themen einfügen und Drawer-Kommentar

Route: /themen/neu, /protokolle/neu · Breite: Desktop ≥ 1440 (Gliederungs-Drawer zusätzlich Telefon) · Spec: ja (ändert
Daten)
Vorbedingung: Keine anderen offenen Themen. Eine bereits begonnene Sitzung (Event-Typ Sitzung, heute, Beginn in der
Vergangenheit) ohne Protokoll.

1. Auf /themen/neu: Feld „Titel“ = „E2E Thema Eins“, Feld „Beschreibung“ = „E2E Beschreibung eins“, Klick Button „Thema
   einreichen“
2. Auf /themen/neu: Feld „Titel“ = „E2E Thema Zwei“, Klick Button „Thema einreichen“
3. Auf /protokolle: Klick „Neues Protokoll“, Sitzung wählen (Radio), Klick Button „Protokoll anlegen“
4. Im Tab „Bearbeiten“: keine Karte „Eingereichtes Thema“ im Dokument. Neben der Gliederung (unter 1440px im Drawer
   „Gliederung“ der Toolbar) Bereich „Offene Themen“ mit „E2E Thema Eins“ und „E2E Thema Zwei“, je mit Button „Einfügen“
5. Klick in die Abschnittsüberschrift „Gegenwärtiges“ (Cursor am Abschnittsanfang), dann Klick Button „E2E Thema Eins
   einfügen“
6. Unter „Offene Themen“ Klick auf den Titel („E2E Thema Zwei ansehen“): Drawer mit Titel „E2E Thema Zwei“, Tab
   „Beschreibung“ aktiv, Button „An aktueller Position einfügen“; Klick darauf
7. Seite neu laden
8. In der Karte „E2E Thema Eins“: Klick Button „Kommentare (0)“, im Drawer (Tab „Kommentare“ aktiv) Feld „Kommentar
   schreiben“ = „E2E Drawer-Kommentar“, Klick Button „Kommentieren“; Drawer schließen (Escape)
9. Cursor in die Notizen von „E2E Thema Eins“, dann auf /themen/neu „E2E Thema Drei“ einreichen, zurück, Seite neu
   laden, Cursor wieder in die Notizen von „E2E Thema Eins“, Klick „E2E Thema Drei einfügen“; danach Karte „E2E Thema
   Drei“ über „Eingereichtes Thema entfernen“ → Dialog-Button „Entfernen“ wieder löschen
   Erwartet: Nach Schritt 5 steht die Karte „E2E Thema Eins“ am Anfang von „Gegenwärtiges“; nach Schritt 6 die Karte „E2E
   Thema Zwei“ direkt dahinter, der Drawer ist zu, die Karte im Blick. Beide nach dem Neuladen noch da; unter „Offene
   Themen“ stehen beide mit Badge „Im Protokoll“ statt „Einfügen“. Einreicher:in „Testuser2“ in den Karten fett, ohne
   Link. Der Kommentar-Drawer hat Tabs „Beschreibung“, „Kommentare (1)“, „Frühere Notizen (0)“, aber keinen Button „An
   aktueller Position einfügen“; danach zeigt die Karte „Kommentare (1)“. In Schritt 9 steht „E2E Thema Drei“ hinter
   „E2E Thema Eins“, nicht darin. Handy (375x812): Buttons „Kommentare (n)“ und „Frühere Notizen“ einzeilig in einer
   Zeile; Gliederung über Toolbar-Button „Gliederung“ öffnen, „Offene Themen“ sichtbar, Einfügen schließt den Drawer und
   scrollt zur neuen Karte; kein horizontaler Scroll.

### b: Abhaken, Abschließen und Verlauf

Route: /protokolle/<id>, /themen/<id> · Breite: Desktop · Spec: ja (ändert Daten)
Vorbedingung: Protokoll-Entwurf aus Ablauf a, Sitzung bereits begonnen (Button „Abschließen“ ist aktiv).

1. Notiz in die Karte „E2E Thema Eins“ = „E2E Notiz“ (in die Zeile unter dem Label „Notizen“ klicken, nicht auf das
   Label)
2. In der Karte „E2E Thema Eins“: Checkbox „Im Protokoll abschließen“ setzen
3. Notiz in die Karte „E2E Thema Zwei“ = „E2E Notiz offen“, Checkbox NICHT setzen
4. 3 Sekunden Autosave abwarten, Tab „Dokument“: Überschrift „E2E Thema Eins (abgeschlossen)“, Beschreibung,
   „Kommentare (1)“, „Frühere Notizen“, „E2E Notiz“ sichtbar
5. Klick Button „Abschließen“
6. Im Dialog „Protokoll abschließen“ ist genau eine Themen-Aktion sichtbar: „Thema schließen: „E2E Thema Eins““. Klick
   Button „Abschließen“
7. Navigation zu /themen/<id von „E2E Thema Eins“>
   Erwartet: Meldung „1 Aktion erledigt“, Protokollstatus ABGESCHLOSSEN. Thema „E2E Thema Eins“ ist GESCHLOSSEN mit
   „Geschlossen durch Protokoll … vom …“. „In Protokollen“ enthält einen Link auf das Protokoll mit Badge „HIER
   ABGESCHLOSSEN“ und der Notiz „E2E Notiz“. Es gibt keinen Button „Löschen“. Bei „E2E Thema Zwei“ steht der Status
   OFFEN, „In Protokollen“ enthält „E2E Notiz offen“, Buttons nur „Bearbeiten“, „Schließen“ und „Kommentieren“. Namen
   (Einreicher:in, Kommentare) ohne Link.

### c: Ohne Haken: Frühere Notizen im nächsten Protokoll

Route: /protokolle/neu, /protokolle/<id> · Breite: Desktop · Spec: ja (ändert Daten)
Vorbedingung: Ablauf b gelaufen, eine weitere begonnene Sitzung ohne Protokoll.

1. Neues Protokoll anlegen (Sitzung wählen, Klick Button „Protokoll anlegen“)
2. Im Tab „Bearbeiten“ prüfen: keine Karten „Eingereichtes Thema“; „Offene Themen“ zeigt „E2E Thema Zwei“, nicht „E2E
   Thema Eins“
3. Klick auf den Titel „E2E Thema Zwei“ unter „Offene Themen“, im Drawer Tab „Frühere Notizen (1)“
4. Drawer schließen, Menü „Weitere Aktionen“ → Menüpunkt „Löschen“ → im Dialog Klick Button „Löschen“ (Aufräumen des
   Entwurfs)
   Erwartet: Drawer mit Titel „E2E Thema Zwei“ und einem Eintrag „<Sitzungstitel> <Datum>“ mit „E2E Notiz offen“. Nach
   dem Löschen Weiterleitung auf /protokolle. Die Themen mit Verlauf lassen sich nicht löschen (kein Button „Löschen“).

### d: Navigation „Sitzungen“

Route: / · Breite: Telefon und Desktop · Spec: nein (nur Navigation, keine Daten; Layout-Smoke-Test deckt die Routen ab)

1. Telefon: Burger-Menü öffnen, Eintrag „Sitzungen“ (zugeklappt)
2. Klick auf den Pfeil von „Sitzungen“: klappt auf, zeigt „Protokolle“ und „Themen“, Menü bleibt offen
3. Klick auf „Themen“
4. Burger-Menü erneut öffnen
5. Klick auf den Namen „Sitzungen“
   Erwartet: Nach Schritt 3 Seite /themen, Menü geschlossen. In Schritt 4 ist „Sitzungen“ aufgeklappt, „Themen“
   hervorgehoben. Nach Schritt 5 Seite /protokolle, Menü geschlossen. Desktop: Sidebar zeigt dasselbe Verhalten ohne
   Burger-Menü.

## Stand der Umsetzung

Branch `themen-sammeln`, PR https://github.com/jSebestyen590/C4/pull/134 (Themen-Tabelle per 0307–0309 neu angelegt;
0302/0303 sind leere Platzhalter). Dev ist seit 05.12. für den Branch `feedback` freigegeben (Migrationen ab 0310): vor dem
nächsten Re-Test fragen und `themen-sammeln` neu deployen.

Migrationen beim Rebase: `feedback` belegt 0302–0304 und mergt voraussichtlich zuerst. Dann die Themen-Migrationen
lückenlos dahinter neu nummerieren und dabei zusammenfassen: die Platzhalter (alt 0302/0303) und `themen_alt_entfernen`
(alt 0307, `DROP TABLE`) ersatzlos löschen, übrig bleiben `themen` (ohne `abschnitt`), Status-Index, `thema_kommentare`,
Index, Rechte (je mit down-Datei). Auf dev laufen sie unter neuen Namen erneut, sind aber alle `IF NOT EXISTS` bzw.
`ON CONFLICT DO NOTHING` und lassen die bestehenden Tabellen samt Daten stehen; ohne `DROP TABLE` gehen keine Themen verloren. Unit-Tests, Typen, Lint, Build und `pnpm e2e` gegen dev grün.

Wichtige Dateien:

- Shared: `packages/shared/src/themen.ts` (Schemas, DTOs, `themaVerlauf`), `protokolle.ts` (`bausteinSitzungsthema`,
  `sitzungsthemaBaustein`, Prüfung), `protokollAktionen.ts` (`thema.schliessen`), `roles.ts` (`themen:verwalten`).
- API: `packages/api/src/routes/themen.ts` (alle Endpunkte `protokolle:lesen`), Store `themen.ts` + `themen.fake.ts`,
  `protokollAktionen.ts`, Migrationen `0304`–`0309`.
- Web Themen: `packages/web/src/themen/` (`themenDaten.ts`, `KommentarListe.tsx`, `ThemaVerlauf.tsx`, `ThemaAnzeige.tsx`
  mit `MitgliedName`, `ThemaFormular.tsx`), Seiten `pages/ThemenPage.tsx`, `ThemaFormularPages.tsx`, `ThemaDetailPage.tsx`,
  Routen `routes/themenRouten.tsx`.
- Web Protokoll: `protokoll/SitzungsthemaBaustein.tsx`, `ThemenDrawer.tsx` (Tabs Beschreibung/Kommentare/Frühere Notizen,
  optional Einfügen), `OffeneThemen.tsx` (unter der Gliederung in `ProtokollEditor.tsx`), Einfügen und Scrollen in
  `einfuegen.ts` (`themaEinfuegePosition`, `sitzungsthemaEinfuegen`, `zuBausteinMitteScrollen`), Knoten in
  `BausteinKnoten.tsx`, Dark-Mode-Akzent `--pk-akzent` in `dokumentAnsicht.css`.
- Navigation: `packages/web/src/navigation.ts` (+ Test), Gruppe „Sitzungen“ (`NavGruppe`) in `AppLayout.tsx`.

Feedback-Runde 1 (umgesetzt):

- Kein Abschnitt Gegenwärtiges/Sonstiges mehr am Thema; keine Vorbelegung, kein Nachziehen. Offene Themen stehen unter der
  Gliederung und werden an der Cursor-Position eingefügt (ohne vorherigen Fokus: Ende von Gegenwärtiges); eingereichte
  Themen dürfen überall stehen, wo ein Thema darf, nur nicht direkt in einem anderen eingereichten Thema.
- Themen hängen an `protokolle:lesen`; Navigation „Sitzungen“ (Protokolle, Themen) nur mit diesem Recht.
- Mitgliedsnamen in der Themen-UI (Einreicher:in, geschlossen von, Kommentare) ohne Link.
- Überschriften im Protokoll im Dark Mode heller (indigo-3); Karten-Buttons einzeilig in einer Zeile.

Abweichungen vom Plan:

- „Frühere Notizen“ in der Karte ohne Zahl (die Themenliste liefert keinen Verlauf); Zahl erst im Drawer-Tab.
- Gliederung zeigt den Thementitel mit Themen-Symbol, ohne Präfix „Thema:“.
- @Erwähnungen in Verlauf-Notizen erscheinen ohne Link (kein Mitglieder-Kontext auf der Themenseite).

Offene Punkte:

- Ein Thema, das nur als leere Karte (ohne Notiz) in einem abgeschlossenen Protokoll stand, zählt als Verlauf und lässt sich
  nicht mehr löschen. Seltener geworden, da Themen nur noch bewusst eingefügt werden.
- Klick auf das Label „Notizen“ in der Karte setzt keinen Cursor (erst die Zeile darunter).
- Nach dem Einfügen eines normalen Bausteins kann der Cursor im zuvor eingefügten eingereichten Thema stehen; ein weiteres
  Einfügen landet dann dort (Stolperfalle, beobachtet im Browser-Check).
- Browser-Check Handy: Einfügen nach Tipp in die Notizen von „E2E Thema Zwei“ landete einmal VOR Zwei statt dahinter
  (Selektion stand vermutlich am Kartenanfang, nicht in den Notizen; Klicks teils per JS). Auf dem Desktop und in den
  Unit-Tests landet es dahinter. Beim Re-Test auf dem Handy prüfen.
- Kein API-Test für 403 ohne `protokolle:lesen` (alle Status haben das Recht, Testtokens ebenso).
- Auf dev: Sitzung „E2E Sitzung Themen“ (04.12.) mit Protokoll-Entwurf (Themen „E2E Thema Eins“/„Zwei“ eingefügt),
  offenes Thema „E2E Thema Drei“.
