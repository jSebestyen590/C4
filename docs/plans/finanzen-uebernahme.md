# Scheibe Ü: Übernahme aus Access zum 01.01.2027

Rahmen: [finanzen.md](./finanzen.md), „Scheibe Ü". Quelle ist die Access-Datenbank (`.accdb`, lokal, gelesen
mit `mdb-export` aus mdbtools). Die Datei und alle erzeugten Listen enthalten personenbezogene Daten: sie
liegen **nie im Repo**, sondern in einem Arbeitsordner außerhalb (Standard `~/C4-Uebernahme/`).

## Entscheidungen

| Thema                  | Entscheidung                                                                                                                                                                                          |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auswahl                | Tabellen-Dateien (CSV, `;`, UTF-8 mit BOM, öffnet in Excel/Numbers). Spalte `entscheidung` (`uebernehmen` / `nicht` / `zusammen:<Ziel>`) und Zuordnungsspalten füllt Jan aus. Keine Seite in der App. |
| Läufe                  | Lauf 1 (Dezember 2026): Stammdaten. Lauf 2 (Anfang Januar 2027, nach Abschluss 2026 in Access): Buch-Überträge.                                                                                       |
| Konten, Safe, Kassen   | Werden **nicht** übernommen, sondern manuell in der App angelegt (Safe-Fächer, Kassen samt Grundbestand, Kategorien). Access-Konto „Lieferung" entfällt.                                              |
| Eröffnung Safe/Bank    | Kein Import, kein neuer Code: freie Buchung `umbuchung` vom Konto `eroeffnung` („Eröffnung / Saldovortrag", neutral) auf die Safe-Fächer (mit Stückelung) und `bank`, Datum 01.01.2027.               |
| Buch-Salden            | Neuer Eintragstyp „Übertrag": zählt nicht in der Rangliste, löst keinen Push aus, ist keine Abzahlung/Bareinnahme (wirkt nicht auf Kassenabrechnung/Journal).                                         |
| Waren                  | Fehlende Waren und Gebinde werden aus Access angelegt (wo freigegeben), Steuersatz-Art je Artikel übernommen. Verkaufspreise (`tbl_01_VKP`) nicht: die App kennt keine.                               |
| Rechnungssteller       | Name übernehmen; Access-`Rabatt` entfällt.                                                                                                                                                            |
| Unentgeltliche Abgaben | `tbl_07_UA_Typ` gehört zu Scheibe 10, nicht hier.                                                                                                                                                     |
| Ziel-Umgebung          | Probelauf auf dev, Abgleich, dann prod. Gleiches Skript, Umgebung per Parameter.                                                                                                                      |

## Quelle → Ziel

| Access                                     |    Zeilen | Ziel in der App                                                                                                                                                | Lauf |
| ------------------------------------------ | --------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| `tbl_03_Rechnungssteller`                  |       103 | `fin_rechnungssteller` (`rechnungsstellerAnlegen`, `finanzenBelege.ts`)                                                                                        | 1    |
| `tbl_03_C4_RE_Empfaenger`                  |       102 | `fin_rechnungsempfaenger` (`rechnungsempfaengerAnlegen`, `finanzenRechnungen.ts:1064`); Anschrift aus Vorname/Nachname/Abteilung/c_o/Straße/Hausnummer/PLZ/Ort | 1    |
| `tbl_01_Warengruppen`                      |        30 | `warengruppen` (bestehend oder neu) + `kategorie_id` (Kategorie muss vorher manuell angelegt sein)                                                             | 1    |
| `tbl_01_Gebinde`                           |        71 | `gebinde` (`menge`/`einheit` aus Volumen/Einheit, `pfand_cent`, Kolli → Obergebinde mit `unter_gebinde_id`/`unter_anzahl`)                                     | 1    |
| `tbl_01_Artikel`                           |       568 | `waren` + `ware_gebinde` (Standard-Gebinde) + `fin_artikel.steuersatz_art` (0,19 → `regel`, 0,07 → `ermaessigt`, 0 → `keine`)                                  | 1    |
| `tbl_02_Mitglieder`                        |       127 | nur Zuordnung Access-ID → Cognito-`sub` (für Buchseiten), nichts wird angelegt                                                                                 | 1    |
| `tbl_04_Buch` + `tbl_04_Buch_Abrechnungen` | 81 / 3460 | `buch_seiten` (Nummer, `mitglied_sub` oder `extern_name`) in Lauf 1; Übertrag-Eintrag mit Saldo 31.12.2026 in Lauf 2                                           | 1+2  |

Nutzungszahlen je Vorschlagszeile: Anzahl Belege/Posten/Rechnungen, letzte Verwendung (Datum). Zeilen ohne
Verwendung seit 2024 schlägt das Skript mit `nicht` vor.

## Ablauf

1. `uebernahme vorschlagen --accdb <pfad> --env dev|prod --out <ordner>`: liest Access und die Ziel-DB,
   schreibt je Bereich eine CSV mit Vorschlag (Treffer per normalisiertem Namen gegen bestehende App-Daten →
   `zusammen:<id>`; Mitglieder per E-Mail aus Cognito, sonst Vor-/Nachname).
2. Jan bearbeitet die CSVs.
3. `uebernahme pruefen ...`: validiert die CSVs (unbekannte Ziele, fehlende Kategorie, doppelte Buchnummern) und
   zeigt, was angelegt würde. Schreibt nichts.
4. `uebernahme importieren --lauf 1|2 ... --von <sub>`: legt nur freigegebene Zeilen an, über die bestehenden
   Service-Funktionen (nicht über rohes SQL), idempotent (zweiter Aufruf legt nichts doppelt an; Abgleich per
   Name bzw. Access-ID in einer Zuordnungsdatei `zuordnung.json` im Arbeitsordner). `--von` ist die `sub`
   der ausführenden Person (für `angelegt_von`).
5. Lauf 2 zusätzlich: Buch-Saldo je Seite (Formel unter „Geklärte Punkte"); das Skript
   gibt eine Saldenliste aus, die Jan gegen Access prüft, bevor `importieren --lauf 2` läuft.

## Umsetzung

- **Skript** `packages/api/scripts/uebernahme/` (TypeScript, `tsx`), Script `pnpm uebernahme` in
  `packages/api/package.json`. DB-Zugang wie `db/seed.ts` (`loadConfig()`, `createDb`); für prod eine
  `.env`-Datei analog `pnpm dev:env` (Parameter `prod` in `scripts/dev-env.sh` oder eigene Datei, beim
  Umsetzen festlegen). Cognito-Abfrage wie `admin.ts:109` (`ListUsersCommand`, `AWS_PROFILE=C4`).
  `mdb-export` per `child_process`, CSV-Parsing ohne neue Abhängigkeit, wenn möglich (sonst `csv-parse`).
- **Fehlende Service-Funktionen:**
  - `fin_artikel` anlegen/Steuersatz-Art setzen: Artikel entstehen bisher nur beim Buchen; Store-Funktion
    ergänzen (kein Endpoint nötig).
  - Buch-Übertrag: Spalte `buch_eintraege.art` (`'eintrag' | 'uebertrag'`, Default `'eintrag'`) per Migration;
    Übertrag hat `striche = 0`, `bar_cent = 0`, `abzahlung_cent = 0`, `betrag_cent = Saldo`, `abrechnung_id`
    null, Text „Übertrag aus Access (Stand 31.12.2026)". Prüfen, dass Rangliste (`buch.ts:521`),
    Kassenabrechnung und Auswertungen nur `bar`/`abzahlung` lesen und der Übertrag also nirgends als
    Einnahme zählt. In der Buchseiten-Ansicht als „Übertrag" anzeigen (Label in `i18n.ts`/Buch-UI).
  - Nur-INSERT-Garantie des Buchs bleibt (`finanzenNurInsert.test.ts`).
- **Tests:** Unit-Tests für Mapping (Gebinde, Steuersatz, Anschrift, Saldo-Berechnung), CSV-Validierung,
  Idempotenz des Imports gegen die Fake-Stores.
- **Docs:** `docs/finanzen.md` (Abschnitt „Übernahme": Ablauf, was manuell angelegt wird, Eröffnungsbuchung als
  Umbuchung von `eroeffnung`), `docs/buch.md` (Übertrag), Stand-Tabelle in `docs/plans/finanzen.md`.

## Reihenfolge im Dezember / Januar

1. Manuell in der App (prod): Kategorien, Safe-Fächer, Kassen.
2. Probelauf Lauf 1 auf dev, Abgleich, dann Lauf 1 auf prod.
3. Nach Abschluss 2026 in Access: Lauf 2 auf dev (Saldenliste prüfen), dann prod.
4. Eröffnungsbuchungen Safe-Fächer (Zählung 31.12.) und Bank (Kontoauszug 31.12.) als Umbuchung von
   `eroeffnung`, Datum 01.01.2027, vor der ersten Festschreibung.

## Geklärte Punkte

- Offene Posten (unbezahlte Ausgangsrechnungen, nicht erstattete Auslagen) werden in Access zum 31.12.2026
  abgeschlossen; keine Übernahme.
- Buchseiten ohne App-Mitglied werden ebenfalls angelegt (`extern_name`, Name aus Access).
- Buch-Saldo wie in Access: `Anfangsbestand + Σ (Abzahlung − Striche × 1,10 € − Cash)` (fester Strichwert
  1,10 €). Vorzeichen bestätigt aus der Access-Abfrage `qry_04_rpt_Buch` (`-1,1*Striche - Cash + Abzahlung`).

## Stand der Umsetzung

Branch `finanzen-uebernahme`, PR siehe unten. Die Buch-Spalte `art` und `uebertragAnlegen` kamen mit PR #196 (Anfangssaldo) nach `main` (Migration `0417`); dieser Branch bringt dafür keine eigene Migration mehr mit.

| Bereich       | Dateien                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Buch-Übertrag | seit PR #196 in `main`: Migration `0417_buch_eintraege_art.sql`, `buch.ts` (`uebertragAnlegen` lehnt archivierte Seiten und Seiten mit Anfangssaldo ab, das Skript überspringt sie dann, Storno negiert `betragCent` und erbt `art`, `fuerRangliste` ohne Überträge), `buch.fake.ts`, `shared/src/buch.ts` (`BuchEintragArt`), `routes/buch.ts`, `web/src/BuchVerlauf.tsx` (Badge „Übertrag") |
| `fin_artikel` | `finanzenBelege.ts` / `.fake.ts`: `artikelAnlegen` (idempotent über `name_norm`, Legacy-`steuersatz` aus der Art)                                                                                                                                                                                                                                                                             |
| Skript        | `packages/api/scripts/uebernahme/` (`main.ts` CLI, `access.ts` mdb-export, `umgebung.ts` Lambda-Env, `appdaten.ts`, `vorschlag.ts`, `pruefen.ts`, `importieren.ts`, `salden.ts`, `csv.ts`, `mapping.ts`), Script `pnpm uebernahme`                                                                                                                                                            |
| Docs          | `docs/finanzen.md` („Übernahme aus Access"), `docs/buch.md` (Übertrag), Stand-Tabelle `docs/plans/finanzen.md`                                                                                                                                                                                                                                                                                |

Abweichungen vom Plan:

- `buch_eintraege.art` ist nullable ohne Default (DSQL); `null` gilt als `'eintrag'`.
- Übertrag hat `strichwert_cent = 0` (keine Striche); er bleibt stornierbar.
- Keine `.env`-Datei für prod: das Skript liest die Env der Lambda `c4-<env>-api` selbst; `importieren` auf prod verlangt die Eingabe `prod`.
- Zusätzlicher Befehl `salden` schreibt `saldenliste.csv`; `importieren --lauf 2` liest genau diese Datei.
- Fehlende Kategorie einer Warengruppe ist eine Warnung, kein Fehler.
- mdbtools liefert DateTime nur mit `-T` im ISO-Format (`-D` allein reicht nicht).
- Doppelte Artikelnamen: Vorschlag ergänzt „ (Warengruppe)", dann das Gebinde; echte Dubletten (gleiche Warengruppe und Gebinde) außer der meistgenutzten → `nicht`.

Probelauf auf dev (02.12.2026, Arbeitsordner `~/C4-Uebernahme/dev-probe`, Fehlerzeilen per Skript auf `nicht` gesetzt):
Lauf 1 legte 49 Rechnungssteller, 9 Empfänger, 21 Warengruppen, 47 Gebinde, 279 Artikel, 74 Buchseiten an; zweiter
Aufruf und Aufruf ohne `zuordnung.json` legten nichts an. `salden`: 81 Seiten, Summe −392,88 €, deckt sich mit
einer unabhängigen Rechnung aus Access.

Offen:

- Lauf 2 (`importieren --lauf 2`) ist auf dev noch nicht getestet (Migration `0417` und die Anzeige „Anfangssaldo“ sind mit `main` auf dev). Seiten mit schon in der App eingetragenem Anfangssaldo oder archivierte Seiten überspringt Lauf 2 und listet sie mit beiden Salden auf (Test in `importieren.test.ts`).
- Jan bearbeitet die CSVs in `~/C4-Uebernahme/dev/` (31 Empfänger ohne Anschrift, 4 Buchnummern auf dev schon vergeben, 21 Warengruppen ohne Kategorie, 1 Gebinde ohne Menge).
- Die Probedaten von Lauf 1 liegen jetzt in der dev-DB.
