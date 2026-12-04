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

(werden von den `browser-check`-Läufen befüllt; erwartete Flows, alle ändern Daten → `Spec: ja`)

- Thema einreichen, bearbeiten, kommentieren, Kommentar bearbeiten/löschen (Handy).
- Thema außerhalb schließen und wieder öffnen; löschen.
- Neues Protokoll anlegen → offene Themen in Gegenwärtiges/Sonstiges; danach eingereichtes Thema über „Themen übernehmen“.
- Im Protokoll Kommentare-Drawer öffnen und kommentieren; Thema abhaken, Protokoll abschließen → Thema geschlossen,
  Verlauf am Thema zeigt Notizen und „hier abgeschlossen“.
- Thema ohne Haken → im nächsten Protokoll „Frühere Notizen“ sichtbar.
