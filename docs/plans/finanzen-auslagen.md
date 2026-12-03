# Scheibe 12: Auswertung der Auslagen

Rahmen: [finanzen.md](./finanzen.md), Abschnitt „Scheibe 12“. Baut auf Scheibe 4 (Belege, Auslagen,
Sammelerstattung) und Scheibe 9 (Auswertungen) auf. Keine Migration, kein Deploy nötig: lokal gegen dev testen.

Ziel: Wer hat wann wie viel ausgelegt, was ist erstattet oder offen, und wie schnell erstatten wir?
Für Finanzer:innen als neuer Tab der Auswertungen (desktop first), für Mitglieder als kleine Übersicht
der eigenen Auslagen auf „Meine Belege“ (mobile first).

## Entscheidungen

- **Zeitbasis:** Eine Auslage fällt nach ihrem **Belegdatum** (`fin_belege.belegdatum`) in Zeitraum und
  Intervall.
- **Verzögerung, zwei Kennzahlen:** Tage **Belegdatum → Erstattung** und **Einreichung → Erstattung**
  (Erstattungsdatum = `fin_erstattungen.datum`). Einreichung = `fin_belege.eingereicht_am` (Tag in
  Europe/Berlin), nur bei von Mitgliedern eingereichten Belegen gesetzt; sonst bleibt die zweite Kennzahl
  leer und der Beleg zählt dort nicht mit. Je Kennzahl Durchschnitt (1 Nachkommastelle), Median, Maximum,
  nur über erstattete Belege.
- **Stand:** heutiger Stand. Offen/erstattet wie auf „Offene Auslagen“; der Zeitraum wählt nur, welche
  Auslagen zählen. Kein Stichtag.
- **Was zählt als Auslage:** `zahlweg = 'auslage'`, Beleg-Buchung nicht storniert, `summe_cent <> 0`.
  Negative Belege (Mitglied schuldet) zählen mit Vorzeichen in Summen und mit in die Verzögerung.
- **Erstattet:** Beleg steht in einer Erstattung, deren Buchung nicht storniert ist (dieselbe Logik wie
  `auslageDaten`/`offeneAuslagen`); Zahlweg der Erstattung bar/Bank getrennt summiert.
- **Älteste offene Auslage:** je Mitglied das kleinste Belegdatum unter den offenen Belegen und die Tage
  bis heute (Berlin).
- **Mitglieder-Sicht jetzt** (nicht „später“): auf `/belege` („Meine Belege“), Filter `fin_belege.mitglied_id
= sub` (also auch Auslagen, die die Finanzer:in für das Mitglied erfasst hat), nicht `eingereicht_von`.
- Daten wie in Scheibe 9: Store liefert Rohzeilen, `@c4/shared` rechnet (reine Funktionen, getestet).
  Drill-down ohne eigenen Endpunkt: Die API liefert die Belege des Zeitraums mit.

## Shared (`packages/shared/src/finanzenAuslagenAuswertung.ts`, Export in `index.ts`)

- `AuslageAuswertungRoh`: `belegId`, `nummer`, `mitgliedId`, `belegdatum`, `eingereichtAm: string | null`
  (ISO-Zeitstempel), `summeCent`, `erstattung: { id, datum, zahlweg: 'bar' | 'bank' } | null`.
  Stornierte Belege und stornierte Erstattungen filtert schon der Store heraus.
- `auslagenAuswertungSchema`: `auswertungZeitraumSchema` (von, bis, intervall) erweitern um
  `sortierung: 'summe' | 'verzoegerung'` (Standard `summe`). Die Sortierung gilt nur im Web; wenn es
  einfacher ist, bleibt sie reiner Query-Parameter im Web und nicht im API-Schema.
- `tageZwischen(vonDatum, bisDatum)` und `berlinDatum(iso)` wiederverwenden, falls es sie schon gibt
  (`grep` in `packages/shared/src`), sonst hier anlegen.
- `verzoegerungKennzahlen(tage: number[])` → `{ anzahl, durchschnitt, median, maximum } | null`.
- `auslagenAuswertung(roh, von, bis, intervall, heute)` → `AuslagenAuswertungDto`:
  - `mitglieder[]` je `mitgliedId`: `anzahl`, `summeCent`, `erstattetCent`, `erstattetBarCent`,
    `erstattetBankCent`, `offenCent`, `offenAnzahl`, `verzoegerungBeleg`, `verzoegerungEinreichung`,
    `aeltesteOffen: { belegdatum, tage } | null`. Die API ergänzt `username`, `vorname`, `nachname`,
    `status` (Muster `AuslageMitgliedDto`, `finanzenMitglieder()` in `routes/finanzen.ts`).
  - `gesamt`: dieselben Felder über alle.
  - `verlauf[]` je Zeitraum (`zeitraeumeZwischen`, lückenlos): `schluessel`, `label`, `erstattetCent`,
    `offenCent`, `anzahl`, `verzoegerungBelegDurchschnitt`.
  - `belege[]`: eine Zeile je Beleg im Zeitraum mit `belegId`, `nummer`, `mitgliedId`, `belegdatum`,
    `eingereichtAm` (Datum), `summeCent`, `erstattetAm`, `erstattungZahlweg`, `tageBeleg`,
    `tageEinreichung`, `offenSeitTagen` (nur offen).
- `meineAuslagen(roh, heute)` → `MeineAuslagenDto`: `offenCent`, `offenAnzahl`, `aeltesteOffen`,
  `jahr` (laufendes Jahr nach Belegdatum): `summeCent`, `erstattetCent`, `verzoegerungEinreichung`
  (Durchschnitt, sonst `verzoegerungBeleg`, wenn keine Einreichung vorliegt). `null`, wenn das Mitglied
  nie eine Auslage hatte.
- Tests `finanzenAuslagenAuswertung.test.ts`: Storno einer Erstattung macht Beleg wieder offen, negativer
  Beleg, Summe 0 ausgenommen, Beleg ohne Einreichung, Median gerade/ungerade Anzahl, Zeitraumgrenzen
  (Belegdatum = von/bis), leere Perioden im Verlauf, älteste offene.

## API

- Store (`packages/api/src/finanzenAuswertungen.ts` Interface + Drizzle, Fake in
  `finanzenAuswertungen.fake.ts`): `auswertungAuslagen({ von?, bis?, mitgliedId? })` → `AuslageAuswertungRoh[]`,
  nach dem Muster von `auslageDaten` in `packages/api/src/finanzenBelege.ts` (~Z. 852–898: Auslage-Belege,
  Links aus `fin_erstattung_belege` + `fin_erstattungen`, `stornierte(...)` für Beleg- und Erstattungsbuchungen,
  IDs in `stuecke(...)`).
- `GET /api/finanzen/auswertungen/auslagen` in `routes/finanzenAuswertungen.ts`, `auth, finanzenLesen`,
  Query wie `auswertungZeitraumSchema`.
- `GET /api/finanzen/einreichungen/auslagen` in `routes/finanzen.ts` neben `GET /finanzen/einreichungen`
  (~Z. 759), `auth, belegeEinreichen`, nur `mitgliedId = sub` → `MeineAuslagenDto | null`.
- Tests in `routes/finanzen.test.ts` bzw. dem Auswertungs-Test: Rechte (ohne `finanzen:lesen` 403;
  `meine` liefert nur eigene), Ergebnis mit Storno.

## Web

- **Tab „Auslagen“** (`packages/web/src/auswertungen/AuslagenTab.tsx`, Muster `EventsTab.tsx`), Eintrag in
  `TABS` (`FinanzenAuswertungenPage.tsx`), Route `/finanzen/auswertungen/auslagen` in
  `routes/finanzenRouten.tsx` (~Z. 435), Hook `useAuswertungAuslagen` in `finanzenDaten.ts`
  (Key `['finanzen', 'auswertung', 'auslagen', filter]`).
  - `ZeitraumLeiste` mit `useZeitraumFilter()`, im `extra`-Slot ein `SegmentedControl` Sortierung
    „Summe“ / „Verzögerung“ (Query `sortierung`, via `useTextParam`).
  - Kennzahl-Kacheln (gesamt): ausgelegt, erstattet (bar/Bank), offen, Ø Tage Beleg → Erstattung,
    Ø Tage Einreichung → Erstattung, älteste offene Auslage.
  - Diagramm (`BarChart` aus `@mantine/charts`, gestapelt): je Zeitraum erstattet und offen; Tooltip mit
    Summe, Anzahl und Ø Tage.
  - Rangliste je Mitglied (`AuswertungTabelle`, `StatusName` mit `mitgliedLink` als `BereichLink`):
    Anzahl, Summe, erstattet, offen, Ø/Median/Max Tage je Kennzahl, älteste offene; Gesamtzeile.
    Sortierung nach Summe (absteigend) oder Ø Tage Beleg → Erstattung (absteigend, Mitglieder ohne
    Erstattung ans Ende).
  - **Drill-down:** Klick auf eine Mitglieds-Zeile setzt Query `mitglied=<id>` und zeigt darunter dessen
    Belege (Nummer als Link `belegPfad`, Belegdatum, eingereicht, Summe, erstattet am, bar/Bank, Tage
    Beleg/Einreichung bzw. „offen seit n Tagen“). Erneuter Klick oder „Schließen“ entfernt den Parameter.
  - CSV: `CsvKnopf` der Leiste exportiert die Rangliste (`csvHerunterladen('auslagen', …)`), ein zweiter
    Knopf „Belege als CSV“ alle Belege des Zeitraums (mit Mitglied). Muster `csvText`.
  - Hilfetext `HILFE.auswertungen.auslagen` in `finanzenHilfe.ts` (Zeitbasis, Stand heute, die zwei
    Verzögerungen, Einreichung nur bei eingereichten Belegen).
- **„Meine Belege“** (`MeineBelegePage.tsx`, mobile first): oben eine Karte „Meine Auslagen“, nur wenn
  `MeineAuslagenDto` nicht `null`: offen (Summe, Anzahl, älteste seit n Tagen), dieses Jahr ausgelegt /
  erstattet, Ø Tage bis zur Erstattung. `SimpleGrid cols={{ base: 2, sm: 4 }}`. Negative Summe offen als
  „Du schuldest …“. Hook `useMeineAuslagen` (Key `['finanzen', 'einreichungen', 'auslagen']`), nach einer
  Erstattung invalidieren wie die übrigen Einreichungs-Keys.
- Vor dem Bauen `docs/ui-bausteine.md` lesen (Kennzahl-Kacheln gibt es evtl. schon im USt-Tab/`Bausteine.tsx`).
- `packages/e2e/routen.ts`: `/finanzen/auswertungen/auslagen` (vor `einkauf`).

## Docs

- `docs/finanzen.md`: „Auswertungen“ um den Tab „Auslagen“ ergänzen (sechs Tabs), „Seiten“ (`/belege`
  Karte „Meine Auslagen“), „API“ (zwei Endpunkte).
- `docs/plans/finanzen.md`: Stand „12 umgesetzt“, Scheibe-12-Text: Mitglieder-Sicht auf „Meine Belege“.
- `docs/ui-bausteine.md`, falls ein Baustein neu oder allgemein wird.

## Phasen (je ein `implementer`)

1. Shared + API (Rechenlogik, Store inkl. Fake, zwei Endpunkte, Tests).
2. Web: Tab „Auslagen“, Route, Hook, Hilfe, E2E-Route; dann „Meine Belege“-Karte.
3. Docs.

Danach `tester` (`pnpm e2e` gegen lokalen Stack), dann `browser-check`: Tab „Auslagen“ (Desktop + 375 px)
und „Meine Belege“ (375 px). Prüfabläufe hier eintragen.

## Prüfabläufe

Prüfablauf: Finanzen > Auswertungen > Auslagen
Spec: nein (nur Anzeige)
Rolle: Testuser2 (Admin)

1. Öffne `/finanzen/auswertungen/auslagen`. Erwartet: Tab „Auslagen" aktiv und vor „Einkauf", ZeitraumLeiste mit Sortierung Summe/Verzögerung und Knöpfen „Rangliste als CSV" und „Belege als CSV", Hilfetext sichtbar.
2. Prüfe die sechs Kacheln. Erwartet: Ausgelegt = Erstattet + Offen, Zahlweg-Aufschlüsselung bar/Bank unter „Erstattet", „Älteste offene Auslage" mit Datum.
3. Fahre mit der Maus über einen Balken. Erwartet: gestapelt erstattet/offen je Intervall, Tooltip mit Erstattet, Offen, Summe, „n Belege, Ø n Tage bis zur Erstattung".
4. Prüfe die Rangliste. Erwartet: je Mitglied `StatusName` (fett, Statusfarbe, Link), Gesamtzeile = Summe der Zeilen.
5. Wähle Sortierung „Verzögerung". Erwartet: URL enthält `sortierung=verzoegerung`, Reihenfolge nach Ø Beleg absteigend, Mitglieder ohne Erstattung am Ende.
6. Klicke auf eine Mitgliedszeile (nicht auf den Namenslink). Erwartet: URL enthält `mitglied=<id>`, darunter „Belege von <Name>" mit Nummern als Link auf `/finanzen/belege/<id>` und „offen seit n Tagen" bei offenen Belegen.
7. Klicke erneut auf die Zeile oder auf „Schließen". Erwartet: `mitglied` aus der URL entfernt, `von`/`bis` bleiben, Belegliste weg.
8. Wiederhole bei 375×812. Erwartet: kein horizontales Seiten-Scrollen, Tabellen scrollen in ihrem Container.

Prüfablauf: Meine Belege – Karte Meine Auslagen
Spec: nein (read-only, Layout vom Smoke-Test abgedeckt)
Rolle: Testuser2 mit Auslagen, Handy 375×812

1. Öffne `/belege`. Erwartet: unter „Beleg einreichen" die Karte „Meine Auslagen" mit 4 Kacheln.
2. Prüfe die Kacheln. Erwartet: „Offen" (Betrag plus „n Belege, älteste seit n Tagen"), „Ausgelegt <Jahr>", „Erstattet <Jahr>", „Ø bis zur Erstattung" (n Tage). Bei negativer offener Summe „Du schuldest …".
3. Prüfe das Layout. Erwartet: 2 Spalten bei 375 px, 4 ab 768 px, kein horizontales Scrollen, Touch-Ziele ≥ 42 px.
4. Gleiche mit `/finanzen/auswertungen/auslagen?von=<Jahr>-01-01&bis=<Jahr>-12-31`, Zeile des Nutzers, ab. Erwartet: Ausgelegt = Summe, Erstattet = erstattet; „Offen" zählt über alle Jahre.
5. Melde dich als Nutzer ohne je eine Auslage an. Erwartet: keine Karte „Meine Auslagen".

## Stand der Umsetzung

- Shared: `packages/shared/src/finanzenAuslagenAuswertung.ts` (+ Test). API: Store `auswertungAuslagen` in
  `packages/api/src/finanzenAuswertungen.ts`, Fake in `finanzenBelege.fake.ts` (dort liegen Belege und Erstattungen);
  Endpunkte in `routes/finanzenAuswertungen.ts` und `routes/finanzen.ts`.
- Web: `auswertungen/AuslagenTab.tsx`, neuer Baustein `KennzahlKachel.tsx` (+ `tageAnzeige`), `CsvKnopf`-Prop `label`
  bzw. `ZeitraumLeiste`-Prop `csvLabel`, Karte `MeineAuslagenKarte` in `pages/MeineBelegePage.tsx`.
- Abweichungen: Mitgliedsdaten als `mitglied: FinanzMitgliedDto | null` je Eintrag (wie `AuslageMitgliedDto`);
  Sortierung nur als Web-Query. Mitglieder ohne Username/Namen erscheinen wie überall als „–".
- Getestet lokal gegen dev: Unit-Tests, Typecheck, Lint, `pnpm e2e` (210/210, mit `--workers=2`; mit mehr Workern
  stürzte Vite einmal unter Last ab), Browser-Checks Desktop/375 px. „Du schuldest …" mangels Daten nicht im Browser
  gesehen (Unit-Test deckt es ab).
- Branch `finanzen-auslagen-auswertung`, PR #118, keine Migration; am 2026-12-01 auf dev deployt (Run 46679950628, grün).
