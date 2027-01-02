# Protokolle

Sitzungsprotokolle der Mitgliederversammlungen und Sitzungen. Ein Protokoll gehört zu genau einem Sitzungs-Event und besteht
aus dem **Kopf** (Teilnahme, EMs, Gäste) und einem **Dokument** mit vier festen Abschnitten (Vergangenes, Gegenwärtiges,
Zukünftiges, Sonstiges), in dem Text und **Bausteine** stehen. Rechte: `protokolle:lesen` (alle Status: ansehen, drucken),
`protokolle:schreiben` (anlegen, bearbeiten, abschließen, löschen). Das Schreibrecht geben Admins immer, sonst ein Posten
(`POSTEN_RECHTE`, siehe [posten.md](./posten.md)).

Unterseiten (Teil dieses Features):

- [protokolle/bausteine.md](./protokolle/bausteine.md): Dokument, die Bausteine einzeln, Regeln für Stimmen und Wahlen,
  Slash-Befehle, Erwähnungen.
- [protokolle/aktionen.md](./protokolle/aktionen.md): Aktionen beim Abschließen (Events, Status, Posten, Todos).
- [protokolle/ansicht-pdf.md](./protokolle/ansicht-pdf.md): Gliederung, Dokumentansicht, Autosave-Oberfläche, Drucken, PDF, Bilder.

## Überblick

Sitzungsprotokolle der Mitgliederversammlungen und Sitzungen: Ein Protokoll gehört zu genau einem Sitzungs-Event und besteht aus dem Kopf (Teilnahme, EMs, Gäste) und einem Dokument mit vier festen Abschnitten und Bausteinen. Rechte: `protokolle:lesen` (ansehen, drucken) und `protokolle:schreiben` (anlegen, bearbeiten, abschließen, löschen; Admins immer, sonst über einen Posten). Dazu kommen die Listen „Beschlüsse“ und „Wahlen“ über alle abgeschlossenen Protokolle, die Volltextsuche und ein Archiv eingescannter alter Protokoll-PDFs. Details zu Bausteinen, Abschluss-Aktionen und Ansicht/PDF stehen auf den Unterseiten in `docs/protokolle/`.

Abschnitte: Invarianten, Seiten, Datenmodell, Dateien, Sitzungen, Kopf, Vorbelegung eines neuen Protokolls, Aktionen beim Abschließen, Offizielles Protokoll, Speichern, Bearbeitungssperre, API, Beschlüsse und Wahlen, Suche und Archiv (Index, Speicherung und Laden, Neuaufbau, Normalisierung und Suchoptionen, Rechte, Archiv-Import)

## Invarianten

- Je Event höchstens ein normales Protokoll (eindeutiger Index `protokolle_event_fassung_idx` auf `(event_id, fassung)`, Migration 0248; ein zweites gibt 409), dazu höchstens eine offizielle Kopie je Sitzung und damit je Protokoll (siehe [Offizielles Protokoll](#offizielles-protokoll)). Ein Event
  mit Protokoll lässt sich nicht löschen (409).
- Das Dokument hat immer vier Abschnitte in fester Reihenfolge; Editor und API (`protokollDokumentPruefen`) lehnen andere Formen ab.
- Ein abgeschlossenes Protokoll ist schreibgeschützt (`PUT`, `DELETE`, Bilder-Upload geben 409); gelöscht wird nur im Entwurf.
- `version` zählt bei jeder Änderung hoch; `PUT` mit veralteter `version` gibt 409 (kein Überschreiben fremder Änderungen).
- Den Schnappschuss (`schnappschuss`, `emsSchnappschuss`, `statusSchnappschuss`, `artSchnappschuss`, `naechsteSitzungSchnappschuss`)
  und die Ergebnisse der Aktionen (`kopf.aktionen`) setzt nur die API: `PUT /api/protokolle/:id` verwirft den Schnappschuss
  aus dem gesendeten Kopf (`kopfOhneSchnappschuss`) und behält die gespeicherten Aktions-Ergebnisse.
- Abschließen ist nur möglich, wenn bei jeder verbindlichen Abstimmung die Zahl der Stimmen zur Zahl der anwesenden Mitglieder passt
  (`stimmenPruefen`, sonst 400).
- Ein Protokoll lässt sich schon vor der Sitzung anlegen und bearbeiten, abgeschlossen wird es erst ab deren Beginn (400 sonst; die
  Schaltfläche ist bis dahin deaktiviert).
- Aktionen sind idempotent: Hat eine Aktion keine Wirkung mehr, gilt sie als „Bereits erledigt“; ein Fehler einer Aktion stoppt weder die
  anderen noch das Abschließen. Der Status wird **vor** den Aktionen belegt (bedingtes Update auf die Version, paralleler Aufruf: 409);
  scheitert eine Aktion, bleibt das Protokoll abgeschlossen und sie lässt sich über „Ausführen“ wiederholen
  ([protokolle/aktionen.md](./protokolle/aktionen.md#belegen-vor-dem-ausführen)).
- Die Aktionen beim Abschließen laufen bewusst nur mit `protokolle:schreiben` (ohne `users:manage`, `events:verwalten`,
  `posten:bearbeiten`), siehe [protokolle/aktionen.md](./protokolle/aktionen.md).

## Seiten

| Seite                    | Recht                  | Inhalt                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------ | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/protokolle`            | `protokolle:lesen`     | Nach Jahr gruppiert, Karten (Handy) bzw. Tabelle (ab `sm`), ganze Karte/Zeile klickbar; Badge „Entwurf“, Archiv-Einträge mit Badge „Archiv“ in der Jahresgruppe; Button „Suchen“, Button „Neues Protokoll“ nur mit Schreibrecht                                                                                                                                                 |
| `/beschluesse`           | `protokolle:lesen`     | Liste aller Beschlüsse (Datum, Beschluss, Entscheidung), Suche, Sortierung; Klick öffnet den Baustein im Drawer                                                                                                                                                                                                                                                                 |
| `/wahlen`                | `protokolle:lesen`     | Liste aller Wahlen (Datum, Posten, Gewählt), Suche, Sortierung; Klick öffnet den Baustein im Drawer                                                                                                                                                                                                                                                                             |
| `/protokolle/neu`        | `protokolle:schreiben` | Sitzung wählen (Events mit Sitzungs-Kategorie ohne Protokoll: bis zu 20 vergangene und die nächsten 5 kommenden, Badge „Kommend“, die dem Jetzt nächste vorgewählt), „Protokoll anlegen“ mit Vorbelegung                                                                                                                                                                        |
| `/protokolle/suche`      | `protokolle:lesen`     | Volltextsuche mit Filtern (Jahr von/bis, Quelle App/Archiv); Treffer je Protokoll mit allen Fundstellen, Link zum Protokoll bzw. zur Archiv-Seite                                                                                                                                                                                                                               |
| `/protokolle/archiv/:id` | `protokolle:lesen`     | Archiv-PDF (`PdfSeiten`, mit `?seite=` springt es zur Seite); mit Schreibrecht Datum, Art und Titel ändern und löschen                                                                                                                                                                                                                                                          |
| `/protokolle/<id>`       | `protokolle:lesen`     | Schreibende eines Entwurfs wechseln zwischen „Bearbeiten“ (Kopf und Editor) und „Dokument“; alle anderen und abgeschlossene Protokolle sehen nur das Dokument. `?stelle=<bausteinId>` zeigt das Dokument und scrollt einmal zum Baustein (auch im TabDrawer, dessen Pfad über `useTabDrawerPfad` gelesen wird; „Protokoll öffnen“/„In neuem Tab“ im `BausteinDrawer` setzen es) |

## Datenmodell

Tabelle `protokolle`: `id`, `event_id` (zusammen mit `fassung` eindeutig), `fassung` (`normal`/`offiziell`, schreibt immer die API), `offiziell_von` (Id des normalen Quell-Protokolls, `NULL` = normales Protokoll; ohne Fremdschlüssel, DSQL; Migrationen 0245–0249), `inhalt` (Text, TipTap-JSON), `kopf` (Text, JSON), `status`
(`entwurf`/`abgeschlossen`), `version` (zählt bei jeder Änderung hoch), `erstellt_von/_am`, `geaendert_von/_am`. Migrationen
`0110`–`0113` und `0163`–`0165` (Sperre; siehe [datenbank.md](./datenbank.md)); `event_kategorien.protokoll` ist das Sitzungs-Häkchen, `event_kategorien.protokoll_art` die Art der Sitzung.

Archiv: Tabelle `protokoll_archiv` (`id`, `sha256` eindeutig über `protokoll_archiv_sha_idx`, `datum`, `art`, `titel`, `dateiname`, `s3_key`, `groesse`, `seiten`, `erstellt_am`, `geaendert_von/_am`) und `protokoll_archiv_seiten` (`archiv_id`, `seite`, `text`, `ueberschriften`; Primärschlüssel `(archiv_id, seite)`), Migrationen 0333–0336. Der Seitentext dient nur dem Index-Aufbau und dem Import. `ueberschriften` ist `text` mit JSON (`Ueberschrift[]`: `text`, `ebene` 1|2, `offset` = Zeichenposition im Seitentext; DSQL kennt kein `jsonb`) oder `NULL`/leer, wenn keine abgeleitet wurde.

## Dateien

| Bereich | Dateien                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API     | `packages/api/src/protokolle.ts` (Store, Versionsprüfung), `protokolleAnsicht.ts` (Listen, Teilnahme, Schnappschuss), `protokollAktionen.ts` (Aktionen ausführen), `protokollbilder.ts` (S3), `protokollSuche.ts` (Suchindex), `protokollArchiv.ts` (Archiv-Store, S3, presigned URL), `protokolle.fake.ts`, Routen in `routes/protokolle.ts` (`/api/protokolle…`)                                                                                                                                                                                               |
| Shared  | `packages/shared/src/protokollSuche.ts` (Such- und Archiv-Schemas, DTOs, Normalisierung), `protokollTitel.ts` (Baustein-Titel), `packages/shared/src/protokolle.ts` (Typen, Prüfung, Vorbelegung, Wahl-Ergebnis; kennt TipTap nicht, nur die Knotenformen), `protokollAnwesenheit.ts`, `protokollStimmen.ts`, `protokollAktionen.ts`                                                                                                                                                                                                                             |
| Web     | Seiten `pages/ProtokollePage.tsx`, `BeschluessePage.tsx`, `WahlenPage.tsx` (mit `protokoll/BausteinListeKopf.tsx`, `BausteinDrawer.tsx`, `bausteinListenLogik.ts`; Hooks `useBeschluesse`/`useWahlen`), `ProtokollNeuPage.tsx`, `ProtokollPage.tsx`, `ProtokollSuchePage.tsx`, `ProtokollArchivPage.tsx`, `Fundstelle.tsx`; `ProtokollKopf.tsx`, `protokollDaten.ts`, `useProtokollAutosave.ts`; Editor, Ansicht und PDF unter `protokoll/` (u. a. `ProtokollEditor.tsx`, `BausteinFormulare.tsx`, `slashLogik.ts`, `gliederung.ts`, `dokumentDaten.ts`, `pdf/`) |
| Tests   | Shared: `protokolle.test.ts`, `protokollAnwesenheit.test.ts`, `protokollStimmen.test.ts`, `protokollAktionen.test.ts`, `protokollThemen.test.ts`; Web: `protokoll/*.test.ts(x)`; API: Protokoll-Abschnitte in `app.test.ts`                                                                                                                                                                                                                                                                                                                                      |

## Sitzungen

- Eine Kategorie mit Teilnahme bekommt in den Kalender-Einstellungen das Häkchen **„Sitzung mit Protokoll“**
  (`event_kategorien.protokoll`; für Dienste-Kategorien 400). Events dieser Kategorie sind Sitzungen. Siehe auch
  [kalender.md](./kalender.md).
- **Art der Sitzung** (`protokollArt` an der Kategorie, `sitzung` oder `mitgliederversammlung`, Standard `sitzung`) bestimmt
  die Beschlussfähigkeit: Sitzung = mehr als die Hälfte der Mitglieder, Mitgliederversammlung = mehr als zwei Drittel.
  Gezählt werden nur Teilnehmende mit Status `mitglied` (nicht Anwärter:in, EM, Extern). Wer „da“ (`anwesend`) ist, zählt ab Beginn,
  **außer** wenn sein erster Anwesenheits-Baustein (in Dokument-Reihenfolge) ein „Erscheint“ ist: Dann zählt er erst ab diesem
  Baustein. Wessen erster Baustein „Geht“ ist, zählt zu Beginn mit; „Geht“ nimmt ihn heraus, „Erscheint“ holt ihn wieder dazu (`anwesenheitsVerlauf` in
  `packages/shared/src/protokollAnwesenheit.ts`, das den Stand auch an jeder Abstimmung, Aufnahme und jedem Austritt festhält; für das Meinungsbild zählt es alle Anwesenden
  (jeder Status plus gewählte EMs, Gäste sind Freitext und zählen nicht) als `anwesendePersonen`).
- Je Event gibt es höchstens ein Protokoll (eindeutiger Index; ein zweites gibt 409). Abgesagte Events und Events anderer
  Kategorien nimmt die API nicht an (400).
- **Löschschutz:** Ein Event mit Protokoll lässt sich nicht löschen (409); erst das Protokoll löschen (nur im Entwurf).
- **Serien** löschen oder ersetzen ein Event mit Protokoll nie: Es zählt in Serienänderungen als geändert und bleibt.

## Kopf

Der Kopf ist ein Formular über dem Dokument, nicht Teil des Editors (`kopf` als JSON).

- **Teilnahme** aller aktiven Anwärter:innen und Mitglieder (ohne Deaktivierte und Externe) mit den drei Werten `anwesend`,
  `entschuldigt`, `unentschuldigt` (Anzeige „da / entsch. / fehlt“). Der Wert `verspaetet` bleibt nur für alte Daten im Schema
  und gilt überall als `anwesend` (`teilnahmeNormalisiert`); die API liefert ihn nie, der Schnappschuss speichert `anwesend`.
- **Feste Teilnahme:** Wer in einem Baustein Erscheint oder Geht steht, ist im Kopf auf „da“ festgestellt (Auswahl gesperrt) und
  zeigt seine Zeiten aus den Bausteinen: „ab 21:00“ (erstes Erscheint), „bis 22:10“ (letztes Geht) oder „ab 21:00 · bis 22:10“
  (`anwesenheitsZeiten`, live aus dem Dokument, auch lesend). Entfällt die Person aus allen Bausteinen, endet die Sperre.
- **Ableitung** aus den eigenen Antworten auf das Sitzungs-Event (`teilnahmeAbleiten`): Zusage = anwesend, Absage =
  entschuldigt, keine Antwort = unentschuldigt.
- **Nur Überschreibungen** stehen im `kopf` (`teilnahme`: Mitglied → Wert). Alle anderen folgen im Entwurf live dem Event; ein
  Punkt markiert Abweichungen. „Aus der Sitzung übernehmen“ verwirft alle Überschreibungen. Wählt man wieder den abgeleiteten
  Wert, entfällt die Überschreibung. Auf dem Handy ist die Liste eingeklappt.
- **EMs:** Auswahl aus den aktiven EM-Mitgliedern plus Freitext (`emsFreitext`). Ohne Auswahl (`ems: null`) gelten die EMs mit
  Zusage; wer ausgewählt wird, ersetzt diese Ableitung. Externe EMs ohne App stehen als Chips (Name, mit „x“ entfernbar); alte
  Freitext-Namen bleiben lesbar.
- **Gäste:** nur Freitext, ebenfalls als Chips. `/erscheint` und `/geht` können unbekannte Namen als Gast oder EM hier eintragen
  (siehe [bausteine.md](./protokolle/bausteine.md)).
- **Ende** (`ende`, `HH:MM`, optional): Ende der Sitzung; das Zeitfeld im Kopf oder der Befehl `/ende` (setzt die aktuelle Zeit).
- **Sitzungsleitung, Protokollführung** (`sitzungsleitung`, `protokollfuehrung`, je ein Mitglied oder leer; beim Anlegen
  wird die Protokollführung auf die anlegende Person gesetzt), **Eröffnung** (`eroeffnung`, `HH:MM`). Im Formular sind „Sitzungsleitung“ und
  „Protokoll“ durchsuchbare Auswahlfelder („username (Vorname Nachname)“), „Eröffnung“ ein Zeitfeld. Lesend steht alles als Text im Kopf.
  `verspaetung` (Zeit je Mitglied) bleibt nur aus Kompatibilität im Schema, wird nicht mehr geschrieben oder angezeigt.
- **Automatisch „da“:** Bekommt ein Baustein Erscheint oder Geht eine Person (Einfügen oder Personenwechsel) und gilt sie im Kopf nicht
  als `anwesend`, setzt das die Überschreibung `anwesend` (`kopfNachAnwesenheit`), siehe Slash-Befehle.
- **Beschlussfähigkeit:** Der Kopf zeigt live „Beschlussfähig: 13 von 25 Mitgliedern anwesend (nötig: 13)“ (rot: „Nicht
  beschlussfähig“) aus der Teilnahme zu Beginn (ohne die, die später per Erscheint kommen) und der Art der Sitzung.
- **Nächste Sitzung** (`naechsteSitzung`): `null` = automatisch, sonst `{ eventId, datum, uhrzeit }` von Hand. Automatisch ist die
  erste nicht abgesagte Sitzung nach dieser (jede Kategorie mit Häkchen „Sitzung mit Protokoll“, jede Art; live aus dem Kalender,
  `kommendeSitzungen`). Im Bearbeiten-Modus steht unter dem Editor die Karte „Nächste Sitzung“
  (`protokoll/NaechsteSitzungKarte.tsx`, nicht Teil des Dokuments): Wert „Di, 10.11.2026, 20:00 · Sitzung (aus dem Kalender)“ mit „Im Kalender
  öffnen“ (neuer Tab); „Ändern“ blendet eine Auswahl der kommenden Sitzungen oder Datum und Uhrzeit ein, „Automatisch“ setzt zurück. Dazu der **Ort** der
  nächsten Sitzung (Standard „C4“, wird im Dokument genannt).
- **Schnappschuss:** „Abschließen“ friert Teilnahme, gewählte EMs, den Mitglieds-Status aller Teilnehmenden, die Art der Sitzung und den
  automatischen Vorschlag für die nächste Sitzung ein
  (`schnappschuss`, `emsSchnappschuss`, `statusSchnappschuss`, `artSchnappschuss`, `naechsteSitzungSchnappschuss`). Danach zeigt
  das Protokoll genau diese Personen und Werte; spätere Zu- oder Absagen, Statuswechsel oder Deaktivierungen ändern sie nicht.
  „Wieder öffnen“ verwirft den Schnappschuss, der Entwurf folgt wieder dem Event. Den Schnappschuss setzt nur die API, ein
  Speichern des Entwurfs löscht ihn.

## Vorbelegung eines neuen Protokolls

`protokollVorschlag` (Shared, getestet) baut das Dokument aus dem **Kalender** und dem Protokoll der letzten **früheren** Sitzung;
Der Kopf startet leer, Sonstiges bleibt leer. Die API (`protokollVorschlagFuer`) lädt dafür die Events ab
dem Tag der letzten Sitzung (ohne Vorgänger ab 92 Tage vor der neuen Sitzung) bis drei Jahre nach der neuen Sitzung, dazu die
Events, auf die das alte Protokoll zeigt.

- **Vergangenes:** Jedes Event, das nach dem Beginn der letzten Sitzung begann (ohne Vorgänger: in den letzten 92 Tagen) und vor
  dem Tag der neuen Sitzung endet, wird ein Baustein **Vergangenes Event** (Name, Datum, `eventId`, leerer Text). Dazu kommen
  die vergangenen Event-Bausteine des alten Protokolls. Nach Datum sortiert.
- **Zukünftiges:** Jedes Event, das am Tag der Sitzung oder später endet (keine Zeitgrenze), wird ein Event-Baustein mit leerer
  Aufzählung, dazu die zukünftigen Event-Bausteine des alten Protokolls samt Freitext (ohne Abstimmungen, Meinungsbilder,
  Wahlen). Nach Datum und Beginn sortiert; Bausteine ohne `eventId` aus dem alten Protokoll bleiben wie geschrieben am Ende.
- **Ausgelassen** werden abgesagte Events, Serien-Events (`serie` gesetzt) und Sitzungen. Steht ein Event schon im alten
  Protokoll, kommt es trotzdem (auch als Serien-Event) mit seinen Notizen. Jede `eventId` erscheint einmal; Events, die es im
  Kalender nicht mehr gibt, bleiben wie geschrieben.
- **Wiederholung nicht beschlussfähiger Abstimmungen:** War die Sitzung bei einer Abstimmung, einem Austritt mit Abstimmung, einer
  Aufnahme, Wahl oder Auswahl des alten Protokolls nicht beschlussfähig (`nichtBeschlussfaehigeAbstimmungen` in `protokollAnwesenheit.ts`, nach
  `anwesenheitsVerlauf` an der Stelle des Bausteins; ein Meinungsbild zählt nie), kommt derselbe Baustein ins **Gegenwärtiges** der
  neuen Sitzung, auch wenn er in den Notizen eines anderen Bausteins stand (er steht dann oben im Abschnitt, in Dokument-Reihenfolge).
  Antrag, Person bzw. Posten, „Gilt ab“, Anzahl, Stimmen pro Person, Kandidat:innen und „Nicht angetreten“ bleiben, alle Stimmen sind 0, `annahme` leer, Ergebnis `null`,
  Stichwahlen und Notizen leer, neue Id, `wiederholung` zeigt auf Datum und Titel der alten Sitzung. Nur das neue Ergebnis zählt. Ist die
  Wiederholung wieder nicht beschlussfähig, kommt sie in der nächsten Sitzung erneut. Die API ermittelt die Ids aus Teilnahme, EMs und
  Art des alten Protokolls (live im Entwurf, Schnappschuss wenn abgeschlossen) und gibt sie als `wiederholen` mit.
- **Themen:** Neue Protokolle bekommen keine Themen-Bausteine; offene [Themen](./themen.md#zusammenspiel-mit-protokollen) fügt man im Editor über „Offene Themen“ unter der Gliederung ein.
- **Der Kalender gewinnt:** Name, Datum, Uhrzeiten, Kategorie, Verantwortliche:r und Dienste (`schichtenAusEvent`, Umkehrung der
  Vorlage-Umrechnung `ausVorlage`) kommen aus dem Kalender, die Notizen aus dem alten Protokoll. Alle Bausteine bekommen neue Ids.

## Aktionen beim Abschließen

Beim Abschließen führt das Protokoll die Aktionen seiner Bausteine aus (Events, Status, Posten, Todos). Regeln und Ablauf
stehen in [protokolle/aktionen.md](./protokolle/aktionen.md). Die Karte „Aktionen“ eines abgeschlossenen Protokolls steht
unter dem Dokument.

## Offizielles Protokoll

Das normale Protokoll nennt Spitznamen und enthält viel Unsinn. Aus einem **abgeschlossenen** normalen Protokoll legt die Protokollant:in
eine offizielle Kopie an (`POST /api/protokolle/:id/offiziell`, Recht `protokolle:schreiben`): `inhalt` und `kopf` (samt
Schnappschuss) werden kopiert, Status `entwurf`, gleiche `event_id`, `offiziell_von` = Id der Quelle. Die Kopie wird danach wie ein
Protokoll bearbeitet (Sperre, Autosave, Version); Echtnamen und Farblosigkeit im Dokument/PDF sind Sache der Web-Oberfläche.

- 400, wenn die Quelle selbst offiziell oder nicht abgeschlossen ist; 409 mit `offiziellId`, wenn es schon eine Kopie gibt (je Sitzung
  genau eine, über den Index auf `(event_id, fassung)`).
- **Bilder:** Schlüssel gehören zum Präfix ihres Protokolls (`protokollbilder/<id>/`, das `PUT` prüft das). Die Kopie bekommt deshalb
  eigene S3-Objekte (`Protokollbilder.kopieren`), die Schlüssel im Inhalt werden umgeschrieben; Löschen der Kopie löscht nur deren Bilder.
- **Keine Aktionen:** Abschließen und Wieder öffnen der Kopie setzen nur den Status (Schnappschuss bleibt, keine Prüfung von Beginn und
  Stimmen, `aktionen` wird ignoriert). `GET …/aktionen` liefert eine leere Liste, `POST …/aktionen` gibt 409. Die Ansicht der Kopie
  zeigt immer den Schnappschuss der Quelle, nie Live-Daten.
- **Zuordnung zum Event:** `nachEvent` (Kalender-Löschschutz, „schon ein Protokoll“), Vorbelegung neuer Protokolle und die Sitzungsauswahl
  kennen nur das normale Protokoll; die Kopie zählt nicht als eigenes Protokoll der Sitzung.
- **Löschen:** Die Quelle lässt sich nicht löschen, solange es eine Kopie gibt (409 mit `offiziellId`); die Kopie lässt sich im Entwurf
  löschen. Die Quelle bleibt wieder öffnenbar, die Kopie ändert sich dadurch nicht.
- `ProtokollDto` und der Listeneintrag tragen `offiziellVon` (Kopie → Quelle) und `offiziellId` (Quelle → Kopie).
- **Oberfläche:** Auf einem abgeschlossenen normalen Protokoll (mit `protokolle:schreiben`, ohne Kopie) steht „Offizielles Protokoll
  erstellen“ samt Erklärung; danach öffnet die Seite die Kopie. Gibt es eine Kopie, verlinkt das Original „Offizielles Protokoll
  öffnen“, die Kopie trägt das Badge „Offiziell“ und den Link „Zum Original-Protokoll“; die Liste zeigt das Badge ebenfalls. Beim
  Abschließen der Kopie entfallen Aktionen, Aktionen-Karte, Stimmenprüfung und die Prüfung auf den Beginn der Sitzung. Dokument,
  Vorschau, Druck und PDF zeigen Klarnamen und keine Statusfarben
  ([protokolle/ansicht-pdf.md](./protokolle/ansicht-pdf.md#dokumentansicht)); der Editor bleibt unverändert.

## Speichern

- **Autosave** 2 Sekunden nach der letzten Änderung (Dokument und Kopf), Speichern überlappt nie. Nach einem **fehlgeschlagenen**
  Speichern versucht er es bis zu dreimal von selbst erneut (nach 2, 5 und 10 Sekunden); danach bleibt es bei „Nicht gespeichert.“
  bis zur nächsten Änderung oder „Erneut versuchen“ in der Statuszeile. Details:
  [protokolle/ansicht-pdf.md](./protokolle/ansicht-pdf.md#autosave-oberfläche).
- **Versionskonflikt:** `PUT` trägt die geladene `version`; hat jemand anderes inzwischen gespeichert, antwortet die API mit 409
  (und der aktuellen `version` sowie `geaendertVon`, wer zuletzt gespeichert hat). Die Seite zeigt „<Name> hat das Protokoll
  inzwischen geändert.“ (Name als `StatusName`; ohne bekannte Person „Jemand anderes …“) mit **Neu laden**.
  Der Autosave sendet danach nichts mehr; „Neu laden“ lädt den Server-Stand und **verwirft den lokalen, ungespeicherten Stand**.
- **Bearbeitungssperre:** siehe [Bearbeitungssperre](#bearbeitungssperre); ohne Sperre geben `PUT` und Abschließen 409.
- **Abschließen / Wieder öffnen:** Der Dialog erklärt das Einfrieren der Teilnahme und listet die [Aktionen](./protokolle/aktionen.md). Vorher wird gespeichert. Passen Stimmen nicht zur
  Anwesenheit (siehe oben, mit den Live-Daten der Seite), listet der Dialog jede Stelle als Link, der zum Baustein scrollt, und
  „Abschließen“ ist gesperrt. Ein
  abgeschlossenes Protokoll ist schreibgeschützt (409 bei `PUT`/`DELETE`).
- **Löschen** nur im Entwurf (Knopf „Löschen“ mit Bestätigung).
- **Drucken und PDF:** siehe [protokolle/ansicht-pdf.md](./protokolle/ansicht-pdf.md#drucken).

## Bearbeitungssperre

Einen Entwurf bearbeitet immer nur **ein Tab** (Seite im Browser) gleichzeitig; so überschreiben sich zwei Schreibende nicht mehr
(zusätzlich zur Versionsprüfung).

- **Eine Sperre je Tab:** Jeder Tab erzeugt beim Laden eine zufällige Kennung (`TAB_ID` in `protokollDaten.ts`, nur im Speicher) und
  sendet sie als Header `X-Tab-Id`. Dieselbe Person in einem zweiten Tab oder auf einem zweiten Gerät ist ebenfalls gesperrt.
- **Dauer:** Die Bearbeiten-Seite schickt alle 30 s einen Herzschlag (`POST /api/protokolle/:id/sperre`); ohne Herzschlag läuft die
  Sperre 2 Minuten nach dem letzten ab (`PROTOKOLL_SPERRE_MS`). Verlassen der Seite (Unmount, `pagehide`) gibt sie frei
  (`DELETE`, mit `keepalive`). Es gibt **keine Übernahme**: Auch Admins brechen eine Sperre nicht; andere warten auf Ablauf oder Freigabe.
- **Nur Entwürfe:** Abgeschlossene Protokolle sind nicht sperrbar (409 „abgeschlossen“) und unverändert. Abschließen oder Wieder
  öffnen löscht die Sperre. Wieder öffnen braucht keine Sperre (es gibt keine zu halten).
- **Server:** `PUT /api/protokolle/:id` und `PUT …/status` (Abschließen) verlangen die Sperre mit passender Tab-Kennung. Sonst 409
  `{ error: 'Das Protokoll wird gerade von jemand anderem bearbeitet.', sperre: { von: <Mitglied mit username und status | null>, eigene } }`;
  `eigene` ist wahr, wenn dieselbe Person in einem anderen Tab sperrt. Die Sperre ändert `version` nicht.
- **Race-Sicherheit (DSQL):** Nehmen und Verlängern ist ein einziges bedingtes `UPDATE` der Zeile (frei, abgelaufen oder derselbe
  Tab); bei gleichzeitigen Versuchen entsteht ein Konflikt (40001), den der bestehende Retry wiederholt.
- **Oberfläche:** Ohne Sperre sehen alle das Dokument schreibgeschützt mit dem Hinweis „<Name> bearbeitet das Protokoll gerade.“
  (bzw. „Du bearbeitest das Protokoll gerade in einem anderen Tab oder auf einem anderen Gerät.“); „Abschließen“ ist gesperrt.
  Die Seite prüft alle 30 s erneut; ist die Sperre frei, nimmt sie sie, lädt die neueste Version und wird bearbeitbar mit dem Hinweis
  „Das Protokoll ist jetzt frei, du kannst es bearbeiten.“ Bekommt der Autosave die Sperr-409, hört er auf zu speichern und die Seite
  wechselt in diese Ansicht (nicht gespeicherte lokale Änderungen gehen beim Neuladen verloren). Code: `useProtokollSperre.ts`
  (Hook, in `ProtokollPage`), `protokoll/SperreHinweis.tsx`, `useProtokollAutosave.ts`.
- **Verlassen der Seite:** Die Freigabe wartet auf das letzte Speichern (`verlassen` im Autosave: speichert sofort, nach einem
  Fehlschlag mit den Wiederholungen nach 2, 5 und 10 s, danach gibt es auf); erst dann geht `DELETE`. Sonst käme das Speichern nach
  der Freigabe und bekäme 409. `pagehide` gibt weiter sofort frei. Kommt jemand während des Abschieds zum selben Protokoll zurück,
  wartet der neue Aufruf ihn ab, nimmt die Sperre danach und lädt die Version neu (`beiFrei`).
- **Abschließen gesperrt:** Unter der Knopfzeile steht der Grund: „Abschließen geht ab Beginn der Sitzung.“ oder, bei fremder
  Sperre, „Abschließen geht erst, wenn das Protokoll wieder frei ist.“ (nur einer, der erste hat Vorrang).
- **Löschen:** `DELETE /api/protokolle/:id` gibt 409 (gleiche Form wie oben), solange ein anderer Tab eine gültige Sperre hält; der eigene Tab, eine freie oder abgelaufene Sperre erlauben es.
- **Verlorene Änderungen:** Wer die Sperre verliert, verliert beim Neuladen lokale, noch nicht gespeicherte Änderungen (bewusst so entschieden).
- **Speicher:** Spalten `sperre_sub`, `sperre_tab`, `sperre_bis` an `protokolle` (Migrationen 0163–0165).

## API

| Route                                | Recht                  | Inhalt                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------ | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/protokolle`                | `protokolle:lesen`     | `{ protokolle, archiv }`: Protokolle mit Id, Sitzung (Titel, Beginn), Status, zuletzt geändert (neueste Sitzung zuerst); `archiv` die Archiv-Einträge (Id, Datum, Art, Titel, Seiten)                                                                                                                                                                                                                                                                                        |
| `GET /api/protokolle/beschluesse`    | `protokolle:lesen`     | `{ beschluesse }` (`BeschlussListenDto[]`) aller abgeschlossenen normalen Protokolle                                                                                                                                                                                                                                                                                                                                                                                         |
| `GET /api/protokolle/wahlen`         | `protokolle:lesen`     | `{ wahlen }` (`WahlListenDto[]`) aller abgeschlossenen normalen Protokolle                                                                                                                                                                                                                                                                                                                                                                                                   |
| `GET /api/protokolle/suche`          | `protokolle:lesen`     | `?q=` (3–200 Zeichen), `von`, `bis` (Jahre), `quelle` (`alle` Standard) → `{ treffer }`, siehe [Suche und Archiv](#suche-und-archiv)                                                                                                                                                                                                                                                                                                                                         |
| `GET /api/protokolle/archiv/:id`     | `protokolle:lesen`     | Archiv-Eintrag mit presigned URL des PDFs (404 unbekannt)                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `PUT /api/protokolle/archiv/:id`     | `protokolle:schreiben` | `{ datum, art, titel }` korrigiert die Metadaten, stößt den Index-Neuaufbau an                                                                                                                                                                                                                                                                                                                                                                                               |
| `DELETE /api/protokolle/archiv/:id`  | `protokolle:schreiben` | löscht Eintrag, Seitentexte und PDF, stößt den Index-Neuaufbau an                                                                                                                                                                                                                                                                                                                                                                                                            |
| `GET /api/protokolle/:id`            | `protokolle:lesen`     | Inhalt, Kopf, `version`, Teilnahme- und EM-Listen (live abgeleitet, abgeschlossen aus Schnappschuss), `naechsteSitzungVorschlag` (`{ eventId, titel, beginn }` oder `null`; live, abgeschlossen eingefroren), `naechsteSitzungen` (kommende Sitzungen zur Auswahl, höchstens 10, nur im Entwurf)                                                                                                                                                                             |
| `POST /api/protokolle/:id/offiziell` | `protokolle:schreiben` | legt die offizielle Kopie eines abgeschlossenen normalen Protokolls an → 201 `{ id }`; 400/409 siehe [Offizielles Protokoll](#offizielles-protokoll)                                                                                                                                                                                                                                                                                                                         |
| `GET /api/protokolle/sitzungen`      | `protokolle:schreiben` | Sitzungen ohne Protokoll (bis zu 20 vergangene und die nächsten 5 kommenden)                                                                                                                                                                                                                                                                                                                                                                                                 |
| `GET /api/protokolle/vorschlag`      | `protokolle:schreiben` | `?eventId=` → vorbelegtes `{ inhalt, kopf }`                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `POST /api/protokolle`               | `protokolle:schreiben` | `{ eventId, inhalt?, kopf? }` → 201 `{ id }`; ohne `inhalt`/`kopf` gilt die Vorbelegung; 409 bei zweitem Protokoll                                                                                                                                                                                                                                                                                                                                                           |
| `POST /api/protokolle/:id/sperre`    | `protokolle:schreiben` | Header `X-Tab-Id`: Bearbeitungssperre nehmen oder verlängern → `{ bis }`; 409 mit `sperre` (siehe [Bearbeitungssperre](#bearbeitungssperre)) oder bei abgeschlossenem Protokoll                                                                                                                                                                                                                                                                                              |
| `DELETE /api/protokolle/:id/sperre`  | `protokolle:schreiben` | Header `X-Tab-Id`: gibt die Sperre frei, nur für den haltenden Tab (sonst ohne Wirkung)                                                                                                                                                                                                                                                                                                                                                                                      |
| `PUT /api/protokolle/:id`            | `protokolle:schreiben` | `{ inhalt, kopf, version }` → `{ version, geaendertAm }`; 409 bei veralteter Version, abgeschlossen oder ohne Sperre                                                                                                                                                                                                                                                                                                                                                         |
| `PUT /api/protokolle/:id/status`     | `protokolle:schreiben` | `{ status, aktionen? }` (`entwurf`/`abgeschlossen`, `aktionen` = gewählte Aktions-Ids): Abschließen braucht die Sperre (409 sonst), geht erst ab Beginn der Sitzung (400 sonst; Wieder öffnen immer), friert die Teilnahme ein (400 mit allen Stimmen-Fehlern auf Deutsch, wenn Stimmen nicht zur Anwesenheit passen) und führt die gewählten Aktionen aus, Wieder öffnen löst die Teilnahme. Antwort `{ status, version, geaendertAm, aktionen: ProtokollAktionAusgang[] }` |
| `POST /api/protokolle/:id/bilder`    | `protokolle:schreiben` | `{ groesse }` (1 Byte bis 5 MB) → `{ uploadUrl, schluessel }`, nur im Entwurf (409 sonst), siehe [Bilder](./protokolle/ansicht-pdf.md#bilder)                                                                                                                                                                                                                                                                                                                                |
| `PUT /api/protokolle/:id/pdf`        | `protokolle:schreiben` | `{ dateiname, base64 }` speichert das PDF eines **abgeschlossenen** Protokolls in OneDrive (409 sonst, 413 über 4 MB, 503 wenn OneDrive nicht verbunden oder nicht erreichbar) → `{ gespeichert: true, pfad }`                                                                                                                                                                                                                                                               |
| `GET /api/protokolle/:id/aktionen`   | `protokolle:schreiben` | `{ aktionen: ProtokollAktionDto[] }`, live aus dem gespeicherten Inhalt berechnet (auch erledigte und gescheiterte)                                                                                                                                                                                                                                                                                                                                                          |
| `POST /api/protokolle/:id/aktionen`  | `protokolle:schreiben` | `{ aktionen: string[] }` führt Aktionen eines **abgeschlossenen** Protokolls (erneut) aus (409 im Entwurf); Antwort `{ version, ergebnisse, aktionen }`                                                                                                                                                                                                                                                                                                                      |
| `DELETE /api/protokolle/:id`         | `protokolle:schreiben` | nur im Entwurf (409 sonst, auch bei fremder Sperre)                                                                                                                                                                                                                                                                                                                                                                                                                          |

`GET /api/protokolle/:id` liefert zusätzlich `bilder` (Schlüssel → URL, siehe [Bilder](./protokolle/ansicht-pdf.md#bilder)). `DELETE /api/protokolle/:id` löscht auch die Bilder des Protokolls.

`DELETE /api/kalender/events/:id` antwortet 409, solange das Event ein Protokoll hat.

## Beschlüsse und Wahlen

Unter „Sitzungen“ gibt es die Listen **Beschlüsse** (`/beschluesse`) und **Wahlen** (`/wahlen`). Sie lesen nur abgeschlossene
normale Protokolle (keine Entwürfe, kein Archiv). Der Store (`abgeschlosseneMitMarker`) filtert dafür in SQL (`position(marker in inhalt)`), nur Protokolle mit einem passenden Baustein laden ihren Volltext.

- **Beschluss** = Abstimmung, Aufnahme, Austritt mit Abstimmung (Ehrenmitgliedschaft) oder Auswahl. Spalten: Datum der Sitzung,
  Beschluss (Titel; „Aufnahme von X“, „Ehrenmitgliedschaft von X“, Person ohne Link als `StatusName`, sonst Freitextname oder „Person offen“),
  Entscheidung (Badge „Angenommen“, „Abgelehnt“, „Offen“; bei Auswahl „Ergebnis: A, B“).
- **Wahl**: Spalten Datum, Posten, Gewählt. „Gewählt“ sind die Annehmenden laut `wahlErgebnis`; ohne Ergebnis steht „Kein Ergebnis“.
- Standard-Sortierung: Datum absteigend. Handy: Karten mit `SortierAuswahl`, ab `sm` Tabelle mit `SortierKopf`.
- Suche und Sortierung laufen im Browser über alle Einträge (`bausteinListenLogik.ts`, Normalisierung `suchNormalisieren`:
  Groß-/Kleinschreibung, Umlaute, ß egal) über Titel/Posten, Personen (Username, Vor-, Nachname, Freitext), Entscheidungstext und Sitzungstitel.
- Zustand in der URL: `q` (Suche), `sort` (`datum`, `beschluss`, `entscheidung` bzw. `datum`, `posten`), `richtung` (`auf`/`ab`),
  `baustein=<protokollId>:<bausteinId>` (Drawer offen). Standardwerte stehen nicht in der URL; `q`, `sort`, `richtung` setzen per `replace`.
- Klick auf Karte/Zeile öffnet den `BausteinDrawer` (Push von `baustein`, Zurück schließt ihn): der Baustein wie im Dokument
  (`ProtokollBausteinAnsicht`, inkl. Notizen), „Protokoll öffnen“ (im `TabDrawer`, die URL bleibt) und „In neuem Tab“.

## Suche und Archiv

Alle mit `protokolle:lesen` durchsuchen **abgeschlossene** App-Protokolle (auch offizielle Kopien) und das **Archiv** (eingescannte alte Protokoll-PDFs, per Skript importiert, keine Upload-Oberfläche). Entwürfe sind nicht im Index. Das Archiv-Metadatum `art` (nur zur Anzeige „Datum · Art“, kein Suchfilter) ist `sitzung` oder `mitgliederversammlung` (`PROTOKOLL_ARTEN`); mit `protokolle:schreiben` lassen sich Datum, Art und Titel eines Eintrags in der App korrigieren und der Eintrag löschen.

- **Index:** MiniSearch (`packages/api/src/protokollSuche.ts`). Ein Suchdokument ist ein Abschnitt eines App-Protokolls (Kopf, Vergangenes, Gegenwärtiges, Zukünftiges, Sonstiges) bzw. eine PDF-Seite. Die API gruppiert die Treffer je Protokoll: Seiten à 20 Protokolle (`SUCHE_SEITE`; Query-Parameter `ab` = Position in der nach Datum sortierten Kandidatenliste, Default 0; Antwort `{ treffer, gesamt, gesamtGenau, weiterAb?, gekappt? }`; die nächste Seite startet bei `weiterAb`, fehlt es, kommt nichts mehr) mit allen Fundstellen (eine je Baustein-Teil bzw. Abschnitt, bei Archiv je Seite). Ohne Phrase ist `gesamt` die exakte Zahl der passenden Protokolle (`gesamtGenau` true). Phrasen prüfen die Texte (höchstens 20 Abschnitte/Seiten je Protokoll, höchstens 300 Kandidaten, `PHRASE_MAX_PROTOKOLLE`): Die Prüfung beginnt bei `ab` und stoppt, sobald ein Treffer mehr als eine Seite gefunden ist; dessen Position ist `weiterAb`. Dann ist `gesamt` nur die Zahl der in dieser Anfrage gefundenen Treffer und `gesamtGenau` false; sind die Kandidaten durchgeprüft, ist `gesamtGenau` true (das Web addiert die früheren Seiten). `gekappt` ist true, wenn mehr als 300 Protokolle zu den Wörtern passten und die Phrase nur die neuesten/ältesten 300 prüfte; `ort` = Abschnittsname oder „Seite N“).
- **Speicherung und Laden:** Datei `suchindex/protokolle.json` im Profilbild-Bucket (unkomprimiert, `{ optionen, stand, index }`). Die API prüft per `HeadObject` den ETag und lädt nur bei Änderung neu; der Cache hält das Laden als Promise. Der PDF-Text liegt in `protokoll_archiv_seiten`, die PDFs selbst im selben Bucket unter `protokollarchiv/<sha256>.pdf` (Anzeige über presigned URL, die CORS-Regel erlaubt pdf.js GET). Die übrigen Präfixe des Buckets: `protokollbilder/`, `anleitungsbilder/` (siehe [protokolle/ansicht-pdf.md](./protokolle/ansicht-pdf.md#bilder), [anleitungen.md](./anleitungen.md)).
- **Neuaufbau:** immer vollständig, nie inkrementell. Auslöser: Abschließen, Wieder öffnen, Ausführen der Aktionen (ändert den Kopf), Löschen eines abgeschlossenen Protokolls, Erstellen der offiziellen Kopie, Ändern oder Löschen eines Archiv-Eintrags. Er läuft asynchron als Selbstaufruf der Lambda (`{ c4: 'suchindex' }`, `InvocationType: 'Event'`, `suchindexAnstossen`), Abschließen und Speichern warten nicht. Sicherheitsnetz: Schedule `c4-<env>-suchindex` täglich 03:30 (Europe/Berlin). Ein überholter Aufbau schreibt nicht: Jeder Aufbau merkt seinen Start und schreibt nur, wenn der `stand` der vorhandenen Datei älter ist. Das Import-Skript baut den Index am Ende direkt lokal.
- **Normalisierung und Suchoptionen** (`processTerm`, identisch für Index und Suche): Kleinschreibung, `ß` → `ss`, Diakritika entfernt (ä → a). Präfixsuche, Tippfehler (`fuzzy: 0.2`, Distanz `round(Länge · 0,2)`) erst ab 5 Zeichen (`SUCHE_FUZZY_AB_LAENGE`/`SUCHE_FUZZY_FAKTOR` in shared, von Suche und Markierung gemeinsam genutzt), alle Begriffe müssen vorkommen (`AND`), Suchanfrage mindestens 3 Zeichen (`SUCHE_MIN_ZEICHEN`). **Teilwortsuche:** `*rad` findet auch Wortteile (Fahrrad, Conrad), Teil mindestens 3 Zeichen, auch in Phrasen (`"test *uche"` findet „Test Kuchen“). Ohne zweiten Index: Der Teil wird gegen das Vokabular des Index abgeglichen (`indexVokabular`, einmal je Indexobjekt aus `toJSON()`), die Terme (höchstens 500, kürzeste zuerst) werden exakt per ODER gesucht (`suchAnfrageBauen`); ein `*`-Begriff in einer Phrase zählt als ein Begriff, die Nachprüfung im Text nutzt dasselbe Muster (`phrasenMuster`). Ein Teil unter 3 Zeichen wird wie ein normales Wort gesucht. Phrasen in Anführungszeichen (auch typografische „…“, “…”, »…« von Handy- und Mac-Tastaturen; `anfrageZerlegen` macht daraus `"`) werden nach der Suche zusätzlich auf zusammenhängendes Vorkommen im normalisierten Text gefiltert. Ändern sich die Optionen, erhöht man `SUCHINDEX_OPTIONEN_VERSION`; ein Index mit anderer Version wird neu aufgebaut.
- **Fundstelle mit Pfad:** Der Index bleibt pro Abschnitt, aber die Fundstellen werden je Baustein ermittelt (`protokollKlartext` liefert `teile`: eigener Text eines Bausteins ohne den verschachtelter Bausteine). Eine App-Fundstelle trägt `knotenId` (Sprungziel `[data-id]`) und `pfad` (Titel der Bausteine von außen nach innen, Titel-Logik `gliederungTitel` in `packages/shared/src/protokollTitel.ts`; der Index wird ohne Kategorienamen gebaut, den `pfad` berechnet die Suche erst beim Anzeigen aus dem frisch geladenen Protokoll, dort mit Kategorienamen); Freitext und Phrasen über Teilgrenzen ergeben eine Fundstelle für den ganzen Abschnitt ohne `knotenId`. Archiv-Fundstellen tragen einen `pfad` aus der Gliederung des PDFs (siehe „Gliederung der Archiv-PDFs“); ohne Überschriften bleibt er leer.
- **Gliederung der Archiv-PDFs (Näherung):** Beim Import (`pdfLesen.ts`, Logik rein in `pdfGliederung.ts`) werden je Seite Überschriften mit Position im Seitentext abgeleitet und in `protokoll_archiv_seiten.ueberschriften` gespeichert (auch im Text-Cache des Imports; ältere Einträge werden nicht nachträglich ausgewertet). Mit Lesezeichen im PDF: oberste Ebene, bekannte Wörter (Vergangenes, Gegenwart/Gegenwärtiges/Aktuelles, Zukünftiges, Rückblick/Kommende Veranstaltungen, Sonstiges, Hausaufgaben; auch nummeriert) sind Ebene 1, alle übrigen Lesezeichen Ebene 2. Sonst Zeilen-Heuristik: Fließtext-Schrift = häufigste Schrift/Größe, Kandidaten sind kurze Zeilen (≤ 60 Zeichen, ≤ 8 Wörter) in anderer Schrift oder ≥ 1,15-facher Größe; Wörterliste = Ebene 1, nummerierte Punkte und übrige Kandidaten = Ebene 2 (nie Ebene 1); Titel der ersten Seite, Aufzählungen, Zitate und Sätze entfallen, mehr als 12 Ebene-2-Kandidaten auf einer Seite gelten als Rauschen. Der Pfad einer Fundstelle (`gliederungsPfad`) ist die letzte Ebene-1-Überschrift vor dem ersten Treffer (auch auf früheren Seiten) plus die letzte Ebene-2-Überschrift danach; die Suche lädt die Überschriften der Seiten bis zur Trefferseite in einer Abfrage (`ueberschriftenHolen`, ohne Seitentexte). Quoten über die 212 vorhandenen PDFs: 81–100 % der Dateien je Zeitraum haben mindestens eine Überschrift, in 2008–13 fast nur nummerierte Punkte.
- **Treffer-Vorschau (Web):** Ein Klick auf einen Treffer (Karte oder einzelne Fundstelle) öffnet in `ProtokollSuchePage` ein Overlay (`protokoll/TrefferVorschau.tsx`, Drawer rechts, auf dem Handy bildschirmfüllend); die Trefferliste bleibt darunter. URL-Parameter `offen=<quelle>:<id>` und `f=<Index der Fundstelle>`. Öffnen per Push (Browser-Zurück und Wischgeste schließen es, ohne neu zu suchen; Merker `location.state.vorschau`), Weiter/Zurück („n / m“) per replace, X per `navigate(-1)` bzw. ohne Merker (Deep-Link) per replace. Eine neue Anfrage oder ein Filter schließt es. Kopf: Titel, Archiv-Badge, Datum · Art, zwei beschriftete Pfeilpaare („Protokoll“ ◀ n / m ▶ für das vorherige/nächste Protokoll der Trefferliste, „Stelle im Protokoll“ ▲ k / n ▼ für die Stellen im offenen Dokument, `aria-label` „Vorherige/Nächste Stelle“), „Protokoll öffnen“ (Archiv mit `?seite=`). Stellen = alle markierten Ranges des geladenen Dokuments in Dokumentreihenfolge (PDF: über alle Seiten); Startstelle = erste Range innerhalb der gewählten Fundstelle (App: Baustein oder Todo `knotenId`, ohne `knotenId` der Abschnitt `section[data-id=abschnitt:<art>]` bzw. der Kopf `.pk-dok-kopf`; PDF: Seite), sonst die erste (`startStelle` in `protokoll/sucheLogik.ts`). Die aktuelle Stelle ist orange (`::highlight(protokoll-treffer-aktiv)`, im PDF halbtransparent) und wird beim Wechsel angescrollt; die Pfeile laufen um (▼ am Ende zur ersten, ▲ am Anfang zur letzten Stelle, ebenso ◀ ▶ für Protokolle) und sind nur bei höchstens einer Stelle bzw. einem Treffer ausgegraut. Lokaler Zustand, kein URL-Parameter. Die Fundstellen-Zeile im Kopf folgt der aktuellen Stelle: PDF „Seite n“ (Seitencontainer der Range), App `Abschnitt · Pfad` über die Kette der Vorfahren mit `[data-baustein-id]` und `[data-id]` (ein Todo ist ein `li[data-id]` ohne eigenen Wrapper; layout-neutraler `display: contents`-Wrapper um den Inhalt jedes Bausteins in `ProtokollDokumentAnsicht`; der Anker `<span data-id>` davor ist ein Geschwister und für Sprünge gedacht, nicht für Zuordnung; Startstelle ebenfalls darüber, `startStelleInBaustein`) (`stellenOrte` aus `dto.inhalt` mit `gliederungTitel`, Namen und Kategorien wie die Ansicht). Das Markieren steckt in `useStellenMarkierung` (Effekt nur von Begriffen und `knotenId` abhängig, Callbacks per Ref, Nachrendern von Mitgliedern/Kategorien per debounced MutationObserver; `eingabe` ist bei jedem Render ein neues Objekt und darf keine Effekt-Abhängigkeit sein, sonst löscht der Cleanup die Markierung in einer Schleife). App-Treffer: `ProtokollDokumentAnsicht ohneGliederung`, springt zu `[data-id=knotenId]` (sonst zum ersten Treffer); Archiv: `PdfSeiten` mit `begriffe` auf der Seite der Fundstelle. Die Suchbegriffe werden mit der CSS Custom Highlight API gelb markiert (`textHervorheben.ts`, Treffererkennung `trefferBereiche` und `anfrageZerlegen` aus `@c4/shared`, dieselbe Normalisierung wie die Suche; Phrasen nur innerhalb eines Textknotens, Wörter, die die Suche per Präfix oder Tippfehler (gleiche Regeln wie MiniSearch) findet, werden ebenfalls markiert, Phrasen nur wörtlich bzw. mit `*`-Wörtern (`markierBegriffe` aus `@c4/shared` reicht Phrasen in Anführungszeichen weiter, API und Web nutzen sie gleich; auch eine Ein-Wort-Phrase `"Konrad"` markiert exakt ohne Tippfehler, also nicht Conrad), `*teil` markiert nur den Teil im Wort; ohne API wird nur gescrollt). Die Fundstellen-Karte zeigt `ort · Pfad1 → Pfad2` (`ortZeile`).
- **Suchseite (Web):** `useProtokollSuche` ist eine `useInfiniteQuery` (`ab` als pageParam, nicht im Query-Key). Über der Liste steht „20 von 312 Protokollen“ (alle geladen: „312 Protokolle“, `trefferZaehler`), darunter der Button „Weitere Treffer laden“ (volle Breite, `size="md"`, nur wenn mehr da ist). Die Vorschau zeigt „n / `gesamt`“; „Nächster Treffer“ am Ende der geladenen Liste lädt die nächste Seite nach und springt auf deren ersten Treffer, „Vorheriger“ vom ersten wrappt nur innerhalb der geladenen Treffer; ein `offen` außerhalb der geladenen Seiten lässt die Vorschau geschlossen. Kein Einleitungstext; am Label „Suchbegriff“ erklärt ein Info-Icon (`FeldLabel`, Popover) die Syntax: alle Wörter, Wortanfang, Phrase in Anführungszeichen (ohne Tippfehler: `"Konrad"` findet nicht Conrad), Umlaute/Groß-/Kleinschreibung egal, Wortteile mit `*`, Tippfehler ab 5 Buchstaben (Ausschluss und ODER gibt es nicht). „Von/Bis (Jahr)“ bieten nur Jahre mit Protokollen an (abgeschlossene App-Protokolle und Archiv aus `GET /api/protokolle`, `protokollJahre`; ein Jahr aus der URL bleibt wählbar). Wird Von über Bis gesetzt (oder umgekehrt), folgt das andere Ende im selben URL-Update (`jahrBereichAnpassen`). „Quelle“ ist ein `SegmentedControl` mit „Alle“. Es gibt keinen Art-Filter. Die Suche startet ab 3 Zeichen. Der Zähler über der Liste („20 von N Protokollen“ / „N Protokolle“) folgt `trefferGesamt`/`trefferZaehler`; bei einer Phrase, deren Prüfung noch nicht am Ende ist, steht „Mehr als N Protokolle“ (N = geladene Treffer), die Vorschau zeigt „n / N+“. Nächste Seite = `weiterAb` der letzten Antwort. Ist `gekappt` gesetzt und kommt keine Seite mehr, erscheint ein Hinweis, dass nur die neuesten/ältesten 300 Protokolle auf die Phrase geprüft wurden (Von/Bis eingrenzen). Die Treffer sind nach Datum sortiert (Query `sortierung=neu|alt`, Standard „Neueste zuerst“, nicht in der URL; keine Relevanz-Sortierung), umschaltbar über ein `SegmentedControl` „Sortierung“ über der Trefferliste (ab zwei Treffern). Die API sortiert vor dem Kappen auf 50 Protokolle (bei Phrasen vor den 300 Kandidaten), sodass die neuesten bzw. ältesten Treffer ankommen; gleiches Datum: höherer Score zuerst. Die Vorschau-Navigation folgt dieser Reihenfolge.
- **Messung:** `pnpm --filter @c4/api suchindex-messen` (`db/suchindexMessen-cli.ts`) misst Indexgröße und Ladezeiten gegen die echten Daten.
- **Infra:** IAM für den Selbstaufruf und der Schedule in `infra/modules/app/main.tf`.
- **E2E:** `/protokolle/archiv/:id` wird übersprungen, solange das Archiv leer ist (siehe [e2e.md](./e2e.md)).

### Archiv-Import

Die alten Protokolle liegen als PDF vor und kommen per lokalem Skript ins Archiv (keine Upload-Oberfläche). Zuerst dev, prüfen, dann prod. Pfade gelten relativ zum Aufrufordner, absolute Pfade (`~/…`) sind am sichersten.

- **Umgebung:** kommt aus `packages/api/.env.local`. `pnpm dev:env` schreibt dev, `pnpm dev:env prod` prod (nur `.env.local`,
  nicht die Web-Konfiguration). Nach dem prod-Import sofort `pnpm dev:env`, sonst laufen `pnpm dev` und `pnpm db:migrate` gegen
  prod. Das Skript nennt die Umgebung vor dem Schreiben („Nach prod importieren? (j/N)“).
- **AWS-Login:** `AWS_PROFILE=C4` vor die Befehle setzen (bzw. `aws sso login --profile C4`). Ohne Profil meldet das Skript
  „Datenbank nicht erreichbar“: Beim Lesen fehlt dann nur der Abgleich „schon importiert“, der Import bricht ab.
- **CSV nicht mit Excel oder Numbers speichern:** Beide stellen `datum` auf `TT.MM.JJJJ` um, der Import erwartet `JJJJ-MM-TT`
  und meldet jede Zeile als ungültig. Mit einem Texteditor bearbeiten oder das Datum vor dem Speichern als Text formatieren.

1. `pnpm protokolle:archiv lesen <ordner> [--manifest archiv.csv]` liest alle `*.pdf` rekursiv, berechnet SHA-256, Seitenzahl und den Text je Seite (`pdfjs-dist`, kein OCR) und schreibt die Manifest-CSV (`;`-getrennt, UTF-8 mit BOM) mit `datei;sha256;datum;art;titel;seiten;textzeichen;datum_quelle;hinweis`. `datei` ist relativ zur CSV. Der Text liegt als Cache in `<manifest>.texte/<sha256>.json`.
   - **Datum:** erst aus dem Dateinamen (`YYYY-MM-DD`, `YYYYMMDD`, `DD.MM.YYYY`, `DD.MM.YY`), dann aus der ersten Seite (erstes Datum nach „Protokoll“, „Sitzung“ oder „vom“, sonst das erste Datum); `datum_quelle` nennt die Quelle. Ungültige Daten (z. B. 31.02.) zählen nicht.
   - **Art:** `mitgliederversammlung`, wenn MV, JHV oder Mitgliederversammlung im Dateinamen oder am Anfang der ersten Seite steht, sonst `sitzung`. **Titel:** Art plus Datum (z. B. „Sitzung 12.03.2008“), ohne Datum nur die Art.
   - **Hinweis:** „kein Text“ (`textzeichen = 0`; vorher z. B. mit `ocrmypdf -l deu --skip-text ein.pdf aus.pdf` eine Textebene ergänzen, Installation: `brew install ocrmypdf tesseract-lang`; sonst nur mit `--ohne-text` importierbar), „Datum fehlt“, „Duplikat von …“, „schon importiert“ (Abgleich mit der Datenbank; fehlt die Datenbank-Konfiguration oder die Tabelle `protokoll_archiv`, wird er mit Hinweis übersprungen).
2. CSV prüfen und korrigieren, nicht zu importierende Zeilen löschen.
3. `pnpm protokolle:archiv importieren --manifest archiv.csv [--trockenlauf] [--ohne-text]` prüft zuerst alle Zeilen (Datum gültig, `art` aus `PROTOKOLL_ARTEN`, Titel nicht leer, Text vorhanden oder `--ohne-text`, keine doppelte SHA-256) und bricht bei Fehlern vor dem ersten Schreiben mit der Liste ab. Danach fragt es „Nach <env> importieren? (j/N)“ (nicht beim Trockenlauf), lädt je Datei erst das PDF nach S3 (`protokollarchiv/<sha256>.pdf`) und legt dann Eintrag und Seitentexte an. Bekannte SHA-256 werden übersprungen, Abbrechen und Neustart sind gefahrlos. Zum Schluss baut es den Suchindex neu und gibt Größe und Dauer aus.

Dateien: `packages/api/src/db/protokollArchiv-cli.ts` (Skript), `packages/api/src/protokollArchivImport.ts` (Datums-, Art- und Titelvorschläge, CSV, Zeilenprüfung; Tests in `protokollArchivImport.test.ts`).
