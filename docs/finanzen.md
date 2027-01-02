# Finanzen

Stand: **Scheibe 0 (Fundament), Scheibe 1 (Bargeld), Scheibe 2 (Buch, siehe [buch.md](./buch.md)), Scheibe 3 (Barkassen), Scheibe 4 (Belege inkl. Einreichen, Lager-Posten, Pfand, Lager-Beleg-Abgleich), Scheibe 5 (GoBD-Abschluss) und Scheibe 8 (Rechnungen) sind gebaut**: Kontenplan, Journal mit Hash-Kette,
Storno, freie Buchung, „Kette prüfen“ (gegen Datenbank und Archiv), Festschreibung, Datenexport fürs Finanzamt, der Safe mit Fächern, das Buch als Nebenbuch, die Barkassen mit Dienst-Zählung am Event und Abrechnung Belege mit Datei-Archiv und Auslagen sowie Ausgangsrechnungen mit PDF. Alles Weitere (Bankanbindung, …)
steht als Zielbild unten und im Umsetzungsplan [plans/finanzen.md](./plans/finanzen.md). Diese Seite
wird mit jeder Scheibe um das tatsächlich Gebaute ergänzt und wird zugleich die Verfahrensdokumentation
(wer bucht wie, wo liegen Belege, wie läuft die Prüfung).

## Überblick

Die Finanzen des Vereins laufen ab dem 01.01.2027 über die App und lösen die Access-Datenbank ab. Gebaut sind Fundament (Kontenplan, Journal mit Hash-Kette, Storno, freie Buchung, „Kette prüfen“), Bargeld (Safe mit Fächern), das Buch ([buch.md](./buch.md)) die Barkassen (Dienst-Zählung am Event, Abrechnung mit einer Buchung) die Belege (Datei-Archiv, Zahlwege, Auslagen mit Sammelerstattung, täglicher Export, Lager-Posten, Pfand, Einreichen durch Mitglieder, Lager-Beleg-Abgleich), die Rechnungen (Ausgangsrechnungen mit Ist-Versteuerung, PDF, Stornorechnung), SumUp (Kartenumsätze per API abrufen, in einer Prüfliste je Event oder Geschäftstag buchen) und der GoBD-Abschluss (Festschreibung je Monat, Kette prüfen gegen das Archiv, CloudTrail, Datenexport, Verfahrensdokumentation); alles Weitere steht als Zielbild und im Umsetzungsplan [plans/finanzen.md](./plans/finanzen.md). Die Seite wird mit jeder Scheibe ergänzt und ist zugleich die Verfahrensdokumentation (GoBD: jede Änderung erkennbar, Rechte, Prüfung).

Abschnitte: Zielbild, GoBD, Rechte, Kontenplan, Journal, Hash-Kette, Kette prüfen, Warnungen je Kontoart, Bargeld (Safe), Barkassen, Belege, Lager-Beleg-Abgleich, Rechnungen, SumUp, Auswertungen, Festschreibung, Datenexport, CloudTrail, Seiten, API, Datenbankrolle, Verfahrensdokumentation

## Zielbild

Die Finanzen des Vereins laufen ab dem **01.01.2027** über die App und lösen die Access-Datenbank ab
(sie bleibt das Archiv bis einschließlich 2026).

| Bereich      | Inhalt                                                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Journal      | Jede Geldbewegung als Buchung mit Zeilen auf Konten (Summe 0), nur Anlegen, Korrektur per Storno                          |
| Bargeld      | Safe mit Fächern, Bestand je Münze/Schein, Umbuchen, Wechseln, Zählung                                                    |
| Buch         | Nummerierte Seiten der Mitglieder, Striche/Bar/Abzahlung, Tarife je Status, Verlauf, Rangliste                            |
| Barkassen    | Grundbestand, Zählung am Event durch die Dienste, verbindliche Abrechnung durch den:die Finanzer:in                       |
| Belege       | Posten mit Kategorie, brutto/netto, Auslagen mit Sammelerstattung (Lager-Posten, Pfand, Einreichen, Lager-Beleg-Abgleich) |
| Konto        | Fyrst per FinTS (Fallback Datei-Import), Zuordnung der Umsätze                                                            |
| SumUp        | Kartenumsätze, Gebühren und Auszahlungen per API                                                                          |
| Rechnungen   | Ausgangsrechnungen als PDF an Mitglieder oder externe Empfänger                                                           |
| Auswertungen | Einnahmen je Event, USt, EÜR-Vorbereitung, Auslagen, Einkauf                                                              |

## GoBD

Ziel ist nicht, Manipulation unmöglich zu machen, sondern jede Änderung erkennbar:

- Journal nur mit INSERT, lückenlose Nummer, Storno statt Ändern, Festschreibung je Monat (siehe „Festschreibung“).
- Hash-Kette über alle Buchungen samt Hash der Belegdateien.
- Originalbelege, tägliche Journal-Exporte und der Ketten-Hash liegen in S3 mit Object Lock
  (Compliance, 10 Jahre). Der tägliche Export läuft ab 01.01.2027.
- Der Posten „Kassenprüfung“ liest alles, kann die Kette gegen das Archiv prüfen und den Datenexport fürs Finanzamt erzeugen.
- Zugriffe auf das Archiv protokolliert CloudTrail in einen eigenen Object-Lock-Bucket (siehe „CloudTrail“).

## Rechte

| Recht                | Wer                                                                           | Wofür                                                                                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `buch:lesen`         | alle Status                                                                   | eigene Buchseite, Rangliste (`/buch`)                                                                                                                                          |
| `kasse:zaehlen`      | alle Status                                                                   | Kassen am Event zählen (Abschnitt „Kasse“ der Event-Seite)                                                                                                                     |
| `belege:einreichen`  | alle Status                                                                   | eigene Auslagen-Belege einreichen, ansehen und zurückziehen (`/belege`)                                                                                                        |
| `finanzen:lesen`     | Admin, Buchhaltung, Vorstandsvorsitz, Stellv. Vorstandsvorsitz, Kassenprüfung | Kontenplan und Journal lesen                                                                                                                                                   |
| `finanzen:buchen`    | Admin, Buchhaltung                                                            | buchen, stornieren, Belege erfassen und buchen, Auslagen erstatten, Rechnungssteller und Rechnungsempfänger pflegen, Rechnungen schreiben, Buch abrechnen und Seiten verwalten |
| `finanzen:verwalten` | Admin, Buchhaltung                                                            | Kontenplan und Buch-Tarife pflegen, Rechnungs-Einstellungen (später Anbindungen), Monate festschreiben, Datenexport                                                            |
| `finanzen:pruefen`   | Admin, Kassenprüfung                                                          | „Kette prüfen“, Datenexport fürs Finanzamt                                                                                                                                     |

Die ersten drei Rechte stehen in `STATUS_PERMISSIONS`, die `finanzen:*`-Rechte vergeben Posten
(Migration `0142`, siehe [posten.md](./posten.md)) und die Gruppe `admin`. Der Posten
`kassenpruefung` kommt mit Migration `0141`. Wer ein `finanzen:*`-Recht hat, sieht den Menüpunkt
„Finanzen“.

## Kontenplan

Tabelle `fin_konten`: `id`, `name`, `art`, `parent_id`, `stueckelung`, `steuersatz_art`
(`regel` | `ermaessigt` | `keine`, null = keine Vorgabe; der Satz ergibt sich aus dem Datum, siehe „Steuersatz-Zeiträume“),
`archiviert`. Die alte Spalte `steuersatz_standard` bleibt ungenutzt.

- **Arten:** Bargeld, Bank, Durchlauf, Erlöse, Aufwand, Neutral. Eine Art „Buch“ gibt es bewusst nicht:
  Das Buch der Mitglieder (Scheibe 2) ist ein Nebenbuch ohne Journalbuchungen.
- **Grundkonten** mit festen Ids (Migration `0149`): `safe` „Safe“ (Bargeld, Gruppe der Fächer, seit `0158` ohne eigene Stückelung), `bank`
  „Bank (Fyrst)“, `geldtransit` „Geldtransit“ (Durchlauf), `eroeffnung` „Eröffnung / Saldovortrag“
  (Neutral); `kassendifferenz` „Kassendifferenz“ (Neutral, Migration `0157`); `pfand` „Pfand/Leergut“ (Durchlauf, Migration `0213`, siehe „Belege“); `forderungen` „Forderungen aus Rechnungen“, `erloese_offen` „Erlöse aus offenen Rechnungen“ und `sumup` „SumUp-Guthaben“ (alle Durchlauf, Migrationen `0254`–`0256`, siehe „Rechnungen“). Weitere Konten legt
  `finanzen:verwalten` an.
- **Unterkonten** über `parent_id` (später z. B. Safe → Fächer). Das übergeordnete Konto muss
  existieren, Zyklen und das eigene Konto als Eltern sind ungültig.
- **EÜR-Zeile** (`euer_zeile`, nur Erlöse, Aufwand und Neutral): ordnet das Konto einer Zeile der
  Einnahmenüberschussrechnung zu, gepflegt im Kontenformular. Die Liste steht in
  `packages/shared/src/finanzenEuer.ts`. Siehe „Auswertungen“.
- **Archivieren statt löschen:** Archivierte Konten erscheinen nicht mehr in der Liste (Schalter
  „Archivierte anzeigen“) und nehmen keine neuen Buchungen an; ihre Zeilen bleiben. **Archivieren** (nicht das
  Wiederherstellen) geht nur bei **Saldo 0 und leerer Stückelung** des Kontos selbst (bei Unterkonten zählt nur
  der eigene Saldo) und **nie bei Systemkonten** (`SYSTEM_KONTO_IDS` in `packages/shared/src/finanzen.ts`: alle per
  Migration angelegten Konten wie `safe`, `bank`, `auslagen`, `sumup`); sonst 409 mit Meldung (Regel
  `archivierenFehler`). Die Prüfung läuft in einer Transaktion, die den Journal-Zähler berührt, damit eine
  gleichzeitige Buchung kollidiert (DSQL: sonst Write Skew). Der Kontenplan blendet „Archivieren“ bei Systemkonten aus.
- **Art, Stückelung und Übergeordnet** lassen sich nur ändern, solange keine Buchungszeile auf dem
  Konto liegt (sonst 409). Name, Steuersatz und Archivierung gehen immer.
- Der Saldo je Konto (`saldoCent`) ist die Summe seiner Zeilen, `saldoGesamtCent` zusätzlich die seiner
  Unterkonten (der Kontenplan zeigt die Gesamtsumme).
- **Gruppenregel:** Ein Konto mit Unterkonten nimmt keine Buchungszeilen an (400 „Auf das Konto „X“ kann
  nicht gebucht werden, weil es Unterkonten hat …“), auch nicht per Storno. Umgekehrt bekommt ein Konto mit
  Buchungszeilen keine Unterkonten (409). Die Regel gilt einheitlich, es gibt keine Sonderfälle für Altdaten.

## Journal

Tabellen (Migrationen `0144`–`0148`, Index auf `idempotenz_schluessel` in `0156`, Spalte `idempotenz_schluessel` in `0155`):

| Tabelle              | Inhalt                                                                                                                                                                      |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fin_buchungen`      | Kopf: `seq`, `datum`, `text`, `quelle_typ`/`quelle_id`, `event_id`, `storno_von`, `erstellt_von` (Cognito-sub), `erstellt_am`, `prev_hash`, `hash`, `idempotenz_schluessel` |
| `fin_buchungszeilen` | Zeilen: `buchung_id`, `pos`, `konto_id`, `betrag_cent` (mit Vorzeichen), `netto_cent`, `steuer_cent`, `steuersatz`, `steuer_art`                                            |
| `fin_stueckelung`    | je Zeile auf einem Stückelungskonto: `nennwert_cent`, `anzahl` (mit Vorzeichen)                                                                                             |
| `fin_zaehler`        | Zeile `journal`: letzte `seq` und letzter Hash                                                                                                                              |

**Nur INSERT.** Es gibt keine Update- oder Delete-Route auf Buchungen; eine Korrektur ist ein Storno
plus Neubuchung. Geld ist durchgehend ganze Cent (Soll positiv, Haben negativ), der Steuersatz
steht in Basispunkten.

**Regeln** (`pruefeBuchung` in `@c4/shared`, Meldungen deutsch, Antwort 400):

- mindestens zwei, höchstens 50 Zeilen; die Zeilen ergeben zusammen 0
- Betrag je Zeile höchstens 10 Mio. €; 0 nur bei einer Zeile mit Stückelung (Wechseln)
- Konten müssen existieren und dürfen nicht archiviert sein
- Stückelung: auf Stückelungskonten Pflicht, sonst verboten; erlaubte Nennwerte 1 ct bis 100 €
  (1, 2, 5, 10, 20, 50 ct, 1, 2, 5, 10, 20, 50, 100 €), je Nennwert nur einmal, Anzahl ungleich 0;
  Σ Nennwert × Anzahl = Betrag der Zeile
- Steuer: Steuerart `keine` erlaubt keine Steuerwerte; bei `ust`/`vorsteuer` braucht die Zeile
  Netto, Steuer und Satz, und Netto + Steuer = Betrag
- `event_id` muss ein vorhandenes Event sein

**Nummer (`seq`):** lückenlos ab 1. Jede Buchung erhöht in ihrer Transaktion die Zählerzeile
`fin_zaehler` `journal`; Aurora DSQL bricht von zwei parallelen Buchungen eine mit einem
Konflikt (SQLSTATE 40001) ab, `mitWiederholung` (`packages/api/src/db/wiederholung.ts`) wiederholt
sie mit Backoff. So werden parallele Buchungen nacheinander nummeriert. Eindeutige Indizes auf `seq` und
`storno_von` (Migrationen `0150`, `0151`) sichern die Nummer und den Einmal-Storno zusätzlich.

**Storno** (`POST /api/finanzen/buchungen/:id/storno`): eine neue Buchung mit `quelle_typ` `storno`
und `storno_von` auf das Original, alle Beträge und Stückelungsanzahlen negiert, mit eigenem Datum
und **Begründung** (Pflichtfeld `text`, getrimmt, 1 bis 500 Zeichen; ohne sie 400 „Bitte gib eine
Begründung für das Storno an.“). Der Buchungstext lautet „Storno von Nr. n: <Begründung>“. Eine Buchung lässt sich nur einmal stornieren, ein Storno
selbst nicht (409).

**Journal-Liste** (`GET /api/finanzen/buchungen`, Seite „Journal“): jeder Eintrag trägt `abgang` und
`zugang`, die Zeilen mit negativem bzw. positivem Betrag je Konto zusammengefasst (positive Beträge,
Wechsel-Zeilen mit 0 entfallen). Die Tabelle (ab `sm`) hat die Spalten Nr., Datum, Text, **Von**, **Nach**,
Betrag (Volumen) und Erstellt von (Von/Nach je mit eigener Sortierung, `sort=von|nach`; Tabelle scrollt bei schmaler Breite im eigenen Container); Karten auf dem Handy zeigen dieselbe Zeile „Bank (Fyrst) → Geldtransit“.
**Alle Spalten sind sortierbar** (Klick auf die Kopfzeile, erneuter Klick dreht die Richtung, `aria-sort`;
Standard Nr. absteigend; im URL-Parameter `sort`/`richtung`). Dafür liefert die API **alle Treffer in einer
Antwort** (keine Seiten, kein „Mehr laden“), höchstens `JOURNAL_MAX` = 2000, neueste (`seq`) zuerst; gibt es
mehr, ist `gekappt: true` und die Seite zeigt „Es werden die neuesten 2.000 Buchungen gezeigt – grenze den
Zeitraum ein.“ Sortiert wird im Browser über das ganze Ergebnis (Von und Nach nach angezeigtem Text,
`localeCompare('de')`; Betrag nach Cent, Bewegung nach Cent mit Vorzeichen; Gleichstand: Datum, dann Nr.).
Auf dem Handy wählt ein Feld „Sortieren nach“ über den Karten dieselbe Sortierung. **Filter „Nur Stornos“**
(`storno=1`): zeigt Stornobuchungen **und** die Originale, die sie rückgängig machen; kombinierbar mit Konto
und Zeitraum (UND). Der Ersteller steht als einfacher fetter Statusname, **ohne Link** zum Mitglied (auch auf
der Detailseite).
**Betrag (Volumen)** (`buchungsBetragCent` in `@c4/shared`): die größere Seite der Zeilen ohne Durchlaufkonten, damit Geld, das über Durchlaufkonten läuft (Rechnungszahlung: Bank, Forderungen, Erlöse offen, Erlös), nur einmal zählt; bucht eine Buchung nur auf Durchlaufkonten (Rechnung stellen), die Summe ihrer Soll-Zeilen. Gilt auch für „Volumen“ auf der Detailseite. Weicht die Summe aller Soll-Zeilen (`gesamtCent`, mit Durchlaufkonten) davon ab, steht sie klein darunter („gesamt 601,00 €“, auf der Detailseite dahinter).
Mehr als zwei Konten einer Seite werden als „Bank + 3 weitere“ gekürzt (Tooltip mit allen Konten und
Beträgen), lange Kontonamen brechen um (Logik in `packages/web/src/finanzenJournal.ts`).
**Kontoauszug-Ansicht:** mit Kontofilter bekommt jeder Eintrag zusätzlich `konto` (`betragCent` mit
Vorzeichen, `saldoNachCent`); sonst ist `konto` `null`. Die Tabelle zeigt dann „Von / Nach“ (nur die
andere Seite, je Zeile „Von …“ bzw. „Nach …“), „Bewegung“ („+25,50 €“ / „−25,50 €“, negativ fett und rot) und „Saldo danach“
(negativ rot mit Minus). Der laufende Saldo folgt der **Journalreihenfolge (`seq`)**, nicht dem Datum
und unabhängig von Filtern und Anzeigereihenfolge: Kontosumme bis zur höchsten `seq` der Liste, davon
werden die Bewegungen aller neueren Buchungen des Kontos abgezogen (auch solcher, die ein Filter ausblendet).

**Idempotenz-Schlüssel:** Buchen und Stornieren verlangen `idempotenzSchluessel` (UUID, die die Seite je
Erfassung erzeugt). Wird derselbe Schlüssel noch einmal gesendet (doppelter Klick, Wiederholung nach
Netzfehler, Neuladen), legt die API keine zweite Buchung an, sondern gibt die vorhandene zurück: neu
`201 { id, seq }`, wiederholt `200 { id, seq, wiederholt: true }`. Die Prüfung läuft in der
Transaktion; der eindeutige Index `fin_buchungen_idempotenz_idx` (Migration `0156`) fängt zwei parallele
Anfragen mit demselben Schlüssel ab (dann wird die vorhandene Buchung gelesen). Der Schlüssel ist ein
technisches Feld und **nicht Teil des Hashs**. Er ist `NULL` bei späteren Systembuchungen.

**Quellen:** `manuell`, `umbuchung`, `storno`, `eroeffnung`; spätere Scheiben ergänzen eigene Typen.

## Hash-Kette

Jede Buchung trägt `prev_hash` (Hash der vorigen Buchung; bei der ersten 64 Nullen) und `hash`:

```
hash = SHA-256-hex( prev_hash + "\n" + kanonisches_JSON )
```

`kanonisch` (`kanonischJson`, dazu `sha256Hex` und `GENESIS_HASH` liegen in `packages/shared/src/kette.ts`, `finanzen.ts` re-exportiert sie; die Kette der [Schulungen](./schulungen.md#hash-kette) nutzt dieselben Helfer; Format Version 1, JCS-artig): ein JSON-Objekt ohne
Leerzeichen, Schlüssel aller Objekte aufsteigend sortiert (UTF-16-Reihenfolge), Strings Unicode-NFC
normalisiert und wie `JSON.stringify` escaped, Zahlen nur sichere Ganzzahlen. Inhalt:

| Feld                                                                                                             | Wert                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `v`                                                                                                              | `1`                                                                                                                                 |
| `seq`, `id`, `datum` (`JJJJ-MM-TT`), `text`, `quelle_typ`, `quelle_id`, `event_id`, `storno_von`, `erstellt_von` | wie in `fin_buchungen` (leere Werte `null`)                                                                                         |
| `erstellt_am`                                                                                                    | ISO-8601 UTC mit Millisekunden, z. B. `2027-01-05T09:30:12.345Z`                                                                    |
| `zeilen`                                                                                                         | nach `pos` aufsteigend, je `pos`, `konto_id`, `betrag_cent`, `netto_cent`, `steuer_cent`, `steuersatz`, `steuer_art`, `stueckelung` |
| `zeilen[].stueckelung`                                                                                           | nach `nennwert_cent` aufsteigend, je `nennwert_cent`, `anzahl` (leer: `[]`)                                                         |
| `belege`                                                                                                         | `[]` (reserviert für Beleg-Hashes späterer Scheiben)                                                                                |

`prev_hash` und `hash` gehören nicht in das JSON. Ein Prüfer kann einen Eintrag mit Zeilen und
Stückelung (z. B. aus einem Export) so nachrechnen, hier mit Python (`entry` = das Objekt wie oben,
Schlüssel bereits in Snake-Case):

```python
import hashlib, json, unicodedata

def nfc(v):
    if isinstance(v, str): return unicodedata.normalize("NFC", v)
    if isinstance(v, list): return [nfc(x) for x in v]
    if isinstance(v, dict): return {nfc(k): nfc(x) for k, x in v.items()}
    return v

def hash_von(prev_hash, entry):
    kanonisch = json.dumps(nfc(entry), sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256((prev_hash + "\n" + kanonisch).encode("utf-8")).hexdigest()
```

Die Kette beginnt mit `prev_hash` = `"0" * 64`; der `hash` jeder Buchung ist der `prev_hash` der nächsten.

## Kette prüfen

`GET /api/finanzen/kette` (`finanzen:pruefen`, Seite `/finanzen/kette`) liest alle Buchungen samt
Zeilen und Zähler in einem Snapshot und prüft mit `pruefeKette`:

- `seq` lückenlos ab 1 (Fehler „Nummer fehlt oder ist doppelt“)
- `prev_hash` = Hash der Vorgängerin
- gespeicherter `hash` = neu berechneter Hash (erkennt nachträglich veränderte Inhalte)
- Zeilen jeder Buchung ergeben 0
- Stückelung jeder Zeile, die eine hat, passt zum Betrag
- die Zählerzeile `fin_zaehler` stimmt mit letzter `seq` und letztem Hash überein

**Abgleich mit dem Archiv** (Object Lock): Wer die Datenbank ändern kann, könnte Buchungen samt Hashes neu
schreiben; das Archiv kann er nicht ändern. Deshalb prüft `pruefeArchiv` zusätzlich:

- `export/*.jsonl` und `festschreibung/*.jsonl`: je `seq` müssen Hash, `prev_hash` und die kanonische Buchung mit der
  Datenbank übereinstimmen (Fehler „Archiv weicht ab“); eine `seq` im Archiv, die in der Datenbank fehlt, ist ein Fehler.
  Buchungen nach dem letzten Export sind kein Fehler, das Ergebnis zählt sie als `nichtExportiert`.
- `anker/*.json` und `festschreibung/*.json`: der Datenbank-Hash bei `bis_seq` muss dem `kopf_hash` entsprechen.
- Alle Versionen der Objekte unter `export/`, `anker/` und `festschreibung/` werden gelesen. Mehrere Versionen
  eines Objekts sind in Ordnung, wenn der Inhalt gleich ist (JSON ohne `erstellt_am`, Export-Zeilen wörtlich), etwa
  nach einem abgebrochenen Lauf am selben Tag. Unterschiedlicher Inhalt ist ein Fehler („Archiv überschrieben“,
  `archivVersionenVerschieden` in `packages/shared/src/finanzen.ts`). Der Zähler der Festschreibungen zählt Monate.
- Jede Beleg-Datei der Kette: die SHA-256-Prüfsumme in S3 (`HeadObject`) muss dem Hash in der Buchung entsprechen
  (auch fehlende Dateien sind ein Fehler).

Das Ergebnis zeigt Anzahl, Kopf-Hash, Fehler je `seq` und `archiv` (Zähler für Exporte, Anker, Festschreibungen,
Belegdateien, `nichtExportiert`, `eingerichtet`). Ohne Archiv-Bucket (`eingerichtet: false`, lokal) wird nur gegen die
Datenbank geprüft; die Seite sagt das. Das Archiv wird parallel (höchstens 16 Zugriffe) gelesen.

## Auswertungen

Seite `/finanzen/auswertungen` mit sechs Tabs (je eigene Route `/finanzen/auswertungen/events|ust|guv|euer|auslagen|einkauf`), erreichbar über die Kachel auf der Finanzen-Startseite. Alles liest nur (`finanzen:lesen`), es wird nichts gebucht. Code: `packages/shared/src/finanzenAuswertungen.ts` (Rechenlogik), `packages/api/src/routes/finanzenAuswertungen.ts`, `packages/web/src/auswertungen/*`.

- **Datumsbasis:** das Buchungsdatum (`fin_buchungen.datum`), also Ist-Prinzip wie gebucht. Ausnahme: **Auslagen zählen in USt, G+V und EÜR mit dem Datum der Erstattung** (Abfluss), nicht des Belegs, damit die drei immer zueinander passen: Die Buchungen von Auslage-Belegen (Summe ≠ 0) samt ihren Stornos bleiben außen vor; stattdessen zählen ihre Zeilen (Aufwand und Vorsteuer) mit dem Buchungsdatum der Erstattung, bei deren Storno mit umgekehrtem Vorzeichen mit dem Datum des Stornos (frühere Zeiträume ändern sich nicht rückwirkend). Nicht erstattete Auslagen fehlen. Der Steuersatz (Regel/ermäßigt) richtet sich weiter nach dem Belegdatum. Die Konto-Links ins Journal zeigen Buchungen nach Buchungsdatum. Rechenlogik: `auswertungsZeilen` (shared), Daten: `auswertungAuslagenVerschiebung`, gemeinsamer Lader `zeilenLaden` in der Route. Events nach `events.beginn` (Berlin), Einkauf nach `fin_belege.belegdatum`.
- **Storno:** USt, G+V und EÜR summieren alle Buchungen (Auslagen siehe „Datumsbasis“); ein Storno hebt die Ursprungsbuchung mit seinem eigenen Datum auf. Events und Einkauf lassen stornierte Quellen und Stornobuchungen aus.
- **Zeitraum:** Events, USt und G+V nehmen `von`, `bis` und Intervall (Monat, Quartal, Jahr; höchstens zehn Jahre), EÜR ein Jahr (`jahr`), Einkauf ein Start- und Endjahr (`vonJahr`, `bisJahr`, höchstens zehn Jahre). Die Filter stehen als Query-Parameter in der URL.
- **Links in andere Bereiche** (Event, Ware, ...) öffnen in einem neuen Tab und tragen ein Pfeil-Symbol (`BereichLink`); Links innerhalb von Finanzen (z. B. zum Beleg) öffnen normal.
- **Brutto/netto:** An jeder Tabelle und jedem Diagramm mit Beträgen steht, ob sie brutto oder netto sind (`BetragHinweis`, Überschrift oder
  Spalte): Events je Spalte, USt Bemessung netto (sonst Steuerbeträge), G+V und Einkauf nach Schalter (Pfandsaldo brutto), EÜR netto mit
  USt/Vorsteuer in eigenen Zeilen, Auslagen brutto.
- **CSV-Export:** ein Button je Tab, im Browser aus denselben Daten wie die Tabelle: Trenner `;`, deutsches Komma, UTF-8 mit BOM (Excel).
- **Events:** Einnahmen je Event, bar (Kassenabrechnung) und Karte (SumUp) getrennt, Summe brutto und netto, dazu ein Verlauf je Event-Kategorie (Diagramm mit `@mantine/charts`). Belege und Rechnungen haben kein Event. Der Tooltip im Diagramm zeigt zusätzlich die Gesamtsumme.
- **USt:** (Auslagen siehe „Datumsbasis“) je Zeitraum und Steuersatz Umsatzsteuer, Vorsteuer und Zahllast (USt minus Vorsteuer) sowie die UStVA-Kennzahlen zum Abtippen in ELSTER: Kz 81 (Bemessung zum Regelsatz) und Kz 86 (ermäßigt) exakt mit der zugehörigen USt und dem ELSTER-Wert (volle Euro, abgerundet), Kz 66 (Vorsteuer) und Kz 83 (Zahllast) in Cent; unter Kz 83 steht der Rechenweg „USt regulär + USt ermäßigt (+ sonstige) − Vorsteuer = Kz 83“ (`kz83Rechenweg`), dann die Vorauszahlung. Andere Sätze fließen weder in Kz 81 noch 86 ein. Ein negativer Kz 83 heißt „Erstattung“, behält sein Minus (so wird er in ELSTER eingetragen) und ist wie negative Zahllast (Zusatz „Erstattung“) und Abschlussbetrag nicht rot. Zeiträume ohne jeden Betrag sind zu einer Zeile „…: keine Umsätze“ eingeklappt (aufklappbar); heben sich Buchungszeilen zu 0 auf, gilt der Zeitraum nicht als leer (`auswertungen/ustLogik.ts`). Die Kacheln stehen bis zu vier nebeneinander, eine Kennzahlen-Erklärung ist ausklappbar. Das Intervall „Jahr“ zeigt die Werte für die Umsatzsteuererklärung: Steuerpflichtige Umsätze zum Steuersatz von 19 % bzw. 7 % (Bemessungsgrundlage, Steuer), Vorsteuerbeträge aus Rechnungen von anderen Unternehmern, Vorauszahlungssoll (einschließlich Sondervorauszahlung) und Abschlusszahlung/Erstattung = USt − Vorsteuer − Vorauszahlungen. Die Vorauszahlung ist der Saldo des Kontos `ust-finanzamt` „Umsatzsteuer Finanzamt“ (Art Neutral, Migration `0282`); Zahlung: Bank an `ust-finanzamt`, Erstattung umgekehrt.
- **G+V:** (Auslagen siehe „Datumsbasis“) Erlöse und Aufwand je Konto (Baumreihenfolge) und Zeitraum, netto (`netto_cent`, sonst Betrag) oder brutto (`betrag_cent`, inkl. USt), Umschalter Brutto/Netto (Query `betrag`, Standard Brutto im Web, API-Standard netto; wirkt auf Tabelle und CSV), Erlöse positiv, mit Summen und Ergebnis je Zeitraum und gesamt. Gewinn bzw. Verlust steht als Ergebnis mit eigener Bezeichnung, dazu ein Infotext.
- **EÜR:** Einnahmen und Ausgaben eines Jahres, netto, gruppiert nach der `euer_zeile` der Konten, plus berechnete Zeilen (vereinnahmte Umsatzsteuer, gezahlte Vorsteuer). Die Bewegungen auf `ust-finanzamt` zählen als Ausgabe (Zahlung) bzw. Einnahme (Erstattung). Der Jahressaldo von `kassendifferenz` (Bargeld-Zählung) zählt ohne USt als Konto unter „Sonstige Einnahmen“ (Überschuss) bzw. „Übrige Ausgaben“ (Fehlbetrag); in der UStVA erscheint er nicht. Erlös- oder Aufwandskonten ohne Zeile erscheinen unter „Nicht zugeordnet“ mit Warnung; die Zeile setzt du im Kontenplan. Keine Sphären: Der Verein ist nicht gemeinnützig. Auslagen siehe „Datumsbasis“.
- **Einkauf:** je Ware (und Einheit) im Zeitraum Von Jahr bis Bis Jahr die Gebinde, die Menge in Basiseinheiten, der Betrag ohne Pfand und der Durchschnittspreis je Basiseinheit (und je Standard-Gebinde), dazu der Pfandsaldo (Konto `pfand`: Anfang, Zugang, Abgang, Ende). Umschalter Brutto/Netto (Query `betrag=netto`, Standard Brutto; Eigenbelege brutto = netto) wirkt auf Betrag, Preise, Summe und CSV. Der Filter „Warengruppen“ (`gruppen`, kommagetrennte IDs, Mehrfachauswahl; eine Gruppe schließt ihre Untergruppen ein, leer = alle) und die Suche (`suche`) wirken clientseitig; `EinkaufWareDto.warengruppeId` kommt aus `waren.warengruppe_id`. Die Suche findet über Name und Aliasse (der passende Alias steht klein unter dem Namen), die Summe ist dann „Summe (gefiltert)“ und die CSV enthält nur die gefilterten Waren (auch bei Warengruppen-Filter). Der Warenname verlinkt auf `/waren/:id` (neuer Tab). Jede Zeile lässt sich aufklappen: Blasendiagramm (recharts) der Einzelkäufe mit Datum (X), Preis je Einheit (Y) und Menge (Blasengröße); Klick/Tipp auf einen Punkt zeigt Datum, Menge, Preis, Betrag und „Beleg öffnen“.
- **Auslagen:** Wer hat wann wie viel ausgelegt, wie schnell erstatten wir? Auslage = Beleg mit Zahlweg `auslage`, nicht storniert, Summe ≠ 0; negative Belege zählen mit Vorzeichen. Zeitbasis ist das Belegdatum (`von`, `bis`, `intervall`), der Erstattungsstand der heutige (eine stornierte Erstattung macht den Beleg wieder offen). Kacheln (`KennzahlKachel`): ausgelegt, erstattet (bar/Bank), offen, Ø Tage Beleg→Erstattung, Ø Tage Einreichung→Erstattung (nur eingereichte Belege), älteste offene Auslage. Gestapeltes Diagramm erstattet/offen je Intervall, Rangliste je Mitglied mit Gesamtzeile und Ø/Median/Max der Verzögerung, Sortierung nach Summe oder Verzögerung (Query `sortierung`). Drill-down auf die Belege eines Mitglieds per Query `mitglied`. CSV: Rangliste und „Belege als CSV“. Rechenlogik in `packages/shared/src/finanzenAuslagenAuswertung.ts`.

## Festschreibung

Je Monat schließt `finanzen:verwalten` das Journal ab (Seite `/finanzen/festschreibung`). Regeln:

- **Der Reihe nach:** erster Monat = Monat der frühesten Buchung, danach jeweils der nächste (leere Monate
  eingeschlossen). Nur ganz vergangene Monate (vor dem aktuellen Monat, Europe/Berlin).
- **Nicht rücknehmbar:** Tabelle `fin_festschreibungen` (nur INSERT, eindeutig auf `monat`) mit Monat, `bis_seq`
  (höchste Nummer beim Festschreiben), `kopf_hash`, Anzahl Buchungen des Monats, Archivschlüssel, wer und wann. Es gibt keine
  Route zum Aufheben.
- **Sperre:** `einfuegen` im Journal liest in der Transaktion den letzten festgeschriebenen Monat. Freie Buchung,
  Umbuchung und Storno mit Datum in einem festgeschriebenen Monat: 400 („Der Monat MM/JJJJ ist festgeschrieben. Buche
  mit einem Datum ab TT.MM.JJJJ.“). Beleg, Erstattung, Zählung und Kassenabrechnung buchen mit dem **ersten offenen
  Tag** als Buchungsdatum; Beleg-, Bezahl- und Eventdatum bleiben unverändert. Die Seiten zeigen das vorher an: unter dem Datumsfeld und als gelber Hinweis
  „Buchungsdatum verschoben“ ganz oben im Prüf-Dialog (Beleg, Kassenabrechnung). Die Belegliste („gebucht am …“ unter dem
  Belegdatum) und die Beleg-Detailseite („Buchung Nr. …, gebucht am … (MM/JJJJ war festgeschrieben)“) zeigen, dass die
  Buchung verschoben wurde; die DTOs tragen `buchungsdatum` und `buchungVerschoben` (Belegdatum bei Auslage, sonst
  Bezahldatum weicht vom Buchungsdatum ab).
  Ein Storno einer Buchung aus einem festgeschriebenen Monat bucht in einem offenen Monat; die alte Buchung bleibt unverändert.
- **Ablauf:** `POST /api/finanzen/festschreibungen` (`{ monat, idempotenzSchluessel }`) schreibt in einer Transaktion
  (mit Zählerzeile, damit parallele Buchungen kollidieren und wiederholt werden) die Zeile und legt im Archiv
  `festschreibung/<JJJJ-MM>-<bis_seq>.jsonl` (alle Buchungen bis `bis_seq`) und `festschreibung/<JJJJ-MM>-<bis_seq>.json`
  (Monat, `bis_seq`, `kopf_hash`) ab. Scheitert der Versuch am Zähler (Buchung dazwischen), bleibt der alte Stand unter
  seinem eigenen Schlüssel liegen; der zweite Versuch schreibt mit höherem `bis_seq` neue Objekte. Wiederholung für denselben Monat: 200 mit `wiederholt`. „Kette prüfen“ gleicht diese Objekte ab.
- **Hinweise** vor dem Festschreiben (blockieren nicht, Bestätigung nötig): Beleg-Entwürfe und Einreichungen mit
  Belegdatum im Monat, Events im Monat mit Kassenzählung ohne Abrechnung, offene Eingänge im Posteingang (`posteingang_offen`,
  Mail-Eingang bis Monatsende, noch nicht übernommen oder verworfen).
- **Benachrichtigung:** Push `finanzen.festgeschrieben` (Kopf-Hash) an alle mit `finanzen:pruefen`; der Kopf-Hash steht
  auch auf der Seite. Der Tagesjob erinnert ab dem 10. des Folgemonats mit `finanzen.festschreibung_faellig`
  (höchstens einmal pro Woche, an `finanzen:verwalten`); die Übersicht zeigt zusätzlich einen Hinweis. Mail gibt es
  nicht (kein SES).
- **Seite:** Gibt es nichts festzuschreiben, nennt sie den Grund („Dezember 2026 läuft noch. …“, ohne festgeschriebenen Monat
  „In abgelaufenen Monaten gibt es noch keine Buchung. …“). Die offenen Punkte stehen auf der Seite und im Dialog als Links
  auf die passende Seite, dazu die ungebuchten SumUp-Tage des Monats (aus der SumUp-Übersicht; Laden und Fehler werden angezeigt).

## Datenexport

Für das Finanzamt (Betriebsprüfung, Z3-Zugriff) erzeugt `POST /api/finanzen/datenexporte` (`{ von, bis }`;
`finanzen:pruefen` oder `finanzen:verwalten`, Seite `/finanzen/datenexport`, Standard: Vorjahr) ein ZIP:

- `konten.csv`, `buchungen.csv` (mit `seq`, Hashes, Storno-Bezug, Quelle; nach Buchungsdatum im Zeitraum),
  `buchungszeilen.csv`, `stueckelung.csv`, `belege.csv` (mit `sha256` und Archivschlüssel; die Belegdateien selbst
  liegen nicht im ZIP; dazu `rechnungsnummer`, `privatanteil` einer Teilübernahme und `e_rechnung_pruefung`), `belegposten.csv`, `rechnungssteller.csv` (mit `ust_id`, `steuernummer`), `rechnungen.csv` (mit `sha256` und Archivschlüssel des PDFs, Storno-Bezug und Begründung sowie den Empfänger-Snapshot-Feldern `empfaenger_strasse`, `empfaenger_plz`, `empfaenger_ort`, `empfaenger_land` und `empfaenger_kaeuferreferenz` zum Rechnungsdatum), `rechnungsposten.csv` (mit `einheit_code`, UN/ECE-Einheitencode), `rechnungszahlungen.csv`, `festschreibungen.csv`, `beleg_eingang.csv` (Entscheidungen des Posteingangs im Zeitraum mit Mail-Kopf, `datei_sha256` und Archivschlüssel, Spalten `datei_pfad` und `mail_pfad` beim Export mit Belegdateien), `rechnung_versand.csv` (Versand-Protokoll der Rechnungen mit `gesendet_am` im Zeitraum: Rechnungsnummer, Art, An, CC, Betreff, Text, Anhang-Hash, Message-ID, Fehler, Absender:in)
- `index.xml`: Beschreibungsstandard GDPdU Version 1.6 vom 01.03.2019, die DTD `gdpdu-01-03-2019.dtd` liegt im ZIP neben der `index.xml`: je Tabelle Datei, Name, Spalten mit Typ, Schlüssel
- `beschreibung.txt`: Zeitraum, Ersteller, Spaltenbedeutung, Hinweis auf die Hash-Kette

Die offizielle DTD 1.6 enthält für `Media` ein nicht-deterministisches Inhaltsmodell (`Command*, Table*, Command*`);
`xmllint --valid` meldet das als Gültigkeitsfehler der DTD selbst. Sie liegt bewusst unverändert im ZIP, weil es die
offizielle Datei ist.

CSV: UTF-8, Trenner `;`, CRLF, Beträge `1234,56`, Datum `TT.MM.JJJJ`. Das ZIP liegt im Archiv unter
`datenexport/<Zeitstempel>-<von>-<bis>.zip`, eine Zeile in `fin_datenexporte` (nur INSERT) hält Zeitraum, Schlüssel,
SHA-256 und Ersteller. Die Antwort enthält eine kurzlebige Download-URL (kein Direkt-Download: API Gateway begrenzt
Antworten auf 6 MB); `GET /api/finanzen/datenexporte` listet frühere Exporte mit frischer URL.

**Mit Belegdateien** (`mitBelegdateien: true`, Checkbox „Mit Belegdateien“): Die Belegdateien können Gigabytes
ergeben, deshalb läuft der Export im Hintergrund. Die Route prüft die Eingabe und ruft die API-Lambda asynchron
selbst auf (`InvocationType: Event`, Ereignis `{ c4: 'datenexport', id, von, bis, sub }`, keine Wiederholung); Antwort
`202 { id, laeuft: true }`. Lokal (ohne Lambda-Umgebung) läuft der Job im Hintergrund desselben Prozesses. Der Job
(`finanzenDatenexportJob.ts`) schreibt das ZIP als Strom (fflate `Zip`: CSV/XML/TXT komprimiert, Belegdateien
unkomprimiert) direkt in einen Multipart-Upload ins Archiv (`@aws-sdk/lib-storage`); der Speicherbedarf bleibt klein,
egal wie groß das ZIP wird. Die Belegdateien liegen als `belege/<sha256>.<Endung>` im ZIP (jede Datei einmal), ihr
Pfad steht in `belege.csv` (Spalte `datei_pfad`, leer beim Export ohne Dateien), `beschreibung.txt` nennt den Ordner. Die Dateien der Posteingang-Einträge (auch verworfener, es sind empfangene Geschäftsbriefe) liegen ebenfalls dort; ihr Pfad steht in `beleg_eingang.csv` (mit `beleg_id`/`beleg_nummer` bei der Entscheidung `gebucht`). Auch die Original-Mail (.eml) jeder exportierten Entscheidung liegt einmal im ZIP (`belege/eingang/<sha256>.eml`, Prüfsumme gegen den Namen geprüft, Spalte `mail_pfad`), denn eine Mail kann selbst der Geschäftsbrief sein, etwa ohne Anhang. Die Rechnungs-PDFs liegen entsprechend als `rechnungen/<sha256>.pdf` im ZIP (Pfad in `rechnungen.csv`).
Der Job prüft den SHA-256 jeder Datei. Fehlt oder stimmt eine Datei nicht, scheitert der ganze Export (kein
unvollständiges ZIP, keine Zeile) und die Meldung nennt die Belegnummer. Ein ZIP über 4 GB wird abgelehnt (fflate
schreibt kein Zip64): dann den Zeitraum verkürzen. Am Ende steht eine Zeile in `fin_datenexporte`
(`mit_belegdateien = true`, `id` wie in der 202-Antwort) und der Anfragende bekommt einen Push der Art
`finanzen.datenexport_fertig` („Dein Datenexport TT.MM.JJJJ–TT.MM.JJJJ mit Belegdateien ist fertig.“ bzw. „… ist
fehlgeschlagen.“, Ziel `/app/finanzen/datenexport`); Fehler stehen im Log. Die Liste zeigt „mit Belegdateien“ als
Badge. Infra: Lambda-Timeout 900 s (HTTP bleibt durch API Gateway auf 29 s begrenzt), Recht `lambda:InvokeFunction`
auf die eigene Funktion, `maximum_retry_attempts = 0`, Lifecycle-Regel für abgebrochene Multipart-Uploads.

## CloudTrail

Ein Trail (`c4-<env>-trail`, Single-Region, Log-Dateivalidierung) schreibt in den Bucket `c4-<env>-cloudtrail-<Konto>`
(Object Lock, Versionierung, gleiche Retention wie das Finanzarchiv, kein öffentlicher Zugriff). Er protokolliert
schreibende Datenereignisse auf dem Finanzarchiv, also wer wann Objekte angelegt oder gelöscht hat. Verwaltungsereignisse
(Write) nur in prod (`cloudtrail_verwaltungsereignisse`), weil dev und prod im selben Konto liegen und nur der erste
Trail kostenlos ist. Die Lambda darf im Archiv `s3:GetObjectVersion` und `ListBucketVersions` (für „Kette prüfen“),
aber weder löschen noch Retention umgehen. **Einmalig vor dem Deploy:** `infra/bootstrap` neu anwenden
(Deploy-Rolle braucht `cloudtrail:*` auf `c4-<env>-*`, Boundary die Versions-Rechte).

## Warnungen je Kontoart

Beim Buchen, Stornieren und Umbuchen von Bargeld prüft `saldoWarnungen` (`@c4/shared`) den Saldo nach der
Buchung (Zeilen je Konto zusammengerechnet, Soll/„Nach“ positiv). Die Warnungen blockieren nicht, müssen aber
in der Zusammenfassung bestätigt werden:

| Kontoart           | Warnung                                                                                             |
| ------------------ | --------------------------------------------------------------------------------------------------- |
| Bank               | Saldo danach unter 0                                                                                |
| Aufwand            | Saldo danach im Haben (Guthaben) und die Buchung vergrößert es (z. B. Erstattung über den Ausgaben) |
| Erlöse             | Saldo danach im Soll (Minus) und die Buchung vergrößert es (z. B. Rückzahlung über den Einnahmen)   |
| Bargeld            | keine Warnung: harte Bestandsregel auf dem Server (siehe Bargeld)                                   |
| Durchlauf, Neutral | keine Warnung                                                                                       |

Die Salden werden vor dem Öffnen der Zusammenfassung neu geladen.

Der Kontenplan färbt einen Saldo nur rot, wenn das Vorzeichen für die Kontoart ungewöhnlich ist
(`saldoUngewoehnlich`): Bargeld, Bank und Aufwand unter 0, Erlöse im Minus (positiv); Durchlauf und
Neutral nie. Negative Beträge werden überall mit „−“ (U+2212) angezeigt (`centAnzeigen`); CSV-Dateien und
Eingabefelder bleiben bei „-“.

## Bargeld (Safe)

Der Safe ist eine **Gruppe**: Seine Unterkonten sind die **Fächer** (Bargeld mit Stückelung, z. B.
„Zählbrett“, „Kleingeld“, „Wechselgeld“, je Barkasse eines). Die Finanzer:in legt sie frei im Kontenplan an
(Art Bargeld, Stückelung an, Übergeordnet „Safe“); es gibt keine vorgegebenen Fächer. Gebucht wird nur auf
Fächer, nie auf den Safe selbst (Gruppenregel).

- **Bestandsregel** (`pruefeBestand`, bei jeder Buchung samt Storno und Zählung in der Transaktion geprüft,
  Antwort 400): Kein Bargeldkonto darf negativ werden, und bei Stückelungskonten darf keine Münz-/Scheinart
  unter 0 fallen („Im Fach „Wechselgeld“ sind nur 3 × 2,00 € vorhanden.“). Mehrere Zeilen auf demselben
  Konto werden zusammengerechnet (Wechseln).
- **Bestand** je Fach: Saldo und Anzahl je Nennwert (Summe der Stückelungszeilen). `GET /api/finanzen/bargeld`
  liefert alle nicht archivierten Fächer unter `safe` mit den 13 Nennwerten sowie Summen je Nennwert.
- **Umbuchen:** Von und Nach, wobei mindestens eine Seite ein Fach ist (die andere ein Fach oder ein
  anderes buchbares Konto, z. B. Bank). Sind beide Seiten keine Fächer, sperrt die Seite und verweist auf „Buchen“; umgekehrt bietet „Buchen“ die Fächer an, sperrt aber die Buchung und verweist auf die Bargeld-Umbuchung. Beide Seiten übernehmen `von`/`nach` (und `modus=umbuchung` auf „Buchen“) aus dem Link als Vorbelegung. Die Stückelung wird einmal erfasst; die Fach-Seite bekommt sie
  (Von negiert), die andere Seite nur den Betrag. Von begrenzt auf den Bestand. **Rückgeld:** Anzahlen dürfen negativ sein (z. B. Rechnung über 4,99 € aus „Kasse“: 1 × 5,00 € und −1 × 0,01 € ergibt Von −4,99 € mit Stückelung {5,00 €: −1, 0,01 €: +1}); der Betrag insgesamt darf auch 0 oder negativ sein (Tausch zwischen zwei Fächern: Von −Stückelung, Nach +Stückelung, eine Zeile mit 0 ist mit Stückelung erlaubt). Ist eine Seite kein Fach, braucht die Umbuchung einen Betrag. Die Zusammenfassung nennt die Netto-Richtung („Netto 10,00 € von „B“ nach „A““ oder „reiner Tausch“). Positive Anzahlen sind am Bestand des Von-Fachs begrenzt, negative (wenn Nach ein Fach ist) am Bestand des Nach-Fachs. Am Handy kehrt eine „±“-Taste das Vorzeichen um. `quelle_typ` `umbuchung`.
- **Wechseln:** ein Fach und **eine Tabelle** mit den Nennwerten (1 ct bis 100 €) und den Spalten Bestand,
  „Raus“ (je Nennwert auf den Bestand begrenzt), „Rein“ und Bestand danach; die Summen müssen
  gleich sein („Noch 1,00 € Unterschied“). Zwei Zeilen auf dem Fach (−Raus, +Rein), Text „Wechseln <Fach>“.
  Ein Schalter „Felder spaltenweise durchlaufen“ legt fest, ob Tab und Enter zeilenweise (Raus 1 ct, Rein
  1 ct, Raus 2 ct …) oder spaltenweise (erst alle Raus-, dann alle Rein-Felder) springen; die Wahl
  merkt sich der Browser (`localStorage`, Standard zeilenweise).
- **Zählen:** Der gezählte Ist-Bestand eines Fachs wird gegen den Soll-Bestand gerechnet
  (`berechneZaehlung`). Eine Zählung wird **immer** als insert-only Protokoll gespeichert, auch ohne
  Differenz (Tabellen `fin_zaehlungen` und `fin_zaehlung_posten`: Soll, Ist und Differenz je Nennwert,
  Zähler:in, Zeitpunkt, Verweis auf die Buchung). Weicht etwas ab, entsteht in derselben Transaktion eine
  Differenzbuchung (`quelle_typ` `zaehlung`, `quelle_id` = Zählung): Mehr-Nennwerte stehen auf einer
  Fach-Zeile, Fehl-Nennwerte auf einer zweiten, dazu eine Zeile auf `kassendifferenz` mit dem Gegenbetrag
  der Nettodifferenz. Stimmt der Betrag, aber nicht die Mischung (Netto 0), bleiben es die zwei Fach-Zeilen. Stimmt alles, gibt
  es keine Buchung. Text: Anmerkung der Zähler:in oder „Zählung <Fach>: Differenz …“. Ein Fach ist ein
  Stückelungskonto ohne Unterkonten und nicht archiviert, sonst 400.
- Rechte: Lesen `finanzen:lesen`, Umbuchen, Wechseln und Zählen `finanzen:buchen` (nicht `kasse:zaehlen`,
  das gehört der Dienst-Zählung am Event, siehe „Barkassen“).

## Barkassen

Bargeld aus Getränke-Kontingenten ([kontingente.md](./kontingente.md)) läuft ohne Journalbuchung über die Eventkasse und taucht deshalb in deren Zählung und Abrechnung auf.

Eine **Kasse** ist ein Fach des Safes (Bargeld, Stückelung, Eltern `safe`) mit Zusatzdaten in `fin_kassen`:
**Grundbestand** je Nennwert (`fin_kassen_grundbestand`, änderbar), **Standard-Erlöskonto** und **Standard-Ziel-Fach**.
Der Name ist der Kontoname des Fachs und lässt sich im Formular „Bearbeiten“ ändern (gleiche Prüfung wie im Kontenplan, der keine eindeutigen Namen verlangt), das Archivieren läuft über den Kontenplan; archivierte Kassen verschwinden aus den Auswahlen. Die Kasse
erscheint wie jedes Fach unter „Bargeld“ und wird mit Umbuchen gefüllt. Reine Logik: `packages/shared/src/kassen.ts`
(`berechneKassenabrechnung`, Vorschläge, Schemas, DTOs, `MUENZROLLE`), Prüfung und Hilfen für Store und Fake in
`packages/api/src/finanzenKassen.ts`.

- **Dienst-Zählung** (jede:r mit `kasse:zaehlen`, alle Status): am Event zählt man die Kasse (`StueckelungFeld`). Sie ist
  **unverbindlich**: keine Buchung, nur Übersicht und Zuordnung der Einnahmen zu Events (`fin_kassenzaehlungen`, nur INSERT,
  Event Pflicht, nicht abgesagt). **Frist:** zählbar bis einschließlich 7 Tage nach dem Ende des Events
  (`kassenzaehlungOffen` in `shared/kassen.ts`, der Server erzwingt es); danach sind „Kasse zählen“ und „Kassen festlegen“ mit dauerhaftem
  Hinweis deaktiviert und eine fehlende Zählung heißt „nicht gezählt“. Dieselbe Frist gilt für neue Kontingente ([kontingente.md](./kontingente.md)). Mehrere Zählungen je Event und Kasse sind erlaubt, **die neueste gilt** (ältere stehen auf der
  Event-Seite unter „Weitere Zählungen“). **Sperre:** Wurde eine Kasse bei einem Event mit späterem Beginn gezählt (auch schon
  abgerechnet), lässt sie sich an früheren Events nicht mehr zählen (`gesperrteKassen` in `shared/kassen.ts`, der Server erzwingt
  es; `gesperrteKontoIds` in der Antwort). Das späteste gezählte Event, spätere und Events mit gleichem Beginn bleiben zählbar,
  andere Kassen ebenso. In der Auswahl ist die Kasse deaktiviert („später gezählt“), ihre Karte zeigt den Hinweis und ohne
  Zählung „nicht gezählt“; sind alle aktiven Kassen gesperrt, ist „Kasse zählen“ deaktiviert. Vorausgewählt ist die erste zugeordnete Kasse ohne Zählung (sonst die einzige aktive, nie eine gesperrte);
  eine am Event schon gezählte Kasse ist mit den Werten der geltenden Zählung vorausgefüllt. Ein Event mit Zählung lässt sich nicht löschen. Es gibt keinen Push, nur den Hinweis
  „Kasse noch nicht gezählt“ auf der Event-Seite.
- **Kassen eines Events:** Jede Kasse kann **Standard für mehrere Event-Kategorien** sein (Formular „Bearbeiten“ auf `/finanzen/kassen`,
  `finanzen:verwalten`, Tabelle `fin_kassen_kategorien`). Ein Event nutzt **dynamisch** den aktuellen Standard seiner Kategorie, bis die
  Finanzer:in (`finanzen:buchen`) am Event die Kassen selbst festlegt („Kassen festlegen“, `fin_event_kassen_angepasst` + `fin_event_kassen`);
  danach gilt die eigene Liste (auch eine leere), „Standard der Kategorie wiederherstellen“ setzt zurück. Änderungen am Standard wirken auf
  alle nicht angepassten Events, auch bestehende und Serien. Archivierte Kassen verschwinden aus Listen und Auswahlen. Die Zuordnungen sind
  veränderbare Stammdaten, **keine** Nur-INSERT-Tabellen (nicht im Guard `finanzenNurInsert.test.ts`), sperren das Löschen eines Events
  nicht und werden mit ihm gelöscht.
- **Einnahmen am Event** (für alle mit `kasse:zaehlen`, vom Server berechnet): je gezählter oder zugewiesener Kasse vor der Abrechnung der
  Vorschlag der Abrechnung (`eventKassenEinnahme`, „vorläufig“: neueste Zählung des Events minus die des vorigen Events seit der letzten nicht
  stornierten Abrechnung, bzw. minus den Bestand), danach der gebuchte Betrag aus `fin_kassenabrechnung_events` („abgerechnet“; haben mehrere nicht stornierte
  Abrechnungen derselben Kasse das Event gebucht, zählt die **Summe** ihrer Beträge; nach Storno
  wieder der Vorschlag). Je Kasse eine Karte mit den Spalten „Gezählt“ und „Umsatz“ und den Zeilen „Dienst“ und „Finanzer:in“:
  - Nicht abgerechnet: Dienst = neueste Zählung am Event mit dem Vorschlag als Umsatz, Finanzer:in „noch nicht abgerechnet“.
  - Abgerechnet: Dienst = die mit der neuesten Abrechnung verknüpfte Zählung. Ihr Umsatz wird nicht über den heutigen Bestand
    gerechnet, sondern je Abrechnung über deren Bestand und verknüpfte Zählungen (`eventKasseDienst`), bei mehreren summiert. Ohne
    verknüpfte Zählung zeigt sie die neueste Zählung ohne Umsatz. Finanzer:in = Datum und Ist der neuesten Abrechnung, Umsatz =
    Summe der gebuchten Beträge; Hinweis bei mehreren Abrechnungen. Hat die Abrechnung weitere
    Events, steht statt des Ist „–*“ mit der Fußnote „*gemeinsam mit … abgerechnet“ (das Ist gilt für die ganze Kasse).
  - Alle anderen Zählungen der Kasse am Event stehen eingeklappt unter „Weitere Zählungen (n)“.

  Die Summe („Summe Bar-Einnahmen“) zählt alle Kassen des Events; eine zugewiesene, noch nicht gezählte Kasse macht sie „unvollständig“.
  Darunter steht „SumUp (Karte)“: der Erlös der nicht stornierten SumUp-Buchungen des Events (`sumupCent`, ohne Buchung keine Zeile,
  auch ohne aktive Kasse), nicht in der Bar-Summe enthalten.

- **Abrechnung** (`finanzen:buchen`): Die Finanzer:in zählt die Kasse (Ist). `Bestand` ist der Bestand laut Buchhaltung
  (im Code `soll`), **Einnahme = Ist − Bestand** (darf negativ sein). Die **gesamte** Einnahme geht auf **ein** Erlöskonto (Standard der Kasse,
  änderbar), Steuer = Satz der `steuersatz_art` des Kontos am Abrechnungsdatum (`ust`, netto/steuer aus dem Brutto); keine Aufteilung 19/7 in einer
  Abrechnung, dafür getrennte Kassen.
- **Zuordnung zu Events:** Alle Dienst-Zählungen der Kasse seit der letzten (nicht stornierten) Abrechnung, je Event die
  neueste, nach Event-Beginn. Vorschlag: Einnahme des Events = Zählung − vorige Zählung (Start mit dem Bestand); die Beträge sind
  änderbar. **Keinem Event zugeordnet** = Einnahme − Summe der Event-Einnahmen (Beispiel: 100 € gezählt, Event 1 = 50 €, Event 2 =
  40 € → 10 € keinem Event zugeordnet). Gebucht wird immer die ganze Einnahme als Erlös, dieser Betrag steht nur in der Zuordnung
  (`fin_kassenabrechnung_events`, `fehler_cent`). Der Server rechnet alles neu und ignoriert Einnahme und Fehler vom Client.
- **Seite „Abrechnen“:** Die Dienst-Zählungen (Event, Datum, Summe, gezählt von) stehen kompakt über der Zähltabelle.
  Deren Spalten: Wert (bleibt beim seitlichen Scrollen stehen), Bestand (rot und fett, wo er vom Grundbestand abweicht),
  Grundbestand, Soll (Stückelung der Dienst-Zählung des spätesten Events seit der letzten Abrechnung nach Event-Beginn, nicht nach Zählzeit, sonst der Bestand), Ist,
  Transfer, Kasse danach (am Telefon dieselbe Reihenfolge, die Tabelle scrollt seitlich); ein Info-Icon erklärt alle. Nur „Ist“ ist eingebbar (Tab und Enter: Ist → Ist); solange kein
  Ist-Feld ausgefüllt ist, zeigen Transfer und „Kasse danach“ „–“. Die Zuordnung steht darunter (Event, Dienst-Zählung, Einnahme). Ist beim „Prüfen und abrechnen“ (auch Strg+Enter) kein
  Ist-Feld ausgefüllt (eine getippte 0 zählt), fragt sie erst „Ist die Kasse wirklich leer?“.
- **Rückführung:** Der Transfer je Nennwert wird aus `Ist − Grundbestand` berechnet (positiv: Kasse → Ziel-Fach, negativ:
  Ziel-Fach → Kasse, höchstens so viel, wie dort liegt) und ist nicht änderbar. Das Ziel-Fach ist je
  Kasse voreingestellt und in der Abrechnung änderbar.
- **Fehlbestand** (z. B. Grundbestand 30 × 1 €, Ist 10, Ziel-Fach hat nur 10): Die Zeile ist markiert und bietet zwei Wege.
  _Münzrollen holen_: Fach wählen (Bestand je Fach in der Auswahl), Anzahl in ganzen Rollen (`MUENZROLLE`: 1/2/5 ct je 50,
  10/20/50 ct je 40, 1/2 € je 25, Scheine ohne Rolle). Die Rollen gehen ins **Ziel-Fach**, daraus wird die Kasse aufgefüllt, der
  Rest der Rolle bleibt dort (25 ins Zählbrett, 20 in die Kasse, Zählbrett danach 15). Hat das Fach keine ganze Rolle, ist die
  Stückzahl frei. _Diesmal weniger auffüllen_: Die Kasse geht mit weniger Münzen raus; der Grundbestand bleibt unverändert, die
  Abrechnung speichert „Kasse danach“ je Nennwert (`fin_kassenabrechnung_posten`).
- **Prüfdialog:** Zusammenfassung mit Einnahme, Erlöskonto (mit Umsatzsteuer, falls das Konto einen Satz hat), Event-Zuordnung
  und Fehler sowie einer Matrix: Zeilen Kasse (Ist), Kasse (Delta, Raus −), Ziel-Fach vorher/nachher und je Nachschub-Fach
  vorher/nachher, Spalten immer alle Nennwerte (leere grau) plus Summe (Tabelle ab `md`, gestapelte Karten auf dem Handy).
  In den Fach-Zeilen sind die Werte fett, die sich zwischen „vorher“ und „nachher“ ändern (auch eine „0“, in den Karten „0 × …“),
  ebenso eine geänderte Summe; die Zeilen der Kasse bleiben unverändert.
- **Entwurf:** Eingaben (Ist, Münzrollen, Erlöskonto, Ziel-Fach, Event-Beträge, Idempotenz-Schlüssel) bleiben je Kasse
  im `localStorage` und überstehen ein Neuladen; nach erfolgreichem Buchen werden sie gelöscht. Passt der Stand der Kasse nicht
  mehr (neue Abrechnung, neue Zählung, anderer Bestand), wird der Entwurf mit Hinweis verworfen. „Eingaben verwerfen“ leert ihn.
  Nach dem Buchen öffnet die Detailseite der Abrechnung. Logik: `kassenEntwurf.ts`, Matrix: `abrechnungsMatrix` in `kassenFormular.ts`.
- **Warnungen** (nicht blockierend, zum Abhaken): Fehler ≠ 0 („Abweichung zur letzten Dienst-Zählung“), Kasse danach ≠
  Grundbestand, keine Dienst-Zählung seit der letzten Abrechnung, negative Einnahme, Datum in der Zukunft.
- **Buchung:** eine Buchung (`quelle_typ` `kassenabrechnung`, `quelle_id` = Abrechnungs-Id, `event_id` leer) mit den Zeilen
  Kasse (Ist − Bestand je Nennwert, getrennt nach mehr und weniger), Erlöskonto (− Einnahme mit Steuer), Kasse (− Transfer),
  Ziel-Fach (+ Transfer) und je Nachschub-Fach Fach (− Rollen) / Ziel-Fach (+ Rollen). Die Bestandsregel gilt in der Transaktion
  für alle beteiligten Fächer. Ändert sich nichts, gibt es keine Buchung (`buchung_id` leer), die Abrechnung wird trotzdem
  protokolliert (wie bei der Zählung). Alle Abrechnungstabellen sind nur INSERT (`finanzenNurInsert.test.ts`).
- **Storno:** über das Journal wie jede Buchung. Eine Abrechnung mit stornierter Buchung gilt nicht mehr als „letzte
  Abrechnung“, ihre Dienst-Zählungen erscheinen in der nächsten wieder; die Liste zeigt „storniert“.
- **Idempotenz:** Dienst-Zählung und Abrechnung haben je einen Schlüssel mit eindeutigem Index, ein zweiter Aufruf liefert
  200 mit der vorhandenen.

## Belege

Ein **Beleg** ist eine **Ausgabe** mit Datei, Rechnungssteller und Posten. Gutschriften (z. B. Pfandrückgabe auf dem Bon) sind negative
Posten; die Summe eines Belegs darf 0 oder negativ sein (siehe „Summe ≤ 0“). Einnahmen ohne Rechnung laufen über Kasse oder freie Buchung. Reine Logik: `packages/shared/src/belege.ts`
(`belegBerechnen`, `belegBuchungszeilen`, `belegPruefen`, `belegNummer`, `offeneAuslagen`), Store und Hilfen in
`packages/api/src/finanzenBelege.ts`, Datei-Archiv in `finanzarchiv.ts`, Export in `finanzExport.ts`. Rechte: Lesen `finanzen:lesen`,
Entwürfe, Buchen, Erstattung und Rechnungssteller `finanzen:buchen`, Einreichen durch Mitglieder `belege:einreichen`.

- **Ablauf:** „Beleg anlegen“, Datei wählen, Foto aufnehmen oder per Drag & Drop (ein Bild lässt sich optional zuschneiden, PDFs nicht: ohne Zuschnitt geht die Originaldatei unverändert ins Archiv, mit Zuschnitt wird nur der Rand entfernt, in voller Auflösung und farbig, als `<Name>_zugeschnitten.jpg`; sehr lange Bons: „Langen Bon scannen“, siehe Verfahrensdokumentation, Ergebnis ist ein mehrseitiges PDF im bestehenden Upload); der Browser berechnet den SHA-256, die Datei geht direkt ins Archiv und
  es entsteht ein **Entwurf** (`fin_beleg_entwuerfe`, änderbar, wird automatisch gespeichert, ohne Nummer). Maske: Rechnungssteller
  (suchbar, als Option im Dropdown anlegbar; bei neuem Beleg nicht vorbelegt und mit Autofokus, bei Entwurf oder eingereichtem Beleg ohne), Belegdatum, **Belegsumme**, Brutto oder Netto, Posten (Kategorie = Aufwandskonto, Text, Anzahl, Einzelpreis,
  Steuersatz: Regelsatz, ermäßigter Satz oder 0 %, je nach Belegdatum; der Vorschlag kommt aus `fin_konten.steuersatz_art` der Kategorie), Zahlweg. „Buchen“ zeigt eine
  Zusammenfassung mit Warnungen; danach ist der Beleg unveränderlich.
- **Posten-Arten** (`art`; fehlt sie, gilt `kategorie`):
  - `kategorie`: **Artikel** (Pflicht, `text`, z. B. „Deko“), Aufwandskonto, Anzahl, Einzelpreis (wie oben).
  - `ware`: Lager-Posten ohne Text (Buchungstext = Ware-Name) mit Ware und Gebinde, Anzahl in Gebinden, Einzelpreis je Gebinde **ohne** Pfand und Pfand je Gebinde (aus
    `pfandGesamtCent` der Ware vorbelegt, überschreibbar, leer = kein Pfand); netto/brutto wie der Beleg. Die Kategorie kommt aus der
    Warengruppe (siehe unten), ist überschreibbar und Pflicht („Kategorie fehlt“ am Posten). Der Warenanteil bucht auf die Kategorie,
    das Pfand auf `pfand`.
  - `leergut`: Pfand und Leergut mit Beschreibung, Anzahl, Pfand je Stück (≥ 0) und wählbarem Steuersatz; Anzahl > 0 ist die
    **Rückgabe**, der Betrag ist negativ (−Anzahl × Preis, `postenBetrag`); Anzahl < 0 ist **bezahltes Pfand** (Pfand-Kauf), der Betrag
    ist positiv (Zugang auf `pfand`); 0 ist nicht erlaubt. Bucht gegen `pfand` (Zeilen speichern `kategorie_id = 'pfand'`). Ein
    Leergut-Posten kann `eRechnungPosition` tragen (Teilübernahme, siehe „E-Rechnung im Beleg“). Im Formular heißt das Feld
    „Anzahl zurück (− = Pfand bezahlt)“, die Beleg-Ansicht zeigt negative Anzahl als „Pfand bezahlt“ ohne Minus.
  - Ware- und Kategorie-Posten können `eRechnungPosition` tragen (Position der E-Rechnung, auch für die Teilübernahme) und
    `zuordnungMerken` (Schalter „Zuordnung merken“, siehe „E-Rechnung im Beleg“; Leergut-Posten werden nie gemerkt).
    `belegVereinsPosten` filtert auch Ware-Posten mit privater Position.
- **Posten-Erfassung (Finanzer:in):** Ein neuer Posten ist immer Art Ware. Ab `md` (`BelegPostenTabellen.tsx`) stehen drei Tabellen
  untereinander, je mit Löschen je gefüllter Zeile: **Waren** (Ware, Gebinde, Anzahl, Preis je Gebinde, Pfand je Gebinde, Steuer %,
  Kategorie, Betrag), **Kategorien** (Artikel, Kategorie, Anzahl, Einzelpreis, Steuer %, Betrag) und **Leergut** (Beschreibung,
  Anzahl, Preis, Steuer %, Betrag, negativ angezeigt). Die Posten bleiben eine Liste mit `art`, im Beleg in der Reihenfolge Waren,
  Kategorien, Leergut. Die Seite nutzt die volle Breite.
  - **Immer eine leere Zeile:** Jede Tabelle endet mit genau einer leeren Zeile; sobald darin etwas steht, erscheint darunter die
    nächste. Es gibt kein „Zeile hinzufügen“ und keine Spalte „Nr.“. Leere Zeilen werden nicht gespeichert, nicht geprüft und haben
    kein Löschen-Icon. „Inhalt“: Ware = Ware gewählt; Kategorie = Artikel, Kategorie oder Preis; Leergut = Beschreibung oder Preis
    (vorbelegte Anzahl und Steuersatz zählen nicht). Der Steuersatz steht ohne „%“ in den Optionen (z. B. „19“, „7“, „0“, Kopf „Steuer %“); die Sätze kommen aus dem Belegdatum.
  - **Meldungen** nennen Tabelle und Zeile, z. B. „Waren, Zeile 2: Bitte wähle ein Gebinde.“ (Zeile = Position innerhalb der Art;
    `belegPruefen`, API und Zellfehler unter den Tabellen). Zellen mit Fehlern sind rot; Fehlertexte verschieben keine Felder.
  - **Fokusführung:** Enter springt ins nächste Feld, in der letzten Zelle einer gefüllten Zeile in die nächste (leere) Zeile,
    Strg/Cmd+Enter bucht. Tab im Ware- oder Kategorie-Feld übernimmt die markierte Option, wenn das Dropdown offen ist
    (`autoSelectOnBlur`). Nach der Wahl einer Ware springt der Fokus zu **Anzahl** (das Gebinde bleibt per Shift-Tab erreichbar).
  - **Neue Ware aus dem Beleg:** Mit Recht `waren:verwalten` steht im Ware-Feld unten „Neue Ware anlegen“ (mit Suchtext
    „„Köstritzer“ als neue Ware anlegen“). Es öffnet das `WareFormular` mit vorbelegtem Namen; danach steht die Ware samt
    Standard-Gebinde, Pfand und Kategorie in der Zeile und `beleg-waren` wird neu geladen. Gilt auch in der Karten-Maske und beim
    Mitglied (dort nur mit dem Recht).
  - **Ware bearbeiten aus dem Beleg:** Mit `waren:verwalten` steht neben der Ware-Auswahl eines Ware-Postens (Tabelle, Karte und
    Dialog „Ware zuordnen“) der Stift „Ware bearbeiten“. Er öffnet das `WareFormular` der gewählten Ware (`BelegWareBearbeiten`),
    dort legt „Gebinde anlegen“ ein Gebinde an und wählt es für die Ware aus (z. B. wenn die Rechnung in Kartons zählt). Danach lädt
    `beleg-waren` neu; ein neu hinzugefügtes Gebinde wird im Posten gewählt (Pfand daraus, bei Posten aus einer E-Rechnung nie; das gilt auch für den normalen Gebindewechsel, `pfandFuerGebinde`), sonst bleibt
    die Auswahl, solange sie an der Ware hängt, sonst gilt das Standard-Gebinde (`gebindeNachWareBearbeitung`).
  - **Neuer Rechnungssteller aus dem Beleg:** Im Rechnungssteller-Feld steht mit Suchtext unten „„X“ als neuen Rechnungssteller
    anlegen“ (nicht bei vorhandenem Namen); Wählen legt ihn sofort an (nur Name), wählt ihn aus und springt zum Belegdatum. Nie per
    Tab/Blur (`rechnungsstellerWahl`, `blurWaehltMarkierte`).
  - **Anzahl** ist nirgends vorbelegt (auch nicht bei Karten und Mitglied); leer = Fehler „Bitte angeben.“ an der Zelle.
  - **Rechnen im Preisfeld:** Die Preisfelder der Posten (Waren, Kategorien, Leergut; nicht die Belegsumme) nehmen einen Rechenausdruck
    mit `+ - * /`, Klammern und Dezimalkomma, z. B. `(7,99 + 4,50)/12` (`BetragFeld` mit `rechnen`, Parser `betragRechnen` in
    `betragEingabe.ts`, kein `eval`; Fehler „Ungültige Rechnung“, Division durch 0 ist ein Fehler). Auf Handy/Tablet ersetzt die `RechenTastatur` die System-Tastatur (siehe `docs/ui-bausteine.md`). Beim Verlassen bleibt die getippte Formel im
    Feld stehen (zum schnellen Korrigieren; ein einfacher Betrag wird wie sonst formatiert); sie liegt als `preisFormel` in der Zeile und im Entwurf
    (`belegPostenSchema`, max. 200 Zeichen, nicht in `fin_belegposten`) und erscheint nach dem Neuladen wieder. Das Ergebnis steht im „≈ X €“-Hinweis. Die Zeile hält den ungerundeten Preis (`preisExaktCent`); ist er kein ganzer Cent, wird beim Speichern
    `gesamtCent = round(preisExakt × Anzahl)` gesetzt (`fin_belegposten.gesamt_cent`, Betrag exakt, der gerundete Einzelpreis
    wird mit `einzelpreisAusGesamt` mitgespeichert), sonst `null`. Ändert sich die Anzahl, rechnet sich der Betrag aus dem exakten Preis neu;
    beim Laden gilt `preisExakt = gesamtCent / Anzahl`. Leergut wird gerundet (kein `gesamtCent`). Unter dem Betrag steht „≈ X € je
    Gebinde/Stück“ (gerundeter Preis), wenn exakt ≠ gerundet. Info-i am Preis: `HILFE.belege.preisRechnen`.
  - **Info-i „Kategorie“** (Tabellenkopf, Karten, Mitglied): Kategorien sind die Aufwandskonten im Kontenplan, auf die die Ausgabe
    gebucht wird. Das Info-i zu „Preise sind“ (Brutto/Netto) steht direkt am Umschalter.
  - **Belegdatum:** In der Zukunft = Fehler am Feld (live; Buchen gesperrt, auch serverseitig und bei Mitglied-Einreichungen);
    älter als 2 Monate = orange Hinweis am Feld und Warnung `belegdatum_alt` im Buchen-Dialog (bucht trotzdem).
    Wechselt es in einen anderen Steuersatz-Zeitraum, werden Posten mit Regel-/ermäßigtem Satz umgestellt (Hinweis,
    `saetzeUmstellen`); Steuersatz-Optionen kommen aus dem Datum.
  - **Eigenbeleg** (ohne Datei, mit Begründung; die Steuersatz-Felder entfallen schon, sobald der Schalter an ist, `formularEigenbeleg`) bucht **ohne Vorsteuer**: je Steuersatz der Bruttobetrag voll auf die Kategorie,
    Steuer 0, `steuer_art = keine` (auch Pfand und Leergut). Hinweis „keine Vorsteuer, der volle Betrag ist Aufwand“, Summen und
    Dialog ohne Netto/Steuer; in der Erfassung entfällt die Steuersatz-Spalte (Karten: das Feld; die Werte der Zeilen bleiben für den Fall, dass
    der Schalter zurückgestellt wird), die Summen zeigen nur die Gesamtsumme (und davon Pfand), `belegPruefen` prüft die Sätze am Belegdatum nicht (das Formular blendet die Meldung bei Eigenbeleg aus), im Netto-Modus entfällt auch „Korrektur je Steuersatz“; im Netto-Modus ist Netto + berechnete Steuer der gezahlte Betrag. Gilt auch für Einreichungen ohne Datei.
  - **Vorschau** der Datei: bei neuen Belegen aus, bei eingereichten an („Vorschau ein-/ausblenden“; bei XML-E-Rechnungen immer aus, der Knopf ist deaktiviert); der Kopf ist ab `lg` immer zweispaltig (links Datei mit Vorschau,
    Eigenbeleg-Schalter und Begründung, rechts Rechnungssteller, Belegdatum, Belegsumme). Die Summen-Tabelle hat ab `md` rechts eine leere Spalte
    (Breite der Lösch-Spalte), damit sie mit den Posten-Tabellen bündig ist.
  - **Serienerfassung** (Checkbox unter „Prüfen und buchen“, initial an): neuer Beleg = nach dem Buchen gleich `/finanzen/belege/neu`
    (Hinweis mit Link zum gebuchten Beleg); eingereichter Beleg = nach Buchen oder Verwerfen zur nächsten Einreichung (älteste
    zuerst), ausgegraut ohne weitere. Die Seite bekommt dafür einen frischen Durchlauf (Key), kein Rest des alten Formulars.
  - **Speichern vor dem Verlassen:** Eine Navigation weg vom Entwurf speichert zuerst und geht bei Erfolg weiter; schlägt es fehl,
    fragt ein Dialog „trotzdem verlassen?“ (Eingaben bleiben lokal). Der Entwurf-Cache (`belegEntwurf`) wird nach jedem Speichern
    aktualisiert und beim Öffnen immer frisch geladen.
  - Die **Belege-Liste** ist clientseitig sortierbar (`useSortierung`, `sortierung.tsx`): Klick auf den Spaltenkopf (Nummer, Belegdatum,
    Rechnungssteller, Summe, Zahlweg, Mitglied), zweiter Klick dreht die Richtung; auf dem Handy ein Select „Sortieren nach“.
  - Das **Beleg-Detail** zeigt Ware-Posten ohne doppelten Namen: „Ur-Krostitzer, 20 x 0,5l Flasche 3,10 € … 131,00 € (davon Pfand
    31,00 €)“; Zeilen mit exaktem Preis „Gesamtpreis, ≈ X je Stück“.
  - Unter `md` bleibt die Karten-Maske (`BelegPostenZeile.tsx`, gleiche Regeln) mit „Posten hinzufügen“. Hilfen:
    `packages/web/src/belegAuswahl.ts`.
- **Belegsumme:** Die Finanzer:in gibt oben die **Belegsumme (brutto)** an (Pflicht; bei eingereichten Belegen vorbelegt mit dem eingereichten Betrag, wenn sie leer ist). Unter den Tabellen steht live „Posten: X € ·
  Belegsumme: Y € · Differenz: Z €“ (Differenz rot, wenn ≠ 0). Gebucht wird nur, wenn die Summe der Posten (inkl. Pfand, Leergut
  negativ) gleich der Belegsumme ist („Die Posten ergeben X €, die Belegsumme ist Y €.“, in `belegPruefen`, also auch serverseitig).
  Gespeichert wird sie nur im Entwurf-JSON (`belegsummeCent`); bei eingereichten Belegen ist sie mit dem eingereichten Betrag
  (`eingereicht_betrag_cent`) vorbelegt. Gebucht zählt weiter `fin_belege.summe_cent`.
- **Summe ≤ 0:** Die Summe eines Belegs darf 0 oder negativ sein, bei allen Zahlwegen. Bar: negative Summe = Geldeingang in die
  Kasse (Stückelung positiv, „Eingenommen“). Bank: Eingang. Auslage: negativer Betrag = das Mitglied schuldet dem Verein. Summe
  genau 0 ist buchbar, erzeugt aber keine Gegenbuchung und taucht nicht in den offenen Auslagen auf. Die Warnung `hoher_betrag`
  vergleicht den Betrag.
- **Artikel → Kategorie:** Bei Kategorie-Posten gibt man zuerst den Artikel (Autocomplete aus bisherigen Artikelnamen), dann die
  Kategorie. Das Dropdown zeigt oben die **Vorschläge** (Kategorien, in denen der Artikelname schon gebucht wurde, nach Häufigkeit;
  die häufigste ist vorbelegt, solange die Kategorie leer ist), darunter **Alle Kategorien**. Quelle: gebuchte, nicht stornierte
  Posten mit `art = kategorie` (Vergleich ohne Groß/Klein und Leerzeichen am Rand). Gilt auch für Mitglieder.
- **Artikel** (`fin_artikel`, Migrationen `0234`–`0236`, `0242`/`0243`): Name, normalisierter Name (eindeutig) und **Standard-Steuersatz als
  Art** (`steuersatz_art`: Regelsatz, ermäßigt, keine; die alte Zahl `steuersatz` wird beim Anlegen noch geschrieben, weil `NOT NULL`,
  aber nicht gelesen). Ein Artikel
  entsteht beim **Buchen** eines Kategorie-Postens mit unbekanntem Namen, mit der Art von dessen Steuersatz (gleiche Transaktion, Konflikt auf
  `name_norm` wird ignoriert); bestehende gebuchte Artikel übernimmt die Migration. Wählt man im Formular einen bekannten Artikel,
  ist seine Art vorbelegt (vor dem Kategorie-Standard); der Wert ergibt sich aus dem Belegdatum. Kein Umbenennen oder Zusammenführen. Seite `/finanzen/artikel`.
- **Steuersatz-Zeiträume** (`fin_steuersatz_zeitraeume`, Migrationen `0237`–`0239`): je Zeitraum `ab` (Datum), Regelsatz und ermäßigter
  Satz in Basispunkten. Seed: ab 2007-01-01 19/7 %, ab 2020-07-01 16/5 %, ab 2021-01-01 19/7 %. Für ein Datum gilt der letzte Zeitraum
  mit `ab` ≤ Datum (der älteste gilt auch davor); wählbar sind Regelsatz, ermäßigter Satz und 0. Posten speichern weiter die Zahl;
  Konten und Artikel nur die Art. Geprüft wird der Satz am **Belegdatum** (Kassenabrechnung: am Abrechnungsdatum), Mitglied-Einreichungen
  ebenso. Seite `/finanzen/steuersaetze` (Link von Kontenplan und Belege-Seite): Liste und „Zeitraum anlegen“ (Datum, Regelsatz, ermäßigt);
  ein Zeitraum ist nur löschbar (`loeschbar`), wenn darin noch kein Beleg und keine Kassenabrechnung gebucht ist und es nicht der
  einzige ist. Wechselt das Belegdatum in einen anderen Zeitraum, stellt das Formular die Posten um (siehe „Belegdatum“).
- **Ware-Auswahl:** Die Suche findet Waren auch über ihre Aliase ([waren.md](./waren.md)); gewählt wird das Standard-Gebinde samt Pfand
  vorbelegt (sonst das einzige Gebinde).
- **Pfand:** Konto `pfand` „Pfand/Leergut“ (Art Durchlauf, Forderung, kein Aufwand, Migration `0213`). Das Pfand trägt die **Vorsteuer
  mit dem Satz der Ware**; der Saldo ist das ausstehende Leergut.
- **Warengruppe → Kategorie:** `warengruppen.kategorie_id` (Aufwandskonto, nullable) wird an Untergruppen vererbt (nächster Vorfahr mit
  Zuordnung). Gepflegt auf `/finanzen/warengruppen-kategorien` (Link von der Belege-Seite, Ändern `finanzen:buchen`).
  **Standardkategorie speichern:** Weicht bei einem Ware-Posten die gewählte Kategorie von der der Warengruppe ab (`standardKategorieAnbieten`), steht neben dem Kategorie-Feld (Tabelle und Karte) das Icon „Als Standardkategorie der Warengruppe speichern“ (`StandardKategorieSpeichern`, `finanzen:buchen`). Nach der Rückfrage „Soll X als Standardkategorie der Warengruppe Y hinterlegt werden?“ setzt es `PUT /finanzen/warengruppen/:id/kategorie`; das Icon verschwindet, sobald beide gleich sind. Im Ware-Formular lässt sich die Kategorie der Warengruppe ebenfalls ändern (siehe [waren.md](./waren.md)).
- **Idempotenz der Einreichung:** `POST /finanzen/einreichungen` verlangt `idempotenzSchluessel` (UUID, die Seite hält sie je Inhalt, bis die Einreichung klappt). Ein Wiederholen mit demselben Schlüssel (schlechtes Netz) liefert 200 mit der Id der ersten Einreichung, ohne zweite Einreichung und ohne zweiten Push; der Schlüssel liegt in `fin_beleg_entwuerfe.idempotenz_schluessel` (eindeutiger Index, NULL mehrfach erlaubt) und gilt je Einreichende:n. Grenze: Er hängt am Entwurf und fällt mit ihm weg, wenn er gebucht oder zurückgezogen wird; ein spätes Wiederholen danach legt eine neue Einreichung an.
- **Einreichen durch Mitglieder:** Auf `/belege/einreichen` (Handy zuerst) lädt ein Mitglied Foto/Datei hoch und gibt Belegdatum und
  Gesamtbetrag an (Pflicht; der Betrag darf auch 0 oder negativ sein; Belegdatum nicht in der Zukunft, Sätze nach Datum); optional Rechnungssteller (Auswahl oder freier Name als Vorschlag), Notiz und Posten: Kategorie-Posten (Artikel + Kategorie mit Vorschlägen und Info-i), **Ware-Posten** (Ware, Gebinde, Anzahl ohne Vorbelegung, Preis je Gebinde, im Preisfeld rechenbar wie in der Erfassung, z. B. `(7,99 + 4,50)/12`, ein exakter Preis wird als `gesamtCent` mitgeschickt; Pfand vorbelegt; Kategorie-Posten haben dort keine Anzahl) und **Leergut** (Anzahl = Rückgabe, Betrag negativ); neue Posten sind Ware, „Aufteilen (optional)“ ist ab dem ersten Posten immer offen (vorher einklappbar), damit Fehler sichtbar sind. Bei Ware-Posten setzt die API die Kategorie aus der Warengruppe (das Mitglied wählt sie nicht); fehlt sie, ergänzt die Finanzer:in sie vor dem Buchen. Die Auswahl (`/einreichungen/auswahl`) liefert dafür auch die Waren und `artikelVorschlaege`. Der
  Beleg ist immer eine **Auslage** (Zahler = Einreicher:in), kein Eigenbeleg. Es entsteht ein Entwurf mit `status = eingereicht`
  (`eingereicht_von`, `eingereicht_am`, `eingereicht_betrag_cent`; fehlt `status`, gilt `entwurf`). Die Finanzer:in sieht
  Einreichungen in der Belege-Liste, ergänzt sie wie jeden Entwurf (auch den Zahlweg) und bucht sie.
- **Status für das Mitglied:** „Eingereicht“ (Entwurf eingereicht), „Verworfen“ (mit Grund), „Gebucht“ (Beleg mit Nummer), dazu
  „Erstattet“ aus der Erstattung. **Zurückziehen** (löschen) geht nur, solange der Beleg noch eingereicht und nicht in Bearbeitung ist
  (409 sonst); dann reicht man neu ein. Nach dem Einreichen kein Bearbeiten durch das Mitglied. **Verwerfen** durch die Finanzer:in:
  `POST /api/finanzen/beleg-entwuerfe/:id/verwerfen` mit Begründung (Pflicht; `verworfen_grund`, `_von`, `_am`), nur für eingereichte.
  **Entwürfe ändern:** Speichern (`PUT`) geht nur bei Status `entwurf` und `eingereicht`, Löschen (`DELETE`) nur bei `entwurf` (die
  Bedingung steht im WHERE; sonst 409, fehlender Entwurf 404). Eine Einreichung löscht man nicht, man verwirft sie mit Grund; ein
  Posteingang-Eintrag wird zuerst übernommen.
- **Datei vor dem Buchen prüfen:** `POST /api/finanzen/beleg-entwuerfe/:id/buchen` fragt vor der Transaktion das Archiv
  (`dateiPruefsumme`), ob die Datei des Entwurfs mit passender SHA-256-Prüfsumme liegt (nur bei eingerichtetem Archiv und mit
  Datei; ein Eigenbeleg ohne Datei fragt nicht). Fehlt sie oder stimmt die Prüfsumme nicht: 409 „Die Datei ist nicht
  hochgeladen. …“; Archiv nicht erreichbar: 503. Eine Wiederholung nach erfolgreichem Buchen (Entwurf weg) antwortet weiter 200.
- **Storno eines erstatteten Auslage-Belegs:** Solange eine nicht stornierte Erstattung den Beleg abdeckt, lehnt das Storno des Belegs ab
  (409 „Storniere zuerst die Erstattung Nr. …“); die Prüfung läuft unter derselben Sperre wie die Erstattung (`erstattung:<mitglied>`).
- **Reload-sicher:** Die Eingaben der Formulare überstehen ein Neuladen (`packages/web/src/entwurfSpeicher.ts`, `localStorage`): das
  Belegformular der Finanzer:in je Beleg (`beleg-neu`, `beleg-<id>`) und das Einreichen der Mitglieder (`beleg-einreichen`). Nach
  Speichern, Buchen oder Einreichen werden sie gelöscht. Die Dateivorschau beim Mitglieder-Einreichen wird nach einem Neuladen nicht
  wiederhergestellt (die Datei muss neu gewählt werden).
- **Layout:** Eingaben einer Zeile stehen unten bündig (gleiche Höhe trotz unterschiedlich hoher Labels); „davon Pfand“ in
  `BelegSummen` erscheint ab `sm`, das Belegformular scrollt am Handy nicht seitlich.
- **Pushes:** `belege.eingereicht` an alle mit `finanzen:buchen` (außer dem Einreicher), `belege.status` an das Mitglied bei Buchen,
  Verwerfen und Erstattung (siehe [benachrichtigungen.md](./benachrichtigungen.md)).
- **Datei:** Pflicht, außer **Eigenbeleg** (dann Begründung Pflicht). PDF, JPEG, PNG, HEIC oder XML (E-Rechnung), höchstens 20 MB, das Original wird
  unverändert archiviert. Ein Beleg hat Datei, Hash und Typ; dieselbe Datei hat denselben Schlüssel (Dublettenhinweis). Verworfene
  Entwürfe und gelöschte Einreichungen hinterlassen ihre Datei im Archiv: Object Lock erlaubt kein Löschen, eine Ansicht gibt es
  nicht, das ist gewollt (GoBD).
- **Rechnungssteller** (`fin_rechnungssteller`): Name (eindeutig ohne Rücksicht auf Groß-/Kleinschreibung), archiviert und optional
  `ust_id`/`steuernummer` (ordnen eingehende E-Rechnungen zu); im Formular der Finanzer:in ist keiner vorbelegt; angelegt wird er
  dort als Option im Dropdown. Zu jedem Rechnungssteller gibt es gemerkte Positions-Zuordnungen (Abschnitt „Zuordnungen“ unten).
- **E-Rechnung im Beleg** (Plan [plans/e-rechnung.md](./plans/e-rechnung.md), E1): Erlaubt sind auch XML-Dateien (`application/xml`,
  `text/xml` wird so abgelegt, Archivschlüssel `belege/<sha256>.xml`). Beim Speichern eines Entwurfs (Anlegen, `PUT`, Einreichung)
  liest die API die Datei aus dem Archiv (`packages/api/src/eRechnung/datei.ts`): XML direkt, bei einer PDF der erste Anhang namens
  `factur-x.xml`, `zugferd-invoice.xml` oder `xrechnung.xml` (pdf.js). XML mit `<!DOCTYPE`/`<!ENTITY` wird nicht gelesen
  (Formatfehler). Modell (`ERechnung`) und Prüfergebnis stehen als JSON in `fin_beleg_entwuerfe.e_rechnung`/`e_rechnung_pruefung`
  (nur bei geänderter Datei neu gelesen; nie vom Client übernommen) und werden beim Buchen unverändert in `fin_belege` kopiert.
  Die Prüfung besteht aus den eigenen Regeln (`eRechnungPruefen`, Code `C4-…`) und dem EN-16931-**Schematron**
  (`eRechnung/schematron.ts`, Meldungen mit Regel-ID wie `BR-CO-15`, `quelle: 'schematron'`; jede Regelverletzung ist nur ein Hinweis, auch fatal). Die Regeln liegen kompiliert als `eRechnung/schematron/{cii,ubl}.sef.json` im Repo (Quelle und EUPL-Hinweis in
  `NOTICE.md`, Neubau mit `node packages/api/scripts/schematron.mjs`); `saxon-js` läuft nur zur Laufzeit, wird nicht gebündelt,
  sondern vom Build mit den SEF-Dateien neben `dist/lambda/index.mjs` gelegt (`scripts/build.mjs`, die API-Lambda hat 512 MB, auf dev höchstens 428 MB genutzt).
  Schlägt der Lauf selbst fehl, steht nur die Warnung „Schematron-Prüfung nicht möglich.“ da. **Auch Formatfehler (rot) blockieren das
  Buchen nicht**, die Meldung bleibt am Beleg. `POST /finanzen/belege/e-rechnung-lesen` liefert zu einer Datei Modell, Prüfung,
  Vorschlag (`eRechnungVorbelegung`), den Rechnungssteller (Treffer per USt-IdNr., sonst Steuernummer, sonst Name; sonst
  `neuerRechnungssteller`), die Dublette (gebuchter Beleg mit gleichem Steller und Rechnungsnummer) und die Kategorie des
  zuletzt gebuchten Belegs des Stellers. `fremd_nummer` (Rechnungsnummer des Stellers) gibt die Warnung `nummer_doppelt`.
  **USt-Prüfung:** Hat der Entwurf eine E-Rechnung (kein Eigenbeleg), vergleicht `ustAbweichungen` (`@c4/shared`) die USt je Steuersatz des
  Belegs (Vereinsposten mit Korrekturen plus Privatanteil) mit der Steuer-Aufstellung der E-Rechnung (BT-117, bei Gutschrift negativ). Weicht ein
  Satz ab, gibt es die bestätigbare Warnung `ust_abweichung` („7 %: Posten …, E-Rechnung …“); sie blockiert nicht, damit fehlerhafte E-Rechnungen buchbar bleiben.
- **Teilübernahme:** Der Schalter „Rechnung enthält private Positionen“ im E-Rechnung-Block blendet die „privat“-Schalter erst ein (initial an, wenn der Entwurf schon private Positionen hat); Ausschalten fragt nach, nimmt alle zurück und leert das Mitglied. `privat: {positionen, mitgliedId}` im Entwurf markiert Positionen der E-Rechnung als privat. Die API rechnet
  den Privatanteil (brutto, bei Gutschrift negativ) aus dem gespeicherten Modell (`privatanteilBerechnen`), bucht die privaten
  Posten nicht (`belegVereinsPosten`) und speichert `privat` mit `privatCent` am Beleg. Zahlweg Bank/Bar: zusätzliche Zeile auf das
  Konto `forderungen_mitglieder` („Forderungen an Mitglieder“, Durchlauf, ohne USt), die Gegenzeile deckt Vereins- und Privatanteil.
  Zahlweg Auslage: nur der Vereinsanteil, keine Extrazeile. `summe_cent` ist der Betrag der Gegenzeile (Rechnungsbetrag, bei
  Auslage mit Teilübernahme nur der Vereinsanteil), damit Auslagen, Erstattung und Auswertung den Erstattungsbetrag treffen.
  Ohne E-Rechnung oder mit unbekanntem Index lehnt das Buchen ab.
- **Gutschrift und Storno (E-Rechnung):** Das Modell trägt die Vorrechnung (`bezuege`, BT-25/26). Bei 381 zeigt die Ansicht einen
  orangen Alert „Gutschrift“ und alle Beträge negativ (wie die Posten); bei 384 („Korrekturrechnung“) und 380 mit negativem Gesamtbetrag
  („Rechnung mit negativem Betrag“) steht derselbe Alert, die Beträge sind schon im XML negativ und werden nicht gedreht. „Bezieht sich auf
  Rechnung X vom Y“; `e-rechnung-lesen` liefert zusätzlich `bezugBeleg` (gebuchter Beleg desselben Rechnungsstellers mit `fremd_nummer` = BT-25,
  wie die Dublettenprüfung) und die Ansicht verlinkt ihn.
- **E-Rechnung in der Oberfläche** (Beleg-Entwurf `FinanzenBelegPage`, Bausteine `BelegERechnung`, `ERechnungAnsicht`, Logik in
  `belegFormular.ts`): Der Upload nimmt XML an (`text/xml` wird vor dem Upload zu `application/xml`); die Dateivorschau zeigt für
  XML nur den Hinweis „E-Rechnung (XML)“ mit Download. Nach Upload bzw. beim Öffnen eines Entwurfs mit Datei ruft die Seite
  `POST /finanzen/belege/e-rechnung-lesen` auf. Erkannt und noch keine Posten: der Vorschlag wird übernommen (Rechnungssteller,
  Belegdatum, Rechnungsnummer, Modus netto, je Position ein Posten mit der vorgeschlagenen Kategorie, Korrekturen, Belegsumme;
  Positionen, deren Text „Pfand“ oder „Leergut“ enthält, werden Leergut-Posten statt Kategorie-Posten: bezahltes Pfand mit negativer
  Anzahl, eine Rückgabe (negative Rechnungszeile) mit positiver Anzahl; Hinweis „n Positionen als Pfand/Leergut erkannt …“;
  Nachlässe bleiben Kategorie-Posten),
  Hinweis „Aus E-Rechnung übernommen.“. Sonst bietet „Aus E-Rechnung übernehmen“ das mit Rückfrage an (überschreibt die Posten).
  Ohne Treffer beim Rechnungssteller gibt es „Rechnungssteller „<Name>“ anlegen“ (mit USt-IdNr./Steuernummer), bei einer Dublette
  einen Link auf den Beleg. Archivierter Rechnungssteller: `e-rechnung-lesen` sucht erst unter den aktiven, ohne Treffer in derselben
  Reihenfolge unter den archivierten und liefert `archivierterRechnungssteller { id, name }` (`rechnungsstellerId` und
  `neuerRechnungssteller` dann null); der Alert „Rechnungssteller archiviert“ bietet „Archivierung aufheben“ (`PATCH { archiviert: false }`,
  danach im Beleg gewählt). „Anlegen“ eines Namens, den nur ein archivierter hat, antwortet 409 mit `archivierterRechnungssteller`; der
  Button steht dann neben der Meldung. Feld „Rechnungsnummer“ (`fremdNummer`) im Formular; `nummer_doppelt` erscheint wie die anderen
  Warnungen im Buchen-Dialog. `ERechnungAnsicht` (Kopf, Parteien, Positionen, Nachlässe/Zuschläge, Steuer, Summen, Zahlung,
  Prüfergebnis, „Original herunterladen“) steht im Entwurf als Block zwischen Kopfdaten und Posten (volle Breite) und auf der
  Belegseite unter der Datei. Prüfergebnis als farbiger Hinweis: grün ok; gelb Hinweise = gültige E-Rechnung mit
  Regelverstößen (Schematron mit Regel-ID) oder Rechenfehlern („Gültige E-Rechnung. Die Abweichungen unten verhindern den
  Vorsteuerabzug nicht …“); rot nur bei Formatfehler (nicht lesbar, DTD, Profil MINIMUM/BASIC-WL) oder fehlenden
  Pflichtangaben nach § 14 Abs. 4 UStG („Keine gültige E-Rechnung, beim Lieferanten neu anfordern. Buchen bleibt möglich,
  das Vorsteuer-Risiko trägst du.“). Grund: BMF-Schreiben vom 15.10.2025, nur echte Formatfehler machen eine Rechnung zur
  „Nicht-E-Rechnung“. Schematron-Meldungen stehen direkt als Liste: bekannte Regeln mit deutschem Kurztext (`regelText`, `shared/src/eRechnung/eRechnungRegeln.ts`), darunter klein die englische Originalmeldung mit Regel-ID. Mitglieder sehen bei einer eingereichten E-Rechnung (`GET /finanzen/einreichungen/:id`: `eRechnung`, `eRechnungPruefung`) dieselbe lesbare Ansicht (`MeinBelegPage`, ohne Privatanteil).
- **Zuordnung in der Oberfläche:** Jeder Posten mit `eRechnungPosition` (außer Leergut) zeigt `ZuordnungsAktionen`: den Schalter
  „Zuordnung merken“ (Lesezeichen) und, bei Kategorie-Posten, „Ware zuordnen“. Der Dialog `WareZuordnenDialog` zeigt die Position, lässt
  Ware und Gebinde wählen (Anzahl = Rechnungsmenge) und rechnet Anzahl und Preis vor (mit dem
  Netto-Positionsbetrag); passt kein Gebinde der Ware zur Rechnungseinheit, legt „Ware bearbeiten“ eins an; er ist nur mit lesbarem Modell erreichbar. Danach wird der Posten ein Waren-Posten (Betrag und Satz bleiben,
  Pfand leer, Kategorie aus der Ware) mit Merken an. Der Merken-Schalter steht nach „Ware zuordnen“ und bei vorbelegten Posten an, sonst
  aus; für einmalige Abweichungen abschalten. Der Buchen-Dialog (`BelegBuchenDialog`) zeigt „n Zuordnungen werden gemerkt“ mit einer Liste der Posten.
  Privat markierte Positionen (Teilübernahme) nehmen ihren Waren-Posten aus dem Beleg; beim Zurücknehmen kommt er aus der Zuordnung
  zurück. Die Zuordnungen eines Rechnungsstellers zeigt der Dialog `RechnungsstellerZuordnungen` auf `/finanzen/rechnungssteller`
  (Knopf „Zuordnungen (n)“ mit `zuordnungAnzahl`, deaktiviert bei 0; Tabelle ab `sm`, Karten auf dem Handy; mit `finanzen:buchen` Löschen nach Rückfrage).
- **Zuordnungen je Rechnungssteller** (Plan [plans/e-rechnung.md](./plans/e-rechnung.md), E3): Tabelle `fin_positions_zuordnungen`
  (Migrationen `0411` und `0412`, Unique-Index auf `(rechnungssteller_id, schluessel_art, schluessel)`), Einstellungen, keine
  Buchungsdaten: echtes Löschen, nicht im Datenexport. Eine Zuordnung verbindet den **Schlüssel** einer Rechnungsposition mit einem
  Ziel: **Ware** (Ware, Gebinde) oder **Kategorie** (Artikel und Kategorie).
  `positionsSchluessel` (`eRechnungZuordnung.ts`) nimmt den ersten vorhandenen: Artikelnummer (BT-155), sonst GTIN (BT-157), sonst den
  Positionstext (klein, Leerzeichen zusammengefasst); `zuordnungFinden` prüft die Kandidaten in dieser Reihenfolge. Gespeichert werden
  zusätzlich der letzte Rechnungstext (nur Anzeige), der Beleg, aus dem sie zuletzt gelernt wurde, und `gemerkt_von` (Cognito-`sub`,
  ohne FK) mit `gemerkt_am`.
- **Vorbelegung aus Zuordnung:** `e-rechnung-lesen` lädt die Zuordnungen des erkannten Rechnungsstellers (nur nicht archivierte Ware und
  Gebinde, aktive Kategorie) und gibt sie in `eRechnungVorbelegung`. Eine Zuordnung schlägt die Pfand/Leergut-Erkennung über den Text.
  Ware-Ziel wird ein **Ware-Posten**: Anzahl = Rechnungsmenge (Vorzeichen der Rechnung), `gesamtCent` = Netto-Positionsbetrag, Preis je
  Gebinde daraus, Kategorie = Vorschlags-Kategorie der Ware, **`pfandCent` immer leer** (die Rechnung ist maßgeblich, Pfand zählt nur als
  eigener Leergut-Posten der Rechnung; so zählt nichts doppelt). Positionsrabatte (BG-27) stecken im Positionsbetrag, der Preis ist also
  der effektive. Kategorie-Ziel wird ein Kategorie-Posten mit Artikel und Kategorie der Zuordnung. Dokument-Nachlässe (BG-20) bleiben
  eigene Kategorie-Posten. Beide Arten setzen `zuordnungMerken` an.
- **Merken beim Buchen:** In derselben Transaktion (`zuordnungenMerken` in `finanzenBelege.ts`) wird für jeden Vereinsposten mit
  `eRechnungPosition` und `zuordnungMerken` (und Rechnungssteller sowie gespeichertem Modell) die Zuordnung per Upsert gespeichert; die
  neue ersetzt die alte. Der Schlüssel kommt aus der **gespeicherten** Position, nie vom Client. Ware: Ware und Gebinde; Kategorie: Artikel über `name_norm`. Der
  Buchen-Dialog nennt, welche Zuordnungen gemerkt werden.
- **Teilübernahme in der Oberfläche:** In der Ansicht hat jede Position den Schalter „privat“. Markiert: die Position steht in
  `privat.positionen`, ihr Posten verschwindet aus dem Formular; zurückgenommen: der Posten aus dem Vorschlag kommt zurück (Kategorie
  der übrigen E-Rechnungs-Posten). Darunter „Privatanteil x €“ (`privatanteilBerechnen`), optional das Mitglied, und je Zahlweg
  der Hinweis (Auslage: „Erstattet wird nur der Vereinsanteil (y €).“, Bank/Bar: „Der Privatanteil wird auf „Forderungen an
  Mitglieder“ gebucht.“). Die Summenprüfung (`belegPruefen` mit `privatCent`) vergleicht die Belegsumme mit Posten plus Privatanteil;
  Buchen-Dialog und Belegseite zeigen „Teilbeleg, Privatanteil x €“ (Belegseite mit Positionsliste und Mitglied). Wechselt oder
  entfällt die Datei, werden die privaten Markierungen verworfen. Beim Übernehmen eines Vorschlags rechnet die Seite die Korrekturen
  der vollen Rechnung mit, bei privaten Positionen kann eine Rundungsdifferenz bleiben, die die Finanzer:in in den Korrekturfeldern
  ausgleicht. Die Seite „Rechnungssteller“ zeigt und bearbeitet USt-IdNr. und Steuernummer.
- **Brutto/Netto:** Brutto: Steuer je Steuersatz aus der Summe der Gruppe (wie Kassenbons), nicht je Posten. Netto: Steuer =
  gerundet Netto × Satz; stimmen die Summen nicht mit dem Beleg überein, korrigiert man je Steuersatz Netto und Steuer um höchstens
  ±10 ct (`fin_beleg_korrekturen`). Die Vorsteuer ist ein **Merkmal der Aufwandszeile** (`steuer_art = vorsteuer`, Netto, Steuer und
  Satz an der Zeile), kein eigenes Konto. Je (Kategorie, Steuersatz) gibt es eine Zeile, die Gegenzeile geht auf Fach, Bank oder
  `auslagen`.
- **Nummer:** `B-JJJJ-NNNN`, lückenlos je Jahr, vergeben beim Buchen (Jahr = Zeitpunkt des Buchens, Zähler `beleg:JJJJ` in
  `fin_zaehler`). Buchen ist idempotent (Schlüssel) und läuft mit Beleg, Posten, Korrekturen, Buchung und Löschen des Entwurfs in
  **einer** Transaktion.
- **Zahlwege:**

| Zahlweg | Buchung                                                                             | Datum                                                       |
| ------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| bar     | Abgang aus einem Safe-Fach mit Stückelung (Wechselgeld als Zugänge, Summe = Betrag) | Bezahldatum                                                 |
| Bank    | gegen das Konto `bank` (Scheibe 6 ordnet den Umsatz später zu, ohne neue Buchung)   | Bezahldatum                                                 |
| Auslage | gegen das Durchlaufkonto `auslagen` („Auslagen Mitglieder“), Mitglied am Beleg      | Belegdatum; Bezahldatum = Datum der Erstattung (abgeleitet) |

- **Warnungen** (serverseitig mit Codes `zukunft`, `belegdatum_alt`, `datei_doppelt`, `beleg_doppelt`, `nummer_doppelt`, `hoher_betrag` ab 500 €, `preis_null` für Posten mit Preis 0 (listet Zeilen wie „Waren 2, Kategorien 1 (Deko)“), `saldo:<n>`): Die
  Buchungsroute liefert sie in einer 409-Antwort, solange der Client sie nicht in `bestaetigt` zurückschickt.
- **Korrektur:** Ein gebuchter Beleg ist unveränderlich. Storno läuft über die Buchung im Journal; „Als Entwurf kopieren“ legt einen
  neuen Entwurf mit denselben Daten und derselben Datei an. Daten aus einer E-Rechnung (`fremdNummer`, Positionsbezug, Privatanteil) übernimmt die Kopie bewusst nicht: Sie ist die Vorlage für einen neuen Einkauf, und dieselbe Rechnungsnummer würde sofort eine Dublette (`nummer_doppelt`) derselben Rechnung erzeugen. Der Status „storniert“ wird aus `fin_buchungen.storno_von` abgeleitet.
- **Auslagen und Sammelerstattung:** „Offene Auslagen“ zeigt je Mitglied (`StatusName`) die Summe und die Belege mit Zahlweg Auslage,
  die noch in keiner nicht stornierten Erstattung stehen (Summe 0 ausgenommen; negative Salden heißen „Mitglied schuldet …“). Mehrere Belege eines Mitglieds wählt man aus und erstattet sie **bar**
  (Safe-Fach mit Stückelung) oder per **Bank** in einer Buchung `auslagen` an Fach/Bank (`quelle_typ` `erstattung`,
  `fin_erstattungen`, `fin_erstattung_belege`). Eine doppelte Erstattung lehnt die API unter einer Sperre (`erstattung:<mitglied_id>`)
  ab; eine stornierte Erstattung macht ihre Belege wieder offen. Die Sammelerstattung darf **< 0** sein (nur 0 ist ungültig):
  dann zahlt das Mitglied, bar als Einlage in die Kasse (Stückelung positiv), per Bank als Überweisung an den Verein.
- **Archiv:** Eigener S3-Bucket `c4-<env>-finanzarchiv-<acct>` mit **Object Lock**, Versionierung und ohne Löschregel (prod:
  Compliance 10 Jahre, dev: Governance 1 Tag). Die Lambda darf nur schreiben und lesen, nicht löschen. Der Browser lädt per
  Presigned PUT unter `belege/<sha256>.<ext>` hoch, S3 prüft den Hash (`ChecksumSHA256`); die Anzeige nutzt Presigned GET (1 Stunde). Die CORS-Regel des Buckets erlaubt GET (mit `range`) und PUT für die In-App-PDF-Vorschau (`PdfSeiten`, pdf.js lädt per `fetch`); gelesen wird nur über presigned URLs.
  Der **Datei-Hash geht in den Buchungs-Hash** (`belege` in der kanonischen Form; Buchungen ohne Beleg behalten ihren alten Hash),
  „Kette prüfen“ lädt ihn mit. `FINANZARCHIV_BUCKET` ist optional: ohne Bucket lehnen Upload und Export ab.
- **Täglicher Export/Anker:** Jeden Tag um 03:00 (Europe/Berlin, Schedule `finanz_export`, Zweig `finanz-export` in `lambda.ts`)
  schreibt der Job `export/<JJJJ-MM-TT>-<von>-<bis>.jsonl` (alle neuen Buchungen seit dem letzten Export, je Zeile das kanonische JSON
  `{ hash, prev_hash, buchung }` mit Zeilen, Stückelung und Beleg-Hashes) und `anker/<JJJJ-MM-TT>-<bis>.json`
  (`{ bis_seq, kopf_hash, erstellt_am }`), danach eine Zeile in `fin_exporte`. Ohne neue Buchungen gibt es nur den Anker. `von` ist der letzte exportierte `seq`, `bis` der Kopf der Kette: Ein zweiter Lauf am selben Tag (etwa nach einem Fehler vor `fin_exporte`) schreibt dieselben Schlüssel mit gleichem Inhalt, eine neue Buchung dazwischen ergibt neue Schlüssel.
  Im selben Lauf läuft als zweiter, unabhängiger Schritt der Export der Schulungen-Kette (`schulungen/export/…`, `schulungen/anker/…`,
  ohne Startstichtag, siehe [schulungen.md](./schulungen.md#archiv)); scheitert einer der Schritte, läuft der andere trotzdem und der
  Lauf wirft danach (`exporteAusfuehren` in `schulungExport.ts`). Das Archiv hat damit die Präfixe `export/`, `anker/`, `festschreibung/`
  (Finanzen) und `schulungen/`; `archivLaden(archiv, belegDateien, praefixe)` liest je nach Aufrufer die Präfixe der Finanzen (Standard)
  oder die der Schulungen (`SCHULUNG_ARCHIV_PRAEFIXE`).
- **Journal:** Das Buchungsdetail verlinkt bei `quelle_typ` `beleg` auf den Beleg, bei `erstattung` unter „Beglichene Belege“ auf
  jeden damit ausgeglichenen Beleg (auch negative Belege/Einlagen; die Links bleiben nach einem Storno). Das Feld `belege` des
  Buchungsdetails (`id`, `nummer`, nach Nummer sortiert) ist bei anderen Quellen leer.
- **Posteingang (Rechnungs-Mail):** Auf `/finanzen/belege` trennt `Tabs` die Reiter „Belege“ und „Posteingang“ (Query `reiter=posteingang`,
  Zähler der offenen Eingänge am Reiter). Der Reiter zeigt den Stand des Postfachs (nicht eingerichtet → Hinweis; sonst letzter Abruf, Fehler als
  Alert, „Jetzt abrufen“ mit `finanzen:buchen`), den Umschalter **Offen / Übernommen / Gebucht / Verworfen** (Query `ansicht`; Segmente ab `sm`, darunter ein `Select`) mit Info-Symbol (`InfoHinweis`, Text `HILFE.posteingang.ansichten`), das die vier Ansichten erklärt und die Liste (Karten unter `sm`, Tabelle darüber).
  Verworfene zeigen den Grund, Gebuchte Belegnummer, gebucht am/von (`StatusName`); eine Gebucht-Zeile öffnet den Beleg (die frühere Posteingang-Seite
  gibt 404), Übernommen-Zeilen die Detailseite mit „Zum Beleg-Entwurf“. Hat eine Mail mehrere Einträge, zeigt die Zeile „Anhang n von m“; eine bekannte
  Rechnungsnummer (`doppelteNummer`) ein gelbes Badge „Rechnungsnr. doppelt“, auf der Detailseite ein gelber Alert mit Link auf den Beleg bzw. den anderen Eingang.
  Die Detailseite `/finanzen/posteingang/:id` zeigt Mail-Kopf (`PosteingangMailKopf`), „Weitere Einträge aus dieser Mail“ (Geschwister, Gebuchte verlinken den Beleg), Text, Anhänge (verwertet/nicht; „gleiche E-Rechnung wie <Datei>“), Original-Mail (.eml),
  Dateivorschau, bei E-Rechnung die schreibgeschützte Ansicht mit den Prüfmeldungen und den Verlauf der
  Entscheidungen. Aktionen: **Übernehmen** (nur mit Datei und Status „eingegangen“, danach der Entwurf), **Verwerfen** (Grund Pflicht, Schnellwahl
  „Privateinkauf“, „Doppelt“, „Keine Rechnung“, „Geschäftsbrief (kein Beleg)“ für Korrespondenz ohne Belegfunktion wie Mahnungen oder Angebote, bleibt archiviert; auch aus dem übernommenen Entwurf) und **Wieder öffnen** (nur Verworfene, Begründung Pflicht). Auf
  der Entwurf-Seite eines Mail-Eingangs (`posteingang: true` im Entwurf-DTO) ersetzt „Im Posteingang verwerfen“ das Löschen (die API lehnt es mit 409 ab). Die Datei ist dort gesperrt (`BelegDateiFeld` mit `disabled`, Hinweis „Datei kommt aus dem Posteingang und ist nicht änderbar“; die API lehnt die Dateiänderung mit 409 ab) und der Mail-Kopf mit „Zum Posteingang-Eintrag“ steht neben der Datei.
  Die Tabelle fasst Lieferant und Absender in einer Spalte zusammen (Name als Link), Datei und Badges stehen untereinander. In der Ansicht „Offen“ haben Zeilen und Karten mit `finanzen:buchen` auch **Übernehmen** und **Verwerfen** (gleiche Bedingungen und
  Abläufe wie auf der Detailseite, `PosteingangAktionen.tsx`). Bei doppelter Rechnungsnummer, Hinweisen oder Formatfehler der E-Rechnung fragt
  „Übernehmen“ aus der Liste vorher nach. Das Prüf-Badge ohne Meldungen heißt „E-Rechnung geprüft“ (nur bei E-Rechnungen).
  Code: `PosteingangReiter.tsx`, `PosteingangAktionen.tsx`, `PosteingangGrundDialog.tsx`, `posteingangLogik.ts`, `PosteingangMailKopf.tsx`, `pages/FinanzenPosteingangPage.tsx`.
- **Postfach (Rechnungs-Mail):** Das Postfach `rechnung@c4-leipzig.de` wird per IMAP abgerufen. Zugang: Secret `c4-<env>-secrets`, Abschnitt
  `rechnungsmail` (JSON `{ "rechnungsmail": { adresse, benutzer, passwort, imapHost, imapPort?, imapTls?, ordnerEingang?, ordnerVerarbeitet?, ordnerFehlerhaft?, absenderName?, smtpHost?, smtpPort?, smtpSecure?, ordnerGesendet? } }`;
  Pflicht sind `adresse`, `benutzer`, `passwort`, `imapHost`; Standard `imapPort` 993, `imapTls` true, `ordnerEingang` `INBOX`,
  `ordnerVerarbeitet` `Verarbeitet`, `ordnerFehlerhaft` `Fehlerhaft`, `smtpHost` = `imapHost`, `smtpPort` 465, `smtpSecure` true, `ordnerGesendet` `Sent`, `absenderName` leer = Vereinsname; die SMTP-Felder und `ordnerGesendet` gelten für den Versand). Der Job überspringt eigene Versand-Mails (Header `X-C4-Rechnungsversand`) ohne Eintrag und verschiebt sie nach `Verarbeitet`. Fehlt der Abschnitt oder ist er unbrauchbar, gilt das Postfach als **nicht eingerichtet**: Der Job
  überspringt den Lauf, der Reiter zeigt einen Hinweis, „Jetzt abrufen“ antwortet mit 409. Der EventBridge-Job
  `{ "c4": "rechnungsmail-job" }` (Schedule `rechnungsmail_job`, Variable `rechnungsmail_job_rate`) läuft in dev alle 5 Minuten, in prod stündlich von 7 bis 22 Uhr (Europe/Berlin); „Jetzt abrufen“ startet
  denselben Lauf. Ein Lauf hält eine Lease (60 s, Tabelle `mail_abruf`, Zeile `rechnungsmail`; ein zweiter Lauf meldet „läuft schon“),
  verarbeitet **höchstens 5 Mails** und beginnt nach ca. 10 s keine neue Mail mehr (Rest beim nächsten Lauf).
  **Unlesbare Mails** (nicht parsbar oder über 30 MB) verschiebt der Lauf in den Ordner `Fehlerhaft` (wie `Verarbeitet` angelegt); scheitert das,
  bleiben sie liegen und die übrigen werden trotzdem verarbeitet. **Zeitüberschreitung** (6 s) beim Abruf: Bereits geladene Mails werden verarbeitet
  (die langsame ist beim nächsten Lauf die erste). Ist noch keine geladen und hängt als erste eine Mail über 1 MB, kommt sie über eine zweite
  Verbindung (höchstens 5 s) nach `Fehlerhaft`; hängt eine kleinere (oder Größe unbekannt), liegt es an der Verbindung: Fehler, sie bleibt liegen.
  Solange Mails in `Fehlerhaft` liegen, zeigt der Reiter bei jedem Lauf einen Hinweis mit ihrer Zahl (aktuelle Fehler haben Vorrang).
  Er liest alle Mails im Eingangsordner (kein UID-Stand) und verschiebt die erledigten gebündelt am Ende in den Ordner `Verarbeitet`
  (oberste Ebene, wird angelegt; Fallback `INBOX<Trenner>Verarbeitet`). Scheitert das Verschieben, bleiben die Mails liegen und werden beim
  nächsten Lauf als bekannt erkannt. Der Lauf schreibt Zeitpunkt und Fehler in `mail_abruf`; ein Push `belege.posteingang` geht je Lauf mit neuen
  Eingängen an alle mit `finanzen:buchen` (siehe [benachrichtigungen.md](./benachrichtigungen.md)). Code: `rechnungsmail.ts` (Konfig, IMAP),
  `rechnungsmailParsen.ts`, `rechnungsmailJob.ts`, `mailAbrufStand.ts`.
- **Anhänge und Dubletten:** Pro Mail wird die Roh-Mail unter `belege/eingang/<sha256>.eml` archiviert, dazu jeder verwertbare Anhang unter
  `belege/<sha256>.<Endung>`. Verwertbar sind PDF und XML sowie Bilder (JPEG, PNG, HEIC) nur als echte Anhänge (`Content-Disposition: attachment`,
  keine Signatur-Logos), 1 Byte bis 20 MB; der Typ kommt vom Content-Type, bei `application/octet-stream` von der Endung (ZIP, DOCX u. a. bleiben
  draußen). Je verwertbarem Anhang entsteht ein Entwurf mit Status `eingegangen` (`erstellt_von = system:rechnungsmail`), bei einer E-Rechnung mit
  gelesenem Modell und Prüfergebnis wie beim Upload. Eine Mail ohne verwertbaren Anhang ergibt einen Eintrag ohne Datei (nur Verwerfen). Ist die
  Datei (gleicher SHA-256) schon Entwurf in einem beliebigen Status oder gebuchter Beleg, entsteht **kein** Eintrag, nur eine Logzeile; sind alle
  Anhänge einer Mail Dubletten, bleibt sie ohne Eintrag. Hängt dieselbe Datei (gleicher SHA-256) mehrfach an einer Mail, zählt nur die erste
  (die weiteren bleiben unverwertet und zählen als Dublette). Enthält eine Mail dieselbe E-Rechnung mehrfach (z. B. als PDF mit eingebettetem XML und als
  separates XML), entsteht nur **ein** Eintrag, bevorzugt aus dem PDF; der andere Anhang bleibt unverwertet und trägt den Vermerk `gleicheERechnungWie`.
- **Spam und Fälschungen:** Der Absender ist ungeprüft (die Anzeige ist nur der Mail-Kopf); ein Eingang ist nur ein Vorschlag. Es wird nichts
  automatisch gebucht oder bezahlt; jede Rechnung prüft und bucht die Finanzer:in selbst, Unerwünschtes wird mit Grund verworfen.
- **Unveränderlich:** Mail-Eingänge werden nie gelöscht (§ 147 AO), auch nicht nach dem Übernehmen (die API lehnt das Löschen mit 409 ab). Jede
  Entscheidung (übernommen, verworfen, wieder geöffnet, gebucht; `gebucht` entsteht beim Buchen des Belegs) mit Grund, Person und Zeit steht als Zeile in `fin_beleg_eingang_entscheidungen` (nur INSERT)
  mit Datei-Hash, Archivschlüssel der Mail, Absender, Betreff und Eingangszeit.

## Lager-Beleg-Abgleich

Der Abgleich vergleicht je Ware, was **eingelagert** wurde (Ist), mit dem, was auf **Belegen** steht (Soll). Reine Logik:
`packages/shared/src/lagerAbgleich.ts` (`lagerAbgleich`), Store in `packages/api/src/lagerAbgleich.ts`, Routen in
`packages/api/src/routes/lagerAbgleich.ts`. Er ersetzt das frühere „Einlagern“ beim Buchen (die Ware ist beim Erfassen des Belegs
meist längst im Lager); ein Beleg ändert den Lagerbestand nicht.

- **Einheit:** kleinste Einheit (Basiseinheiten, `inBasiseinheiten`); Anzeige gemischt wie der Bestand („1 Kasten, 3 Flaschen“).
- **Ist:** Zeilen der Art `zugang` von Vorgängen des Typs `einlagerung` (Zeitpunkt ab Stichtag). Entnahme, Umlagerung und Inventur zählen nicht.
- **Soll:** Ware-Posten gebuchter, nicht stornierter Belege (Belegdatum ab Stichtag), Anzahl × Gebinde in Basiseinheiten, Vorzeichen wie
  gebucht (Rückgabe negativ). Leergut und nicht gebuchte Entwürfe zählen nicht.
- **Korrektur:** Eigener Eintrag je Ware (`waren_abgleich_korrekturen`): Menge (Basiseinheiten, Vorzeichen frei), Grund (Bruch beim
  Einlagern, Fehler beim Händler, Sonstiges mit Text als Pflicht), Datum (nicht vor dem Stichtag, nicht in der Zukunft), Person. **Nur
  INSERT**: eine Korrektur wird nicht geändert oder gelöscht, eine Rücknahme ist eine Gegenkorrektur. Sie ändert weder Lagerbestand noch
  Buchungen.
- **Formel:** Diskrepanz = Σ Ist − Σ Soll − Σ Korrektur. „Ausgleichen“ legt eine Korrektur über die aktuelle Diskrepanz an (Menge
  vorbelegt, änderbar, Grund Pflicht).
- **Stichtag:** globales Datum (`einstellungen`, Schlüssel `lager_abgleich_stichtag`), nur Bewegungen ab dem Tag zählen. Ohne Stichtag
  zeigt die Seite nur den Hinweis zum Festlegen; Korrektur und Zeitleiste antworten dann mit 409.
- **Zeitleiste** je Ware (chronologisch, am selben Tag Ist vor Soll vor Korrektur, mit laufender Diskrepanz). Beispiel:

| Ereignis    | Menge | Diskrepanz danach |
| ----------- | ----- | ----------------- |
| Einlagerung | 10    | 10                |
| Beleg       | 5     | 5                 |
| Beleg       | 5     | 0                 |
| Einlagerung | 10    | 10                |
| Beleg       | 9     | 1                 |

- **Rechte:** Lesen `finanzen:lesen` oder `waren:verwalten`; Korrigieren und Stichtag setzen `finanzen:buchen` oder `waren:verwalten`.
- **Seiten:** `/finanzen/lager-abgleich` (Liste je Ware mit Ist, Soll, Korrektur, Diskrepanz; Stichtag) und
  `/finanzen/lager-abgleich/:wareId` (Zeitleiste mit Links zu Vorgang und Beleg, „Ausgleichen“-Dialog). Links auf `/finanzen/belege`,
  `/lager` und `/waren/:id` (dort die Diskrepanz der Ware, wenn ≠ 0, nur mit dem Recht zum Korrigieren: `finanzen:buchen`
  oder `waren:verwalten`). Kein eigener Eintrag in `AppLayout`.

## Rechnungen

Ausgangsrechnungen an Mitglieder oder externe Empfänger (Scheibe 8, Plan [plans/finanzen-rechnungen.md](./plans/finanzen-rechnungen.md)): lückenlos nummeriert, als PDF im Finanzarchiv, gebucht nach **Ist-Versteuerung** (Erlös und USt erst bei Zahlung). Kein Lagerabgang. E-Rechnung (ZUGFeRD) und Versand per Mail siehe unten.

- **Nummer** `NNN-JJJJ` (z. B. `001-2027`), lückenlos je Jahr (Zähler `rechnung:JJJJ` in `fin_zaehler`), Jahr = Rechnungsdatum (Tag des Stellens, Berlin). Stornorechnungen bekommen ihre Nummer aus demselben Kreis.
- **Empfänger:** ein Mitglied (Klarname „Vorname Nachname“ und die Adresse aus dem Profil, fehlt sie, lässt sich nicht stellen) oder ein externer Empfänger (`fin_rechnungsempfaenger`: Name, Anschrift, Straße, PLZ, Ort, Land, optional Käuferreferenz, E-Mail und USt-IdNr., archivierbar; Anlegen im Dropdown oder auf `/finanzen/rechnungsempfaenger`). Die Rechnung hält eine Kopie von Name und Anschrift. Der Dialog (`RechnungsempfaengerDialog`) nutzt die Adressfelder-Gruppe `AdressFelder`; die Käuferreferenz steht in der Empfängerliste, auf der Rechnungsseite und im PDF-Kopf („Ihre Referenz“).
- **Stammdaten für die E-Rechnung (A1, Plan [plans/e-rechnung.md](./plans/e-rechnung.md)):** Verein und externe Empfänger haben getrennte Anschriftsfelder `strasse`, `plz`, `ort`, `land` (Ländercode, Standard `DE`); `anschrift` wird beim Speichern daraus gebildet (`anschriftBilden`, Land nur bei ≠ `DE`) und ist keine Eingabe mehr. Der Verein hat zusätzlich Ansprechpartner (`kontaktName`, `kontaktTelefon`, `kontaktEmail`; daraus `kontakt` per `kontaktBilden`), `rechnungEmail` (Absender) und die Mail-Vorlage `versandBetreff`/`versandText` (Platzhalter `RECHNUNG_VERSAND_PLATZHALTER`, leer = Standard, `rechnungVersandFuellen`); die Vorlage steht nicht im Snapshot. Externe Empfänger haben eine optionale `kaeuferreferenz` (Leitweg-ID/Bestellzeichen). Der Snapshot in `fin_rechnungen` hält `empfaenger_strasse/_plz/_ort/_land/_kaeuferreferenz`, `verein` die Teile des Vereins. Bei Mitgliedern zerlegt `adresseZerlegen` die Profil-Adresse (Land `DE`; ohne PLZ in der letzten Zeile ist `plz` leer). Posten haben einen `einheitCode` (UN/ECE Rec 20, Standard `C62`, Spalte `einheit_code`); erlaubt sind nur die gültigen Sätze > 0 % (Steuerkategorie `S`; der Steuersatz-Wähler im Posten-Editor bietet 0 % nicht an). Im Posten-Editor wählst du bei Freitext-Posten die Einheit (Stück, Liter, Kilogramm, Stunde, Tag, Pauschale, Kasten; `RECHNUNG_EINHEIT_LABELS`); bei Waren gilt das Gebinde. Das PDF und die Rechnungsseite zeigen die Einheit klein unter dem Text (nicht bei Stück). `rechnungBerechnen` liefert zusätzlich `nettoCent` und `pfandNettoCent` je Posten (Brutto-Rechnungen: Restverteilung je Steuersatz, damit die Positionen zum Satz-Netto passen).
- **Einstellungen** (`/finanzen/rechnungen/einstellungen`, `finanzen:verwalten`): Vereinsname, Anschrift (Straße, PLZ + Ort, Land), Steuernummer, USt-IdNr., Bank, Register, Ansprechpartner:in (Name, Telefon, E-Mail), E-Mail-Absender für Rechnungen, „Versand per Mail“ (Betreff und Text mit Platzhaltern, vorbelegt mit den Standards; sie füllt den Versand-Dialog vor, siehe „Versand per Mail“), Zahlungsziel, „Text unter den Posten“ (Spalte `fusstext`, höchstens 1000 Zeichen; ersetzt den Zahlungssatz unter der Summe; Platzhalter `{nummer}`, `{faellig}`, `{betrag}`, `{bank}`, `{iban}`, `{bic}`; leer = Standardtext `RECHNUNG_TEXT_STANDARD`, auch bei älteren Snapshots; Stornorechnungen haben einen festen Satz), Vorbelegung der Erlös-Kategorie für Waren. Der **Vorstand** wird nicht eingegeben: Er kommt aus den Besetzungen aller als Vorstandsposten markierten Posten (siehe [posten.md](./posten.md)) und steht beim Stellen als Zeilen „Postenname: Vorname Nachname“ im Snapshot; ist am Rechnungsdatum kein Vorstandsposten besetzt, wird das Stellen abgelehnt. Im Block „Ansprechpartner:in“ übernimmt ein Button („Von <Postenname> übernehmen“) Name, Telefon und E-Mail der Inhaber:in des Postens `buchhaltung` in die Felder; erst Speichern macht es wirksam (das DTO trägt dafür `buchhaltung`). Die Einstellungsseite zeigt den aktuellen Vorstand nur an (die Spalte `vorstand` von `fin_rechnung_einstellungen` bleibt mit `''` bestehen, DSQL kann sie nicht löschen). Stornorechnungen übernehmen den Snapshot des Originals. Jede Änderung ist eine neue Zeile in `fin_rechnung_einstellungen` (nur INSERT, die neueste gilt); beim Stellen wird der Stand als Snapshot (`verein`) in die Rechnung kopiert.
- **Posten:** Ware mit Gebinde (optional mit Pfand je Gebinde) oder Freitext, jeweils mit Steuersatz und Erlös-Kategorie; Preise brutto oder netto je Rechnung. Leistungsdatum bzw. Zeitraum (`leistung_von`/`leistung_bis`) ist Pflicht. Bei Waren schlägt die App den **letzten Einkaufspreis** (`letzterPreisCent`) als Preis vor. Die Rechnung wird zuerst als Entwurf mit Autosave gespeichert (`fin_rechnung_entwuerfe`, änderbar).
- **Status** (abgeleitet): Entwurf, gestellt, bezahlt, storniert; „überfällig“ als Anzeige, wenn gestellt und fällig vor heute. Teilzahlungen gibt es nicht (Zahlung = voller Bruttobetrag).

**Buchung (Ist-Versteuerung):**

| Schritt | Zeilen                                                                                                                                              | Datum          |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Stellen | `forderungen` +Brutto an `erloese_offen` −Brutto (`steuer_art keine`: kein Erlös, keine USt)                                                        | Rechnungsdatum |
| Zahlung | Geld (`bank`, Safe-Fach mit Stückelung oder `sumup`) +Brutto, `forderungen` −Brutto, `erloese_offen` +Brutto, je (Erlöskonto, Satz) −Brutto mit USt | Zahldatum      |

Erlös und USt entstehen damit erst mit dem Geldfluss, das Journal ist selbst „Ist“. Pfand wird bei der Zahlung gegen das Konto `pfand` gebucht (Satz der Ware, wie bei Belegen). `quelle_typ` ist `rechnung` bzw. `rechnungszahlung`, die `quelleId` beider Buchungen ist die Id der Rechnung. Eine Rechnung kann nur einmal bezahlt werden (Sperre `rechnung:<id>`, Idempotenz-Schlüssel je Zahlung).

- **Zahlwege:** Bank (Konto `bank`), bar (Safe-Fach mit Stückelung wie bei Erstattungen) und SumUp/Karte (Konto `sumup`, ein Durchlaufkonto, das die spätere SumUp-Anbindung abgleicht). Ein Zahlweg über das Buch gibt es bewusst nicht (Buch-Abzahlungen laufen schon über die Kasse als Erlös).
- **Stornorechnung:** nur für **unbezahlte** Rechnungen. Sie ist eine eigene Zeile in `fin_rechnungen` mit `storno_von` (unique) und negativen Beträgen, trägt eine Begründung (`storno_begruendung`) und storniert die Stellungsbuchung in derselben Transaktion. Ist die Rechnung bezahlt, storniert man zuerst die **Zahlungsbuchung im Journal** (die Rechnung ist dann wieder „gestellt“), dann die Rechnung. Die Stellungsbuchung ist im Journal **nicht direkt stornierbar** (nur über die Stornorechnung). Eine Stornorechnung lässt sich weder bezahlen, stornieren noch kopieren.
- **PDF:** wird im Browser (`@react-pdf/renderer`) aus dem gespeicherten Snapshot erzeugt, direkt nach dem Stellen ins Finanzarchiv geladen (`rechnungen/<sha256>.pdf`, Presigned PUT) und über `fin_rechnung_dateien` (nur INSERT, eine Datei je Rechnung) registriert. Schlägt das fehl, zeigt die Detailseite „PDF erzeugen“. **E-Rechnung (ZUGFeRD):** Das PDF trägt das CII-XML (`factur-x.xml`, aus `eRechnungSchreiben`) als Anhang. Beim Registrieren (`POST /rechnungen/:id/datei`) liest die API das PDF aus dem Archiv und vergleicht den Anhang byte-genau mit dem XML, das sie selbst aus der gespeicherten Rechnung schreibt (`api/src/eRechnung/rechnungZugferd.ts`); fehlt der Anhang oder weicht er ab, antwortet sie 422 und registriert nichts. Bei Gleichheit legt sie das XML unter `rechnungen/<sha256 des XML>.xml` ab und speichert den Hash in `fin_rechnung_dateien.xml_sha256` (Migration `0405`; `null` = PDF ohne E-Rechnung). Leistungsdatum im XML: ohne Zeitraum BT-72 (`leistungVon`), mit Zeitraum BG-14 (`BillingSpecifiedPeriod`) und zusätzlich BT-72 = Ende des Zeitraums (`leistungBis`), damit `ApplicableHeaderTradeDelivery` nie leer ist (PEPPOL-EN16931-R008). Das Detail-DTO liefert `datei.xml {sha256, url}` (Download als `Rechnung-<nummer>.xml` bzw. `Stornorechnung-<nummer>.xml`; Kennzeichen „E-Rechnung (ZUGFeRD)“ und Downloads PDF/XML auf der Detailseite). Zum Stellen braucht der Verein eine USt-IdNr. oder einen Registereintrag (BR-CO-26). Das Datenexport-ZIP enthält das XML zusätzlich (Spalten `xml_sha256`, `xml_schluessel`, `xml_pfad` in `rechnungen.csv`). Das PDF taucht im Datenexport auf (siehe dort). Layout: C4-Logo (`assets/logo-rechnung.png`) oben rechts auf Seite 1; Fußzeile auf jeder Seite mit Vereinsname, Anschrift, Kontakt | „Vorstand:“ mit den Zeilen aus dem Snapshot, Register, Steuernummer, USt-IdNr. | Bank, IBAN, BIC und „Seite x von y“. Achtung: kein `lineHeight` im Page-Stil, sonst lässt react-pdf zusammen mit der Seitenzahl (`render`) die ganze Fußzeile weg.
- **Versand per Mail (A3, Plan [plans/e-rechnung.md](./plans/e-rechnung.md)):** Auf der Rechnungsseite öffnet „Per Mail senden“ den Dialog `RechnungVersandDialog` (`finanzen:buchen`; nur gestellte Rechnungen mit registriertem PDF, auch Stornorechnungen). Vorbelegt: An = E-Mail des externen Empfängers bzw. die Cognito-E-Mail des Mitglieds (fehlt sie: leer und Hinweis „E-Mail-Adresse fehlt“), Betreff und Text aus der Vorlage der Einstellungen (`rechnungVersandFuellen`, Platzhalter u. a. `{nummer}`, `{betrag}`, `{faellig}`, `{empfaenger}`); alles änderbar, mehrere An (1–10) und CC (0–10). Anhang ist das registrierte ZUGFeRD-PDF als `Rechnung-<nummer>.pdf` (Storno `Stornorechnung-<nummer>.pdf`). Zwei Schritte: Bearbeiten, Vorschau, „Senden“; nichts geht ohne diesen Dialog raus, es gibt keinen automatischen Versand.
  - **Ungesendete Eingaben:** Wurde etwas geändert oder getippt, fragt das Schließen des Dialogs „Eingabe verwerfen?“, das Verlassen der Seite warnt (`useVerwerfenWarnung`). Nach erfolgreichem Versand nicht, nach einem fehlgeschlagenen weiterhin.
  - **Absender:** `From` ist immer die Postfach-Adresse aus dem Secret `rechnungsmail` (SMTP-Anmeldung), Name = `absenderName` bzw. Vereinsname. Weicht `rechnungEmail` (Einstellungen, sonst Snapshot) davon ab, wird sie `Reply-To`.
  - **Versand:** SMTP (`nodemailer`) über das Postfach; danach legt die API die Mail per IMAP APPEND im Ordner „Gesendet“ ab (best effort).
  - **Protokoll** `fin_rechnung_versand` (nur INSERT, Migrationen `0406`/`0407`, ohne Umleitungsspalte neu angelegt mit `0408`–`0410`): `id`, `rechnung_id`, `art` (`mail` | `manuell`), `an`, `cc`, `betreff`, `text`, `anhang_name`, `anhang_sha256`, `message_id`, `fehler`, `gesendet_von`, `gesendet_am`. Ein SMTP-Fehler wird mit `fehler` protokolliert (Antwort 502); erneutes Senden ist erlaubt und legt einen neuen Eintrag an. „Als versendet markieren“ (`art manuell`, optionale Notiz in `text`) für den Fall, dass die Finanzer:in selbst verschickt hat. Die Detailseite zeigt den Verlauf (`versand[]`, neueste zuerst) als `RechnungVersandListe`.
  - **Keine Umleitung:** Die Mail geht in jeder Umgebung (auch dev und lokal) an die eingegebenen An- und CC-Adressen. Die Entscheidung (21.12.2026) lässt den Weg nach prod realistisch testen; getestet wird nur mit eigenen Adressen. Der Header `X-C4-Rechnungsversand` bleibt: Der Abruf-Job legt für solche Mails keine Eingangsrechnung an (auch in prod, z. B. wenn das Postfach in CC steht). Der Dialog hat eine feste Button-Leiste (`ModalFussleiste`), An und CC übernehmen eine Adresse sofort bei Komma, Semikolon, Leerzeichen und Enter (`adressenUebernehmen`).
  - **Endpunkte:** `GET /finanzen/rechnungen/:id/versand` (Vorbelegung), `POST /finanzen/rechnungen/:id/versand` (`{ an, cc, betreff, text }`), `POST /finanzen/rechnungen/:id/versand/manuell` (`{ notiz? }`).
- **Tabellen** (Migrationen `0254`–`0269`, `0405`–`0407`): `fin_rechnung_einstellungen`, `fin_rechnungsempfaenger`, `fin_rechnung_entwuerfe`, `fin_rechnungen`, `fin_rechnungsposten`, `fin_rechnung_zahlungen`, `fin_rechnung_dateien`, `fin_rechnung_versand`. Alle außer Empfängern und Entwürfen sind nur INSERT (Guard `finanzenNurInsert.test.ts`).
- **Rechte:** Lesen `finanzen:lesen`; Schreiben, Zahlung, Storno, Empfänger `finanzen:buchen`; Einstellungen `finanzen:verwalten`.

## SumUp

Kartenzahlungen (Scheibe 7, Plan [plans/finanzen-sumup.md](./plans/finanzen-sumup.md)): Ein Job holt Transaktionen und Auszahlungen aus der SumUp-API und legt sie nur ab. Gebucht wird erst, wenn die Finanzer:in die Prüfliste bestätigt.

- **Konten:** `sumup` (SumUp-Guthaben, Durchlauf, besteht seit Migration `0256`), `kartenerloese` (Erlös, Steuersatz Regelsatz) und `sumup-gebuehren` (Aufwand, Migration `0272`).
- **Tabellen** (Migrationen `0272`–`0279`, alle nur INSERT): `fin_sumup_transaktionen`, `fin_sumup_auszahlungen` (Auszahlungszeilen) und `fin_sumup_zuordnungen` (Transaktion → Buchung). Das Roh-JSON der API steht in `roh`, weil die Feldnamen der SumUp-API noch nicht gegen echte Daten bestätigt sind. Eine Zuordnung ist „aktiv“, solange ihre Buchung nicht storniert ist.
- **Abruf:** Secret `c4-<env>-secrets`, Abschnitt `sumup` (JSON `{ "sumup": { apiKey, merchantCode?, abDatum } }`; ohne `merchantCode` fragt der Job `GET /v0.1/me`; Einrichtung im README). Der EventBridge-Job `{ "c4": "sumup-job" }` läuft stündlich; derselbe Abruf startet mit „Jetzt abrufen“ (`POST /api/finanzen/sumup/abruf`). Er liest Transaktionen der letzten 3 Tage und Auszahlungen der letzten 7 Tage vor dem letzten Stand, nie vor `abDatum`, höchstens 8 Seiten je Lauf (Zeitbudget); der Rest folgt im nächsten Lauf. Übernommen werden nur `SUCCESSFUL` und `REFUNDED`; `REFUND` und `CHARGE_BACK` zählen negativ. Doppelte Abrufe sind unschädlich (Schlüssel je Transaktion). Fehlt der Abschnitt, überspringt der Job.
- **Prüfliste:** offene Transaktionen werden gruppiert: je Event, sonst je Geschäftstag (Tag endet um 06:00 Europe/Berlin). Event-Regel: Zeitpunkt in [Beginn, Ende + 3 h] eines nicht abgesagten Events; bei Überlappung gewinnt das zuletzt begonnene; sonst „ohne Event“ (markiert). Die Finanzer:in kann das Event je Gruppe ändern und einzelne Zahlungen abwählen. Ein Trinkgeld (`tip_amount ≠ 0`) ist nur ein Hinweis; der Betrag zählt komplett als Erlös.
- **Buchung:** eine Buchung je Gruppe (`quelle_typ` `sumup`, mit Event): `sumup` +Brutto, `kartenerloese` −Brutto, Netto und USt (19 %) aus dem Brutto wie bei Barkassen. Ist die Summe 0, lässt sie sich nicht buchen. Nebenläufigkeit über `sperreBeruehren`-Schlüssel (Transaktionen), idempotent über den Schlüssel der Anfrage.
- **Höchstzahl:** Eine Buchung nimmt höchstens `SUMUP_BUCHEN_MAX` = 1000 Zahlungen (400 darüber). Aurora DSQL erlaubt 3000 geänderte Zeilen je Transaktion; jede Zahlung schreibt zwei (Sperrzeile und Verknüpfung in `fin_sumup_zuordnungen`), dazu kommen rund sechs für die Buchung selbst (Buchung, 2 Zeilen, Journal-Zähler).
- **Storno:** Wird die Buchung storniert, sind ihre Transaktionen wieder offen und erscheinen erneut in der Prüfliste.
- **Am Event:** Der gebuchte Erlös steht im Abschnitt „Kasse“ der Event-Seite als „SumUp (Karte)“.
- **Auszahlungen:** Die Auszahlungszeilen werden zu Auszahlungen zusammengefasst und in der Seite als „offen“ angezeigt. Der Abgleich mit dem Bankumsatz (Gebühr als Aufwand auf `sumup-gebuehren`) ist noch nicht gebaut: Scheibe 6 (Konto) hängt `sumupAuszahlungFuerUmsatz` (Vorschlag), `planeSumupAuszahlung` (Buchungszeilen) und `offeneSumupAuszahlungen()` des Stores (alle in `packages/shared/src/finanzenSumup.ts` bzw. `packages/api/src/finanzenSumup.ts`) in die Bankzuordnung ein.
- **Rechte:** Lesen `finanzen:lesen`; Abruf und Buchen `finanzen:buchen`.

## Seiten

Navigation: Menüpunkt „Finanzen“ (`/finanzen`) im `AppLayout`. Die Seiten sind in Gruppen geordnet (Täglich, Bargeld und
Kassen, Buch und Kontingente, Rechnungen, Abschluss, Auswertungen, Stammdaten; eine Definition für alles:
`finanzenGruppen.ts`, je Eintrag Titel, Pfad, Icon, Kurztext, Recht). `/finanzen` zeigt Kacheln je Gruppe (leere Gruppen
entfallen). In der Seitenleiste und im Burger-Menü stehen die Gruppen zusätzlich unter „Finanzen“ als zweite Ebene
(`FinanzenUntermenue`, nur mit `finanzen:lesen`; ein Klick auf einen Eintrag oder einen Gruppennamen mit Ziel schließt das
Menü, Auf- und Zuklappen nicht): „Bargeld und Kassen“ (→ `/finanzen/kassen`), „Buch und Kontingente“ (→ `/finanzen/buch`) und
„Rechnungen“ (→ `/finanzen/rechnungen`) führen beim Klick auf den Namen zu ihrer Seite und klappen auf, nur der Pfeil
klappt auf/zu; bei den übrigen klappt der Gruppenname auf/zu. Offen ist die Gruppe der aktuellen Seite, eine
Gruppe mit einem sichtbaren Eintrag ist direkt ein Link; aktiv ist genau ein Eintrag (`aktivesZiel`, längster Pfad).

**Zu erledigen** (oben auf `/finanzen`, `ZuErledigen.tsx`, Logik `finanzenZuErledigen.ts`): nur Einträge ungleich 0, je mit
Link: offene Posteingang-Einträge, eingereichte Belege, Belege mit offenen Auslagen (mit Summe), ungebuchte SumUp-Tage, offene
Zählungen der Kassen, mit `finanzen:buchen` die Buchabrechnung, wenn die letzte mehr als 7 Kalendertage (Berlin) her ist
(mit deren Datum, oder „noch keine Abrechnung“), überfällige Rechnungen (alle Jahre) und mit `finanzen:verwalten` der nächste festzuschreibende Monat
(hervorgehoben, sobald fällig). Die Zeilen erscheinen, sobald sie geladen sind; „Nichts offen.“ nur, wenn alles geladen wurde. Der Kasten ist
so breit wie zwei Kacheln darunter.

Diese Seiten sind **desktop first** (Regeln in [plans/finanzen.md](./plans/finanzen.md), „Bedienung“),
funktionieren aber auch auf dem Handy ohne horizontales Scrollen der Seite: dichte Tabellen mit
fixierter Kopfzeile, Beträge rechtsbündig mit Tabellenziffern, Von/Nach als Wörter,
Eingabe per Tastatur (Enter springt weiter; am Desktop ist beim Laden das erste offene Feld fokussiert, `useStartFokus`), Prüfung am Feld, Zusammenfassung vor dem Buchen.

| Seite                                                 | Recht                                                    | Inhalt                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/finanzen`                                           | `finanzen:lesen`                                         | „Zu erledigen“ und Kacheln je Gruppe (siehe oben)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/finanzen/konten`                                    | `finanzen:lesen`, Pflege `finanzen:verwalten`            | Kontenplan: Tabelle ab `sm` (nach Art gruppiert, Unterkonten eingerückt, Saldo, Status, Aktionen), Karten auf dem Handy; anlegen, bearbeiten, archivieren                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `/finanzen/journal`                                   | `finanzen:lesen`                                         | Buchungen (Karten auf dem Handy, Tabelle mit fixierter Kopfzeile ab `sm`), Filter Konto, Zeitraum und „Nur Stornos“, alle Spalten sortierbar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/finanzen/journal/:id`                               | `finanzen:lesen`, Storno `finanzen:buchen`               | Zeilen (Von/Nach), Stückelung, Hash und `prev_hash`, Verweis Storno und Original; Storno-Dialog mit Gegenbuchung, Begründung (Pflicht), Bestätigung und eigenem Schlüssel                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `/finanzen/buchen`                                    | `finanzen:buchen`                                        | freie Buchung und Umbuchung (siehe unten); Fächer und Konten mit Unterkonten bietet die Seite nicht an (Bargeld siehe `/finanzen/bargeld`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `/finanzen/kassen`                                    | `finanzen:lesen`, Aktionen `finanzen:buchen`/`verwalten` | Kassen: Bestand, Grundbestand, Abweichung, offene Dienst-Zählungen, letzte Abrechnung; „Kasse anlegen“/„Bearbeiten“ (Grundbestand, Erlöskonto, Ziel-Fach), „Abrechnen“ (Tabelle ab `sm`, Karten auf dem Handy)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/finanzen/kassen/:kontoId/abrechnen`                 | `finanzen:buchen`                                        | Abrechnung (desktop first): Ist, Grundbestand, Transfer, Kasse danach je Nennwert, Münzrollen bei Fehlbestand, Event-Zuordnung mit „Fehler ohne Event“ live, Zusammenfassung mit Warnungen, Strg+Enter                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/finanzen/kassen/abrechnungen` und `/:id`            | `finanzen:lesen`                                         | Liste (Filter Kasse, „storniert“) und Detail (Posten, Transfers, Events, Fehler, Ersteller, Link zur Buchung)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `/finanzen/belege`                                    | `finanzen:lesen`                                         | Belege: Entwürfe oben, Filter (Status, Rechnungssteller, Zeitraum, Zahlweg, Mitglied), Tabelle ab `sm`, Karten darunter, „Neuer Beleg“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/finanzen/belege/neu`, `/entwurf/:id`                | `finanzen:buchen`                                        | Erfassung (desktop first): Datei links, Maske rechts ab `lg`, Belegsumme mit Differenzanzeige, Posten ab `md` als drei Tabellen (Waren, Kategorien, Leergut, je mit immer einer leeren Zeile; Enter = nächstes Feld, Tab übernimmt die markierte Option, Ware → Anzahl; „Neue Ware anlegen“ mit `waren:verwalten`), darunter Karten, Summen je Steuersatz, Zahlweg, Autospeichern, Zusammenfassung mit Warnungen; am Handy Upload per Kamera oder „Langen Bon scannen“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/finanzen/belege/:id`                                | `finanzen:lesen`, Kopieren `finanzen:buchen`             | gebuchter Beleg: Datei, Posten, Summen, Link zur Buchung, Erstattung, „Als Entwurf kopieren“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/finanzen/posteingang/:id`                           | `finanzen:lesen`, Aktionen `finanzen:buchen`             | Eingang aus dem Rechnungs-Postfach (Link aus dem Reiter „Posteingang“ auf `/finanzen/belege?reiter=posteingang`): Mail, Anhänge, Datei, E-Rechnung, Verlauf; Übernehmen, Verwerfen, Wieder öffnen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/belege`, `/belege/:id`, `/belege/einreichen`        | `belege:einreichen`                                      | „Meine Belege“ (Navigation, mobile first): Eingereicht (Entwürfe mit Status), Gebucht und Erstattet; Detail mit Datei, Status, eigenen Posten, Verwerfungsgrund und „Zurückziehen“; Einreichen mit Kamera/Datei/„Langen Bon scannen“ (unter `lg` mit kurzer Erklärung zum Bon-Scan, ohne „hierher ziehen“), Datum, Betrag (auch ≤ 0, Betrag und Posten höchstens 100.000 €, vor dem Absenden geprüft), optional Rechnungssteller, Notiz, Posten; weicht der gebuchte Betrag vom eingereichten ab, steht er rot an der Karte („Vom Finanzer / Von der Finanzerin / Von der Finanzer:in gebucht“, nach der Anrede der Buchenden); oben die Karte „Meine Auslagen“ (sobald es eine Auslage oder Einreichung gibt, Info-I erklärt die Status): zuerst als Satz, was offen ist („Du bekommst noch 64,90 € zurück.“, „Du schuldest dem Verein noch …“, „Für dich ist gerade nichts offen.“, noch nicht gebuchte Einreichungen in einer zweiten Zeile, ohne gebuchten offenen Betrag als Hauptsatz; Stornierte zählen nicht), dann die Kennzahlen (ab `sm` immer sichtbar, darunter standardmäßig zu hinter „Kennzahlen anzeigen“): offen und ausgelegt dieses Jahr je mit „Gebucht“ (gebuchte Summe) und „Eingereicht“ (noch nicht gebuchte Einreichungen, eingereichter Betrag), Anzahl, älteste gebuchte seit n Tagen, negativ „Du schuldest“; erstattet dieses Jahr, Ø Tage bis zur Erstattung |
| `/finanzen/lager-abgleich`, `/:wareId`                | `finanzen:lesen` oder `waren:verwalten`                  | Lager-Beleg-Abgleich: Liste je Ware und Zeitleiste, Stichtag und „Ausgleichen“ mit `finanzen:buchen` oder `waren:verwalten` (siehe „Lager-Beleg-Abgleich“)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `/finanzen/warengruppen-kategorien`                   | `finanzen:lesen`, Ändern `finanzen:buchen`               | Warengruppe → Kategorie zuordnen (Gruppe „Stammdaten“)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `/finanzen/auslagen`                                  | `finanzen:lesen`, Erstatten `finanzen:buchen`            | Offene Auslagen je Mitglied mit Gesamtsumme oben (wie in „Zu erledigen“); ohne Auswahl ist der Knopf „Erstatten“ deaktiviert, Auswahl und Sammelerstattung (bar mit Stückelung, Spalten „Raus“ und „Rein (bekommen)“, oder Bank) mit Zusammenfassung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `/finanzen/artikel`                                   | `finanzen:lesen`, Steuersatz ändern `finanzen:buchen`    | Artikel (Karten auf dem Handy, Tabelle ab `sm`): Name, Standard-Steuersatzart (inline änderbar), Kategorien mit Häufigkeit, Anzahl Posten, zuletzt gebucht (Link von `/finanzen/belege`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/finanzen/steuersaetze`                              | `finanzen:lesen`, Ändern `finanzen:verwalten`            | Steuersatz-Zeiträume: Liste (Gültig ab, Regelsatz, ermäßigt, löschbar), „Zeitraum anlegen“, Löschen nur ohne Buchungen im Zeitraum                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/finanzen/rechnungen`                                | `finanzen:lesen`                                         | Liste der Rechnungen und Entwürfe, Filter Status/Jahr, Suche; Schalter „Nur überfällige“ (`?ueberfaellig=1`, alle Jahre, ersetzt Status und Jahr)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/finanzen/rechnungen/neu`, `/entwurf/:id`            | `finanzen:buchen`                                        | Rechnung schreiben (Entwurf mit Autosave) und stellen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `/finanzen/rechnungen/:id`                            | `finanzen:lesen`, Aktionen `finanzen:buchen`             | Detail mit PDF (höchstens etwa A4-breit), Zahlung erfassen, Stornorechnung, als Entwurf kopieren                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/finanzen/rechnungen/einstellungen`                  | `finanzen:lesen`, Ändern `finanzen:verwalten`            | Vereinsdaten für Rechnungen                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/finanzen/rechnungsempfaenger`                       | `finanzen:lesen`, Pflege `finanzen:buchen`               | externe Empfänger                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/finanzen/rechnungssteller`                          | `finanzen:lesen`, Pflege `finanzen:buchen`               | Rechnungssteller anlegen, umbenennen, archivieren, Zuordnungen ansehen und löschen (Dialog)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/finanzen/sumup`                                     | `finanzen:lesen`, Aktionen `finanzen:buchen`             | Kopf mit letztem Abruf, Saldo, offenen Tagen samt Summe und „Jetzt abrufen“, darunter die Reiter „Zahlungen“ und „Auszahlungen“ (`?reiter=auszahlungen`). Zahlungen: Prüfliste je Event/Geschäftstag (desktop first, Karten auf dem Handy): Event ändern, Einzelzahlungen abwählen, Hinweise (Trinkgeld; „Ohne Event“ neutral grau), Bestätigungsdialog vor dem Buchen (Buchungsdatum, Hinweis bei festgeschriebenem Monat). Auszahlungen: Liste (offen)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/finanzen/festschreibung`                            | `finanzen:lesen`, Festschreiben `finanzen:verwalten`     | Festgeschrieben bis, nächster Monat mit Hinweisen und Bestätigung, Liste mit Kopf-Hash; Tabelle ab `sm`, Karten darunter                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/finanzen/datenexport`                               | `finanzen:pruefen` oder `finanzen:verwalten`             | Zeitraum wählen, optional mit Belegdateien (Hintergrund-Job, Push), ZIP erstellen, frühere Exporte laden                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/finanzen/kette`                                     | `finanzen:pruefen`                                       | „Kette prüfen“ mit Ergebnis und Abschnitt „Archiv“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/finanzen/bargeld`                                   | `finanzen:lesen`                                         | Fächer (Spalten) × Nennwerte (Zeilen, aufsteigend von 1 ct bis 100 €) mit Summen; unter `sm` eine Karte je Fach; Zugänge zu Umbuchen, Wechseln, Zählen, Zählungen und „Fach anlegen“ (Kontenplan)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/finanzen/bargeld/umbuchen`, `/wechseln`, `/zaehlen` | `finanzen:buchen`                                        | Erfassung per `StueckelungFeld` (13 Zahlfelder von 1 ct bis 100 €, Tab/Enter von oben nach unten, Spalten Bestand/Soll und Differenz, Summenzeile); Zusammenfassung vor dem Speichern, Idempotenz-Schlüssel je Erfassung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/finanzen/bargeld/zaehlungen` und `/:id`             | `finanzen:lesen`                                         | Protokoll der Zählungen (Tabelle ab `sm`, Karten darunter, Filter Fach) und Detail mit Soll/Ist/Differenz je Nennwert, Zähler:in (`StatusName`), Link zur Buchung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

**Hinweise:** Erklärungsbedürftige Felder haben ein Info-Symbol (`InfoHinweis`), dessen Text in
`packages/web/src/finanzenHilfe.ts` steht (Konto, Buchen, Storno, Bargeld, Kette prüfen, Belege). Das
Symbol ist kein Tab-Stopp und macht das Label nicht höher, damit Felder nebeneinander bündig bleiben.

**Buchen:** Modus „Umbuchung“ (Von, Nach, Betrag) oder „Frei“ mit der
wiederverwendbaren `BuchungszeilenTabelle` (Konto suchbar, Von/Nach, Betrag; Summenzeile mit
„Noch 5,00 € bei „Von“ offen“ / „Ausgeglichen“; unter `sm` gestapelte Karten). Beträge tippt man im
`BetragFeld` (`1,10`, `1.234,56`). Enter springt zum nächsten Feld, im Betrag der letzten Zeile legt es
die nächste Zeile an, Strg+Enter öffnet die Zusammenfassung. „Prüfen und buchen“ ist gesperrt, solange
die Buchung nicht aufgeht, und nennt den Grund. Die Zusammenfassung zeigt Datum, Text und alle Zeilen;
Plausibilitätswarnungen (Datum in der Zukunft, Betrag ab 1.000,00 € „ungewöhnlich hoch“) blockieren
nicht, müssen aber angehakt werden. Nach dem Buchen erscheint „Buchung Nr. X gebucht – ansehen“, die
Eingabe wird geleert (Datum bleibt) und der Fokus steht im Buchungstext. Ungespeicherte Eingaben warnen
beim Verlassen (Router-Dialog, beim Schließen oder Neuladen die Browser-Warnung). Der Idempotenz-Schlüssel
gehört zur Erfassung: gleicher Inhalt behält ihn bei Wiederholung und Doppelklick, geänderter Inhalt oder
eine geglückte Buchung erzeugt einen neuen.

## API

| Route                                                                             | Recht                                    | Hinweise                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/finanzen/konten`                                                        | `finanzen:lesen`                         | `?archiviert=1` nimmt archivierte mit; je Konto `saldoCent`                                                                                                                                                                                                      |
| `GET /api/finanzen/steuersatz-zeitraeume`                                         | `finanzen:lesen`                         | Zeiträume `{ id, ab, regel, ermaessigt, loeschbar }[]`                                                                                                                                                                                                           |
| `POST /api/finanzen/steuersatz-zeitraeume`                                        | `finanzen:verwalten`                     | `{ ab, regel, ermaessigt }`; 201 `{ id }`, 400 bei doppeltem `ab`                                                                                                                                                                                                |
| `DELETE /api/finanzen/steuersatz-zeitraeume/:id`                                  | `finanzen:verwalten`                     | 400, wenn im Zeitraum schon gebucht ist oder es der einzige ist                                                                                                                                                                                                  |
| `POST /api/finanzen/konten`                                                       | `finanzen:verwalten`                     | `name`, `art`, `parentId`, `stueckelung`, `steuersatzArt`; Antwort `{ id }`                                                                                                                                                                                      |
| `PUT /api/finanzen/konten/:id`                                                    | `finanzen:verwalten`                     | beliebige Felder; 409 bei Art/Stückelung/Eltern mit Buchungen                                                                                                                                                                                                    |
| `PUT /api/finanzen/konten/:id/archiv`                                             | `finanzen:verwalten`                     | `{ archiviert }`                                                                                                                                                                                                                                                 |
| `GET /api/finanzen/buchungen`                                                     | `finanzen:lesen`                         | `von`, `bis`, `kontoId`, `storno` (`1`); alle Treffer, neueste zuerst, höchstens 2000 (`gekappt`)                                                                                                                                                                |
| `GET /api/finanzen/buchungen/:id`                                                 | `finanzen:lesen`                         | mit Zeilen, Stückelung, Hashes                                                                                                                                                                                                                                   |
| `POST /api/finanzen/buchungen`                                                    | `finanzen:buchen`                        | `idempotenzSchluessel`, `datum`, `text`, `quelleTyp` (`manuell`/`umbuchung`; `zaehlung` und `storno` entstehen nur über ihre Routen), `eventId`, `zeilen`; 201 `{ id, seq }`, bei bekanntem Schlüssel 200 mit der vorhandenen Buchung                            |
| `POST /api/finanzen/buchungen/:id/storno`                                         | `finanzen:buchen`                        | `idempotenzSchluessel`, `datum`, `text` (Begründung, Pflicht); 409 bei doppeltem Storno                                                                                                                                                                          |
| `GET /api/finanzen/auswertungen/events`                                           | `finanzen:lesen`                         | `von`, `bis`, `intervall`; Einnahmen je Event und Verlauf je Kategorie                                                                                                                                                                                           |
| `GET /api/finanzen/auswertungen/ust`                                              | `finanzen:lesen`                         | `von`, `bis`, `intervall`; Sätze, Zeiträume, UStVA-Kennzahlen                                                                                                                                                                                                    |
| `GET /api/finanzen/auswertungen/guv`                                              | `finanzen:lesen`                         | `von`, `bis`, `intervall`; Erlöse, Aufwand, Summen                                                                                                                                                                                                               |
| `GET /api/finanzen/auswertungen/euer`                                             | `finanzen:lesen`                         | `jahr`; Zeilen, `nichtZugeordnet`, Summen                                                                                                                                                                                                                        |
| `GET /api/finanzen/auswertungen/einkauf`                                          | `finanzen:lesen`                         | `vonJahr`, `bisJahr`; Waren (mit `kaeufe`), `nettoCent`, `bruttoCent`, `pfand`                                                                                                                                                                                   |
| `GET /api/finanzen/auswertungen/auslagen`                                         | `finanzen:lesen`                         | `von`, `bis`, `intervall`; Summen, Verlauf, Rangliste je Mitglied, Belege                                                                                                                                                                                        |
| `GET /api/finanzen/bargeld`                                                       | `finanzen:lesen`                         | Fächer des Safes mit `saldoCent` und `bestand` (13 Nennwerte), `summeBestand`, `summeCent`                                                                                                                                                                       |
| `POST /api/finanzen/zaehlungen`                                                   | `finanzen:buchen`                        | `idempotenzSchluessel`, `kontoId`, `datum`, `text`, `ist` (`[{ nennwertCent, anzahl }]`); 201 `{ id, buchungId, buchungSeq, differenzCent }`, bei bekanntem Schlüssel 200; 400 bei Nicht-Fach                                                                    |
| `GET /api/finanzen/zaehlungen`                                                    | `finanzen:lesen`                         | `?kontoId=`; neueste zuerst, höchstens 2000 (`gekappt`)                                                                                                                                                                                                          |
| `GET /api/finanzen/zaehlungen/:id`                                                | `finanzen:lesen`                         | mit `posten` (Soll/Ist/Differenz je Nennwert) und Verweis auf die Buchung                                                                                                                                                                                        |
| `GET /api/finanzen/kassen`                                                        | `finanzen:lesen`                         | `?archiviert=1`; Kassen mit Bestand, Grundbestand, Standardkonten, letzter Abrechnung, offenen Zählungen                                                                                                                                                         |
| `POST /api/finanzen/kassen`                                                       | `finanzen:verwalten`                     | `name`, `grundbestand`, `standardErloesKontoId`, `standardZielFachId`, `standardKategorieIds`; legt das Fach unter `safe` an; 201 `{ kontoId }`; 400 bei Nicht-Erlöskonto/Nicht-Fach                                                                             |
| `PUT /api/finanzen/kassen/:kontoId`                                               | `finanzen:verwalten`                     | optional `name`, optional `standardKategorieIds`, `grundbestand`, `standardErloesKontoId`, `standardZielFachId`                                                                                                                                                  |
| `GET /api/finanzen/kassen/:kontoId/abrechnung`                                    | `finanzen:lesen`                         | Vorschau: Kasse und die Dienst-Zählungen seit der letzten Abrechnung (neueste je Event, mit Stückelung `posten`)                                                                                                                                                 |
| `POST /api/finanzen/kassenabrechnungen`                                           | `finanzen:buchen`                        | `idempotenzSchluessel`, `kontoId`, `datum`, `ist`, `erloesKontoId`, `zielFachId`, `transfers`, `events`; 201 `{ id, buchungId, buchungSeq, einnahmeCent, fehlerCent }`, bei bekanntem Schlüssel 200; 400 bei Regelverstoß (z. B. Bestand)                        |
| `GET /api/finanzen/kassenabrechnungen`                                            | `finanzen:lesen`                         | `?kontoId=`; neueste zuerst, höchstens 2000 (`gekappt`), mit `storniert`                                                                                                                                                                                         |
| `GET /api/finanzen/kassenabrechnungen/:id`                                        | `finanzen:lesen`                         | Posten, Transfers, Events, Fehler, Verweis auf die Buchung                                                                                                                                                                                                       |
| `PUT /api/finanzen/events/:eventId/kassen`                                        | `finanzen:buchen`                        | `{ kontoIds }`: Kassen des Events festlegen (aktive Kassen, sonst 400); `DELETE` setzt auf den Standard der Kategorie zurück                                                                                                                                     |
| `GET /api/kassen`                                                                 | `kasse:zaehlen`                          | aktive Kassen nur mit `kontoId` und `name` (keine Bestände)                                                                                                                                                                                                      |
| `GET /api/kassen/zaehlungen?eventId=`                                             | `kasse:zaehlen`                          | Kassen des Events (`kassen` mit Einnahme und Status, `summeCent`, `sumupCent`, `unvollstaendig`, `angepasst`, `gesperrteKontoIds`) und Dienst-Zählungen (Kasse, Summe, wer, wann, `ersetzt`); 404 bei unbekanntem Event                                          |
| `POST /api/kassen/zaehlungen`                                                     | `kasse:zaehlen`                          | `idempotenzSchluessel`, `kontoId`, `eventId`, `ist`; 400 bei fehlendem oder abgesagtem Event; 201 `{ id, summeCent }`, bei bekanntem Schlüssel 200                                                                                                               |
| `GET`/`POST`/`PATCH /api/finanzen/rechnungssteller`                               | `finanzen:lesen`/`buchen`                | Liste (mit `zuletztAm` und `zuordnungAnzahl`), Anlegen, Ändern (Name, `archiviert`); Name eindeutig, sonst 409 (beim Anlegen mit archiviertem Namensgleichen zusätzlich `archivierterRechnungssteller { id, name }`)                                             |
| `GET`/`POST /api/finanzen/rechnung-einstellungen`                                 | `finanzen:lesen`/`verwalten`             | aktuelle Vereinsdaten für Rechnungen lesen, neuen Stand speichern                                                                                                                                                                                                |
| `GET`/`POST`/`PUT /api/finanzen/rechnungsempfaenger`                              | `finanzen:lesen`/`buchen`                | externe Empfänger: Liste, Anlegen, Ändern (`/:id`, auch `archiviert`); Name eindeutig, sonst 409                                                                                                                                                                 |
| `POST /api/finanzen/rechnung-entwuerfe`                                           | `finanzen:buchen`                        | Entwurf anlegen; `GET` (Lesen `finanzen:lesen`)/`PUT`/`DELETE …/:id` lesen, speichern, verwerfen                                                                                                                                                                 |
| `POST /api/finanzen/rechnung-entwuerfe/:id/stellen`                               | `finanzen:buchen`                        | `idempotenzSchluessel`, `bestaetigt` (Warnungscodes); 409 mit Warnungen, solange nicht bestätigt; 201 mit Nummer und Stellungsbuchung, bei bekanntem Schlüssel 200                                                                                               |
| `GET /api/finanzen/rechnungen`                                                    | `finanzen:lesen`                         | Filter Status, Jahr, Suche; Entwürfe zuerst, `offeneSummeCent`, `ueberfaelligAnzahl`, `gekappt`                                                                                                                                                                  |
| `GET /api/finanzen/rechnungen/:id`                                                | `finanzen:lesen`                         | Rechnung mit Posten, Status, Buchungen, Zahlung, Stornorechnung, PDF-URL                                                                                                                                                                                         |
| `POST /api/finanzen/rechnungen/:id/zahlung`                                       | `finanzen:buchen`                        | Zahlweg `bank`/`bar`/`sumup`, Datum, bei bar Fach und Stückelung; 409 bei schon bezahlter oder stornierter Rechnung                                                                                                                                              |
| `POST /api/finanzen/rechnungen/:id/storno`                                        | `finanzen:buchen`                        | `{ begruendung }`; nur unbezahlte Rechnung (409 sonst); stellt die Stornorechnung                                                                                                                                                                                |
| `GET /api/finanzen/rechnungen/:id/versand`                                        | `finanzen:buchen`                        | Vorbelegung des Versand-Dialogs (An, Betreff, Text, Anhangname)                                                                                                                                                                                                  |
| `POST /api/finanzen/rechnungen/:id/versand`                                       | `finanzen:buchen`                        | `{ an, cc, betreff, text }`; Mail per SMTP, Protokoll; bei SMTP-Fehler 502 mit protokolliertem `fehler`                                                                                                                                                          |
| `POST /api/finanzen/rechnungen/:id/versand/manuell`                               | `finanzen:buchen`                        | `{ notiz? }`; „Als versendet markieren“ (`art manuell`)                                                                                                                                                                                                          |
| `POST /api/finanzen/rechnungen/:id/kopieren`                                      | `finanzen:buchen`                        | neuer Entwurf mit denselben Daten                                                                                                                                                                                                                                |
| `GET /api/finanzen/sumup`                                                         | `finanzen:lesen`                         | Prüfliste (Gruppen mit Vorschlag und Hinweisen), Events, offene Auszahlungen, Stand des letzten Abrufs                                                                                                                                                           |
| `POST /api/finanzen/sumup/abruf`                                                  | `finanzen:buchen`                        | „Jetzt abrufen“; 409, wenn das Secret nicht eingerichtet ist                                                                                                                                                                                                     |
| `POST /api/finanzen/sumup/buchen`                                                 | `finanzen:buchen`                        | `idempotenzSchluessel`, `eventId` (oder `null`), `transaktionIds`; eine Buchung je Gruppe                                                                                                                                                                        |
| `POST /api/finanzen/rechnung-dateien/upload`                                      | `finanzen:buchen`                        | `rechnungId`, `sha256`, Größe; Presigned PUT nach `rechnungen/<sha256>.pdf`; ohne `FINANZARCHIV_BUCKET` 503                                                                                                                                                      |
| `POST /api/finanzen/rechnungen/:id/datei`                                         | `finanzen:buchen`                        | `{ sha256, groesse }` registriert das PDF; 409, wenn schon eines da ist                                                                                                                                                                                          |
| `GET /api/finanzen/belege`                                                        | `finanzen:lesen`                         | Filter Status (entwurf/gebucht/storniert), Rechnungssteller, Zeitraum, Zahlweg, Mitglied; Entwürfe zuerst, gebuchte höchstens 500 (`gekappt`)                                                                                                                    |
| `POST /api/finanzen/belege/e-rechnung-lesen`                                      | `finanzen:buchen`                        | `{ datei }` (wie im Entwurf): `{ erkannt: false }` oder `{ erkannt: true, modell, pruefung, vorschlag, rechnungsstellerId, archivierterRechnungssteller, neuerRechnungssteller, dublette, kategorieId, zuordnungen }`; 404, wenn die Datei nicht im Archiv liegt |
| `GET /api/finanzen/rechnungssteller/:id/zuordnungen`                              | `finanzen:lesen`                         | gemerkte Zuordnungen: Schlüssel, Text, Ziel (Ware, Gebinde bzw. Artikel, Kategorie), gemerkt am/von (`username`, `status`), Beleg                                                                                                                                |
| `DELETE /api/finanzen/rechnungssteller/:id/zuordnungen/:zid`                      | `finanzen:buchen`                        | löscht eine Zuordnung (echt); 404 sonst                                                                                                                                                                                                                          |
| `GET /api/finanzen/belege/:id`                                                    | `finanzen:lesen`                         | gebuchter Beleg mit Posten, Korrekturen, Datei-URL, Buchung, Erstattung, `fremdNummer`, `eRechnung`, `eRechnungPruefung`, `privat`                                                                                                                               |
| `POST /api/finanzen/belege/:id/kopieren`                                          | `finanzen:buchen`                        | neuer Entwurf mit denselben Daten und Datei                                                                                                                                                                                                                      |
| `POST /api/finanzen/beleg-entwuerfe`                                              | `finanzen:buchen`                        | Entwurf anlegen; `GET`/`PUT`/`DELETE /api/finanzen/beleg-entwuerfe/:id` lesen, speichern, verwerfen (Lesen `finanzen:lesen`)                                                                                                                                     |
| `POST /api/finanzen/beleg-entwuerfe/:id/buchen`                                   | `finanzen:buchen`                        | `idempotenzSchluessel`, `bestaetigt` (Warnungscodes); 409 mit Warnungen, solange nicht bestätigt; 201 mit Nummer und Buchung, bei bekanntem Schlüssel 200                                                                                                        |
| `POST /api/finanzen/beleg-dateien/upload`                                         | `finanzen:buchen`                        | `sha256`, Größe, Typ, Name; Presigned PUT mit `ChecksumSHA256` nach `belege/<sha256>.<ext>`, `schonGebucht` als Dublettenhinweis; ohne `FINANZARCHIV_BUCKET` abgelehnt                                                                                           |
| `POST /api/finanzen/beleg-entwuerfe/:id/verwerfen`                                | `finanzen:buchen`                        | `{ grund }`; nur eingereichte Entwürfe (sonst 409); Push `belege.status`                                                                                                                                                                                         |
| `GET /api/finanzen/posteingang?ansicht=…`                                         | `finanzen:lesen`                         | `ansicht` = `offen` (Standard), `uebernommen`, `gebucht`, `verworfen`; Einträge des Posteingangs (Mail-Kopf, Lieferant, Betrag, Prüfstufe, `anhangNr`/`anhaengeGesamt`, `doppelteNummer`, bei `gebucht` `beleg`, `gebuchtAm`, `gebuchtVon`)                      |
| `GET /api/finanzen/posteingang/:id`                                               | `finanzen:lesen`                         | Eintrag mit Mail, Datei- und Mail-URL (.eml), E-Rechnung, Entscheidungen                                                                                                                                                                                         |
| `POST /api/finanzen/posteingang/:id/uebernehmen`, `/verwerfen`, `/wieder-oeffnen` | `finanzen:buchen`                        | Übernehmen → Entwurf (`{ id }`); Verwerfen und Wieder öffnen mit `{ grund }` (Pflicht)                                                                                                                                                                           |
| `GET /api/finanzen/posteingang-status`                                            | `finanzen:lesen`                         | `eingerichtet`, `letzterAbruf`, `fehler`, `offen`                                                                                                                                                                                                                |
| `POST /api/finanzen/posteingang/abrufen`                                          | `finanzen:buchen`                        | manueller Abruf; 409 nicht eingerichtet oder läuft schon, 502 Abruffehler                                                                                                                                                                                        |
| `GET /api/finanzen/beleg-waren`                                                   | `finanzen:lesen`                         | Waren mit Gebinde, Standard-Gebinde, Aliase, Pfand, MHD-Art, Vorschlags-Kategorie für Ware-Posten und `letzterPreisCent` je Gebinde (letzter gebuchter Einkaufspreis brutto ohne Pfand, Vorbelegung bei Rechnungen)                                              |
| `GET /api/finanzen/warengruppen-kategorien`                                       | `finanzen:lesen`                         | Warengruppen mit zugeordneter und geerbter Kategorie                                                                                                                                                                                                             |
| `PUT /api/finanzen/warengruppen/:id/kategorie`                                    | `finanzen:buchen`                        | `{ kategorieId }` (Aufwandskonto oder `null`)                                                                                                                                                                                                                    |
| `POST /api/finanzen/einreichungen/upload`                                         | `belege:einreichen`                      | wie `beleg-dateien/upload` für Mitglieder                                                                                                                                                                                                                        |
| `POST /api/finanzen/einreichungen`                                                | `belege:einreichen`                      | `idempotenzSchluessel`, Datei, Belegdatum, `betragCent`, optional Rechnungssteller, Notiz, Posten (Kategorie oder Ware); Zahlweg immer Auslage; 201 `{ id }`, Push `belege.eingereicht`; Wiederholung mit gleichem Schlüssel 200, gleiche Id, kein Push          |
| `GET /api/finanzen/einreichungen`, `/:id`                                         | `belege:einreichen`                      | eigene Einreichungen (Liste, Detail mit Status, Grund, Posten, Datei-URL); die Liste „Eingereicht“ der Seite nutzt `GET /api/finanzen/belege` (`entwurfStatus`, freier Rechnungssteller-Name als `rechnungsstellerName`, in der Liste als „(Vorschlag)“)         |
| `DELETE /api/finanzen/einreichungen/:id`                                          | `belege:einreichen`                      | Zurückziehen, nur eigene und noch eingereichte (409 sonst)                                                                                                                                                                                                       |
| `GET /api/finanzen/einreichungen/auswahl`                                         | `belege:einreichen`                      | `id`/`name` der Rechnungssteller und aktiven Aufwandskonten, dazu die Waren für Ware-Posten und `artikelVorschlaege`                                                                                                                                             |
| `GET /api/finanzen/einreichungen/auslagen`                                        | `belege:einreichen`                      | Kennzahlen der eigenen Auslagen für „Meine Auslagen“; `null`, wenn es nie eine gab                                                                                                                                                                               |
| `GET /api/finanzen/artikel-vorschlaege`                                           | `finanzen:lesen`                         | Artikelnamen gebuchter Kategorie-Posten mit Kategorien, Häufigkeit und Standard-Steuersatzart `{ artikel, steuersatzArt, kategorien: { kategorieId, anzahl }[] }[]`                                                                                              |
| `GET /api/finanzen/artikel`                                                       | `finanzen:lesen`                         | Artikel `{ id, name, steuersatzArt, kategorien, postenAnzahl, zuletztAm }`                                                                                                                                                                                       |
| `PATCH /api/finanzen/artikel/:id`                                                 | `finanzen:buchen`                        | `{ steuersatzArt }`                                                                                                                                                                                                                                              |
| `GET /api/lager-abgleich`, `/waren/:id`                                           | `finanzen:lesen` oder `waren:verwalten`  | Liste je Ware (`stichtag: null` ohne Stichtag) und Zeitleiste einer Ware (409 ohne Stichtag)                                                                                                                                                                     |
| `POST /api/lager-abgleich/korrekturen`                                            | `finanzen:buchen` oder `waren:verwalten` | `{ wareId, menge, grund, text?, datum }`; 409 ohne Stichtag, 400 bei Datum vor Stichtag oder in der Zukunft                                                                                                                                                      |
| `PUT /api/lager-abgleich/stichtag`                                                | `finanzen:buchen` oder `waren:verwalten` | `{ stichtag }`                                                                                                                                                                                                                                                   |
| `GET /api/finanzen/auslagen`                                                      | `finanzen:lesen`                         | offene Auslagen je Mitglied                                                                                                                                                                                                                                      |
| `POST /api/finanzen/erstattungen`                                                 | `finanzen:buchen`                        | `idempotenzSchluessel`, `mitgliedId`, `datum`, Belege, Zahlweg (bar mit Fach und Stückelung oder Bank); 201, bei bekanntem Schlüssel 200; 409 bei schon erstatteten Belegen                                                                                      |
| `GET /api/finanzen/kette`                                                         | `finanzen:pruefen`                       | Ergebnis von „Kette prüfen“ inkl. `archiv`                                                                                                                                                                                                                       |
| `GET /api/finanzen/festschreibungen`                                              | `finanzen:lesen`                         | `festgeschriebenBis`, `ersterOffenerTag`, `naechsterMonat`, `hinweise`, `liste`                                                                                                                                                                                  |
| `POST /api/finanzen/festschreibungen`                                             | `finanzen:verwalten`                     | `{ monat, idempotenzSchluessel }`; 201, bei schon festgeschriebenem Monat 200 mit `wiederholt`; 409, wenn nicht der nächste Monat dran ist, die Kette Fehler hat oder gleichzeitig gebucht wurde; 503 ohne Archiv                                                |
| `POST /api/finanzen/datenexporte`                                                 | `finanzen:pruefen` oder `verwalten`      | `{ von, bis, mitBelegdateien? }`; ZIP im Archiv, Antwort `{ id, url }`; mit Belegdateien `202 { id, laeuft }` (Job)                                                                                                                                              |
| `GET /api/finanzen/datenexporte`                                                  | `finanzen:pruefen` oder `verwalten`      | frühere Exporte mit frischer URL                                                                                                                                                                                                                                 |

Der Ersteller einer Buchung erscheint als Mitglied (`StatusName`) mit Username und Status.

## Datenbankrolle

Es gibt bewusst **keine eigene DB-Rolle** für die Journaltabellen (Entscheidung 11.11.2026, Begründung
in [plans/finanzen-spike-dsql-rolle.md](./plans/finanzen-spike-dsql-rolle.md)). Es schützen: die API
hat keine Update-/Delete-Routen, der Test `packages/api/src/finanzenNurInsert.test.ts` schlägt an,
sobald Code `fin_buchungen`, `fin_buchungszeilen`, `fin_stueckelung` oder die Protokolltabellen (Zählungen, Kassenzählungen, Kassenabrechnungen, Belege, Posten, Korrekturen, Erstattungen, Exporte, Festschreibungen, Datenexporte, Posteingang-Entscheidungen `fin_beleg_eingang_entscheidungen`) ändert oder löscht, dazu
Hash-Kette und Anker.

## Verfahrensdokumentation

Gliederung nach GoBD; die Abschnitte dieser Seite sind die Verfahrensdokumentation.

| Teil                           | Inhalt                                                                                                                              |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Allgemeine Beschreibung        | Zweck und Umfang: „Zielbild“, „GoBD“; Konten: „Kontenplan“                                                                          |
| Anwenderdokumentation          | Wer bucht wie: „Rechte“, „Journal“, „Bargeld (Safe)“, „Barkassen“, „Belege“, „Lager-Beleg-Abgleich“, „Seiten“; [buch.md](./buch.md) |
| Technische Systemdokumentation | „Hash-Kette“, „Festschreibung“, „Datenexport“, „API“, „Datenbankrolle“, Datenmodell in `packages/api/src/db/schema.ts`              |
| Betriebsdokumentation          | Archiv und Täglicher Export („Belege“), „CloudTrail“, Datensicherung und Änderungsprozess (unten)                                   |
| Internes Kontrollsystem        | „Kette prüfen“, „Festschreibung“, „Warnungen je Kontoart“, Idempotenz-Schlüssel, nur INSERT mit Test                                |

- **Zuständigkeiten (Posten, siehe [posten.md](./posten.md)):** Buchhaltung bucht (`finanzen:buchen`) und schreibt
  Monate fest (`finanzen:verwalten`); Kassenprüfung prüft (`finanzen:pruefen`: Kette, Datenexport); Admin hat alle Rechte.
  Alle Mitglieder zählen Kassen und reichen Belege ein.
- **Aufbewahrung:** Belege, Exporte, Anker, Festschreibungen, Datenexporte und CloudTrail-Logs liegen mindestens 10 Jahre
  in S3 mit Object Lock (Compliance); die Access-Datenbank bleibt Archiv bis einschließlich 2026.
- **Änderungsprozess:** Änderungen am Programm nur per Pull Request mit grüner CI (Lint, Typen, Tests); Deploy auf dev
  per Workflow, Deploy auf prod (Tag `v*`) erst nach Freigabe durch den Repo-Owner in der Umgebung `prod`. Änderungen
  an der Infrastruktur laufen über Terraform im Repo, das Bootstrap wendet der Owner von Hand an.
- **Datensicherung:** Aurora DSQL mit AWS-Backups (siehe README, „Bootstrap: Rechte der Deploy-Rolle und Backups“); das
  Archiv ist durch Object Lock und Versionierung geschützt und gleichzeitig Gegenstück zur Datenbank für „Kette prüfen“.
- **E-Rechnung (Eingang):** Das Original (XML bzw. ZUGFeRD-PDF) bleibt das Archivstück im Object-Lock-Archiv; die App liest es
  nur, ändert es nie. Das gelesene Modell und das Prüfergebnis (eigene Regeln und Schematron) liegen am Beleg und stehen im
  Datenexport. Es wird nichts automatisch gebucht: Die Finanzer:in prüft den Vorschlag und bucht selbst. Formatfehler blockieren
  nicht, die Meldung bleibt am Beleg (Übergangszeit, das Vorsteuer-Risiko trägt die Finanzer:in). Private Positionen einer
  gemischten Rechnung (Teilübernahme) sind am Beleg vermerkt und laufen bei Zahlung vom Verein über das Konto „Forderungen an
  Mitglieder“.
- **Rechnungs-Versand (Ausgang):** Eine Rechnung geht nur bewusst aus dem Dialog per Mail raus, nichts automatisch. Jeder Versand (auch ein fehlgeschlagener und „Als versendet markieren“) ist ein unveränderlicher Eintrag in `fin_rechnung_versand` (Person, Zeit, Empfänger, Betreff, Text, Hash des Anhangs) und steht im Datenexport (`rechnung_versand.csv`). Die Mail liegt zusätzlich als Kopie im Ordner „Gesendet“ des Postfachs. Es gibt keine Umleitung: dev verhält sich wie prod und sendet an die eingegebenen Adressen (Entscheidung 21.12.2026, damit der Weg nach prod realistisch getestet wird). Auf dev deshalb nur eigene Testadressen verwenden (E2E und `browser-check`: nur `rechnungen-dev@c4-leipzig.de`, siehe `docs/e2e.md`).
- **Rechnungs-Mail (Eingang per Mail):** Rechnungen, die an `rechnung@c4-leipzig.de` gehen, ruft ein Job ab (dev alle 5 Minuten, prod stündlich 7–22 Uhr). Die
  Roh-Mail (`belege/eingang/<sha256>.eml`) und jeder verwertbare Anhang (`belege/<sha256>.<Endung>`) landen unverändert im Object-Lock-Archiv; die
  App legt je Anhang einen Eintrag im Posteingang an, bucht aber nichts. Die Finanzer:in prüft Mail, Datei und ggf. E-Rechnung und **übernimmt** den
  Eintrag in einen Beleg-Entwurf oder **verwirft** ihn mit Grund (z. B. Privateinkauf, doppelt, keine Rechnung); ein Verworfener lässt sich nur mit
  Begründung **wieder öffnen**. Jede Entscheidung ist ein unveränderlicher Eintrag (Person, Zeit, Grund) und steht im Datenexport
  (`beleg_eingang.csv`). Mail-Eingänge werden nie gelöscht, auch verworfene nicht (Aufbewahrung nach § 147 AO); Verwerfen löscht nichts. Korrespondenz ohne Belegfunktion (Mahnung, Angebot, Auftragsbestätigung) wird mit dem Grund „Geschäftsbrief (kein Beleg)“ verworfen und bleibt archiviert. Der Absender wird nicht geprüft.
- **E-Rechnung: jährliche Pflege (Januar, Buchhaltung mit Admin):** ZUGFeRD/Factur-X erscheint etwa halbjährlich neu
  (rückwärtskompatibel, meist Codelisten und Prüfregeln), die EN-16931-Prüfregeln der EU ebenso. Einmal im Jahr: neuestes Release
  `validation-x.y.z` von `ConnectingEurope/eInvoicing-EN16931` in `RELEASE` von `packages/api/scripts/schematron.mjs` eintragen,
  `node packages/api/scripts/schematron.mjs` ausführen, Version in `packages/api/src/eRechnung/schematron/NOTICE.md` nachtragen,
  Tests laufen lassen und per Pull Request übernehmen. Danach eine neu gestellte Rechnung (ZUGFeRD-PDF) mit Mustang prüfen
  (PDF/A-3b und EN 16931) und nachsehen, ob die überarbeitete Norm EN 16931-1:2026 bzw. eine neue ZUGFeRD-Hauptversion Pflicht
  wird (dann eigene Phase im Plan [plans/e-rechnung.md](./plans/e-rechnung.md)).
- **Prüfung durch das Finanzamt:** Datenexport (GDPdU-Index) für Z3; „Kette prüfen“ weist nach, dass Datenbank und
  Archiv übereinstimmen.

### Bildliche Erfassung langer Kassenbons

- **Ablauf:** Am Handy nimmt „Langen Bon scannen“ (`BonScanner`, `packages/web/src/belegScan/`) den Bon Abschnitt für Abschnitt auf, jeweils manuell ausgelöst. Die unteren ~20 % des letzten Abschnitts sind oben im Führungsrahmen eingeblendet, damit sich aufeinanderfolgende Abschnitte sichtbar überlappen. Jeder Abschnitt wird eine eigene PDF-Seite (80 mm breit, Fußzeile „Abschnitt n von m · aufgenommen …“); es wird nichts verschmolzen oder zusammengerechnet, keine Zeile geht verloren oder doppelt ein. Ohne Kamerazugriff nimmt die Kamera-App jeden Abschnitt auf.
- **Verarbeitung:** Zuschnitt auf den Rahmen, Graustufen, Kontrastspreizung (1./99. Perzentil), kein Schwarzweiß-Schwellwert, höchstens 1400 px Breite, JPEG 0,85.
- **Zuschnitt (optional):** Die erfassende Person kann einen Abschnitt nachträglich zuschneiden (freies Rechteck, nur Rand außerhalb des Bons entfernen). Die unbearbeitete Aufnahme (Rahmen-Ausschnitt, farbig) bleibt bis zur Übernahme erhalten, Zuschnitt und Scan-Optik werden immer daraus neu berechnet; die Kontrastspreizung läuft nur über den zugeschnittenen Bereich. Danach gilt die Bestätigung unten.
- **Bestätigung:** Vor der Übernahme bestätigt die erfassende Person „Der Bon ist vollständig und lesbar (jede Zeile mindestens einmal zu sehen)“. Beim Buchen prüft die Finanzer:in die Datei.
- **Einzelfoto:** Auch ein einzelnes Bild (Kamera, Mediathek/Datei-Auswahl, Drag & Drop) kann die erfassende Person optional zuschneiden (nur Rand entfernen). Ohne Zuschnitt bleibt das Original unverändert (keine Neukodierung), mit Zuschnitt entsteht ein farbiges JPEG (0,92) in voller Auflösung, ohne Scan-Optik (nur bei Überschreiten der Canvas-Grenze verkleinert).
- **Archiv:** Das PDF läuft durch den normalen Upload; ab dort SHA-256 und Object Lock unverändert (Datenmodell, API, Export unverändert).
- **Papier-Originale:** Ob sie nach dem Scan vernichtet werden dürfen (ersetzendes Scannen), entscheidet der Vorstand; bis dahin werden sie wie bisher aufbewahrt.
