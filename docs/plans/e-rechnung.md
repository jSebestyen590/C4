# E-Rechnung: Empfang und Versand

## Überblick

Plan für E-Rechnungen in beide Richtungen: **Eingang** (Lieferanten wie die Metro schicken XRechnung/ZUGFeRD, ab
01.01.2027 entfällt für große Lieferanten die Übergangsfrist) und **Ausgang** (der Verein muss ab 01.01.2028 an
Unternehmen E-Rechnungen stellen). Baut auf Belegen (Scheibe 4) und Rechnungen (Scheibe 8) auf, siehe
[finanzen.md](../finanzen.md) und [finanzen-rechnungen.md](./finanzen-rechnungen.md).

Abschnitte: Rechtslage · Entscheidungen · Gemeinsame Technik · E1 Eingang per Upload · E2 Postfach-Abruf · E3 Positions-Zuordnung ·
A1 Stammdaten · A2 ZUGFeRD erzeugen · A3 Versand per Mail · Reihenfolge und Sessions · Geklärt · Quellen

## Rechtslage (Stand 12/2026)

- **Empfang:** Seit 01.01.2025 muss jedes inländische Unternehmen E-Rechnungen annehmen können. Ein E-Mail-Postfach
  reicht. Der Verein ist nicht gemeinnützig und regelbesteuert, also voll betroffen. Lieferanten mit mehr als 800.000 €
  Vorjahresumsatz dürfen ab 01.01.2027 keine Papier-/PDF-Rechnungen mehr schicken, alle anderen ab 01.01.2028.
- **Was zählt:** Eine E-Rechnung ist strukturiert nach EN 16931: XRechnung (UBL oder CII) oder ZUGFeRD/Factur-X ab
  Profil EN16931 (MINIMUM und BASIC-WL sind keine E-Rechnung). Bei ZUGFeRD gilt das **XML**, nicht das PDF-Bild.
  Laut zweitem BMF-Schreiben (15.10.2025): Formatfehler (XML nicht EN-16931-lesbar) → keine E-Rechnung, also beim
  Lieferanten neu anfordern; Schematron-Regelverstöße (BR-*), Rechenfehler und Fehler in Feldern, die § 14 UStG nicht
  verlangt, sind unschädlich (gelber Hinweis).
- **Aufbewahrung (GoBD):** Das empfangene Original (XML bzw. ZUGFeRD-PDF) unverändert und maschinell auswertbar
  aufbewahren. Eine eigene Anzeige ist nur Ansicht.
- **Ausstellen:** Ab 01.01.2028 für Umsätze an andere inländische Unternehmen (B2B). 2027 darf der Verein (Umsatz
  2026 ≤ 800.000 €) noch PDF schicken. Dauerhaft ausgenommen: **Kleinbetragsrechnungen bis 250 € brutto**,
  Rechnungen an Privatpersonen (B2C, also Mitglieder) und Fahrausweise. Behörden verlangen XRechnung mit Leitweg-ID
  über ihr Portal; kommt beim Verein selten vor.
- **Formate:** XRechnung 3.0.x ist aktuell (4.0 als Pre-Release zu EN 16931-1:2026 angekündigt, final voraussichtlich
  2027); ZUGFeRD 2.x (2.5 seit 05/2026), Profil EN16931 bleibt stabil. Die Version steckt nur in der
  Specification-ID und den Validierungsregeln, also austauschbar halten.

Antworten auf die offenen Fragen: siehe „Geklärt“.

## Entscheidungen

| Thema           | Entscheidung                                                                                                                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Eingangskanal   | Erst Upload in Belegen (E1), dann eigenes Postfach `rechnung@c4-leipzig.de` bei netcup, per IMAP abgeholt (E2), Muster Party-Mail. Keine DNS-Änderung, kein SES.                                          |
| Prüfung Eingang | **Nichts wird automatisch gebucht.** Jede eingegangene Rechnung wird ein Beleg-Entwurf im Status `eingegangen`; die Finanzer:in prüft, bucht oder verwirft mit Grund (z. B. „Privateinkauf“).             |
| Ausgangsformat  | **Nur ZUGFeRD** (PDF/A-3 mit eingebettetem `factur-x.xml`, Profil EN16931), für **alle** Ausgangsrechnungen, auch B2C (schadet nicht, ein Weg). Kein reines XRechnung-XML, kein Fallback.                 |
| Behörden        | Selten: Leitweg-ID nur als optionales Feld am Empfänger (→ BT-10). Portal-Upload von Hand. Kein XRechnung-CIUS-Profil.                                                                                    |
| Versand         | Per SMTP aus der App, aber nur über einen Dialog: Finanzer:in prüft Empfänger, Betreff und Nachricht (Vorlage, frei änderbar) und sendet bewusst. Download bleibt immer möglich. Versand protokolliert.   |
| PDF-Erzeugung   | Bleibt im Browser (react-pdf). Danach bettet `pdf-lib` XML + PDF/A-3-Metadaten ein (shared Code). Die API prüft beim Registrieren, dass das eingebettete XML dem aus dem Snapshot erzeugten gleicht.      |
| XML-Bibliothek  | `fast-xml-parser` (pure JS) zum Lesen (CII und UBL) und Schreiben (CII). Kein `@e-invoice-eu/core` (nur Erzeugung, großes Datenmodell, wir brauchen eine kleine Teilmenge).                               |
| Validierung     | Spike V: EN16931-Schematron (CEN, XSLT) mit `saxon-js` in Node, vorab mit `xslt3` zu SEF kompiliert. Klappt das nicht: eigene Pflichtfeld- und Summenprüfung, Schematron nur im Test per KoSIT-Validator. |

## Gemeinsame Technik (`packages/shared/src/eRechnung/`)

- `eRechnungTypen.ts`: kleines Modell der genutzten EN-16931-Felder (BT-Nummern als Kommentar): Nummer (BT-1),
  Datum (BT-2), Typ (BT-3: 380 Rechnung, 381 Gutschrift, 384 Korrektur), Währung, Leistungsdatum/-zeitraum,
  Verkäufer (Name, USt-IdNr./Steuernummer, Anschrift, Kontakt, E-Mail), Käufer (dito, Käuferreferenz/Leitweg-ID),
  Zahlung (IBAN, Fälligkeit, Zahlungsbedingungen), Positionen (Text, Artikelnr., GTIN, Menge, Einheit, Nettopreis,
  Netto, Steuerkategorie, Satz), Steueraufschlüsselung je Kategorie/Satz, Summen (BT-106..115), Freitexte (BT-22).
- `eRechnungLesen.ts`: XML → Modell, erkennt CII (`rsm:CrossIndustryInvoice`) und UBL (`Invoice`/`CreditNote`),
  liefert Profil (GuidelineSpecifiedDocumentContextParameter / CustomizationID) und Lesefehler.
- `eRechnungPruefen.ts`: eigene Prüfung ohne Schematron: Pflichtfelder für § 14 UStG, Summen (Positionen = Netto,
  Netto + USt = Brutto, USt je Satz ±1 ct), Profil MINIMUM/BASIC-WL → „keine E-Rechnung“. Ergebnis
  `{stufe: 'ok'|'warnung'|'formatfehler', meldungen: string[]}` mit deutschen Texten.
- `eRechnungSchreiben.ts`: Modell → CII-XML (ZUGFeRD EN16931, `urn:cen.eu:en16931:2017`), deterministisch
  (gleicher Snapshot → gleiche Bytes), damit die API den Abgleich machen kann.
- `zugferdPdf.ts`: `zugferdEinbetten(pdf: Uint8Array, xml: string): Promise<Uint8Array>` mit `pdf-lib`: Anhang
  `factur-x.xml` (AFRelationship `Alternative`, MIME `text/xml`), `AF`-Eintrag im Katalog, XMP mit `pdfaid:part=3`,
  `conformance=B` und Factur-X-Extension-Schema (DocumentType INVOICE, Version, ConformanceLevel EN 16931),
  OutputIntent sRGB-ICC, Dokument-ID. `zugferdXmlAuslesen(pdf)` für Eingang und Abgleich; für den Eingang alternativ
  `pdfjs-dist` `getAttachments()` (in der API schon da, `pdfLesen.ts`).
- Tests mit Beispieldateien aus dem KoSIT-Testsuite- bzw. ZUGFeRD-Paket (Lizenz prüfen, sonst selbst erzeugte
  Fixtures) unter `packages/shared/src/eRechnung/fixtures/`.

## E1: Eingang per Upload (Ziel: Januar 2027)

- **Upload:** `BELEG_DATEI_TYPEN` (`shared/src/belege.ts:52`) um `application/xml`/`text/xml` erweitern
  (Endung `.xml`). Archiv wie bisher `belege/<sha256>.<ext>`; das Original bleibt das Archivstück.
- **Erkennen:** Nach dem Upload liest die API die Datei aus dem Archiv (`finanzarchiv.lesen`): XML direkt, PDF über
  eingebettetes `factur-x.xml`/`zugferd-invoice.xml`/`xrechnung.xml`. Ist es eine E-Rechnung, speichert sie das
  Modell als JSON am Entwurf (`e_rechnung` Text-Spalte) plus Prüfergebnis (`e_rechnung_pruefung`). Neue Route
  `POST /finanzen/belege/e-rechnung-lesen` (Schlüssel rein, Modell + Prüfung + Vorschlag raus).
- **Vorbelegung des Entwurfs:** Rechnungssteller über USt-IdNr. bzw. Name (neue Spalten `ust_id`, `steuernummer`
  an `fin_rechnungssteller`; ohne Treffer Vorschlag „neu anlegen“ mit den Daten), Belegdatum = BT-2,
  Lieferanten-Rechnungsnummer (neue Spalte `fremd_nummer` am Entwurf/Beleg, Dublettenwarnung bei gleichem
  Rechnungssteller + Nummer), Modus **netto**, je Position ein Kategorie-Posten (Text, Menge, Nettopreis, Satz),
  Kategorie je Rechnungssteller aus dem zuletzt gebuchten Beleg vorgeschlagen. Die bestehende Netto-Korrektur
  (±10 ct je Satz) gleicht Rundungen aus. Lager-Waren werden von Hand zugeordnet (Abgleich per GTIN → „Später“).
- **Ansicht:** `ERechnungAnsicht` (neuer Baustein, in `docs/ui-bausteine.md` eintragen): Kopf, Parteien,
  Positionen (Karten unter `sm`, Tabelle darüber), Steuer, Summen, Zahlung (IBAN, fällig), Prüfmeldungen. Neben der
  Dateivorschau im Beleg-Entwurf und auf der Belegseite; „Original herunterladen“ (XML bzw. PDF).
- **Teilübernahme:** Positionen als „privat“ markierbar (siehe „Geklärt“, gemischte Metro-Rechnung), neues Konto
  „Forderungen an Mitglieder“ im Kontenplan.
- **Formatfehler (rot, nur nicht lesbar/DTD/Profil/fehlende Pflichtangaben):** Hinweis „Keine gültige E-Rechnung, beim Lieferanten neu anfordern“; Buchen bleibt möglich
  (Übergangszeit, Vorsteuer-Risiko trägt die Finanzer:in), die Meldung steht am Beleg.
- Validierung per Schematron erst nach Spike V (siehe unten).

## Stand der Umsetzung (E1, 12/2026)

Branch `e-rechnung-eingang`, PR #162, auf dev deployt und dort im Browser geprüft (XML CII/UBL, ZUGFeRD-PDF, Formatfehler
mit Schematron, Teilübernahme mit Bank gebucht als B-2026-0026, Dublette, Rechnungssteller-Kennungen). `pnpm e2e` gegen dev grün
bis auf einen fremden Themen-Spec.

- **shared:** `packages/shared/src/eRechnung/` (Lesen, Prüfen, Vorbelegung, Privatanteil, Fixtures als TS-Strings); `belege.ts`
  (XML-Typ, `fremdNummer`, `privat`, `eRechnungPosition`, `belegVereinsPosten`, `privatCent` in `belegPruefen`/`belegBuchungszeilen`).
- **API:** `packages/api/src/eRechnung/` (`datei.ts` XML/PDF, `schematron.ts`, `rechnungssteller.ts`, SEF unter `schematron/`,
  Neu-Kompilieren mit `scripts/schematron.mjs`), `pdfjs.ts` (pdf.js-Worker im Bundle, sonst liest die Lambda keine PDFs; betraf auch
  `pdfLesen.ts`), Planung/Buchen in `finanzenBelege.ts` (`belegTeilung`), Route `POST /finanzen/belege/e-rechnung-lesen`.
  `scripts/build.mjs` legt `saxon-js` (external, mit axios-Stub) und die SEF neben das Bundle.
- **DB:** Migrationen 0356-0365, nächste freie Nummer 0366.
- **Web:** `ERechnungAnsicht.tsx`, `BelegERechnung.tsx`, Logik in `belegFormular.ts` (`vorschlagUebernehmen`, `privatUmschalten`,
  `privatCentVon`, `privatHinweis`, `ohneERechnung`), Einbau in `FinanzenBelegPage`, `BelegBuchenDialog`, `FinanzenBelegDetailPage`
  (Summe Vereinsanteil, Privatanteil, Rechnungsbetrag), `FinanzenRechnungsstellerPage`, `BelegDatei.tsx`.
- **Abweichungen vom Plan:** `summe_cent` ist der Betrag der Gegenzeile (bei Auslage mit Teilübernahme nur der Vereinsanteil);
  Privatanteil einer Gutschrift negativ; Nachlässe/Zuschläge bleiben voll beim Verein; Rundungskorrekturen des Vorschlags gelten für
  die volle Rechnung (bei Teilübernahme ggf. 1 ct von Hand ausgleichen); der E-Rechnung-Block steht zwischen Kopfdaten und Posten, nicht
  neben der Vorschau; das Mitglied des Privatanteils wird geleert, wenn keine Position mehr privat ist.
- **Pfand/Leergut:** Die Vorbelegung (`eRechnungVorbelegung`) macht Positionen mit „Pfand“ oder „Leergut“ im Text zu Leergut-Posten
  (Konto `pfand`), nicht zu Aufwand: bezahltes Pfand = negative Anzahl, Rückgabe = positive Anzahl. Dafür darf `leergut` eine negative
  Anzahl und `eRechnungPosition` haben (`belegVereinsPosten` filtert beide Arten). Fixture `cii-pfand-leergut`.
- **Lambda-Speicher:** bleibt bei 512 MB. Auf dev nach Uploads von CII, UBL und ZUGFeRD-PDF höchstens 428 MB genutzt (ohne
  E-Rechnung 400 MB), kein Out-of-Memory. Treten OOMs auf, auf 768 MB erhöhen.
- **Feedback 1 (12/2026):** Upload-Hinweis nennt XML, Vorschau-Knopf bei XML deaktiviert (Vorschau nie eingeblendet),
  Positionstabelle der `ERechnungAnsicht` so kompakt wie die Posten-Tabellen. Waren-Zuordnung je Rechnungssteller und
  Artikelnummer/GTIN (gelernt, nicht per KI) wird E3 (eigene Session nach dem Merge).
  Feedback 2: Übernahme-Dialog nennt den Rechnungssteller.
  Feedback 3: Warnung `ust_abweichung` beim Buchen, wenn die USt je Steuersatz (Posten plus Privatanteil) von der E-Rechnung abweicht (`ustAbweichungen`, `eRechnungUst.ts`).
  Feedback 4: Privat-Schalter in der Tabelle ohne Label; Positionsnachlässe/-zuschläge (BG-27/28) und Preisrabatt/Bruttopreis (BT-147/148) werden gelesen (`ERechnungPosition.nachlaesse`, `bruttopreisCent`, `preisrabattCent`) und mit effektivem Einzelpreis plus Herleitung angezeigt (`positionPreis`, `eRechnungPositionPreis.ts`); Einheiten mit Singular/Plural (`eRechnungEinheit.ts`); private Positionen sind der Ausnahmefall: Schalter „Rechnung enthält private Positionen“ im E-Rechnung-Block blendet Spalte/Schalter „privat“ erst ein, Ausschalten (mit Bestätigung) nimmt alle zurück (`privatAlleZuruecknehmen`).
  Feedback 5: Gutschrift (381) und Storno sichtbar: `ERechnungAnsicht` zeigt bei 381 einen orangen Alert „Gutschrift“ und alle Beträge (Preis samt Herleitung `positionPreis(p, vorzeichen)`, Positionen, Nachlässe, Steuer, Summen) aus Vereinssicht negativ; 384 und 380 mit negativem Gesamtbetrag bekommen einen Alert („Korrekturrechnung“ / „Rechnung mit negativem Betrag“), ihre Beträge sind schon im XML negativ und werden nicht gedreht. Neues Modellfeld `bezuege: {nummer, datum}[]` (BG-3, BT-25/26, default `[]`; CII `InvoiceReferencedDocument`, UBL `BillingReference`); `POST /finanzen/belege/e-rechnung-lesen` liefert `bezugBeleg` (gebuchter Beleg desselben Rechnungsstellers mit `fremd_nummer` = BT-25), die Ansicht verlinkt ihn.
- **Flow-Specs (12/2026):** `packages/e2e/e-rechnung.spec.ts` (7 Prüfabläufe, Helfer `helfer/eRechnung.ts`, ZUGFeRD-PDF per
  `pdf-lib`), zweimal grün gegen einen lokalen Worktree-Stack; volle Suite gegen dev: 314 grün, 1 fremder Fehler (`themen.spec.ts`,
  Branch einen Commit hinter `main`). Feedback-Runden abgeschlossen, PR mergebereit nach OK.
- **Offen:** Testdaten auf dev (B-2026-0026, „Großhandel Muster GmbH“) ohne E2E-Präfix. (Schematron-Texte, Mitglieder-Ansicht
  und Kopieren: siehe „Stand der Umsetzung (Lücken)“.)

## E2: Postfach-Abruf und Prüfliste

- **Postfach:** `rechnung@c4-leipzig.de` bei netcup (legt der Vorstand an). Secret-Abschnitt `rechnungsmail` in
  `c4-<env>-secrets`, gleiches Schema wie `partymail` (Adresse, Benutzer, Passwort, IMAP/SMTP, Ordner), Leser über
  `createSecretLeser`. Nicht eingerichtet → Job tut nichts, Seite zeigt Hinweis (wie Party-Mail).
- **Abruf-Job:** Zweig `{c4:"rechnungsmail-job"}` in `lambda.ts`, eigener Schedule alle 5 Minuten, Lease und UID-Stand
  wie `privatpartyMail.ts`. Je Mail: Roh-Mail als `belege/eingang/<sha256>.eml` ins Archiv (Nachvollziehbarkeit),
  dann **je Anhang** (PDF, XML, JPG/PNG/HEIC) ein Beleg-Entwurf im neuen Status `eingegangen` mit Quelle `mail`,
  Absender, Betreff, Eingang, Mail-Schlüssel. E-Rechnungen wie in E1 erkannt und vorbelegt. Gleicher Datei-Hash
  schon vorhanden → kein neuer Entwurf, Vermerk im Protokoll. Mails ohne verwertbaren Anhang → Eintrag „ohne Anhang“
  in der Prüfliste (Mail lesbar, verwerfen). Verarbeitete Mails per IMAP in Ordner `Verarbeitet` verschieben.
- **Prüfliste „Posteingang“** (Belege, Recht `belege:buchen` bzw. das Recht, das heute Einreichungen prüft):
  neben „Eingereicht“ ein Reiter „Posteingang“ mit Absender, Lieferant, Datum, Betrag, Prüfstufe. Aktionen:
  **Übernehmen** (öffnet den Entwurf zum Bearbeiten/Buchen wie heute) und **Verwerfen mit Grund** (Schnellwahl
  „Privateinkauf“, „Doppelt“, „Keine Rechnung“, Freitext). Verworfene bleiben mit Grund sichtbar (Filter), das Archiv
  behält die Datei. `ENTWURF_STATUS` (`shared/src/belege.ts:750`) um `eingegangen` erweitern.
- **Push** an Finanzer:innen bei neuem Posteingang (neue Art in `benachrichtigungen`, gesammelt je Abruf).
- Doku: `docs/finanzen.md` Abschnitt Belege + Verfahrensdokumentation (Eingangsweg, Prüfung, Verwerfen).

### E2: Umsetzungsentscheidungen (12/2026)

- **Branch** `e-rechnung-postfach`, gestapelt auf `e-rechnung-eingang` (PR #162). Migrationen: siehe „Stand der Umsetzung (E2)“ (0366–0372).
- **DB:** `fin_beleg_entwuerfe` bekommt `mail` (JSON-Text: messageId, von, vonName, betreff, eingang, text gekürzt auf
  20.000 Zeichen, anhaenge) und `mail_schluessel` (`belege/eingang/<sha256>.eml`, Dublettenprüfung je Mail), dazu ein
  Index auf `datei_sha256` (Dublette gegen Entwürfe aller Status). Neue Tabelle `fin_beleg_eingang_entscheidungen`
  (id, entwurf_id, entscheidung `uebernommen|verworfen|wieder_geoeffnet|gebucht`, grund, von, am, datei_sha256,
  mail_schluessel), nur INSERT (in `finanzenNurInsert.test.ts`), Index auf `entwurf_id`. Mail-Entwürfe haben
  `erstellt_von = 'system:rechnungsmail'`. Der UID-Stand nutzt die vorhandene Tabelle `mail_abruf` mit eigener Zeile
  `id = 'rechnungsmail'` (Lease wie Party-Mail).
- **Status:** `ENTWURF_STATUS` + `eingegangen`; `PosteingangStatus` = Entwurf-Status + `gebucht` (Ansicht „Gebucht“ liest das Entscheidungsprotokoll, der Entwurf ist dann weg; Entscheidung `gebucht` entsteht beim Buchen, mit `beleg_id`, Migration 0373). Übernehmen → `entwurf`; Verwerfen → `verworfen` (Grund, von, am wie bei
  Einreichungen); Wieder öffnen (nur verworfene Mail-Eingänge, Begründung Pflicht) → `eingegangen`. Jede Aktion schreibt
  einen Entscheidungs-Eintrag. Mails ohne verwertbaren Anhang: Entwurf ohne Datei, nur Verwerfen möglich. Verwerfen löscht nie; Schnellwahl „Geschäftsbrief (kein Beleg)“ für Mahnungen, Angebote u. ä.
  `GET /finanzen/belege` zeigt keine `eingegangen`-Entwürfe.
- **Anhänge:** Typ über `belegDateiTypNormalisieren`, sonst über die Endung (`application/octet-stream`); ≤ 20 MB; Bilder
  nur mit `Content-Disposition: attachment` (Logos in Signaturen nicht). Gleicher Hash schon als Entwurf (jeder Status)
  oder gebuchter Beleg → kein Entwurf, Log. Dieselbe E-Rechnung mehrfach in einer Mail (PDF mit eingebettetem XML + XML) → ein Eintrag, PDF bevorzugt, der andere Anhang bekommt `gleicheERechnungWie`. E-Rechnung wie E1 (`eRechnungAusBytes`), gespeichert in `e_rechnung`/
  `e_rechnung_pruefung`; die Vorbelegung übernimmt die Entwurf-Seite beim Öffnen (wie nach einem Upload).
- **Archiv:** neue Methode `dateiSchreiben(schluessel, bytes, contentType)` mit SHA-256-Checksum; Anhänge unter
  `belege/<sha256>.<ext>`, Roh-Mail unter `belege/eingang/<sha256>.eml`.
- **Job:** dev alle 5 Min, prod stündlich 7–22 Uhr Europe/Berlin; höchstens 5 Mails je Lauf, Zeitbudget ~10 s (API-Lambda 15 s), danach Rest beim nächsten Lauf. Nach dem
  Anlegen Mail per IMAP in `ordnerVerarbeitet` (Standard `Verarbeitet`, wird angelegt) verschieben; Fehler beim
  Verschieben nur loggen (UID-Stand verhindert Doppelverarbeitung). Erste/neue `uidValidity` → wie Party-Mail nur
  Stand setzen, **aber** ungelesene Altbestände im Posteingang werden so nicht importiert; deshalb beim ersten Lauf
  alle Mails im Eingangsordner verarbeiten (der Ordner wird ja geleert).
- **API:** `GET /finanzen/posteingang?ansicht=offen|uebernommen|gebucht|verworfen` (`finanzen:lesen`; Einträge mit `anhangNr`/`anhaengeGesamt`, `doppelteNummer`, bei `gebucht` `beleg`/`gebuchtAm`/`gebuchtVon`), `GET /finanzen/posteingang/:id`
  (Eintrag, Mail, Datei- und Mail-URL, Entscheidungen, `geschwister`), `POST .../:id/uebernehmen|verwerfen|wieder-oeffnen`
  (`finanzen:buchen`, Body `{grund}` bei den beiden letzten), `GET /finanzen/posteingang-status`,
  `POST /finanzen/posteingang/abrufen` (manuell, `finanzen:buchen`).
- **Push** `belege.posteingang` (Bereich `belege`) an `finanzen:buchen`, ein Push je Lauf mit Anzahl.
- **Festschreibung:** neuer Hinweis `posteingang_offen` (offene Eingänge mit Mail-Eingang bis Monatsende).
- **Datenexport:** `beleg_eingang.csv` (Entscheidungen im Zeitraum mit Mail-Kopf und Dateien) + `index.xml`.
- **Web:** `FinanzenBelegePage` mit Reitern „Belege“ / „Posteingang“ (`?reiter=posteingang`, Zähler), Posteingang mit
  Ansicht Offen/Übernommen/Gebucht/Verworfen (Select unter `sm`), Status des Postfachs und „Jetzt abrufen“; Detailseite `/finanzen/posteingang/:id`.
  Desktop first (Finanzen-Arbeitsseite), Karten auf dem Telefon.

## Stand der Umsetzung (E2, 12/2026)

Branch `e-rechnung-postfach`, PR #163 gegen `main` (E1/#162 ist gemergt, `main` ist eingemergt). Am 16.12.2026 auf dev deployt (Migrationen
0366–0372 dort angewandt), **noch nicht im Browser geprüft**: bisher nur Unit- und Fake-Tests; die echten DB-Store-Methoden
(`finanzenBelege.ts`) und der DB-Zweig von `posteingang_offen` (`finanzen.ts`) laufen erst auf dev. Ohne Postfach/Secret zeigt der Posteingang
„nicht eingerichtet“; Eingänge entstehen erst, wenn das Postfach eingerichtet ist.

- **shared:** `belege.ts` (Status `eingegangen`, `BelegMail`, Posteingang-DTOs), `finanzenDatenexport.ts` (`beleg_eingang.csv`),
  `finanzenAbschluss.ts` (`posteingang_offen`), `benachrichtigungen.ts` (`belege.posteingang`).
- **API:** `rechnungsmail.ts` (Konfig-Schema, IMAP), `rechnungsmailParsen.ts` (Parsen, Anhang-Filter), `rechnungsmailJob.ts` (Lauf),
  `mailAbrufStand.ts` (Lease/Status in `mail_abruf`), `finanzenBelege.ts` (`eingangAnlegen`, Posteingang, Entscheidungen), `finanzarchiv.ts`
  (`dateiSchreiben`), Routen unter `posteingang` in `routes/finanzen.ts`, Schedule in `lambda.ts`/`bootstrap.ts`, Datenexport in
  `finanzenDatenexportJob.ts`; Infra `infra/modules/app/main.tf` (Schedule `rechnungsmail_job`, 5 min).
- **Web:** `PosteingangReiter.tsx`, `PosteingangGrundDialog.tsx`, `posteingangLogik.ts`, `pages/FinanzenPosteingangPage.tsx`,
  `FinanzenBelegePage.tsx` (Reiter), `FinanzenBelegPage.tsx` (Verwerfen statt Löschen), Daten-Hooks in `finanzenDaten.ts`.
- **DB:** Migrationen **0366–0372** (auf dev angewandt, Nummern damit fest; neue Migrationen anderer Branches kommen dahinter).
- **Abweichungen von den Umsetzungsentscheidungen:**
  - Kein UID-Stand: Der Job verarbeitet alle Mails im Eingangsordner; `mail_abruf` hält nur Lease, Status und Fehler (Store `mailAbrufStand.ts`).
  - Verschieben nach `Verarbeitet` gebündelt am Ende des Laufs; der Ordner liegt auf oberster Ebene, Fallback `INBOX<Trenner>Verarbeitet`.
  - `fin_beleg_eingang_entscheidungen` hat zusätzlich `datei_schluessel`, `absender`, `betreff`, `eingang`; `beleg_eingang.csv` hat `datei_pfad` und `mail_pfad` (die .eml liegt im ZIP).
  - Mail-Eingänge werden nie gelöscht, auch nicht nach dem Übernehmen (Löschen: 409); Verwerfen geht auch aus `entwurf`.
  - Entwurf-DTO mit `posteingang: boolean`.
  - Mails, deren Anhänge alle Dubletten sind, ergeben keinen Eintrag (nur Log).
- **Feedback-Runde 1 (16.12.2026):**
  - Schnellwahl „Geschäftsbrief (kein Beleg)“ beim Verwerfen; Entscheidung und Status `gebucht` mit Label.
  - Umschalter mit vier Ansichten Offen / Übernommen / Gebucht / Verworfen (ab `sm` Segmente, am Telefon `Select`); Gebucht-Zeilen mit Belegnummer, gebucht am/von
    und Link auf den Beleg (die Posteingang-Seite des gebuchten Eintrags gibt 404).
  - Mehrere Anhänge: Badge „Anhang n von m“, Abschnitt „Weitere Einträge aus dieser Mail“ (Geschwister), Vermerk „gleiche E-Rechnung wie <Datei>“.
  - `doppelteNummer`: gelbes Badge „Rechnungsnr. doppelt“ in der Liste, gelber Alert mit Link auf der Detailseite.
  - Entwurf-Seite eines Mail-Eingangs: Datei gesperrt (`BelegDateiFeld disabled`, Hinweis), Mail-Kopf (neue Komponente `PosteingangMailKopf.tsx`, auch auf der
    Detailseite genutzt) mit „Zum Posteingang-Eintrag“.
  - API: `PUT /finanzen/beleg-entwuerfe/:id` lehnt bei Mail-Entwürfen Dateiänderung mit 409 ab; beim Buchen schreibt die API die Entscheidung `gebucht`; Job
    dedupliziert gleiche E-Rechnungen einer Mail; Migration **0373** (`fin_beleg_eingang_entscheidungen.beleg_id`, noch nicht auf dev); Export `beleg_eingang.csv`
    mit `beleg_id`/`beleg_nummer`; Infra: Schedule dev alle 5 Min, prod stündlich 7–22 Uhr Europe/Berlin.
  - Web-Dateien: `posteingangLogik.ts` (+Test), `PosteingangReiter.tsx`, `PosteingangMailKopf.tsx`, `pages/FinanzenPosteingangPage.tsx`, `pages/FinanzenBelegPage.tsx`.
- **Feedback-Runde 2 (16./17.12.2026):** Info-Symbol zu den vier Ansichten (`InfoHinweis`, `HILFE.posteingang.ansichten`); langer Dateiname
  bricht auf der Detailseite am Telefon um. dev-Postfach `rechnungen-dev@c4-leipzig.de` mit Secret-Abschnitt `rechnungsmail` eingerichtet.
  Flow-Specs: `posteingang.spec.ts` (7 Tests, auf dev zweimal grün) legt eindeutige Testmails per IMAP APPEND ins dev-Postfach
  (`helfer/rechnungsmail.ts`, Zugang zur Laufzeit aus `c4-dev-secrets`, siehe `docs/e2e.md`); alle Posteingang-Prüfabläufe stehen auf
  `Spec: posteingang.spec.ts`. Browser-Sichtcheck auf dev (Desktop, Telefon 375) ohne Befund. Stand: PR #163 auf dev, bereit zum Merge.
- **Offen:**
  - Prod: Postfach `rechnung@c4-leipzig.de` und Secret-Abschnitt `rechnungsmail` in `c4-prod-secrets` (`adresse`, `benutzer`, `passwort`,
    `imapHost`; optional `imapPort`, `imapTls`, `ordnerEingang`, `ordnerVerarbeitet`). Ohne sie zeigt der Posteingang „nicht eingerichtet“.
  - Die Posteingang-Spec läuft nur gegen dev (braucht AWS-Profil `C4`), nicht gegen einen Stack ohne Postfach.

## E3: Positions-Zuordnung je Rechnungssteller

Ziel: wiederkehrende Positionen aus E-Rechnungen (v. a. Metro) passend vorbelegen: Lager-Waren als Waren-Posten, sonstige
wiederkehrende Einkäufe (z. B. Kopierpapier, keine Ware) als Kategorie-Posten mit festem Artikel und fester Kategorie statt
Rechnungstext und Kategorie aus dem letzten Beleg. Gelernte Zuordnung, keine KI und kein Abgleich über den Namen.

- **Zuordnung:** neue Tabelle (Rechnungssteller, Schlüssel, Ziel). Schlüssel: Artikelnummer (BT-155), sonst GTIN (BT-157),
  sonst normalisierter Positionstext; je Rechnungssteller und Schlüssel genau eine Zuordnung. Ziel ist eins von beiden:
  - **Ware:** Ware und Gebinde (die Anzahl ist die Rechnungsmenge; passt keins, wird ein Gebinde an der Ware ergänzt).
  - **Kategorie:** Artikel (`fin_artikel`, z. B. „Kopierpapier“) und Kategorie (Aufwandskonto).
- **Vorbelegung:** Position mit Waren-Zuordnung → Waren-Posten (Ware, Gebinde, Anzahl = Rechnungsmenge, Preis je Gebinde);
  mit Kategorie-Zuordnung → Kategorie-Posten mit Artikel und Kategorie aus der Zuordnung (Menge, Preis, Steuersatz aus der
  Rechnung); ohne Zuordnung wie bisher Kategorie-Posten mit Rechnungstext und Kategorie aus dem letzten Beleg.
- **Lernen:** An Posten aus der E-Rechnung die Aktionen „Ware zuordnen“ (wandelt in einen Waren-Posten um) und „Zuordnung
  merken“ (Kategorie-Posten: Artikel und Kategorie, wie sie im Posten stehen). Gespeichert wird beim Buchen, nicht schon im
  Entwurf; eine neue Zuordnung für denselben Schlüssel ersetzt die alte. Zuordnungen am Rechnungssteller einsehbar und löschbar.
- **Zu beachten:** Waren-Posten brauchen `eRechnungPosition` (Teilübernahme „privat“, `belegVereinsPosten`). Pfand: Waren-Posten
  ziehen `pfandCent` je Gebinde ab; weist die Rechnung den Pfand als eigene Position aus (Leergut-Posten), darf er nicht doppelt
  zählen. Rabatte stecken bei BG-27/BT-147 im Positionsbetrag; Dokument-Nachlässe (BG-20) bleiben eigene Posten (erst mit einer
  echten Metro-Rechnung entscheiden, ob sie einer Position zugerechnet werden).
- Docs: `docs/finanzen.md` (Belege, Rechnungssteller), `docs/waren.md` (Zugang über Beleg).

### E3: Entscheidungen (12/2026)

- **Pfand:** Die Rechnung ist maßgeblich. Waren-Posten aus einer E-Rechnung haben nie Pfand (`pfandCent` leer); Pfand zählt nur, wenn
  die Rechnung es als Position ausweist (Leergut-Posten wie in E1). So kann nichts doppelt zählen.
- **Faktor (revidiert 12/2026, entfernt):** Ein Feld „Gebinde je Rechnungseinheit“ gibt es nicht mehr. Anzahl = Rechnungsmenge, Preis je
  Gebinde = Positions-Netto / Anzahl; gemerkt werden nur Ware und Gebinde. Passt die Rechnungseinheit zu keinem Gebinde der Ware
  (Karton statt Flasche), legt man das Gebinde an der Ware an, direkt aus der Belegseite („Ware bearbeiten“, im Formular
  „Neues Gebinde“).
- **Merken:** Jeder Posten aus der E-Rechnung (`eRechnungPosition`) hat den Schalter „Zuordnung merken“ (`zuordnungMerken`). An nach
  „Ware zuordnen“ und bei Posten, die aus einer Zuordnung vorbelegt wurden; aus bei Posten ohne Zuordnung. Beim Buchen wird jede
  Zuordnung mit an Schalter mit den aktuellen Werten des Postens gespeichert (Upsert); für einmalige Abweichungen abschalten.
- **Rabatte:** Positionsrabatte (BG-27, BT-147) stecken im Positionsbetrag: Preis je Gebinde = rabattierter Netto-Positionsbetrag /
  Anzahl (`gesamtCent` = Positionsbetrag, damit der Betrag exakt stimmt). Dokument-Nachlässe (BG-20) bleiben eigene Kategorie-Posten.
- **Vorrang:** Eine Zuordnung schlägt die Pfand/Leergut-Erkennung über den Text (sie ist eine bewusste Entscheidung).
- Liste der Zuordnungen als Dialog auf der Seite „Rechnungssteller“ (keine eigene Route). Zuordnungen sind Einstellungen, kein
  Buchungsstoff: echtes Löschen, nicht im Datenexport.

### E3: Umsetzungsplan

**Phase 1: shared, DB, API**

- Migrationen (nächste freie Nummer, ein Statement je Datei, `down/`):
  - `fin_positions_zuordnungen`: `id text PK`, `rechnungssteller_id → fin_rechnungssteller`, `schluessel_art`
    (`artikelnummer|gtin|text`), `schluessel text`, `text text` (letzter Rechnungstext, nur Anzeige), `ziel` (`ware|kategorie`),
    `ware_id → waren`, `gebinde_id → gebinde`, `artikel_id → fin_artikel`, `kategorie_id → fin_konten`,
    `beleg_id → fin_belege` (zuletzt gelernt aus), `gemerkt_von → users`, `gemerkt_am timestamptz`; CHECK: Ware-Ziel mit Ware, Gebinde,
    ohne Artikel, Kategorie-Ziel mit Artikel und Kategorie und ohne Ware.
  - Unique-Index `(rechnungssteller_id, schluessel_art, schluessel)`.
  - Drizzle-Tabelle in `db/schema.ts`.
- shared `eRechnung/eRechnungZuordnung.ts`: `positionsSchluessel(p)` (erster vorhandener: Artikelnummer getrimmt, GTIN getrimmt,
  Text klein, Leerzeichen zusammengefasst; Text leer → null), `positionsSchluesselKandidaten(p)` (alle in Reihenfolge),
  `zuordnungFinden(zuordnungen, p)` (erster Kandidat mit Treffer). Typ `PositionsZuordnung` (Zod) für die Vorbelegung:
  `{ schluesselArt, schluessel, ziel: 'ware', wareId, gebindeId, kategorieId }` (Kategorie = Vorschlags-Kategorie der
  Ware) oder `{ …, ziel: 'kategorie', artikel (Name), kategorieId }`.
- `belege.ts`: `belegPostenWareSchema` (+ Entwurfsvariante) bekommt `eRechnungPosition?`; Kategorie-, Waren- und Leergut-Posten
  bekommen `zuordnungMerken?: boolean`. `belegVereinsPosten` filtert auch Waren-Posten (Teilübernahme). `ERechnungLesenDto` +
  `zuordnungen: PositionsZuordnung[]`.
- `eRechnungVorbelegung(modell, kategorieId, zuordnungen = [])`: neuer Vorschlags-Typ Waren-Posten (`wareId`, `gebindeId`,
  `kategorieId`, `anzahlMilli` = `mengeMilli` mit Vorzeichen der Rechnung, `gesamtCent` = Positionsnetto,
  `einzelpreisCent` daraus, `steuersatz`, `pfandCent: null`, `eRechnungPosition`, `zuordnungMerken: true`); Kategorie-Zuordnung →
  Kategorie-Posten mit Artikel und Kategorie der Zuordnung, Menge/Preis/Satz aus der Rechnung, `zuordnungMerken: true`. Zuordnung vor
  Pfand-Erkennung. Gutschrift (381): Vorzeichen wie bisher.
- API `e-rechnung-lesen`: Zuordnungen des Rechnungsstellers laden (nur Ware/Gebinde nicht archiviert, Gebinde gehört zur Ware;
  Kategorie-Konto aktiv), in die Vorbelegung geben und im DTO liefern.
- Buchen (`finanzenBelege.ts`, gleiche Transaktion nach den Artikeln): für jeden Vereinsposten mit `eRechnungPosition` und
  `zuordnungMerken` und Rechnungssteller und gespeichertem Modell: Schlüssel aus der **gespeicherten** Position (nie vom Client),
  Ware-Ziel mit Ware und Gebinde, Kategorie-Ziel mit `artikel_id` über `name_norm`. Upsert auf den
  Unique-Index (neue ersetzt alte). Leergut-Posten werden nicht gemerkt.
- Routen: `GET /finanzen/rechnungssteller/:id/zuordnungen` (`finanzen:lesen`: Schlüssel, Text, Ziel mit Ware-Name, Gebinde-Bezeichnung,
  bzw. Artikel, Kategorie-Name, gemerkt am/von mit `username`/`status`, Beleg-Nummer/Id), `DELETE
/finanzen/rechnungssteller/:id/zuordnungen/:zid` (`finanzen:buchen`); Rechnungssteller-Liste + `zuordnungAnzahl`. Store-Interface und
  Fake ergänzen.
- Tests: shared (Schlüssel, Finden, Vorbelegung Ware/Kategorie/Rabatt/Gutschrift/Vorrang vor Pfand, `belegVereinsPosten` mit Ware),
  Routen über den Fake (Lesen liefert Zuordnungen, Buchen merkt/ersetzt, Liste, Löschen, Rechte).

**Phase 2: Web**

- `belegFormular.ts`: `PostenZeile.zuordnungMerken`; `vorschlagPostenZuZeile` mit Waren-Zweig; `formularZuDaten`/`datenZuFormular` tragen
  `eRechnungPosition` (auch Ware) und `zuordnungMerken`; `privatUmschalten`/`privatAlleZuruecknehmen` bekommen die Zuordnungen aus `lesen`;
  `wareZuordnen(zeile, position, ware, gebindeId)` wandelt einen Kategorie-Posten in einen Waren-Posten (Betrag, Satz bleiben,
  Pfand leer, Kategorie aus der Ware, Merken an).
- Posten-Tabellen (`BelegPostenTabellen.tsx`, mobil `BelegPostenZeile.tsx`): an Posten mit `eRechnungPosition` neben dem Löschen-Icon
  ein Umschalter „Zuordnung merken“ (`IconBookmark`, gefüllt = an, Tooltip/aria-label) und an Kategorie-Posten „Ware zuordnen“
  (`IconPackage`). Leergut-Posten ohne beides.
- `WareZuordnenDialog.tsx`: zeigt die Rechnungsposition (Text, Artikelnr./GTIN, Menge mit Einheit, Betrag), Ware-Auswahl (vorhandene
  Ware-Suche mit Aliasen wiederverwenden), Gebinde (Standard vorbelegt), Stift „Ware bearbeiten“,
  Ergebniszeile „= 2 Kartons à 7,74 €“, „Zuordnen“.
- `BelegBuchenDialog`: Hinweis „n Zuordnungen werden gemerkt“ mit kurzer Liste (Rechnungstext → Ziel).
- `FinanzenRechnungsstellerPage`: je Zeile „Zuordnungen (n)“ → Dialog `RechnungsstellerZuordnungen.tsx` (Tabelle, auf dem Handy Karten:
  Rechnungstext, Schlüssel, Ziel, gemerkt am/von als `StatusName`, Beleg-Link; Löschen mit Bestätigung).

**Phase 3: Doku und Prüfabläufe**

- `docs/finanzen.md` (Belege: Posten-Arten, E-Rechnung im Beleg, Rechnungssteller; API-Tabelle), `docs/waren.md` (Zugang über Beleg),
  `docs/ui-bausteine.md` (`WareZuordnenDialog`, `RechnungsstellerZuordnungen`), `## Stand der Umsetzung (E3)`, Prüfabläufe (Ware zuordnen
  und buchen, Vorbelegung beim zweiten Beleg, Zuordnung merken für Kategorie, Teilübernahme mit Waren-Posten, Zuordnung löschen).

## Stand der Umsetzung (E3, 12/2026)

Branch `e-rechnung-zuordnung`, PR #182 (offen, `main` mit #181 eingemergt), auf dev deployt. Migrationen `0411` (Tabelle) und `0412`
(Unique-Index), nächste freie Nummer `0413`. Unit-Tests shared/api/web grün; `pnpm e2e` gegen dev 351 grün, 1 fremder Fehler
(`protokoll-suche.spec.ts`). Browser-Check auf dev: alle drei Prüfabläufe unten bestanden (Testbeleg B-2026-0068, Zuordnungen danach gelöscht).

- **Vollbild-Modals (iOS):** `modalProps.ts` (`vollbildModalProps`: `lockScroll` aus, `overscroll contain`, `inner` bis unten) in `WareFormular`/`WarenlisteModal`/`MonitorVorschauModal`; `closeOnEscape` des unteren Geschwister-Modals aus, solange das obere offen ist.
- **shared:** `eRechnung/eRechnungZuordnung.ts` (`positionsSchluessel`, `positionsSchluesselKandidaten`, `zuordnungFinden`),
  `eRechnung/eRechnungVorbelegung.ts` (Waren-Posten und Kategorie-Zuordnung, Vorrang vor Pfand), `belege.ts` (`eRechnungPosition` und
  `zuordnungMerken` an Posten, `belegVereinsPosten`, `PositionsZuordnungDto`, `zuordnungen` in `ERechnungLesenDto`, `zuordnungAnzahl`).
- **API:** `db/schema.ts`, Migrationen `0411`/`0412`, `finanzenBelege.ts` (`zuordnungenMerken` beim Buchen, `zuordnungenFuerVorbelegung`,
  Liste, Löschen), `finanzenBelege.fake.ts`, Routen in `routes/finanzen.ts` (`GET`/`DELETE …/rechnungssteller/:id/zuordnungen`).
- **Web:** `belegFormular.ts` (`wareZuordnen`, Waren-Zweig, `privatUmschalten` mit Zuordnungen), `ZuordnungsAktionen.tsx`,
  `WareZuordnenDialog.tsx`, `RechnungsstellerZuordnungen.tsx`, `BelegPostenTabellen.tsx`, `BelegPostenZeile.tsx`, `BelegBuchenDialog.tsx`,
  `pages/FinanzenBelegPage.tsx`, `pages/FinanzenRechnungsstellerPage.tsx`, `finanzenDaten.ts`.
- **Abweichungen vom Plan:** `gemerkt_von` ohne Fremdschlüssel (Cognito-`sub`, wie anderswo); keine eigene Entwurfsvariante des
  Waren-Schemas (`belegPostenWareSchema` trägt `eRechnungPosition` direkt); „Ware zuordnen“ nur, wenn das Modell lesbar ist; die Ergebniszeile
  im Dialog rechnet mit dem Netto-Positionsbetrag.
- **Offen:** Dokument-Nachlässe (BG-20) bleiben eigene Kategorie-Posten, ob sie je Zuordnung etwas brauchen, wird mit einer echten Metro-Rechnung
  entschieden (siehe [Nachtest](#nachtest-mit-echter-metro-e-rechnung)); bei 1024 px mit Seitenleiste scrollt die Waren-Tabelle
  in ihrem Container (schon vor E3, `minWidth` 920), Betrag und Aktionen liegen dann rechts außerhalb; die Kategorie-Vorgabe für Posten ohne
  Zuordnung kommt weiter aus dem ersten Kategorie-Posten des letzten Belegs (E1) und kann damit die Kategorie einer Zuordnung sein.
- **Faktor entfernt, Ware bearbeiten (12/2026):** Der Faktor (Gebinde je Rechnungseinheit) ist samt Spalte `faktor_milli` (Migration `0411`
  umgeschrieben) entfernt. Stattdessen öffnet der Stift „Ware bearbeiten“ neben der Ware-Auswahl (Tabelle, Karte, Dialog
  „Ware zuordnen“, nur mit `waren:verwalten`) das `WareFormular` der Ware (`BelegWareBearbeiten.tsx`); dort legt „Neues Gebinde“
  (`GebindeFormular`, neuer Callback `onGespeichert`) ein Gebinde an. `gebindeNachWareBearbeitung` (`belegFormular.ts`) wählt das neue
  Gebinde im Posten (Posten aus einer E-Rechnung bekommen dabei nie Pfand). `WareFormular` und `GebindeFormular` laden `beleg-waren` neu. Nach dem dev-Feedback (12/2026) steht der Stift neben der Ware statt neben dem Gebinde (er öffnet das ganze Ware-Formular) und heißt „Ware bearbeiten“.
- **Nebenbei:** `BelegERechnung`: Text und Button „Rechnungssteller … anlegen“ brechen am Telefon um (vorher rechts abgeschnitten, gemeldet
  von der Lücken-Session).
- **Feedback (12/2026):** iPhone-Scroll im Ware-Overlay: Modals nicht mehr verschachtelt, sondern als Geschwister (`WareFormular`, `WareZuordnenDialog`). Das Warengruppen-Feld im Ware-Formular zeigt die Kategorie in Klammern und hat ein Bearbeiten-Icon (`WarengruppeKategorieDialog.tsx`); im Belegformular speichert `StandardKategorieSpeichern.tsx` eine abweichende Kategorie als Standard der Warengruppe (`standardKategorieAnbieten` in `belegFormular.ts`). Retest: Ware-Overlay am iPhone scrollen, Kategorie ändern, Icon im Beleg.
- **Feedback (12/2026, 2):** `/waren` hat jetzt die Tabs Waren, Warengruppen und Gebinde (`?tab=`); `/lager/stammdaten` und der Button auf der Lagerseite entfallen (`StammdatenPage` gelöscht). Das Warengruppen-Formular hat das Feld „Kategorie“ (`useZusatz` in `BaumKnotenFormular`, `WarengruppeKategorieFeld.tsx`). `routen.ts` kennt Query-Varianten (`/waren?tab=…`).

## A1: Stammdaten für den Ausgang

- **Verein** (`fin_rechnung_einstellungen`, neue Spalten, Einstellungsseite): `strasse`, `plz`, `ort`, `land`
  (Standard `DE`), `kontakt_name`, `kontakt_telefon`, `kontakt_email` (BT-41..43), `rechnung_email` (BT-34,
  Absender), plus Mail-Vorlage `versand_betreff`, `versand_text` (Platzhalter wie `fusstext`). `anschrift` wird aus
  den Feldern gebildet; kein Altdaten-Sonderfall (dev-Daten neu anlegen).
- **Externe Empfänger** (`fin_rechnungsempfaenger`): `strasse`, `plz`, `ort`, `land`, `kaeuferreferenz`
  (Leitweg-ID/Bestellzeichen, optional), E-Mail bleibt. Snapshot in `fin_rechnungen` um die Felder erweitern.
- **Mitglieder:** Profil-Adresse ist Freitext → Zeilen in BT-50/51/163, Land `DE`; EN 16931 verlangt beim Käufer nur
  das Land.
- **Posten:** `einheit` (Freitext) bekommt `einheit_code` (UN/ECE Rec 20): Auswahl Stück `C62` (Standard), Liter
  `LTR`, Kilogramm `KGM`, Stunde `HUR`, Tag `DAY`, Pauschale `LS`, Kasten `XCS`; Anzeige-Label deutsch in `i18n.ts`.
- **Steuerkategorie:** nur 19 %/7 % → `S` (keine steuerfreien Ausgangsposten). Pfand wird als eigene Position mit dem
  Satz des Postens ausgegeben.
- **Brutto-Rechnungen:** EN 16931 rechnet netto. `rechnungBerechnen` liefert je Satz Netto und USt; die Netto-Beträge
  der Positionen werden per Restverteilung so gerundet, dass ihre Summe dem Satz-Netto entspricht. Durch Schematron
  (BR-CO-10, BR-CO-17, BR-S-08) absichern; Testfälle mit krummen Brutto-Preisen.

## Stand der Umsetzung (A1, 12/2026)

Branch `e-rechnung-ausgang-stammdaten`, PR #166, auf dev deployt. Migrationen 0384–0404 (alle Spalten `text`,
nullable, ohne DB-Default; `land` schreibt die API immer, Standard `DE`; down bei Insert-only-Tabellen `SELECT 1`).

| Bereich | Dateien                                                                                                                                                                                                                                                                                                                 |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared  | `packages/shared/src/rechnungen.ts`: `anschriftBilden`, `kontaktBilden`, `adresseZerlegen`, `landFeld`, `RECHNUNG_VERSAND_*`, `rechnungVersandFuellen`, `RECHNUNG_EINHEIT_CODES`, `RECHNUNG_STEUERKATEGORIE`, `rechnungBerechnen` (Typ `RechnungBerechnung` mit `nettoCent`, `pfandNettoCent`, intern `nettoVerteilen`) |
| API     | `packages/api/src/finanzenRechnungen.ts` (+ `.fake.ts`), `routes/finanzenRechnungen.ts` (`mitgliedEmpfaenger` mit `adresseZerlegen`), `db/schema.ts`                                                                                                                                                                    |
| Web     | `AdressFelder.tsx` (neu), `pages/FinanzenRechnungEinstellungenPage.tsx`, `RechnungsempfaengerDialog.tsx`, `RechnungPosten.tsx`, `rechnungFormular.ts`, `rechnung/pdf/RechnungPdf.tsx`, `pages/FinanzenRechnungDetailPage.tsx`, `i18n.ts` (`RECHNUNG_EINHEIT_LABELS`)                                                    |

Abweichungen und Entscheidungen:

- `anschrift` **und** `kontakt` des Vereins werden aus den Feldern gebildet (kein Freitext „Kontakt“ mehr), das PDF liest
  sie unverändert. Der Snapshot `verein` trägt zusätzlich `strasse`, `plz`, `ort`, `land`, `kontaktName`,
  `kontaktTelefon`, `kontaktEmail`, `rechnungEmail` (nicht die Versand-Vorlage).
- Stellen wird abgelehnt, solange Straße, PLZ oder Ort des Vereins fehlen.
- Einheit-Auswahl nur bei Freitext-Posten; Ware-Posten behalten `C62` (Menge = Anzahl Gebinde, Gebinde-Bezeichnung
  bleibt in `einheit`). Für A2 prüfen, ob `XCS` für Kästen passender ist.
- 0 % lehnt `rechnungPruefen` ab (nur Sätze > 0), die Zod-Schemas erlauben weiter 0..10000.
- `adresseZerlegen`: letzte Zeile `PLZ Ort` (5 Ziffern), davor Straßenzeilen (A2: Zeile 1 → BT-50, 2 → BT-51,
  3 → BT-163); „Deutschland“/„DE“ am Ende wird verworfen; eine Zeile „Weg 1, 04109 Leipzig“ wird am Komma getrennt;
  ohne PLZ ist `plz` null.
- Schematron: BR-CO-10, BR-S-08 und BR-CO-17 sind per Unit-Test gegen `rechnungBerechnen` abgesichert (BR-CO-17 mit
  ≤ 1 ct; die CII-Schematron erlaubt ±1,00). Für A2 offen: dieselben Regeln am erzeugten XML per Schematron
  (`packages/api/src/eRechnung/schematron.ts`), dazu BR-CO-15 und die Positions-Regeln (Preis × Menge).

Feedback 1: Im Block „Ansprechpartner:in“ übernimmt der Button „Von <Postenname> übernehmen“ (bei mehreren Besetzungen „Von <Username> übernehmen“) Name, Telefon und E-Mail der Inhaber:in des Postens `buchhaltung` in die Formularfelder (erst Speichern wirkt). Daten kommen als `buchhaltung` im DTO von `GET /api/finanzen/rechnung-einstellungen`.

Offen: nichts (Datenexport und Käuferreferenz in der Empfänger-Auswahl: siehe „Stand der Umsetzung (Lücken)“).

## A2: ZUGFeRD erzeugen

- Beim Stellen (und für Stornorechnungen, Typ 381 bzw. 384 mit Bezug BT-25 auf das Original) erzeugt der Browser wie
  heute das PDF, dazu `eRechnungSchreiben(snapshot)` und `zugferdEinbetten`. Hochladen wie bisher
  (`rechnungen/<sha256>.pdf`); zusätzlich das XML als `rechnungen/<sha256>.xml` ins Archiv (Datenexport und GoBD).
- **PDF/A-3:** Schrift ist schon eingebettet (Noto Sans, `protokoll/pdf/schriften.ts`). Zu prüfen im Spike Z:
  Logo-PNG mit Transparenz (in PDF/A-3 erlaubt), Farbräume (OutputIntent), XMP. Prüfung mit veraPDF (lokal/Test,
  Profil PDF/A-3b) und dem XML gegen Schematron.
- **API beim Registrieren** (`POST /finanzen/rechnungen/:id/datei`): liest das PDF, zieht das XML heraus und
  vergleicht es byte-genau mit `eRechnungSchreiben` aus dem gespeicherten Snapshot; Abweichung → 422, PDF wird nicht
  registriert. Damit kann der Browser keine abweichende Rechnung archivieren.
- Bestehende PDFs (vor A2) bleiben, wie sie sind; „PDF erzeugen“ auf der Detailseite erzeugt nur für Rechnungen ohne
  Datei. Kein Nachrüsten alter Rechnungen.
- Detailseite: Kennzeichen „E-Rechnung (ZUGFeRD)“, Download PDF, Download XML.

## Stand der Umsetzung (A2, 12/2026)

Branch `e-rechnung-zugferd`. Migration 0405 (`fin_rechnung_dateien.xml_sha256`, nullable; down `SELECT 1`).

| Bereich | Dateien                                                                                                                                                                                                                                                                                                                           |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared  | `eRechnung/eRechnungSchreiben.ts` (`eRechnungSchreiben`, `ERechnungQuelle`), `eRechnung/zugferdPdf.ts` (`zugferdEinbetten`, `zugferdAnhangLesen`, `zugferdXmlAuslesen`), `eRechnung/srgbIcc.ts`, `eRechnung/fixtures/rechnungQuellen.ts`, `rechnungen.ts` (`rechnungXmlSchluessel`, `datei.xml` im DTO), `finanzenDatenexport.ts` |
| API     | `eRechnung/rechnungZugferd.ts` (Abgleich), `eRechnung/schreiben.test.ts` (Schematron), `routes/finanzenRechnungen.ts`, `finanzenRechnungen.ts` (+ `.fake.ts`, Stellen-Prüfung BR-CO-26), `finanzarchiv.ts` (`anzeigeUrl` mit Dateiname), `finanzenDatenexportJob.ts`                                                              |
| Web     | `rechnung/pdf/rechnungPdfErzeugen.tsx` (einbetten), `pages/FinanzenRechnungDetailPage.tsx` (Kennzeichen, Downloads), `scripts/zugferd-pruefen.tsx`                                                                                                                                                                                |

Entscheidungen:

- **Storno:** Typ **381** (Gutschrift) mit **positiven** Mengen und Beträgen (= Original), BG-3 mit BT-25/26 auf das
  Original, BT-22 „Storno zu Rechnung …: <Begründung>“, keine `PaymentMeans`, BT-20 „Gutschrift, es ist keine Zahlung
  fällig.“ 384 wird nicht genutzt.
- **Einheiten:** Ware-Posten immer `C62` (Menge = Anzahl Gebinde), die Gebinde-Bezeichnung steht in BT-154. `XCS` bräuchte
  eine Zuordnung der freien Gebinde-Texte. Freie Posten nutzen ihren `einheitCode`, Pfandzeilen `C62`.
- **Preis:** BT-146 = Netto/Menge, wenn mit ≤ 4 Nachkommastellen exakt; sonst BT-149 Basismenge = Menge und BT-146 =
  Zeilennetto. So gilt Menge × Preis = Zeilennetto exakt (Mustang-Rechenprüfung).
- **Pfand** als eigene Zeile „Pfand <Text>“ direkt nach dem Posten. `einleitung` und `hinweis` → BT-22.
- **Verkäufer:** BT-30 = `verein.register`; Stellen verlangt USt-IdNr. oder Register (sonst BR-CO-26). Käufer-E-Mail
  (BT-49) gibt es im Snapshot nicht.
- **XML ins Archiv schreibt die API** beim Registrieren (geprüfte Bytes, `rechnungen/<sha256 des XML>.xml`), kein zweiter
  Upload aus dem Browser. Abweichung oder fehlender Anhang → 422, nichts registriert.
- Schematron-Unit-Tests: 9 Fälle ohne jeden Fund (BR-CO-10/15/17, BR-S-08, BR-24..26, BR-CO-04 ausdrücklich), Negativtest
  BR-CO-15.

Offen:

- Alte Rechnungen mit registriertem PDF bleiben ohne E-Rechnung (409 beim erneuten Registrieren, kein Nachrüsten).

## A3: Versand per Mail

- Absenderpostfach = `rechnungsmail` (E2), SMTP via `nodemailer`, nach dem Senden per IMAP APPEND in „Gesendet“.
- **Dialog „Rechnung senden“** auf der Rechnungsseite (Recht wie Stellen): An (vorbelegt mit der E-Mail des
  Empfängers bzw. Mitglieds, änderbar, mehrere erlaubt), CC (optional), Betreff und Nachricht aus der Vorlage mit
  Platzhaltern (`{nummer}`, `{betrag}`, `{faellig}`, `{empfaenger}`), frei änderbar, Anhang (fester ZUGFeRD-PDF, Name
  `Rechnung-<nummer>.pdf`), Vorschau, dann „Senden“. Nichts geht ohne diesen Dialog raus, kein automatischer Versand.
- **Protokoll** `fin_rechnung_versand` (nur INSERT): Rechnung, an, cc, betreff, text, gesendet_von, gesendet_am,
  Message-ID, Fehler. Detailseite zeigt den Verlauf; erneutes Senden erlaubt (neuer Eintrag).
- Download bleibt wie heute; „Als versendet markieren“ für den Fall, dass die Finanzer:in selbst verschickt.
- Hinweis im Dialog bei B2B-Empfänger ab 2028 ohne E-Mail: „E-Mail-Adresse fehlt“.

### A3: Umsetzungsentscheidungen (12/2026)

- **Branch** `e-rechnung-versand`, Migrationen **0406** (Tabelle `fin_rechnung_versand`) und **0407** (Index auf `rechnung_id`), je mit `down/`.
- **Secret `rechnungsmail`** bekommt optionale Felder mit Default, damit das bestehende dev-Secret gültig bleibt:
  `absenderName` (leer = Vereinsname aus den Einstellungen), `smtpHost` (Standard = `imapHost`), `smtpPort` (465),
  `smtpSecure` (true), `ordnerGesendet` (`Sent`; wird wie `Verarbeitet` gesucht bzw. angelegt).
- **Absender:** `From` ist immer die Postfach-Adresse (SMTP-Anmeldung, sonst lehnt netcup ab), Name = `absenderName` bzw.
  Vereinsname. Ist `rechnungEmail` gesetzt und anders, wird sie `Reply-To`.
- **Keine Umleitung (Entscheidung 21.12.2026):** Die Mail geht in jeder Umgebung (auch dev und lokal) an die eingegebenen
  An- und CC-Adressen. Eine zuvor gebaute Sperre außerhalb von prod (Umleitung auf das Postfach, `C4_ENV`, `umgebung`,
  `rechnungsversandZiel.ts`, `umgeleitet_an`, `umleitungAn`) ist auf Wunsch entfernt, um den Weg nach prod realistisch zu
  testen. Getestet wird nur mit eigenen Adressen (E2E und `browser-check`: nur `rechnungen-dev@c4-leipzig.de`, siehe `docs/e2e.md`).
- **Eigene Mails im Posteingang:** Jede Versand-Mail trägt `X-C4-Rechnungsversand: <Rechnungs-Id>`. Der Abruf-Job legt für
  solche Mails keinen Eintrag an und verschiebt sie nur nach `Verarbeitet` (gilt auch in prod, z. B. wenn das Postfach in CC
  steht oder die Mail an das eigene Postfach geht; sonst landet sie als Eingangsrechnung im Posteingang).
- **Protokoll `fin_rechnung_versand`** (nur INSERT): `id`, `rechnung_id`, `art` (`mail` | `manuell`), `an`, `cc` (kommagetrennt),
  `betreff`, `text`, `anhang_name`, `anhang_sha256`, `message_id`, `fehler`, `gesendet_von`, `gesendet_am`.
  Ein fehlgeschlagener SMTP-Versand wird mit `fehler` protokolliert. „Als versendet markieren“ = `art manuell` mit optionaler
  Notiz in `text`.
- **API** (`finanzen:buchen`, nur gestellte Rechnungen mit registriertem PDF, auch Stornorechnungen):
  `GET /finanzen/rechnungen/:id/versand` (Vorbelegung: `eingerichtet`, `absender`, `an` (E-Mail des externen Empfängers
  bzw. Cognito-E-Mail des Mitglieds, sonst leer + `emailFehlt`), `betreff`/`text` aus `rechnungVersandFuellen`, `anhangName`),
  `POST /finanzen/rechnungen/:id/versand` `{ an: string[] (1–10), cc: string[] (0–10), betreff, text }`
  (PDF aus dem Archiv, SMTP, danach IMAP APPEND in `ordnerGesendet` best effort; SMTP-Fehler → Protokoll mit `fehler`, 502),
  `POST /finanzen/rechnungen/:id/versand/manuell` `{ notiz? }`. Das Detail-DTO trägt `versand[]` (neueste zuerst).
- **Web:** `RechnungVersandDialog.tsx` (zwei Schritte: Bearbeiten → Vorschau → „Senden“), Adressen als `TagsInput`; Button
  „Per Mail senden“ und „Als versendet markieren“ auf der Detailseite; Abschnitt „Versand“ mit dem Verlauf. Desktop first.
- **Datenexport:** `rechnung_versand.csv` (Einträge mit `gesendet_am` im Zeitraum).
- **E2E:** Specs senden ausschließlich an die Postfach-Adresse `rechnungen-dev@c4-leipzig.de` (An und CC vorher leeren, in der Vorschau prüfen) und suchen die Mail per IMAP über den Betreff im Ordner
  `Sent` des dev-Postfachs und in `INBOX`/`Verarbeitet` (Helfer `packages/e2e/helfer/rechnungsmail.ts`).

## Stand der Umsetzung (A3, 12/2026)

Branch `e-rechnung-versand`, PR #172. Migrationen 0406 (`fin_rechnung_versand`) und 0407 (Index auf `rechnung_id`), je mit `down/`.
Am 19.12.2026 auf dev deployt (Migrationen 0406/0407). Seit der Feedback-Runde 1 Migrationen 0408–0410: das Versand-Protokoll wird
ohne die Spalte `umgeleitet_an` neu angelegt (DSQL kennt kein `DROP COLUMN`; `0408` löscht die Tabelle, `0409` legt sie neu an, `0410` den Index;
die dev-Einträge des Protokolls gehen dabei verloren).

| Bereich | Dateien                                                                                                                                                                                                                                                                                           |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared  | `rechnungen.ts` (Versand-DTOs und Eingabe-Schemas), `finanzenDatenexport.ts` (`rechnung_versand.csv`)                                                                                                                                                                                             |
| API     | `routes/finanzenRechnungen.ts` (Versand-Routen), `finanzenRechnungen.ts` (+ `.fake.ts`, Protokoll), `rechnungsmail.ts` (+ `.fake.ts`, `rechnungsmailTypen.ts`: SMTP, APPEND), `rechnungsmailJob.ts`, `rechnungsmailParsen.ts` (eigene Mails überspringen), `db/schema.ts`, `finanzarchivBytes.ts` |
| Web     | `RechnungVersandDialog.tsx`, `RechnungVersandManuellDialog.tsx`, `RechnungVersandListe.tsx`, `rechnungVersandLogik.ts`, `AdressenFeld.tsx`, `ModalFussleiste.tsx`, `finanzenDaten.ts`, `pages/FinanzenRechnungDetailPage.tsx`                                                                     |
| Infra   | `infra/modules/app/main.tf` (kein `C4_ENV` mehr für die Lambda; entfällt seit Feedback-Runde 1)                                                                                                                                                                                                   |

Feedback-Runde 1 (21.12.2026):

- Umleitung außerhalb von prod komplett entfernt (siehe „A3: Umsetzungsentscheidungen“): kein gelber Hinweis, kein Badge „umgeleitet (Test)“, `umgebung`/`C4_ENV` weg.
- Dialog: Button-Leiste fest unten (`ModalFussleiste`, sticky, Safe-Area, Buttons Größe `md`, Sendefehler in der Leiste); nur der Inhalt scrollt, in beiden Schritten.
- An/CC: Ursache der verzögerten Einträge: Mantine wertet `splitChars` nur im `keydown` (`event.key`) und beim Einfügen aus; Handytastaturen melden dort `Unidentified`/229, die Eingabe kommt nur als `input`-Event. Jetzt zerlegt `adressenUebernehmen` (`rechnungVersandLogik.ts`) den Text in `onSearchChange` (Trenner Komma, Semikolon, Leerzeichen, Zeilenumbruch; Rest bleibt im Feld), Enter ohne `key` über `onKeyDown` (`keyCode` 13); Duplikate fallen weg.
  Fix nach dem Browser-Check: Mantine ruft nach dem Hinzufügen eines Eintrags `onSearchChange('')`; der Handler setzte dabei die veraltete Liste zurück (Einfügen und echte Trenner-Tasten ergaben keine Chips). Die Liste wird jetzt nur gesetzt, wenn der Text einen Trenner enthielt. Die Logik steckt in der neuen Komponente `AdressenFeld.tsx` (An und CC gemeinsam, Test `AdressenFeld.test.tsx`).
- E2E: Rechnungsempfänger der Specs haben das dev-Postfach als E-Mail (`E2E_MAILADRESSE`), Regel in `docs/e2e.md`.

Abweichungen vom Plan:

- Platzhalter der Vorlage ist `{empfaenger}` (nicht `{name}`).
- Die Versand-Liste ist in allen Breiten eine Kartenliste (keine Tabelle).
- `Reply-To` kommt aus den aktuellen Einstellungen (`rechnungEmail`), sonst aus dem Snapshot der Rechnung.
- „Vorschau“ ist erst aktiv, wenn auch eine Nachricht eingetragen ist (nicht nur Adresse und Betreff).
- SMTP und IMAP-APPEND sind auf dev mit echtem Versand ohne Umleitung geprüft (21.12.2026, Rechnung 052-2026: Kopie in `Sent`, vom Abruf nach `Verarbeitet` verschoben).

Offen:

- Das Prod-Secret `rechnungsmail` braucht ggf. die SMTP-Felder (die Standards reichen bei netcup), siehe „Vor dem Start auf prod“.

## Stand der Umsetzung (Lücken, 12/2026)

Branch `e-rechnung-luecken`, PR #181, am 23.12.2026 auf dev deployt. Keine Migrationen. `pnpm e2e` gegen dev grün (350, 1 fremder
Flaky in `protokoll-suche.spec.ts`, Wiederholung grün); Mustang-CLI 2.27.0: Test-PDFs mit Einzeldatum und mit Zeitraum PDF/A-3b konform,
XML valid, ohne Warnung; Browser-Check auf dev (Mitglieder-Ansicht am Telefon, Käuferreferenz, Regeltexte) ohne Befund.

- **Datenexport:** `rechnungen.csv` hat zusätzlich `empfaenger_strasse`, `empfaenger_plz`, `empfaenger_ort`, `empfaenger_land`
  und `empfaenger_kaeuferreferenz` (Snapshot aus `fin_rechnungen`), `rechnungsposten.csv` `einheit_code`. `index.xml` und
  `beschreibung.txt` entstehen aus `DATENEXPORT_TABELLEN` und enthalten die Spalten damit automatisch.
- **Empfänger-Auswahl:** `RechnungEmpfaengerFeld` zeigt unter der Anschrift die Käuferreferenz.
- **Schematron-Meldungen:** deutscher Kurztext je Regel-ID (`packages/shared/src/eRechnung/eRechnungRegeln.ts`, `regelText`),
  darunter klein die Originalmeldung mit Regel-ID, nicht mehr eingeklappt; unbekannte Regeln zeigen nur die Originalmeldung.
  Gespeichert wird weiter der Originaltext, alte Prüfergebnisse bekommen die Texte damit auch. BR-DE-Regeln (XRechnung) stehen
  nicht drin: unser Regelwerk ist das CEN-EN16931-Schematron, es meldet sie nie.
- **Mitglieder:** `MeinBelegPage` zeigt bei einer eingereichten E-Rechnung die `ERechnungAnsicht` (nur lesend);
  `EinreichungDetailDto` trägt `eRechnung` und `eRechnungPruefung`.
- **Kopieren eines Entwurfs:** übernimmt bewusst keine E-Rechnung-Daten (`fremdNummer`, `eRechnungPosition`, `privat`). Eine Kopie
  ist die Vorlage für einen neuen Einkauf mit neuer Rechnung; Rechnungsnummer und Positionsbezüge der alten Rechnung würden sofort
  eine Dublette (`nummer_doppelt`) derselben Rechnung erzeugen.
- **Leistungsdatum im XML:** `ApplicableHeaderTradeDelivery` ist nie mehr leer: ohne Zeitraum BT-72 = Leistungsdatum, mit
  Zeitraum BT-72 = Ende des Zeitraums (Leistungszeitpunkt = Vollendung) plus BG-14 `BillingSpecifiedPeriod`. Damit entfällt die
  Mustang-Warnung PEPPOL-EN16931-R008. Registrierte Rechnungen bleiben unverändert (fester Snapshot, kein erneuter Abgleich).
- **Erledigt (in E3):** Am Telefon war im Alert „Rechnungssteller nicht gefunden“ (`BelegERechnung`) der Button
  „Rechnungssteller … anlegen“ abgeschnitten; seit E3 brechen Text und Button um (siehe „Stand der Umsetzung (E3)“).
- **Feedback (12/2026): archivierter Rechnungssteller.** Ein archivierter Rechnungssteller wurde nicht erkannt („nicht gefunden“, Anlegen
  scheiterte mit „gibt es schon“). Jetzt findet `rechnungsstellerFinden` archivierte nachrangig, `e-rechnung-lesen` liefert
  `archivierterRechnungssteller`, `BelegERechnung` bietet „Archivierung aufheben“; das Anlegen mit archiviertem Namen antwortet 409 mit der ID
  (`RechnungsstellerArchiviert`). E2E: `e-rechnung.spec.ts`.

## Vor dem Start auf prod

Sache des Vorstands, nicht einer Umsetzungs-Session:

- [ ] Postfach `rechnung@c4-leipzig.de` und Secret-Abschnitt `rechnungsmail` in `c4-prod-secrets` (`adresse`, `benutzer`,
      `passwort`, `imapHost`; optional `imapPort`, `imapTls`, `ordnerEingang`, `ordnerVerarbeitet`, SMTP-Felder; die Standards
      reichen bei netcup).
- [ ] Rechnungs-Einstellungen auf prod pflegen: Anschrift, Ansprechpartner:in, USt-IdNr. oder Registereintrag.
- [ ] Lieferanten informieren: E-Rechnungen an `rechnung@c4-leipzig.de`.
- [ ] Prod-Release (Tag `v*`, Freigabe im Environment `prod`).

## Nachtest mit echter Metro-E-Rechnung

E3 ist bisher nur mit selbst gebauten XML-Dateien getestet, darunter eine aus der Metro-Papierrechnung vom 16.12.2026 nachgebaute
(Kartons als `XCT`, Mengenrabatt als Positionsnachlass, Zahlung per girocard als Vorauszahlung, kein Pfand). Wie Metro die E-Rechnung
wirklich aufbaut, wissen wir erst mit der ersten echten (Pflicht ab 01.01.2027). Mit ihr prüfen:

- [ ] Datei kommt an (Upload und Postfach), Format, Profil und Prüfergebnis.
- [ ] Rechnungssteller wird erkannt (USt-IdNr.), Zahlbetrag bei Kartenzahlung (Vorauszahlung, 0,00 € offen).
- [ ] Schlüssel der Positionen: Artikelnummer (BT-155) und GTIN (BT-157) vorhanden und je Kauf stabil, sonst greift nur der Text.
- [ ] Mengeneinheit (Karton, Flasche, kg): passt ein Gebinde der Ware dazu, sonst Gebinde an der Ware ergänzen?
- [ ] Rabatte: als Positionsnachlass (BG-27), im Preis (BT-147) oder als Dokument-Nachlass (BG-20); ob BG-20 je Zuordnung etwas braucht.
- [ ] Pfand: als eigene Position (dann Leergut-Posten) oder gar nicht; darf nicht doppelt zählen.
- [ ] Zuordnung merken, zweite Rechnung vorbelegt, Buchung stimmt mit dem Rechnungsbetrag überein.

Abweichungen gehen als Fix in den Code und hier in den Plan.

## Spikes (vor bzw. am Anfang der jeweiligen Phase)

- **Spike V (Validierung, vor E1-Ende):** CEN-EN16931-Schematron (CII und UBL) mit `xslt3` zu SEF kompilieren
  (Build-Schritt, SEF ins Repo), in der Lambda mit `saxon-js` ausführen. Messen: Laufzeit, Bundle-Größe, Kaltstart.
  Erfolg → `eRechnungPruefen` ruft zusätzlich Schematron, Meldungen mit Regel-ID. Misserfolg → nur eigene Prüfung.

  ### Ergebnis Spike V (12/2026)

  **Erfolg, Schematron läuft in Node.** Getestet mit Release `validation-1.3.17` (CII/UBL-XSLT), `xslt3` 2.7.0, `saxon-js` 2.7.0, Node 26 (lokal, Mac).
  - Kompilieren (`xslt3 -nogo -relocate:on -ns:##html5`) klappt ohne Fehler. SEF roh/gzip: CII 5,0 MB / 143 KB, UBL 6,8 MB / 161 KB.
  - Beispiele (CII 1/3, UBL tc434-1/guide-1) liefern 0 `failed-assert`. Kaputte Summen (GrandTotal bzw. PayableAmount) liefern `fatal BR-CO-15`/`BR-CO-16` mit `svrl:text`. `@id`, `@flag`, `svrl:text` reichen für die Meldungen.
  - Laufzeit: `require('saxon-js')` ~100 ms, SEF `JSON.parse` ~26 ms, erster Lauf ~130 ms (UBL) bzw. ~130 ms (CII), Folgeläufe 10-70 ms, 111-KB-Rechnung ~19 ms. Kaltstart gesamt ca. 0,25 s je Syntax. RSS nach beiden SEF ca. 290 MB (Heap ~90 MB): Lambda hat 512 MB (`infra/modules/app/main.tf`), das trägt, wegen RSS-Grenze aber SEF nur bei Bedarf laden (je Syntax lazy) und evtl. auf 1024 MB erhöhen.
  - Größe: `saxon-js` 2,3 MB (eine Datei `SaxonJS2N.js`). Zip-Beitrag insgesamt unter 2 MB, weit unter 50/250 MB.
  - **Bündeln:** `saxon-js` darf NICHT in das esbuild-Bundle (`packages/api/scripts/build.mjs`, `minify: true`): minifiziert und unminifiziert ergibt `ReferenceError: abstractNode is not defined`. Mit `external: ['saxon-js']` läuft es. Dann muss `saxon-js` als `node_modules/saxon-js` neben `dist/lambda/index.mjs` liegen (Build-Skript kopiert die eine Datei samt `package.json`, Terraform zippt `dist/lambda` bereits). Die SEF als JSON-Import (`with {type:'json'}`) lassen sich dagegen mitbündeln (+~0,6 MB gzip).
  - **Lizenzen:** Regeln/XSLT: EUPL 1.2 (Repo-LICENSE), Weitergabe der kompilierten SEF zulässig, Lizenzhinweis und Quelle (Release-Tag) in einer `README`/`NOTICE` neben den SEF. `saxon-js`/`xslt3`: Saxonica-Binärlizenz (Weitergabe in Binärform als Teil einer Anwendung erlaubt, wenn Copyright-Hinweis und Disclaimer beiliegen; kein Reverse Engineering; kein Bereitstellen der Software selbst auf einer Seite zum Download). Für unsere Nutzung (Lambda führt aus) unkritisch, `LICENSE.txt` von saxon-js im Lambda-Zip mitliefern. Kein Copyleft.
  - **Vorschlag Integration:** SEF unter `packages/api/src/eRechnung/schematron/{cii,ubl}.sef.json` (eingecheckt, ~12 MB roh, im Git evtl. Diff-Rauschen, daher selten neu) plus `NOTICE.md`. Skript `packages/api/scripts/schematron.mjs` (`pnpm --filter @c4/api schematron:build -- <release-tag>`): lädt Release-ZIPs, ruft `xslt3` (devDependency) auf, schreibt SEF. Lambda: `import cii from './schematron/cii.sef.json' with {type:'json'}` per dynamischem `import()` (lazy, je Syntax), `SaxonJS.transform({stylesheetInternal, sourceText, destination:'serialized'}, 'async')`, SVRL per XML-Parser auswerten (`failed-assert`: id, flag, text). Modulweit cachen. `fatal` = Fehler, `warning` = Hinweis.
  - Offen: Ergebnis im echten Lambda-Kaltstart (arm64, 512 MB) einmalig messen; Verhalten bei Preprocessing von KoSIT-Zusatzregeln (XRechnung-Schematron) ist nicht Teil des Spikes.

- **Spike Z (PDF/A-3, Anfang A2):** react-pdf-Ausgabe + `pdf-lib`-Nachbearbeitung gegen veraPDF und einen
  ZUGFeRD-Validator (z. B. Mustang-CLI lokal). Scheitert PDF/A-3: PDF serverseitig mit react-pdf in Node erzeugen und
  dort nachbearbeiten (Komponente dann nach `shared`). Ein Fallback auf reines XML ist laut Entscheidung nicht gewollt.

  ### Ergebnis Spike Z (12/2026)

  **Erfolg, der geplante Weg hält** (react-pdf im Browser + `pdf-lib`, kein serverseitiges Rendern). Geprüft mit
  Mustang-CLI 2.27.0 (`--action validate`, enthält veraPDF): PDF/A-3b `isCompliant=true` (146 Regeln, 0 Fehler),
  XML `valid` (EN16931-Schematron, 0 Fehler), auch mit dem echten XML aus `eRechnungSchreiben`.
  - react-pdf-Ausgabe brauchte keine Reparatur: Schriften (Noto Sans, eingebettet), Logo-PNG mit Alpha, Farbräume
    waren schon konform, sobald der OutputIntent da ist.
  - Nachbearbeitung (`zugferdPdf.ts`): XMP (unkomprimiert, `pdfaid` 3/B, Dublin Core, Factur-X-Extension-Schema mit
    `fx:DocumentType/DocumentFileName/Version/ConformanceLevel`), Info-Dictionary passend zum XMP (Creator, Author,
    Subject, Keywords entfernt), Anhang `factur-x.xml` (`text/xml`, `/AFRelationship /Alternative`, `/AF` im Katalog
    nach `flush()`), OutputIntent `GTS_PDFA1` mit sRGB-ICC (`srgbIcc.ts`, CC0, saucecontrol/Compact-ICC-Profiles),
    Trailer-`/ID`, Speichern ohne Objekt-Streams.
  - Erneut prüfen: `cd packages/web && ../api/node_modules/.bin/tsx scripts/zugferd-pruefen.tsx <out.pdf>`, dann
    `java -jar Mustang-CLI-*.jar --action validate --source <out.pdf> --no-notices`. Validatoren laufen nur lokal.

## Reihenfolge und Sessions

1. **E1 + Spike V** (eine Session, Januar 2027): Shared-Modul lesen/prüfen, Upload, Vorbelegung, Ansicht.
2. **E2** (eine Session, Q1 2027): Postfach, Job, Prüfliste, Push. Voraussetzung: Postfach + Secret eingerichtet.
   **E3** (eigene Session nach dem Merge von E1): Positions-Zuordnung (Ware oder Kategorie).
3. **A1 + A2 + Spike Z** (eine Session, Q2 2027): Stammdaten, XML, ZUGFeRD, Abgleich.
4. **A3** (eine Session, Q2/Q3 2027): Versand-Dialog und Protokoll.
5. Ab Herbst 2027 Probelauf: echte ZUGFeRD-Rechnungen an zwei, drei Geschäftspartner, Rückmeldung einholen, bevor es
   ab 01.01.2028 Pflicht wird.

Je Session: Phasen-`implementer`, danach `tester` (`pnpm e2e`), `browser-check` für neue Flows mit `Prüfablauf`
(Upload E-Rechnung, Posteingang verwerfen/übernehmen, Rechnung senden: alle mit Spec). Migrationen ab der dann
nächsten freien Nummer (heute 0356), je Statement eine Datei plus `down/`.

Docs je Phase: `docs/finanzen.md` (Belege, Rechnungen, Verfahrensdokumentation), `docs/ui-bausteine.md`
(`ERechnungAnsicht`, Versand-Dialog), `docs/benachrichtigungen.md` (neue Push-Art), `docs/plans/finanzen.md`
(Tabelle „Stand“: neue Zeile E-Rechnung), `docs/README.md` unverändert (Teil von Finanzen).

## Geklärt (12/2026)

- Umsatz 2026 unter 800.000 €: 2027 sind Ausgangsrechnungen als PDF noch erlaubt, Pflicht ab 01.01.2028.
- Keine steuerfreien Ausgangsposten: Steuerkategorie nur `S` (19 %/7 %), 0 % wird beim Stellen abgelehnt.
- Privateinkäufe: vorerst nur Verwerfen mit Grund; eine Forderung an das Mitglied kann später dazukommen.
- **Verworfene Eingänge festhalten:** Eine an den Verein adressierte Rechnung ist ein empfangener Geschäftsbrief
  (§ 147 AO), auch wenn sie privat ist. Daher: Datei und Roh-Mail liegen im Object-Lock-Archiv; das Verwerfen ist ein
  unveränderlicher Eintrag (`fin_beleg_eingang_entscheidungen`, nur INSERT: Entwurf, Entscheidung, Grund, von, am,
  Datei-Hash) und steht im Datenexport. Ein verworfener Eingang lässt sich nicht still zurückholen, nur über einen
  neuen Eintrag „wieder geöffnet“ mit Begründung. Die Monats-Festschreibung warnt, solange der Posteingang des Monats
  offene Einträge hat.
- **Gemischte Metro-Rechnung** (privat und Verein in einem Einkauf): Eine E-Rechnung bildet genau einen Kassenvorgang
  ab, ZUGFeRD trennt nichts. Empfehlung: an der Kasse **getrennt bezahlen**, dann kommen zwei Rechnungen und die private
  wird verworfen. Für den Fall, dass es doch gemischt ankommt, gibt es eine **Teilübernahme** (E1): Im Entwurf aus einer
  E-Rechnung lässt sich jede Position als „privat“ markieren (optional mit Mitglied). Private Positionen werden nicht
  zu Belegposten (keine Vorsteuer, kein Aufwand); der Beleg trägt den Vermerk „Teilbeleg, Privatanteil x €“ mit der
  Liste der Positionen, das Original hängt unverändert dran. Bezahlweg:
  Beide Wege gehören zu E1 (heute legen immer Mitglieder aus, künftig zahlt evtl. das Vereinskonto):
  - Mitglied hat an der Kasse alles bezahlt → Zahlweg Auslage, erstattet wird nur der Vereinsanteil.
  - Verein hat alles bezahlt (Bank/Bar) → der Privatanteil wird als Posten auf das neue Konto „Forderungen an
    Mitglieder“ (neutral, ohne USt) gebucht, damit die Summe dem Zahlbetrag entspricht. Ausgleich bucht die
    Finanzer:in vorerst frei; eine Forderungsverwaltung kommt später.

## Pflege (jährlich, ab Januar 2027)

ZUGFeRD/Factur-X erscheint etwa halbjährlich (2.4 12/2025, 2.5 06/2026, laut FNFE 2.6 12/2026), jeweils
rückwärtskompatibel; geändert werden meist Codelisten, Prüfregeln und optionale Felder. Unser Ausgang nutzt nur einen kleinen
Teil (Typ 380/381, Kategorie `S`, wenige Einheiten), das bleibt gültig. Einmal im Jahr (Januar):

1. Prüfregeln aktualisieren: neues Release in `RELEASE` von `packages/api/scripts/schematron.mjs`, Skript ausführen,
   `NOTICE.md` nachtragen, Tests, PR.
2. Eine neu gestellte Rechnung mit Mustang prüfen (PDF/A-3b, EN 16931).
3. Prüfen, ob EN 16931-1:2026 (ViDA) bzw. eine neue ZUGFeRD-Hauptversion verbindlich wird; dann eigene Phase planen.

Der Ablauf steht auch in `docs/finanzen.md` („Verfahrensdokumentation“).

## Später

- Forderungen an Mitglieder verwalten (Privatanteile, Ausgleich, Mahnung).
- IBAN/Fälligkeit aus Eingangsrechnungen für Überweisungen (mit Scheibe 6, Konto).
- XRechnung-CIUS und Portal-Versand an Behörden, falls das häufiger wird.
- Umstellung auf XRechnung 4.0 / EN 16931-1:2026, sobald final.
- **Getrenntes Postfach für den Rechnungsausgang** (besprochen 12/2026, bewusst zurückgestellt: bei wenigen Ausgangsrechnungen im
  Jahr akzeptabel). Heute senden wir aus dem Eingangs-Postfach `rechnungsmail`. Antworten auf eine Rechnung landen dort, sofern
  `rechnungEmail` nicht als Reply-To woanders hinzeigt. Der Abruf-Job macht daraus normale Posteingang-Einträge: ohne Anhang
  einen Eintrag ohne Datei, der verworfen wird („Geschäftsbrief (kein Beleg)“). Schickt jemand unser PDF zurück, entsteht ein
  Eintrag mit unserer eigenen Rechnung, den die Dublettenprüfung nicht erkennt. Verbesserung:
  - Eigener Secret-Abschnitt `rechnungsausgang` mit eigenem Postfach (z. B. `rechnungsversand@c4-leipzig.de`, dev
    `rechnungsversand-dev@…`) mit SMTP- und IMAP-Zugang. `rechnungsmail` bleibt reiner Eingang, die SMTP-Felder dort entfallen.
  - Antworten wie bei der Party-Mail abrufen und der Rechnung zuordnen: zuerst über `In-Reply-To`/`References` gegen
    `fin_rechnung_versand.message_id`, sonst über eine bekannte Rechnungsnummer im Betreff. Die Antworten erscheinen im Verlauf
    auf der Rechnungsseite, die Roh-Mail liegt im Archiv, und es gibt einen Push an `finanzen:buchen`.
  - Offen: Umgang mit nicht zuordenbaren Mails (Liste mit Zuordnen oder im Postfach lassen) und ob man aus der App
    zurückschreiben kann.

## Quellen

- [BMF-FAQ E-Rechnung](https://www.bundesfinanzministerium.de/Content/DE/FAQ/e-rechnung.html)
- [IHK Köln: BMF-Schreiben vom 15.10.2025](https://www.ihk.de/koeln/hauptnavigation/recht-steuern/steuern/bmf-schreiben-zur-e-rechnung-vom-15-10-2025-6774012)
- [KPMG: zweites BMF-Schreiben](https://kpmg.com/de/de/home/themen/2025/10/bmf-ust-e-rechnung-neu.html)
- [DIHK: 2027 endet die Übergangsfrist für größere Betriebe](https://www.dihk.de/de/serviceportal/fuer-gewerbetreibende-unternehmer/recht-regeln-und-sicherheit/e-rechnung-2027-endet-fuer-groessere-betriebe-die-allgemeine-uebergangsfrist--194590)
- [IWW: E-Rechnung im Verein](https://www.iww.de/vb/vereinsmanagement/rechnungslegung-die-e-rechnung-im-verein-faq-der-finanzverwaltung-geht-auf-besonderheiten-ein-f164126)
- [VIBSS FAQ Vereine](https://bsb.vibss.de/vereinsmanagement/steuern/elektronische-rechnung/faq?type=123)
- [Lexware: Ausnahmen (Kleinbetrag 250 €)](https://www.lexware.de/wissen/faktura-warenwirtschaft/e-rechnung-ausnahmen/)
- [XRechnung 4.0 Pre-Release](https://www.vatupdate.com/2026/10/04/kosit-releases-xrechnung-4-0-pre-release-with-major-billing-updates/)

## Prüfabläufe

### E-Rechnung hochladen, Teilübernahme (privat) und buchen

Route: /finanzen/belege/neu · Breite: Desktop (Telefon nur für Layout) · Spec: e-rechnung.spec.ts
Vorbedingung: Testuser2 (Admin) angemeldet; Testuser3 und Testuser4 existieren; Rechnungssteller „Großhandel Muster GmbH“ existiert noch nicht (sonst entfällt Schritt 3 und er ist vorgewählt); keine gebuchte Rechnung RE-2026-04711 (sonst Dublettenwarnung); Bank-Kontostand ggf. negativ, dann Bestätigungs-Checkbox im Dialog; Testdatei `cii-en16931-grosshandel.xml` (CII, 4 Positionen, Treuerabatt 5,00).

1. Seite /finanzen/belege/neu öffnen; Datei-Input (Button „Datei wählen“) = `cii-en16931-grosshandel.xml`
2. Warten bis Weiterleitung auf /finanzen/belege/entwurf/<id>
3. Klick Button „Rechnungssteller „Großhandel Muster GmbH“ anlegen“
4. Kombobox „Kategorie, Kategorien, Zeile 1“ = „Einkauf“; Zeile 2 = „Getränke“; Zeile 3, 4 und 5 = „Einkauf“ (Zeile 5 ist „Treuerabatt“, nach dem Privat-Schalten Zeile 4 mit unveränderter Kategorie)
5. Schalter „Rechnung enthält private Positionen“ einschalten, dann Schalter „Position 3 ist privat“ einschalten
6. Kombobox „Zahlweg wählen“ = „Auslage eines Mitglieds“; Kombobox „Mitglied suchen“ = „Testuser3 (Testuser Drei)“
7. Kombobox „Zahlweg wählen“ = „Bank“
8. Kombobox „Mitglied suchen (optional)“ (Label „Mitglied (Privatanteil)“) = „Testuser4 (Testuser Vierr)“
9. Schalter „Position 3 ist privat“ ausschalten, dann wieder einschalten; Kombobox „Mitglied suchen (optional)“ erneut = „Testuser4 (Testuser Vierr)“
10. Klick Button „Prüfen und buchen“
11. Im Dialog „Beleg prüfen und buchen“ falls vorhanden Checkbox „Der Kontostand von „Bank (Fyrst)“ wäre danach negativ (…)“ anhaken; Checkbox „Weiteren Beleg erfassen“ abwählen; Klick Button „Buchen“
12. Auf der Belegseite prüfen; Link „Nr. <n>“ (Buchung) öffnen
13. /finanzen/belege/neu erneut, gleiche Datei hochladen
    Erwartet:

- Nach 1/2: Block „E-Rechnung“ mit Meldung „E-Rechnung geprüft: keine Auffälligkeiten“, Rechnungsnummer „RE-2026-04711“, Belegdatum 03.12.2026, Modus „Netto“, „Posten: 199,46 € · Belegsumme: 199,46 € · Differenz: 0,00 €“, Hinweis „Rechnungssteller nicht gefunden“ mit Button.
- Nach 3: Feld „Rechnungssteller“ = „Großhandel Muster GmbH“, Hinweis weg.
- Nach 5: vor dem Einschalten gibt es keine Spalte „privat“ und keine Schalter „Position n ist privat“, danach je Position einen; Zeile „Wiener Würstchen“ aus den Posten verschwunden, Text „Privatanteil 36,07 €“ und „Teilbeleg: 1 Position ist privat und wird nicht als Posten gebucht (netto 33,71 €, Steuer 2,36 €)“, „Posten: 163,39 € · Privatanteil: 36,07 € · Belegsumme: 199,46 € · Differenz: 0,00 €“.
- Nach 6: Hinweis „Erstattet wird nur der Vereinsanteil (163,39 €).“
- Nach 7: Hinweis „Der Privatanteil wird auf „Forderungen an Mitglieder“ gebucht.“
- Nach 9: Zeile „Wiener Würstchen“ wieder da (ausgeschaltet), beim Einschalten wieder weg; Mitglied (Privatanteil) nach Wiedereinschalten leer.
- Dialog: „Rechnungsnummer: RE-2026-04711“, „Zahlweg: Bank, bezahlt am 03.12.2026“, „Teilbeleg, Privatanteil 36,07 €“, „Für Testuser4“, Summe 163,39 €.
- Belegseite: Beleg „B-2026-0026“ (Nummer fortlaufend), „Teilbeleg, Privatanteil 36,07 €“, „3. Wiener Würstchen, 33,71 € netto“, „Privatanteil für Testuser4“ (Testuser4 fett, Statusfarbe, Link auf /mitglieder/Testuser4), Block „E-Rechnung“, Meldung „E-Rechnung geprüft: keine Auffälligkeiten“; Steuertabelle „Summe (Vereinsanteil)“ 163,39 €, „Privatanteil“ 36,07 €, „Rechnungsbetrag“ 199,46 €.
- Buchung: Zeile „Forderungen an Mitglieder – Zugang – 36,07 €“, „Bank (Fyrst) – Abgang – 199,46 €“, Volumen 199,46 €.
- Nach 13: Warnungen „Diese Datei gibt es schon“ und „Mögliche Dublette“ mit Link „B-2026-0026“ auf den gebuchten Beleg; danach Entwurf per „Entwurf verwerfen“ (Dialog „Entwurf verwerfen?“, Button „Verwerfen“) löschen, Rücksprung auf /finanzen/belege.

### Privat-Schalter am Telefon (Layout)

Route: /finanzen/belege/entwurf/<id> (mit hochgeladener E-Rechnung) · Breite: Telefon 375 · Spec: nein (reine Anzeige, vom Layout-Smoke-Test abgedeckt)

1. Auf dem Entwurf mit E-Rechnung: zuerst Schalter „Rechnung enthält private Positionen“ einschalten; dann je Position ein Schalter „Position n ist privat“ (Karte), vorher keiner. Erwartet: kein horizontales Scrollen (scrollWidth 375), Zeile ≥42 px hoch.

### E-Rechnung hochladen (ZUGFeRD-PDF)

Route: /finanzen/belege/neu · Breite: Desktop · Spec: e-rechnung.spec.ts
Vorbedingung: Beleg B-2026-0026 (RE-2026-04711, Großhandel Muster GmbH) existiert; Datei `zugferd-grosshandel.pdf` (mit pdf-lib aus `cii-en16931-grosshandel` erzeugt, Anhang `factur-x.xml`)

1. Datei „zugferd-grosshandel.pdf“ in das Datei-Input von „Datei wählen“ laden
2. Warten, bis die URL /finanzen/belege/entwurf/<id> lautet
   Erwartet: „Vorschau einblenden“ zeigt die PDF; Block „E-Rechnung“ mit Rechnungsnummer RE-2026-04711 und „E-Rechnung geprüft: keine Auffälligkeiten“; Belegdatum 03.12.2026, Netto, Belegsumme 199,46, „Differenz 0,00 €“; Rechnungssteller „Großhandel Muster GmbH“ gewählt; Kategorie „Einkauf“ an den Posten (aus dem letzten Beleg); Alert „Mögliche Dublette“ mit Link B-2026-0026
3. Klick „Entwurf verwerfen“, dann Klick „Verwerfen“ im Dialog „Entwurf verwerfen?“
   Erwartet: zurück auf /finanzen/belege

### E-Rechnung mit Rechenfehler (CII)

Route: /finanzen/belege/neu · Breite: Desktop · Spec: e-rechnung.spec.ts
Vorbedingung: Beleg B-2026-0026 existiert; Datei cii-falsche-summe.xml

1. Datei „cii-falsche-summe.xml“ in das Datei-Input laden
   Erwartet: Alert „Mögliche Dublette“; gelber Alert „E-Rechnung geprüft: Hinweise“ mit der Zeile „Gültige E-Rechnung. Die Abweichungen unten verhindern den Vorsteuerabzug nicht; Rechenfehler am besten beim Lieferanten korrigieren lassen.“ (statt „Keine gültige E-Rechnung…“); Text „Netto plus USt ergibt 199,46 €, die Rechnung nennt 205,46 € als Gesamtbetrag mit USt.“; Button „Prüfen und buchen“ aktiv; Button „Vorschau einblenden“ deaktiviert, keine Vorschau eingeblendet
2. Klick „Details der Prüfung (1)“
   Erwartet: Text „Regelverstoß BR-CO-15“
3. Klick „Entwurf verwerfen“, Klick „Verwerfen“

### E-Rechnung mit fehlender Steuernummer (rot)

Route: /finanzen/belege/neu · Breite: Desktop · Spec: e-rechnung.spec.ts
Vorbedingung: Datei 11-fehler-ohne-ustid.xml aus den Beispieldateien (Verkäufer ohne USt-IdNr. und Steuernummer)

1. Datei „11-fehler-ohne-ustid.xml“ in das Datei-Input laden
   Erwartet: roter Alert „Keine gültige E-Rechnung, beim Lieferanten neu anfordern. Buchen bleibt möglich, das Vorsteuer-Risiko trägst du.“; Text „Die USt-IdNr. oder Steuernummer des Verkäufers fehlt.“
2. Klick „Entwurf verwerfen“, Klick „Verwerfen“

### E-Rechnung XRechnung (UBL) mit neuem Rechnungssteller

Route: /finanzen/belege/neu · Breite: Desktop · Spec: e-rechnung.spec.ts
Vorbedingung: Datei ubl-xrechnung-rechnung.xml; „Druckerei Muster GmbH“ (DE987654321) nicht angelegt

1. Datei „ubl-xrechnung-rechnung.xml“ in das Datei-Input laden
   Erwartet: Alert „E-Rechnung geprüft: keine Auffälligkeiten“; Hinweis „Rechnungssteller nicht gefunden“ mit Button „Rechnungssteller „Druckerei Muster GmbH“ anlegen“; Feld „Rechnungsnummer“ = 2026-1188; Feld „Belegsumme (brutto)“ = 133,28; „Posten: 133,28 € · Belegsumme: 133,28 € · Differenz: 0,00 €“; Ansicht zeigt „XRECHNUNG“, „USt-IdNr.: DE987654321“, „Steuernummer: 232/123/45678“
2. Klick „Entwurf verwerfen“, Klick „Verwerfen“

### Rechnungssteller Steuernummer bearbeiten

Route: /finanzen/rechnungssteller · Breite: Desktop · Spec: e-rechnung.spec.ts
Vorbedingung: Rechnungssteller „Großhandel Muster GmbH“ mit USt-IdNr. DE123456789, ohne Steuernummer

1. Klick Button „Großhandel Muster GmbH bearbeiten“ (Inline-Formular mit „Name“, „USt-IdNr.“, „Steuernummer“)
2. Feld „Steuernummer“ = „E2E 123/456/78901“
3. Klick Button „Speichern“
   Erwartet: Zeile zeigt „USt-IdNr. DE123456789 · Steuernr. E2E 123/456/78901“
4. Klick „Großhandel Muster GmbH bearbeiten“, Feld „Steuernummer“ leeren, Klick „Speichern“
   Erwartet: Zeile zeigt nur noch „USt-IdNr. DE123456789“

### Beleg-Ansicht Teilbeleg (nur Anzeige)

Route: /finanzen/belege/<id von B-2026-0026> · Breite: Desktop · Spec: nein (reine Anzeige)
Erwartet: „Summe (Vereinsanteil)“ 163,39 €, „Privatanteil“ 36,07 €, „Rechnungsbetrag“ 199,46 €

### E-Rechnung mit Pfand und Leergut

Route: /finanzen/belege/neu · Breite: Desktop · Spec: e-rechnung.spec.ts
Vorbedingung: Datei 15-grosshandel-pfand-leergut.xml aus den Beispieldateien (`e-rechnung-beispiele`, als Fixture `cii-pfand-leergut`)

1. Datei „15-grosshandel-pfand-leergut.xml“ in das Datei-Input laden
   Erwartet: Entwurf mit Hinweis „4 Positionen als Pfand/Leergut erkannt …“; Tabelle Leergut mit 4 Zeilen (zwei mit negativer Anzahl: „Pfand Kasten …“ −4, „Pfand Milchflasche“ −10), Tabelle Kategorien mit 3 Zeilen; Differenz 0,00 €
2. Schalter „Position 2 ist privat“ einschalten
   Erwartet: Leergut-Zeile „Pfand Kasten …“ verschwindet
3. Schalter „Position 2 ist privat“ ausschalten
   Erwartet: die Zeile „Pfand Kasten …“ kommt zurück
4. Klick „Entwurf verwerfen“, Klick „Verwerfen“

### Posteingang: Eingang übernehmen und buchen

Route: /finanzen/belege?reiter=posteingang · Breite: Desktop · Spec: posteingang.spec.ts
Vorbedingung: Testuser2 (Admin) angemeldet; Postfach eingerichtet; ein offener Eingang „E2E Rechnung“ mit PDF-Anhang (Mail-Betreff mit Präfix `E2E`), Datei noch kein Entwurf und kein Beleg.

1. /finanzen/belege?reiter=posteingang öffnen, Umschalter „Offen“ (Umschalter: Offen / Übernommen / Gebucht / Verworfen)
2. Eintrag „E2E Rechnung“ öffnen (Detailseite /finanzen/posteingang/<id>)
3. Mail-Kopf, Anhänge und Dateivorschau prüfen
4. Klick Button „Übernehmen“
5. Auf dem Entwurf Kategorie, Zahlweg und Beträge setzen, „Prüfen und buchen“, im Dialog „Buchen“
   Erwartet:

- Nach 1: Der Eintrag steht in der Liste, der Reiter „Posteingang“ trägt den Zähler der offenen Eingänge.
- Nach 3: Absender, Betreff und Mailtext stehen da; der PDF-Anhang ist als „verwertet“ markiert; „Original-Mail (.eml)“ ist ladbar.
- Nach 4: Weiterleitung auf /finanzen/belege/entwurf/<id>; der Eintrag fehlt in „Offen“, der Zähler sinkt um 1.
- Nach 5: Beleg gebucht; „Im Posteingang verwerfen“ statt „Entwurf löschen“ war auf der Entwurf-Seite sichtbar; der Mail-Eingang bleibt erhalten (nicht löschbar).
- Festschreibung: Der Hinweis „Rechnung im Posteingang … noch nicht geprüft“ erscheint nur, solange offene Eingänge im Monat liegen.

### Posteingang: Eingang verwerfen (Privateinkauf) und wieder öffnen

Route: /finanzen/posteingang/<id> · Breite: Desktop · Spec: posteingang.spec.ts
Vorbedingung: Testuser2 (Admin) angemeldet; ein offener Eingang „E2E Privat“.

1. Eingang auf /finanzen/posteingang/<id> öffnen, Klick Button „Verwerfen“
2. Im Dialog Button „Privateinkauf“ (Schnellwahl) klicken; das Textfeld enthält den Grund; Klick „Verwerfen“
3. Reiter „Posteingang“, Umschalter „Verworfen“
4. Eintrag öffnen, Klick Button „Wieder öffnen“; Dialog ohne Begründung bestätigen, dann Begründung „E2E Irrtum“ eintragen und bestätigen
   Erwartet:

- Nach 1: Dialog mit Pflicht-Begründung und Schnellwahl „Privateinkauf“, „Doppelt“, „Keine Rechnung“, „Geschäftsbrief (kein Beleg)“; ohne Grund ist der Bestätigen-Button gesperrt.
- Nach 2: Weiterleitung zurück; der Eintrag fehlt in „Offen“.
- Nach 3: Der Eintrag steht mit dem Grund „Privateinkauf“ in der Liste.
- Nach 4: Ohne Begründung keine Aktion; mit Begründung steht der Eintrag wieder in „Offen“; der Verlauf der Detailseite zeigt „verworfen“ und „wieder geöffnet“ mit Person, Zeit und Grund.

### Posteingang: Datei im übernommenen Entwurf gesperrt

Route: /finanzen/belege/entwurf/<id> · Breite: Desktop · Spec: posteingang.spec.ts
Vorbedingung: Testuser2 (Admin) angemeldet; ein offener Eingang „E2E Sperre“ mit Datei.

1. Eingang übernehmen (Button „Übernehmen“ auf /finanzen/posteingang/<id>), Entwurf-Seite öffnet sich
2. Dateibereich ansehen
3. Button „Zum Posteingang-Eintrag“ klicken
   Erwartet:

- Nach 2: Die Datei ist sichtbar, aber „Andere Datei“ und „Entfernen“ fehlen; Hinweis „Datei kommt aus dem Posteingang und ist nicht änderbar.“; darunter der Mail-Kopf (Von, Eingang, Betreff).
- Nach 3: Detailseite des Eintrags mit Button „Zum Beleg-Entwurf“.

### Posteingang: Ansichten Übernommen/Gebucht

Route: /finanzen/belege?reiter=posteingang · Breite: Desktop · Spec: posteingang.spec.ts
Vorbedingung: Testuser2 (Admin) angemeldet; ein offener Eingang „E2E Ansichten“ mit Datei.

1. Eingang übernehmen, Umschalter „Übernommen“ wählen
2. Entwurf ausfüllen und buchen, Reiter „Posteingang“, Umschalter „Gebucht“
3. Zeile anklicken
   Erwartet:

- Nach 1: Der Eintrag steht unter „Übernommen“ und fehlt in „Offen“; Klick öffnet die Detailseite.
- Nach 2: Der Eintrag fehlt in „Übernommen“ und steht unter „Gebucht“ mit Belegnummer, gebucht am und von (Name in Statusfarbe).
- Nach 3: Der Beleg öffnet sich (nicht die Posteingang-Seite).

### Posteingang: Mail mit mehreren Anhängen

Route: /finanzen/posteingang/<id> · Breite: Desktop · Spec: posteingang.spec.ts
Vorbedingung: Testuser2 (Admin) angemeldet; eine Mail „E2E Rechnung <Lauf>“ mit einer ZUGFeRD-PDF (schon gebucht), derselben E-Rechnung als XML und einer weiteren PDF (Beilage), die die Spec per IMAP ins dev-Postfach legt.

1. Reiter „Posteingang“, Umschalter „Offen“: Zeilen der Mail ansehen
2. Einen Eintrag öffnen, „Weitere Einträge aus dieser Mail“ und die Anhangsliste ansehen
3. Einen Geschwister-Eintrag, der gebucht ist, anklicken
   Erwartet:

- Nach 1: Jede Zeile trägt ein Badge „Anhang n von m“; eine bereits bekannte Rechnungsnummer zeigt „Rechnungsnr. doppelt“.
- Nach 2: Die Geschwister stehen mit Dateiname und Status-Badge; das XML mit gleicher E-Rechnung steht als „Nicht verwertet“ mit „gleiche E-Rechnung wie <Datei>“; bei doppelter Nummer ein gelber Alert mit Link.
- Nach 3: Der Beleg öffnet sich.

### Posteingang: Mail ohne Anhang und doppelte Rechnungsnummer

Route: /finanzen/belege?reiter=posteingang und /finanzen/posteingang/<id> · Breite: Desktop · Spec: posteingang.spec.ts
Vorbedingung: Testuser2 (Admin) angemeldet; eine Mail „E2E Ohne Anhang“ ohne Anhang; eine Mail „E2E Doppelt“ mit XML-E-Rechnung, deren Rechnungsnummer und Rechnungssteller schon als gebuchter Beleg existieren (andere Bytes, also keine Datei-Dublette).

1. Eintrag „E2E Ohne Anhang“ öffnen
2. In „Offen“ die Zeile der Mail „E2E Doppelt“ ansehen, öffnen, Link im Hinweis klicken
   Erwartet:

- Nach 1: Zeile zeigt „ohne Anhang“; Hinweis „Die Mail hat keinen verwertbaren Anhang. Du kannst sie nur verwerfen.“; kein Button „Übernehmen“, „Verwerfen“ vorhanden; „Die Mail hat keine Anhänge.“
- Nach 2: Die Zeile trägt „Rechnungsnr. doppelt“; die Detailseite zeigt den gelben Alert „Rechnungsnummer doppelt“ („Diese Rechnungsnummer gibt es schon als Beleg <Nr>.“); der Link „Beleg <Nr> öffnen“ öffnet den Beleg.

### Posteingang: Postfach nicht eingerichtet / Jetzt abrufen

Hinweis: aus dem Code abgeleitet, noch nicht im Browser geprüft.
Route: /finanzen/belege?reiter=posteingang · Breite: Desktop · Spec: nein (braucht ein echtes Postfach bzw. das Secret; ohne Postfach nur der Hinweis, sonst Abruf mit externem IMAP-Server)
Vorbedingung: Testuser2 (Admin) angemeldet.

1. Reiter „Posteingang“ öffnen
2. Falls eingerichtet: Klick Button „Jetzt abrufen“
   Erwartet:

- Nach 1 ohne Postfach: Hinweis, dass das Postfach nicht eingerichtet ist; „Jetzt abrufen“ meldet 409 bzw. ist nicht nutzbar.
- Nach 1 mit Postfach: Zeitpunkt des letzten Abrufs; ein Abruffehler steht als Alert.
- Nach 2: Der Abruf läuft, danach aktualisiert sich der Stand; neue Eingänge erscheinen in „Offen“.

### Posteingang am Telefon (Layout)

Hinweis: aus dem Code abgeleitet, noch nicht im Browser geprüft.
Route: /finanzen/belege?reiter=posteingang und /finanzen/posteingang/<id> · Breite: Telefon 375 · Spec: nein (reine Anzeige, vom Layout-Smoke-Test abgedeckt)

1. Reiter „Posteingang“ öffnen, dann einen Eintrag öffnen
   Erwartet: Liste als Karten (ganze Karte klickbar), kein horizontales Scrollen (scrollWidth 375), Buttons und Reiter ≥42 px hoch; das Info-Symbol neben der Ansicht-Auswahl öffnet per Tippen die Erklärung der vier Ansichten; auf der Detailseite stehen Aktionen und Dateivorschau untereinander.

### Rechnungs-Einstellungen mit Anschriftsfeldern speichern

Route: /finanzen/rechnungen/einstellungen · Breite: Desktop (Telefon nur Layoutprüfung, deckt der Smoke-Test ab) · Spec: rechnungen.spec.ts
Vorbedingung: Angemeldet als Admin (Testuser2). Die übrigen Pflichtfelder (Vereinsname, Steuernummer, Bank, IBAN, BIC) sind gefüllt. Straße, PLZ und Ort sind zuvor leer, oder es läuft der Fehlerfall zuerst.

1. Feld "Straße und Hausnummer" leeren, Feld "PLZ" leeren, Feld "Ort" leeren
2. Klick Button "Speichern"
   Erwartet: Fehler "Bitte gib die Straße an.", "Bitte gib die PLZ an.", "Bitte gib den Ort an." und "Bitte prüfe die markierten Felder."; nichts gespeichert
3. Feld "Land" = "d"
   Erwartet: Feld zeigt "D"
4. Feld "Straße und Hausnummer" = "Musterstraße 1", Feld "PLZ" = "04109", Feld "Ort" = "Leipzig"
5. Klick Button "Speichern"
   Erwartet: Fehler "Bitte gib den Ländercode mit zwei Großbuchstaben an (z. B. DE)."
6. Feld "Land" = "DE"
   6a. Klick Button "Von Buchhaltung übernehmen" (Postenname) (unter "Ansprechpartner:in (optional)", nur wenn der Posten besetzt ist; sonst steht dort "Der Posten Buchhaltung ist derzeit nicht besetzt.")
   Erwartet: Felder "Name", "Telefon", "E-Mail" enthalten die Daten der Buchhalter:in (fehlende Werte leer); noch nichts gespeichert
7. Feld "Name (optional)" (unter "Ansprechpartner:in (optional)") = "E2E Kontakt"
8. Feld "Telefon (optional)" = "0341 123456"
9. Feld "E-Mail (optional)" = "kontakt@example.org"
10. Feld "E-Mail-Absender für Rechnungen (optional)" = "rechnung@example.org"
11. Klick Button "Speichern"
12. Seite neu laden
    Erwartet: Keine Fehlermeldung. Nach dem Neuladen enthalten die Felder die eingegebenen Werte (Straße "Musterstraße 1", PLZ "04109", Ort "Leipzig", Land "DE", Name "E2E Kontakt", Telefon, E-Mail, Absender). "Betreff (optional)" enthält "Rechnung {nummer}" und "Text (optional)" beginnt mit "Guten Tag,". Der Stand zeigt das aktuelle Datum und "zuletzt geändert von Testuser2". Hinweis: Die Erfolgs-Meldung nach dem Speichern wurde nicht beobachtet, vor dem Spec prüfen, ob sie existiert und wie sie lautet.

### Rechnungsempfänger mit Anschriftsfeldern und Käuferreferenz anlegen und bearbeiten

Route: /finanzen/rechnungsempfaenger · Breite: Desktop (Telefon nur Layout) · Spec: rechnungen.spec.ts
Vorbedingung: Testuser2 (Admin) angemeldet; kein Empfänger "E2E Empfänger A1" vorhanden, sonst Namen mit Suffix verwenden oder den vorhandenen archivieren.

1. Klick Button "Neuer Empfänger"
2. Klick Button "Anlegen" bei leeren Feldern
   Erwartet: Fehlermeldungen "Bitte gib einen Namen ein.", "Bitte gib die Straße an.", "Bitte gib die PLZ an.", "Bitte gib den Ort an."; Dialog bleibt offen
3. Feld "Name" = "E2E Empfänger A1"; Feld "Straße und Hausnummer" = "Hauptstraße 5"; Feld "PLZ" = "10115"; Feld "Ort" = "Berlin"; Feld "Land" bleibt "DE"
4. Feld "Käuferreferenz (optional)" = "E2E-REF-1"; Feld "E-Mail (optional)" = "einkauf@example.org"
5. Klick Button "Anlegen"
   Erwartet: Dialog schließt; Liste enthält "E2E Empfänger A1" mit "Hauptstraße 5", "10115 Berlin", "einkauf@example.org" und "Käuferreferenz: E2E-REF-1"; "DE" wird nicht angezeigt.
6. Klick Button "Bearbeiten" in der Karte "E2E Empfänger A1"
   Erwartet: Felder vorbelegt mit "E2E Empfänger A1", "Hauptstraße 5", "10115", "Berlin", "DE", "E2E-REF-1", "einkauf@example.org"
7. Feld "Land" = "AT"; Feld "PLZ" = "1010"; Feld "Ort" = "Wien"; Feld "Käuferreferenz (optional)" leeren; Klick Button "Speichern"
   Erwartet: Karte zeigt "Hauptstraße 5", "1010 Wien", "AT"; kein "Käuferreferenz:" mehr
8. Klick Button "Bearbeiten"; Land = "DE", PLZ = "10115", Ort = "Berlin", Käuferreferenz = "E2E-REF-1"; Klick Button "Speichern"
   Erwartet: Karte zeigt "10115 Berlin" und "Käuferreferenz: E2E-REF-1", ohne "AT"-Zeile
9. Route /finanzen/rechnungen/neu: Feld "Mitglied oder externen Empfänger suchen" anklicken, "E2E Empf" tippen
   Erwartet: Option „E2E Empf“ als neuen Empfänger anlegen und Option "E2E Empfänger A1" erscheinen
10. Klick Option „E2E Empf“ als neuen Empfänger anlegen
    Erwartet: Dialog "Neuer Empfänger" mit Name "E2E Empf" vorbelegt und denselben Feldern
11. Klick Button "Abbrechen"; im Empfänger-Feld "E2E Empfänger A1" wählen
    Erwartet: Empfängerblock zeigt "E2E Empfänger A1", "Hauptstraße 5", "10115 Berlin"; URL wechselt auf /finanzen/rechnungen/entwurf/<id>

### Rechnung mit Freitext-Einheit und Käuferreferenz stellen

Route: /finanzen/rechnungen/neu (oder Entwurf) · Breite: Desktop (Telefon nur Layout) · Spec: rechnungen.spec.ts
Vorbedingung: Externer Empfänger "E2E Empfänger A1" mit Käuferreferenz "E2E-REF-1", Adresse Hauptstraße 5, 10115 Berlin; Einstellungen mit Absender-Straße/PLZ/Ort und Ansprechpartner "E2E Kontakt"; Erlös-Kategorie "Erlöse Test"

1. Combobox "Mitglied oder externen Empfänger suchen" = "E2E Empfänger A1" wählen
2. Feld "Leistungsdatum" = heutiges Datum (TT.MM.JJJJ)
3. Feld "Betreff" = "E2E Rechnung Einheit"
4. Umschalter "Preise sind" auf "Brutto"
5. Freitext Zeile 1: Textfeld "Text" = "E2E Aufbauhilfe", "Anzahl" = 3, Combobox "Einheit" = "Stunde", "Einzelpreis (brutto)" = "19,99", "Steuersatz" = 19, "Erlös-Kategorie" = "Erlöse Test"
6. Freitext Zeile 2: "Text" = "E2E Pauschale", "Anzahl" = 1, "Einheit" bleibt "Stück", "Einzelpreis" = "0,16", "Steuersatz" = 7, "Erlös-Kategorie" = "Erlöse Test"
7. Prüfen: Steuersatz-Auswahl bietet nur "19" und "7" (kein 0); Einheit-Auswahl enthält Stück, Liter, Kilogramm, Stunde, Tag, Pauschale, Kasten; Ware-Zeile hat keine Einheit; Summe "60,13 €"
8. Seite neu laden (Autosave): Zeile 1 zeigt Einheit "Stunde"
9. Klick Button "Prüfen und stellen", im Dialog Klick Button "Rechnung stellen"
   Erwartet: Weiterleitung auf /finanzen/rechnungen/<id>; Überschrift "Rechnung NNN-2026" mit "GESTELLT"; Empfänger mit "Hauptstraße 5", "10115 Berlin", "Ihre Referenz: E2E-REF-1"; Posten 1 enthält "E2E Aufbauhilfe" und darunter "Stunde", Posten 2 ohne Einheitenzeile; Summe "60,13 €" (Netto 19 % 50,39 €, USt 9,58 €; 7 % 0,15 € und 0,01 €); Abschnitt PDF mit Button "Rechnung-NNN-2026.pdf öffnen" (kein Hinweis "PDF erzeugen"); PDF zeigt Absenderzeile mit "Musterstraße 1, 04109 Leipzig", "Ihre Referenz E2E-REF-1", "Stunde" unter Posten 1 und Fußzeile "E2E Kontakt" (PDF-Text nur visuell geprüft)

### Rechnung stellen und stornieren (ZUGFeRD)

Route: /finanzen/rechnungen/neu · Breite: Desktop (Layout zusätzlich Telefon) · Spec: rechnungen.spec.ts
Vorbedingung: Testuser2 angemeldet; externer Empfänger „E2E Empfänger A1“ mit Anschrift (Hauptstraße 5, 10115 Berlin); Ware mit Gebinde und Pfand (z. B. „Altenburger Premium“, Gebinde „20 x 0,5l Flasche“, Pfand 4,50 €, 19 %, Preis 0, daher Preis in der Zeile); Erlös-Kategorie „Erlöse Test“; Verein mit USt-IdNr. oder Register.

1. Seite /finanzen/rechnungen öffnen, Klick Link „Neue Rechnung“
2. Combobox „Mitglied oder externen Empfänger suchen“: „E2E“ eintippen, Option „E2E Empfänger A1“ wählen
3. Feld „Leistungsdatum“ (erstes der beiden) = heutiges Datum (TT.MM.JJJJ)
4. Feld „Betreff“ = „E2E ZUGFeRD Test“
5. Tabelle „Waren“, neue Zeile: Combobox „Ware, Waren, neue Zeile“ = „Altenburger Premium“; Feld „Anzahl Gebinde, Waren, neue Zeile“ = „2“; Feld „Preis je Gebinde, Waren, neue Zeile“ = „10,00“ (Pfand 4,50 und Erlös-Kategorie vorbelegt)
6. Abschnitt „Freitext“: Text = „E2E Aufbauhilfe“, Anzahl = „1,5“, Einheit = „Stunde“, Einzelpreis (brutto) = „25,00“, Steuer % = 19, Erlös-Kategorie = „Erlöse Test“
7. Klick Button „Prüfen und stellen“; im Dialog „Rechnung prüfen und stellen“ Klick Button „Rechnung stellen“
8. Klick Button „Stornorechnung“; im Dialog Feld „Begründung“ = „E2E Test Storno“, Klick Button „Stornorechnung erstellen“
   Erwartet:

- Dialog nach 7: Summe 66,50 €.
- Nach 7: Detailseite „Rechnung <nummer>“, Status „gestellt“, Abschnitt „PDF“ mit Kennzeichen „E-Rechnung (ZUGFeRD)“, Buttons „PDF herunterladen“ und „XML herunterladen“; Download als `Rechnung-<nummer>.pdf` (enthält den Anhang `factur-x.xml`) bzw. `Rechnung-<nummer>.xml` (am Handy über den Teilen-Dialog) und `<ram:TypeCode>380</ram:TypeCode>`.
- Nach 8: Detailseite „Stornorechnung <nummer+1>“, Text „Stornorechnung zu Rechnung <nummer> vom <Datum>. Grund: E2E Test Storno“, wieder Kennzeichen und beide Links; XML-Antwort `Stornorechnung-<nummer+1>.xml` mit `<ram:TypeCode>381</ram:TypeCode>` und `InvoiceReferencedDocument`/`IssuerAssignedID` = Originalnummer.
- Telefon 375×812: kein horizontales Scrollen, Buttons im Abschnitt „PDF“ umbrechen.
- Außerhalb von Playwright (geprüft 12/2026): beide PDFs mit Mustang PDF/A-3b konform und XML valide.

### Rechnung per Mail senden

Route: /finanzen/rechnungen/<id> · Breite: Desktop (Telefon nur Layout) · Spec: rechnungen.spec.ts
Vorbedingung: Testuser2 angemeldet; gestellte Rechnung mit PDF an einen externen Empfänger mit E-Mail-Adresse (z. B. frisch gestellt an „E2E Empfänger A1“, Betreff „E2E Versand <Suffix>“, ein Freitext-Posten 50,00 € brutto, 19 %, Erlös-Kategorie „Erlöse Test“); Die Mail geht wie in prod an die eingegebenen Adressen, deshalb nur an `rechnungen-dev@c4-leipzig.de` senden (siehe `docs/e2e.md`, „Testmails“). Die Spec sucht die Mail per IMAP im dev-Postfach (`Sent` und `INBOX`/`Verarbeitet`, Helfer `helfer/rechnungsmail.ts`) über den Header `X-C4-Rechnungsversand` = Rechnungs-Id.

1. Seite zeigt Abschnitt „Versand“ mit Text „Noch nicht versendet.“ und Buttons „Per Mail senden“ und „Als versendet markieren“
2. Klick Button „Per Mail senden“
3. Dialog „Rechnung <Nr> per Mail senden“ zeigt „Von: Verein „C4“ e.V. <rechnungen-dev@c4-leipzig.de>“, An mit der E-Mail des Empfängers (Chip), Betreff „Rechnung <Nr>“, Nachricht mit Nummer, Datum und Betrag, „Anhang: Rechnung-<Nr>.pdf“
4. Feld „An“ = „xyz“, Fokus weg (Tab) → Text „Keine gültige E-Mail-Adresse: xyz“; Chip „xyz“ entfernen
5. Vorbelegten Empfänger aus „An“ entfernen (Chip), Feld „An“ = „rechnungen-dev@c4-leipzig.de,“ (mit Komma am Ende, ohne den Fokus zu verlassen): sofort Chip „rechnungen-dev@c4-leipzig.de“, Feld leer; Feld „CC (optional)“ bleibt leer; Feld „Nachricht“ um „E2E Versandtest“ ergänzen
   5a. Feld „CC (optional)“ = „a@example.org; B@example.org a@EXAMPLE.org“ eingeben: Chips „a@example.org“ und „B@example.org“ (ohne Duplikat; das letzte Stück „a@EXAMPLE.org“ bleibt bis zum Fokusverlust im Feld und wird dann als Duplikat verworfen), danach beide Chips entfernen
   5b. Feld „An“ = „x@example.org“ (ohne Trenner): noch kein Chip, Text bleibt im Feld; Fokus weg → Chip; Chip wieder entfernen
   5c. In „CC (optional)“ eine Liste mit Zeilenumbrüchen einfügen („c@example.org“, Zeilenumbruch, „d@example.org“, Zeilenumbruch, „C@example.org“): Chips „c@example.org“ und „d@example.org“, Feld leer, bereits vorhandene Chips bleiben; danach alle CC-Chips entfernen
6. Klick Button „Vorschau“ → An nur „rechnungen-dev@c4-leipzig.de“ (vor dem Senden prüfen, dass keine andere Adresse drinsteht), kein CC, Betreff, Nachricht mit „E2E Versandtest“, Anhang
7. Klick Button „Zurück“, dann „Vorschau“ (Eingaben bleiben), Klick Button „Senden“
   Erwartet:

- Meldung „Rechnung gesendet“, Dialog geschlossen, Badge „versendet“ im Kopf.
- Abschnitt „Versand“: Eintrag mit Badge „Mail“, „Von: Testuser2“, An/CC, „Betreff: Rechnung <Nr>“, „Nachricht anzeigen“; kein Badge „Fehler“.
- Im dev-Postfach: Mail an `rechnungen-dev@…` mit Header `X-C4-Rechnungsversand` in `Sent`; der Abruf-Job legt dafür keinen Posteingang-Eintrag an und verschiebt sie nach `Verarbeitet` (geprüft 19.12.2026, Rechnung 045-2026).
- Telefon 375×812: Dialog fullscreen, kein horizontales Scrollen, Inputs 16 px; die Button-Leiste („Abbrechen“/„Vorschau“, in der Vorschau „Zurück“/„Senden“) bleibt unten fest stehen, auch wenn der Inhalt scrollt (Tastatur offen bzw. Nachricht lang), Buttons ≥ 42 px hoch; ein Sendefehler steht in der Leiste.

### Rechnung als versendet markieren

Route: /finanzen/rechnungen/<id> · Breite: Desktop · Spec: rechnungen.spec.ts
Vorbedingung: Testuser2 angemeldet; gestellte Rechnung mit PDF (gern direkt nach „Rechnung per Mail senden“).

1. Klick Button „Als versendet markieren“
2. Dialog „Rechnung <Nr> als versendet markieren“: Feld „Notiz (optional)“ = „E2E selbst verschickt“
3. Klick Button „Als versendet markieren“ im Dialog
   Erwartet:

- Dialog geschlossen; Badge „versendet“ im Kopf; im Abschnitt „Versand“ oben ein neuer Eintrag mit Badge „Selbst versendet“, „Von: Testuser2“ und „Notiz: E2E selbst verschickt“; ein vorhandener „Mail“-Eintrag steht darunter.

### Mitglied reicht E-Rechnung (XML) ein und sieht lesbare Ansicht

Route: /belege/einreichen, danach /belege/<id> · Breite: Telefon · Spec: e-rechnung.spec.ts
Vorbedingung: Angemeldet als Testuser3 (Mitglied). Gültige CII-XML-Datei mit Rechnungsnummer `E2E-2026-04711` (Fixture `cii-en16931-grosshandel`), Gesamtbetrag 199,46 €.

1. Öffne Link "Meine Belege", dann Link "Beleg einreichen"
2. Datei `e2e-mitglied.xml` in "Beleg-Datei" wählen (Button "Datei wählen", Dateiauswahl)
3. Warten bis der Text "Datei wird geprüft …" verschwindet; Hinweis "E-Rechnung (XML): Für diese Datei gibt es keine Bildvorschau" und Link "Original herunterladen" sind sichtbar
4. Feld "Betrag" = "199,46"
5. Feld "Rechnungssteller" = "E2E Großhandel"
6. Klick Button "Einreichen"
7. In der Liste "Meine Belege" Klick auf den Eintrag "E2E Großhandel" (Status "Eingereicht")
   Erwartet: Detailseite zeigt "E-Rechnung geprüft: keine Auffälligkeiten", Überschrift "E-Rechnung" mit Badges "Rechnung" und "EN16931", Button/Link "Original herunterladen", Rechnungsnummer "E2E-2026-04711", Rechnungsdatum "03.12.2026", Leistungsdatum "02.12.2026", Verkäufer "Großhandel Muster GmbH", Käufer "Beispiel-Verein e. V.", Position "1. Salatgurken", Position "4. Einwegbecher 0,3 l (Karton à 1000 Stück)", Brutto "199,46 €", Zahlbetrag "199,46 €", Zahlung "IBAN: DE02120300000000202051". Der Text "keine Bildvorschau" erscheint nicht auf der Detailseite. Es gibt keine Privat-Schalter. Keine horizontale Scrollleiste (scrollWidth gleich innerWidth).
8. Klick Button "Zurückziehen", im Dialog Klick Button "Zurückziehen"
   Erwartet: Weiterleitung auf /belege; Liste enthält "E2E Großhandel" nicht mehr.

### E-Rechnung: Ware zuordnen, Zuordnung merken, Vorbelegung, private Position

Route: /finanzen/belege/neu · Breite: Desktop (≥ 1280 px) · Spec: e-rechnung-zuordnung.spec.ts
Vorbedingung: Rechnungssteller „Großhandel Muster GmbH“ ohne gemerkte Zuordnungen; eine Ware mit Präfix `E2E` und genau einem Gebinde (z. B. „E2E Saft …“, „1l Flasche“); Kategorie „Getränke“; Zahlweg „Bank“. Zwei XML-Dateien aus der Fixture `cii-en16931-grosshandel` mit den Rechnungsnummern `E2E-E3-001` und `E2E-E3-002` (Spec legt sie per `setInputFiles` als Puffer an).

1. Seite /finanzen/belege/neu öffnen, Datei E2E-E3-001 im Bereich „Beleg-Datei“ hochladen
   Erwartet: Feld „Rechnungssteller“ = „Großhandel Muster GmbH“, „Rechnungsnummer“ = „E2E-E3-001“, Text „Posten: 199,46 € · Belegsumme: 199,46 € · Differenz: 0,00 €“; an den vier Posten aus der E-Rechnung je „Ware zuordnen“ und „Zuordnung merken“ (nicht gedrückt)
2. In der Zeile „Salatgurken“ (Tabelle „Kategorien“) Klick Button „Ware zuordnen“
   Erwartet: Dialog „Ware zuordnen“ mit „Art.-Nr. 1001 · GTIN 4012345000011“ und „Menge: 2,5 Kilogramm · Betrag (netto): 8,12 €“
3. Feld „Ware“ = „E2E Saft …“ (Gebinde „1l Flasche“ wird gesetzt), Stift „Ware bearbeiten“ ist sichtbar (mit `waren:verwalten`)
   Erwartet: Text „= 2,5 × 1l Flasche à 3,25 € (netto)“
4. Klick Button „Zuordnen“
   Erwartet: Tabelle „Waren“: Ware „E2E Saft …“, Gebinde „1l Flasche“, Anzahl „2,5“, Preis „3,25“, Pfand leer, Steuersatz „7“, Betrag „8,12 €“; „Zuordnung merken“ gedrückt (`aria-pressed=true`); Differenz „0,00 €“
5. In der Zeile „Mineralwasser 1,5 l“: Feld „Artikel“ = „E2E Mineralwasser“, Feld „Kategorie“ = „Getränke“, Klick Button „Zuordnung merken“
6. Feld „Zahlweg“ = „Bank“, Klick Button „Prüfen und buchen“
   Erwartet: Dialog zeigt „2 Zuordnungen werden gemerkt“, „Salatgurken → E2E Saft … · 1l Flasche“, „Mineralwasser 1,5 l → Artikel E2E Mineralwasser → Getränke“, „Beim nächsten Beleg dieses Rechnungsstellers werden die Posten daraus vorbelegt.“
7. Warnungen (Dublette, Kontostand) per Checkbox bestätigen, Klick Button „Buchen“
   Erwartet: Meldung „Beleg B-… gebucht (Buchung Nr. …)“
8. Seite /finanzen/rechnungssteller öffnen
   Erwartet: bei „Großhandel Muster GmbH“ Button „Zuordnungen (2)“
9. Seite /finanzen/belege/neu öffnen, Datei E2E-E3-002 hochladen
   Erwartet: Tabelle „Waren“: „E2E Saft …“, „1l Flasche“, Anzahl „2,5“, Preis „3,25“, „Zuordnung merken“ gedrückt; Tabelle „Kategorien“: Artikel „E2E Mineralwasser“, Kategorie „Getränke“, Anzahl „24“, „Zuordnung merken“ gedrückt; „Wiener Würstchen“ mit „Zuordnung merken“ nicht gedrückt
10. Checkbox „Rechnung enthält private Positionen“ einschalten, Checkbox „Position 1 ist privat“ einschalten (sichtbare nehmen)
    Erwartet: kein „E2E Saft …“ mehr in „Waren“; Text „Privatanteil: 8,69 €“, Differenz „0,00 €“
11. Checkbox „Position 1 ist privat“ ausschalten
    Erwartet: „E2E Saft …“ wieder in „Waren“, Anzahl „2,5“, „Zuordnung merken“ gedrückt; Differenz „0,00 €“
12. Klick Button „Entwurf verwerfen“, im Dialog „Entwurf verwerfen?“ Klick Button „Verwerfen“
    Erwartet: Weiterleitung auf /finanzen/belege. Aufräumen: Zuordnungen von „Großhandel Muster GmbH“ löschen (nächster Ablauf)

### Zuordnungen eines Rechnungsstellers ansehen und löschen

Route: /finanzen/rechnungssteller · Breite: Desktop (Karten zusätzlich Telefon) · Spec: e-rechnung-zuordnung.spec.ts
Vorbedingung: nach dem Ablauf oben: „Großhandel Muster GmbH“ hat die Zuordnungen „Salatgurken“ (Art.-Nr. 1001) und „Mineralwasser 1,5 l“ (Art.-Nr. 2002)

1. Seite /finanzen/rechnungssteller öffnen, Klick Button „Zuordnungen (2)“ in der Zeile „Großhandel Muster GmbH“
   Erwartet: Dialog „Zuordnungen: Großhandel Muster GmbH“, Spalten „Rechnungstext“, „Schlüssel“, „Ziel“, „Gemerkt“, „Beleg“; Zeile „Mineralwasser 1,5 l“ · „Art.-Nr. 2002“ · „Artikel: E2E Mineralwasser → Getränke“; Zeile „Salatgurken“ · „Art.-Nr. 1001“ · „Ware: E2E Saft … · 1l Flasche“; unter „Gemerkt“ Datum und Link „Testuser2“; Beleg-Link auf den gebuchten Beleg (Telefon: Karten statt Tabelle)
2. Klick Button „Zuordnung „Mineralwasser 1,5 l“ löschen“ (sichtbaren nehmen)
   Erwartet: Rückfrage „Zuordnung löschen?“ mit „„Mineralwasser 1,5 l“ (Art.-Nr. 2002) wird nicht mehr vorbelegt. Bereits gebuchte Belege bleiben unverändert.“
3. Klick Button „Löschen“
   Erwartet: Zeile „Mineralwasser 1,5 l“ weg, „Salatgurken“ bleibt
4. Klick Button „Zuordnung „Salatgurken“ löschen“, in der Rückfrage Klick Button „Löschen“
   Erwartet: Text „Keine Zuordnungen gemerkt.“
5. Taste Escape
   Erwartet: Button „Zuordnungen (0)“ ist deaktiviert

### E-Rechnung mit unbekanntem Rechnungssteller (Telefon, Layout)

Route: /finanzen/belege/neu · Breite: Telefon · Spec: nein (nur Layout, durch Layout-Smoke abgedeckt)
Vorbedingung: XML aus der Fixture `cii-en16931-grosshandel` mit Verkäufer „E2E Sehr langer Lieferantenname Großmarkt GmbH & Co. KG“, USt-IdNr. DE999999999 (noch nicht angelegt)

1. Datei im Beleg-Upload wählen
   Erwartet: Alert „Rechnungssteller nicht gefunden“ mit vollständigem Text „(USt-IdNr. DE999999999).“; Button „Rechnungssteller „…“ anlegen“ bricht um und liegt innerhalb des Alerts (nicht klicken)
2. Posten-Karten prüfen
   Erwartet: Buttons „Ware zuordnen“, „Zuordnung merken“, „Posten N entfernen“ nebeneinander, je ≥ 42 × 42 px; kein horizontales Scrollen
3. Klick Button „Entwurf verwerfen“, Klick „Verwerfen“
   Erwartet: Weiterleitung auf /finanzen/belege

### Ware von der Belegseite bearbeiten, neues Gebinde anlegen

Route: /finanzen/belege/neu (führt zu /finanzen/belege/entwurf/<id>) · Breite: Desktop · Spec: e-rechnung-zuordnung.spec.ts (ändert Daten: legt ein Gebinde an und ändert eine Ware; der Upload geht über das Datei-Eingabefeld, in Playwright mit setInputFiles)
Vorbedingung: Eine Ware mit mindestens einem Gebinde, z. B. eine E2E-Ware (Testdaten-Prefix E2E, Gebinde "1l Flasche" ist auch ein vorhandenes). Der Rechnungssteller "Großhandel Muster GmbH" existiert. Datei e2e-e3-10.xml (Rechnung E2E-E3-010, Position 2 "Mineralwasser 1,5 l", 24 Stück, 10,00 € netto) liegt bereit. Die Spec sollte ein eindeutiges Gebinde anlegen (z. B. Zufallsanzahl, Prefix E2E), damit sich Läufe nicht überschneiden.

1. Route /finanzen/belege/neu öffnen
2. Datei e2e-e3-10.xml in das Upload-Feld "Beleg-Datei" hochladen (Button "Datei wählen")
3. Erwartet: Feld "Rechnungssteller" = "Großhandel Muster GmbH", Feld "Rechnungsnummer" = "E2E-E3-010"
4. Bei Position "Mineralwasser 1,5 l" Klick Button "Ware zuordnen"
5. Dialog "Ware zuordnen": kein Feld "Gebinde je Rechnungseinheit" sichtbar; Feld "Ware" = "<E2E-Ware>" wählen
6. Erwartet: Feld "Gebinde" vorbelegt (z. B. "1l Flasche"); Text "= 24 × 1l Flasche à 0,42 € (netto)"
7. Klick Button "Ware bearbeiten" neben "Ware"
8. Erwartet: Dialog "Ware bearbeiten" mit Feld "Gebinde"
9. Klick Button "Neues Gebinde"
10. Dialog "Gebinde anlegen": Klick Tab "Mit Untergebinde"
11. Feld "Untergebinde" = "1l Flasche"; Feld "Anzahl Untergebinde" = 8; Feld "Verpackungseinheit" = "Kasten"
12. Erwartet: Text "Bezeichnung: 8 x 1l Flasche"
13. Klick Button "Anlegen"
14. Erwartet: Dialog "Gebinde anlegen" geschlossen; im Dialog "Ware bearbeiten" ist "8 x 1l Flasche" unter "Gebinde" ausgewählt
15. Klick Button "Speichern" im Dialog "Ware bearbeiten"
16. Erwartet: Dialog "Ware zuordnen" zeigt Gebinde "8 x 1l Flasche" und den Text "= 24 × 8 x 1l Flasche à 0,42 € (netto)"
17. Klick Button "Zuordnen"
18. Erwartet im Ware-Posten: Gebinde "8 x 1l Flasche", Anzahl = 24, Preis je Gebinde (netto) = 0,42, Pfand je Gebinde leer (Platzhalter "kein Pfand"), Text "Differenz: 0,00 €"
19. Gebinde-Select im Posten auf "1l Flasche" wechseln, danach wieder auf "8 x 1l Flasche"
20. Erwartet: Pfand je Gebinde bleibt leer, Anzahl 24, Differenz 0,00 €
21. Klick Button "Entwurf verwerfen", dann Button "Verwerfen" im Bestätigungsdialog
    Erwartet: Rückkehr auf /finanzen/belege; Beleg nicht gebucht
    Hinweis für Pfand: Wechsel von einem Gebinde mit Pfand auf eins ohne ist hier nicht abgedeckt, dafür eine Ware mit einem Pfand-Gebinde als Vorbedingung nehmen und prüfen, dass das Pfand-Feld leer bleibt.

### Stift im Ware-Posten bei Telefonbreite

Route: /finanzen/belege/entwurf/<id> · Breite: Telefon (375x812) · Spec: nein (reine Anzeige; Größe und Überlauf deckt der Layout-Smoke-Test ab)
Vorbedingung: Entwurf mit einem Ware-Posten (siehe oben)

1. Im Ware-Posten (Tab "Ware (Lager)") Button "Ware bearbeiten" neben dem Ware-Select suchen
   Erwartet: Button 42x42 px rechts neben dem Gebinde-Select, nichts abgeschnitten, scrollWidth gleich innerWidth (375)

### Kategorie der Warengruppe im Ware-Formular ändern

Route: /finanzen/belege/neu (danach /finanzen/belege/entwurf/<id>) · Breite: Desktop (1440) · Spec: warengruppen-kategorie.spec.ts (ändert Daten der Warengruppe)
Vorbedingung: eine E2E-Ware mit E2E-Warengruppe ohne Kategorie (z. B. "E2E Cola …" mit "E2E Cola … Gruppe"). Kategorien "Einkauf" und "Getränke" existieren.

1. Schalter "Eigenbeleg (ohne Datei)" einschalten
2. Im Posten 1 Radio "Ware (Lager)" gewählt lassen
3. Feld "Ware" (Placeholder "Ware suchen") = "E2E Cola", Option "E2E Cola …" wählen (der Entwurf wird angelegt, URL wechselt auf /entwurf/<id>)
4. Klick Button "Ware bearbeiten"
5. Dialog "Ware bearbeiten": Feld "Warengruppe" zeigt "E2E Cola … Gruppe" ohne Klammer
6. Klick Button "Kategorie der Warengruppe bearbeiten"
7. Dialog "Kategorie der Warengruppe" (zeigt "E2E Cola … Gruppe"): Feld "Kategorie" = "Einkauf"
8. Klick Button "Speichern" (im Dialog "Kategorie der Warengruppe")
   Erwartet: Dialog "Kategorie der Warengruppe" schließt, "Ware bearbeiten" bleibt offen, Feld "Warengruppe" zeigt "E2E Cola … Gruppe (Einkauf)".
9. Zurücksetzen: Klick Button "Kategorie der Warengruppe bearbeiten", im Feld "Kategorie" das Löschen-Kreuz klicken, Button "Speichern"
   Erwartet: Feld "Warengruppe" zeigt wieder "E2E Cola … Gruppe" ohne Klammer.
   Aufräumen: Dialog schließen, Button "Entwurf verwerfen", Button "Verwerfen" im Dialog "Entwurf verwerfen?"

### Standardkategorie der Warengruppe aus dem Beleg speichern

Route: /finanzen/belege/neu (danach /finanzen/belege/entwurf/<id>) · Breite: Telefon (375x812); gleiches Verhalten auf Desktop · Spec: warengruppen-kategorie.spec.ts (ändert Daten der Warengruppe)
Vorbedingung: E2E-Ware mit E2E-Warengruppe ohne Kategorie; Kategorie "Getränke" existiert.

1. Schalter "Eigenbeleg (ohne Datei)" einschalten
2. Posten 1, Radio "Ware (Lager)": Feld "Ware" = "E2E Cola", Option "E2E Cola …" wählen
   Erwartet: Hinweis "Der Warengruppe ist keine Kategorie zugeordnet."; Button "Als Standardkategorie der Warengruppe speichern" ist nicht vorhanden.
3. Feld "Kategorie" (Placeholder "Kategorie suchen", im Posten) = "Getränke"
   Erwartet: Icon-Button "Als Standardkategorie der Warengruppe speichern" erscheint neben dem Feld, mindestens 42x42 px, am Telefon vollständig sichtbar.
4. Klick Button "Als Standardkategorie der Warengruppe speichern"
   Erwartet: Dialog "Standardkategorie speichern" mit Text "Soll Getränke als Standardkategorie der Warengruppe E2E Cola … Gruppe hinterlegt werden?" und Buttons "Abbrechen", "Speichern".
5. Klick Button "Speichern"
   Erwartet: Dialog schließt; Button "Als Standardkategorie der Warengruppe speichern" verschwindet; Klick auf Button "Ware bearbeiten" zeigt im Feld "Warengruppe" "E2E Cola … Gruppe (Getränke)".
6. Zurücksetzen: Button "Kategorie der Warengruppe bearbeiten", im Feld "Kategorie" das Löschen-Kreuz, Button "Speichern"
   Erwartet: Feld "Warengruppe" zeigt "E2E Cola … Gruppe" ohne Klammer.
   Aufräumen: Ware-Dialog schließen, Button "Entwurf verwerfen", Button "Verwerfen"

### Warengruppen und Gebinde als Tabs der Waren-Seite

Route: /waren, /waren?tab=warengruppen, /waren?tab=gebinde · Breite: Telefon (375x812); gleiches Verhalten auf Desktop · Spec: nein (reine Navigation, abgedeckt durch Layout-Smoke)
Vorbedingung: Testuser2 (Admin) angemeldet.

1. /waren öffnen
   Erwartet: Tabs "Waren", "Warengruppen", "Gebinde" nebeneinander, "Waren" aktiv, Button "Ware anlegen" sichtbar, kein horizontales Scrollen.
2. Tab "Warengruppen" wählen
   Erwartet: URL enthält `?tab=warengruppen`, Warengruppen-Baum sichtbar, kein Button "Ware anlegen".
3. Tab "Gebinde" wählen, Seite neu laden
   Erwartet: URL `?tab=gebinde`, nach dem Neuladen ist "Gebinde" aktiv.
4. Browser-Zurück
   Erwartet: verlässt /waren (Tabwechsel erzeugt keinen History-Eintrag).
5. /lager öffnen
   Erwartet: kein Button "Warengruppen & Gebinde".

### Kategorie im Warengruppen-Formular setzen (anlegen und bearbeiten)

Route: /waren?tab=warengruppen · Breite: Telefon (375x812); gleiches Verhalten auf Desktop · Spec: warengruppen-kategorie.spec.ts (ändert Daten)
Vorbedingung: Testuser2 (Admin); Kategorie "Getränke" existiert (Aufwandskonto).

1. Button "Warengruppe anlegen", Name "E2E Gruppe Kat", Feld "Kategorie" = "Getränke", Button "Anlegen"
   Erwartet: Dialog schließt, Gruppe erscheint im Baum.
2. Gruppe "E2E Gruppe Kat" bearbeiten (Stift)
   Erwartet: Feld "Kategorie" zeigt "Getränke".
3. Untergruppe "E2E Untergruppe Kat" anlegen (unter "E2E Gruppe Kat"), Kategorie leer lassen
   Erwartet: Beim Öffnen steht unter "Kategorie" "Geerbt von E2E Gruppe Kat".
4. Gruppe "E2E Gruppe Kat" bearbeiten, Kategorie mit dem Löschen-Kreuz leeren, "Speichern"
   Erwartet: Dialog schließt; unter /finanzen/warengruppen-kategorien hat die Gruppe keine Kategorie.
   Aufräumen: beide E2E-Gruppen löschen.

### E-Rechnung eines archivierten Rechnungsstellers: Archivierung aufheben

Route: /finanzen/belege/neu → /finanzen/belege/entwurf/:id · Breite: Telefon · Spec: e-rechnung.spec.ts (Test „E-Rechnung eines archivierten Rechnungsstellers: Archivierung aufheben“)
Vorbedingung: Rechnungssteller „E2E Archiv-Check <Zeitstempel>“ mit USt-IdNr. existiert und ist archiviert (API: POST /api/finanzen/rechnungssteller, dann PATCH `{archiviert:true}`); CII-E-Rechnung (Fixture Großhandel) mit genau diesem Namen und dieser USt-IdNr. als Verkäufer.

1. Öffne /finanzen/belege/neu
2. Datei hochladen über Feld „Datei wählen“ (die XML)
3. Warten auf Entwurfsseite /finanzen/belege/entwurf/:id
4. Im E-Rechnung-Block ist der Text „Rechnungssteller archiviert“ sichtbar, „Rechnungssteller nicht gefunden“ nicht
5. Klick Button „Archivierung aufheben“
6. Feld „Rechnungssteller suchen“ prüfen
7. Klick Button „Entwurf verwerfen“, dann Button „Verwerfen“ im Dialog „Entwurf verwerfen?“
   Erwartet: Nach Schritt 5 verschwindet „Rechnungssteller archiviert“; das Feld „Rechnungssteller suchen“ hat den Wert „E2E Archiv-Check <Zeitstempel>“; Button war ≥ 42 px hoch, kein horizontaler Scroll bei 375 px; nach Schritt 7 Rückkehr auf /finanzen/belege.
