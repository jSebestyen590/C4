# Plan: Protokoll-Suche und Archiv-PDFs

Freitextsuche über alle Protokolle: die in der App geschriebenen und die alten Protokolle aus 20 Jahren, die als PDF vorliegen.
Die PDFs werden **nicht** in Bausteine überführt, sondern als PDF mit extrahiertem Text je Seite abgelegt.

## Entscheidungen

- **Import nur per lokalem Skript**, es gibt keine Upload-Oberfläche in der App. Neue Protokolle entstehen in der App, die PDFs sind
  ein einmaliger Bestand. Das Skript lässt sich trotzdem wiederholen: Es erkennt schon importierte PDFs am SHA-256 und überspringt sie.
- **Fast alle PDFs sind digital erstellt.** Der Text kommt per `pdfjs-dist` (Legacy-Build in Node) aus der Textebene, OCR gibt es nicht.
  PDFs ohne Text markiert das Manifest (`textzeichen = 0`). Solche Dateien bekommen bei Bedarf vorher von Hand eine Textebene
  (`ocrmypdf -l deu --skip-text in.pdf out.pdf`) und werden dann erneut eingelesen.
- **Das Datum steht nur teilweise im Dateinamen.** Das Skript liest es in dieser Reihenfolge: zuerst aus dem Dateinamen
  (`YYYY-MM-DD`, `YYYYMMDD`, `DD.MM.YYYY`, `DD.MM.YY`), dann aus dem Text der ersten Seite (erstes Datum nach „Protokoll“, „Sitzung“
  oder „vom“, sonst das erste Datum überhaupt). Findet es keins, bleibt das Feld leer. Vor dem Import prüfst du die Manifest-CSV
  und korrigierst sie. Zeilen ohne Datum lehnt der Import ab.
- **Suche über einen MiniSearch-Index statt in der Datenbank.** DSQL hat keine Extensions (`pg_trgm`) und keine GIN-Indizes, eine
  Suche per `ILIKE` wäre bei jedem Aufruf ein Full Scan über alle Texte. OpenSearch Serverless (mind. ca. 350 $/Monat) ist zu teuer.
  Stattdessen gibt es einen **MiniSearch**-Index (neue Abhängigkeit in `packages/api`, klein, keine eigenen Abhängigkeiten), den die
  Lambda im Speicher hält.
- **Nur abgeschlossene Protokolle sind durchsuchbar.** Dazu zählen App-Protokolle mit Status `abgeschlossen` (auch offizielle
  Fassungen) und alle Archiv-PDFs. Entwürfe kommen nicht in den Index.
- **Der Index wird gespeichert, nicht bei jedem Kaltstart neu gebaut.** Ein vollständiger Aufbau (DSQL lesen plus Text indizieren)
  dauert bei einer Lambda mit 512 MB geschätzt 5–10 s. Darum wird er nur bei Änderungen gebaut und als Datei in S3 abgelegt.
  - Datei: `suchindex/protokolle.json` im Bucket `PROFILBILD_BUCKET`. Inhalt: `MiniSearch.toJSON()` plus `stand` (Zeitpunkt des
    Aufbaus) und `optionen`-Version (bei geänderter Normalisierung oder geänderten Feldern wird die Datei als veraltet behandelt und
    neu gebaut).
  - Im Index stehen nur die Tokens, Id und Filterfelder (`storeFields`: `quelle`, `protokollId`, `datum`, `art`, `ort`, `seite`), kein
    Volltext. Titel und Datum der App-Protokolle kommen bei der Suche wie in `GET /api/protokolle` aus `kalender.eventsKurz`, eine
    Änderung am Event braucht also keinen Neuaufbau. Das Datum im Filterfeld ist das zum Zeitpunkt des Aufbaus. Für den Jahresfilter
    reicht das, nach dem Abschließen wird ein Sitzungs-Event praktisch nicht mehr verschoben.
  - **Laden:** Jede Suche prüft per `HeadObject` den ETag der Datei (ca. 20 ms). Nur wenn er sich vom geladenen unterscheidet,
    lädt die Lambda die Datei per `GetObject` und `MiniSearch.loadJSON` (geschätzt ca. 1 s). Der geladene Index bleibt prozessweit
    gecacht, als Promise wie der `authCache` (`packages/api/src/routes/kontext.ts:54-85`). Alle Instanzen sehen einen neuen Index
    damit bei der nächsten Suche. Fehlt die Datei, baut die Suche den Index einmal selbst und schreibt ihn.
  - **Ausschnitte:** Die Texte der angezeigten Fundstellen (höchstens 50 Protokolle × 3) liest die Suche per Primärschlüssel aus
    `protokoll_archiv_seiten` bzw. `protokolle.inhalt`. Daraus berechnet sie den Ausschnitt.
  - **Neuaufbau** immer vollständig, nie schrittweise. Schrittweises Ergänzen hätte bei parallelen Änderungen Schreibkonflikte auf der
    gemeinsamen Datei. Ein Aufbau ist bei einigen Änderungen im Monat kein Problem. Auslöser:
    - Abschließen und Wieder-Öffnen eines Protokolls
    - Erstellen der offiziellen Kopie
    - Bearbeiten und Löschen eines Archiv-Eintrags
    - Ende des Import-Skripts (das baut direkt lokal)
  - Der Neuaufbau läuft **asynchron**, als Aufruf der Lambda an sich selbst (`InvocationType: 'Event'`). Das Muster gibt es schon für
    den Datenexport (`packages/api/src/bootstrap.ts:185-191`, IAM `infra/modules/app/main.tf:182-185`). Abschließen und Speichern
    warten also nicht.
  - Ein überholter Aufbau darf keinen neueren überschreiben: Jeder Aufbau merkt sich seinen Startzeitpunkt. Vor dem Schreiben liest
    er den `stand` der vorhandenen Datei und schreibt nur, wenn sein Start später liegt. Liest er dabei schon einen späteren `stand`,
    verwirft er sein Ergebnis.
  - **Sicherheitsnetz:** Ein nächtlicher Neuaufbau als `aws_scheduler_schedule` (Muster: `finanz_export`,
    `infra/modules/app/main.tf:421-432`, z. B. 03:30 Uhr Berlin) fängt gescheiterte Aufbauten ab.
- **Kompression wird gemessen, nicht geraten.** Phase 1 misst mit den echten Archivdaten (nach dem dev-Import) die Größe der
  Indexdatei unkomprimiert, mit gzip und mit Brotli (`node:zlib`, keine neue Abhängigkeit) sowie die Zeiten für `GetObject`,
  Entpacken und `loadJSON` in der Lambda. Die Variante mit der kürzesten Ladezeit gewinnt (voraussichtlich gzip, weil JSON gut
  komprimiert und das Entpacken schnell ist). Die Messwerte kommen in den Abschnitt „Stand der Umsetzung“ dieses Plans.
- **Speicher:** Alle Archiv-PDFs zusammen sind etwa 66 MB groß, teils mit eingebetteten Bildern. Der reine Text ist also deutlich
  kleiner, geschätzt 5–15 MB. Ohne Volltext im Index reicht `memory_size = 512`. Die Messung in Phase 1 bestätigt das, sonst wird
  `memory_size` in `infra/modules/app/main.tf:244` auf 1024 erhöht.
- **Was ein Suchdokument ist:** In MiniSearch ist ein Dokument eine PDF-Seite bzw. ein Abschnitt eines App-Protokolls
  (Vergangenes / Gegenwärtiges / Zukünftiges / Sonstiges, dazu der Kopf als eigenes Dokument). Die API gruppiert die Treffer je
  Protokoll und liefert pro Protokoll bis zu drei Fundstellen.
- **Normalisierung** (`processTerm`, identisch für Index und Suche): Kleinschreibung, `ß` → `ss`, diakritische Zeichen entfernen
  (NFD und Kombinationszeichen weg, also ä → a). Eingebaute Optionen: Präfixsuche (`prefix: true`), Tippfehler `fuzzy: 0.2` erst ab
  5 Zeichen, `combineWith: 'AND'`. Phrasen in Anführungszeichen werden nach der Suche zusätzlich auf zusammenhängendes Vorkommen im
  normalisierten Text gefiltert.
- **Recht:** Suchen dürfen alle mit `protokolle:lesen`.
- **Archiv-Metadaten:** `datum`, `art` (`PROTOKOLL_ARTEN` aus `packages/shared/src/kalender.ts:234`: `sitzung` /
  `mitgliederversammlung`, Vorschlag aus dem Dateinamen bzw. Text: „MV“, „Mitgliederversammlung“, „JHV“ ergeben
  `mitgliederversammlung`) und `titel` (Vorschlag: Art plus Datum, z. B. „Sitzung 12.03.2008“). Mit `protokolle:schreiben` lassen
  sie sich in der App korrigieren, ein Archiv-Eintrag lässt sich dort auch löschen.
- **Speicherort:** im vorhandenen Bucket (`PROFILBILD_BUCKET`, `config.profilbildBucket`) unter dem Präfix
  `protokollarchiv/<sha256>.pdf`. Einen neuen Bucket braucht es nicht. Die CORS-Regel des Buckets erlaubt GET vom App-Origin bereits,
  pdf.js kann also über eine presigned URL laden.
- **PDF in der App:** Angezeigt wird es mit dem vorhandenen `PdfSeiten`. Neu ist die Prop `seite?: number`: Nach dem Rendern scrollt
  die Ansicht zu dieser Seite. Suchbegriffe im PDF hervorzuheben ist **nicht** Teil des Plans (später möglich über die pdf.js-Textebene).
- **Seiten in der App:**
  - `/protokolle/suche` ist eine eigene Seite mit Filtern.
  - `/protokolle/archiv/:id` ist die Detailseite eines Archiv-PDFs.
  - `/protokolle` zeigt die Archiv-Einträge in der Jahresgruppe mit dem Badge „Archiv“ und bekommt oben die Schaltfläche „Suchen“.
- Alle drei Seiten sind **mobile first**, es sind keine Finanzen-Arbeitsseiten.

## Datenmodell

Neue Migrationen ab `0333_`, je Datei ein Statement, Down-Dateien in `down/`. Fremdschlüssel gibt es wegen DSQL nicht, Indizes kommen
per `CREATE INDEX ASYNC` in eigenen Migrationen.

- `0333_protokoll_archiv.sql`: Tabelle `protokoll_archiv`
  - `id text PRIMARY KEY` (UUID)
  - `sha256 text NOT NULL`
  - `datum date NOT NULL`
  - `art text NOT NULL`
  - `titel text NOT NULL`
  - `dateiname text NOT NULL` (Originalname)
  - `s3_key text NOT NULL`
  - `groesse integer NOT NULL`
  - `seiten integer NOT NULL`
  - `erstellt_am timestamptz NOT NULL`
  - `geaendert_von text` (sub, NULL beim Import)
  - `geaendert_am timestamptz NOT NULL`
- `0334_protokoll_archiv_sha_idx.sql`: `CREATE UNIQUE INDEX ASYNC IF NOT EXISTS protokoll_archiv_sha_idx ON protokoll_archiv (sha256)`
  (gegen doppelte Importe).
- `0335_protokoll_archiv_seiten.sql`: Tabelle `protokoll_archiv_seiten` mit
  - `archiv_id text NOT NULL`
  - `seite integer NOT NULL`
  - `text text NOT NULL`
  - `PRIMARY KEY (archiv_id, seite)`
- Drizzle-Schema in `packages/api/src/db/schema.ts`. Neue Einträge in `docs/datenbank.md`.

Der Aufbau des Index liest `protokoll_archiv` und `protokoll_archiv_seiten` vollständig, dazu `protokolle.inhalt` und `kopf` der
abgeschlossenen Protokolle. Das passiert nur bei Änderungen. Eine Suche liest aus der Datenbank nur die Texte der angezeigten
Fundstellen, per Primärschlüssel.

## Shared (`packages/shared/src/protokolle.ts`, ggf. neue Datei `protokollSuche.ts`)

- `protokollKlartext(dokument): { abschnitt: ProtokollAbschnitt; text: string }[]` geht rekursiv durch das TipTap-JSON.
  - Gesammelt werden alle `text`-Knoten (auch im `content` von Bausteinen) sowie die String-Werte in `attrs.daten` von Bausteinen.
    Ausgenommen sind Schlüssel `id`, `*Id`, `sub` und `*Sub` sowie Werte, die wie UUIDs aussehen.
  - Absätze werden mit `\n` getrennt.
  - Vorlage für die einzelnen Bausteine ist `packages/web/src/protokoll/dokumentDaten.ts`. Die generische Variante reicht aber, solange
    Titel und Freitexte der Bausteine im Text landen. Ein Unit-Test über alle `BAUSTEIN_TYPEN` stellt sicher, dass kein Freitext fehlt.
- `protokollKopfKlartext(kopf, mitglieder)`: Gäste und die Namen der Teilnehmenden (Usernames), damit die Suche nach einer Person auch
  ihre Anwesenheit findet.
- `suchNormalisieren(s)`: die Normalisierung von oben. Dazu `fundstelle(text, begriffe, laenge = 160)`: ein Ausschnitt um den ersten
  Treffer, mit den Bereichen der Treffer (`[start, ende][]`) für die Hervorhebung. Die Positionen werden über eine Zuordnung
  „normalisierter Index → Originalindex“ zurückgerechnet, weil NFD die Länge ändert.
- DTOs und Zod-Schemas:
  - `ProtokollSucheAnfrage` mit `q` (2–200 Zeichen), `von?` und `bis?` (Jahr), `art?` und `quelle?` (`alle` / `app` / `archiv`).
  - `ProtokollSucheTrefferDto` mit `quelle`, `id`, `titel`, `datum`, `art`, `offiziell?` (nur App) und
    `fundstellen: { ort: string; seite?: number; ausschnitt: string; markierungen: [number, number][] }[]`. `ort` ist der deutsche
    Abschnittsname bzw. „Seite N“.
  - `ProtokollArchivDto` und `ProtokollArchivListeEintragDto` sowie `ProtokollArchivAendern` (`datum`, `art`, `titel`).

## API

- `packages/api/src/protokollArchiv.ts`
  - Store `ProtokollArchivStore`: `alle()`, `holen(id)`, `seitenAlle()` (für den Index), `aendern(id, daten, sub)`, `loeschen(id)` und
    `anlegen(eintrag, seiten)` (nur für das Skript).
  - `createProtokollArchivStore(db)` sowie `protokollArchiv.fake.ts`.
  - `ProtokollArchivDateien`: `anzeigeUrl(key)` (presigned GET, 3600 s, `ResponseContentType: application/pdf`,
    `ResponseContentDisposition: inline; filename*=UTF-8''<dateiname>`), `loeschen(key)` und `hochladen(key, bytes)` (nur Skript).
    Muster: `finanzarchiv.ts:51-130`.
- `packages/api/src/protokollSuche.ts`
  - `indexBauen({ protokolle, archiv, mitglieder, kalender }): MiniSearch` ist eine reine Funktion und wird auch vom Import-Skript
    genutzt.
  - `createProtokollSuche({ ..., indexDatei })` mit `suchen(anfrage)`, `neuAufbauen(start)` (baut, prüft `stand`, schreibt) und
    `neuAufbauenAnstossen()`.
  - `indexDatei` ist das S3-Interface: `etag()`, `lesen()` (inklusive Entpacken), `schreiben(daten)`. Ein Fake im Speicher kommt für
    die Tests dazu.
  - Der geladene Index ist ein gecachtes Promise samt ETag. Schlägt das Laden fehl, wird das Promise sofort verworfen, wie beim
    `authCache`.
  - Die Filter (Jahr, Art, Quelle) werden als MiniSearch-`filter` angewendet. Ausgegeben werden höchstens 50 Protokolle, sortiert nach
    Score, bei gleichem Score nach Datum absteigend.
  - `neuAufbauenAnstossen()` ruft die Lambda asynchron selbst auf, mit dem Auftrag `{ art: 'suchindex' }` im vorhandenen
    Auftrags-Dispatcher neben dem Datenexport. Lokal und in Tests läuft der Aufbau direkt im Prozess, ohne darauf zu warten.
  - Der nächtliche Schedule ruft denselben Auftrag auf.
- DI: `Deps` in `app.ts:96` bekommt `protokollArchiv`, `protokollArchivDateien` und `protokollSuche`. Verdrahtet wird in
  `bootstrap.ts` (neben Zeile 218/229), die Fakes kommen in `app.test.ts`.
- Routen in `routes/protokolle.ts`. Wichtig: `suche` und `archiv` **vor** `/:id` registrieren.

  | Route                               | Recht                  | Inhalt                                                                                                    |
  | ----------------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------- |
  | `GET /api/protokolle/suche`         | `protokolle:lesen`     | Query wie `ProtokollSucheAnfrage` → `{ treffer: ProtokollSucheTrefferDto[] }`; 400 bei ungültiger Anfrage |
  | `GET /api/protokolle/archiv/:id`    | `protokolle:lesen`     | `ProtokollArchivDto` inkl. `pdfUrl`; 404                                                                  |
  | `PUT /api/protokolle/archiv/:id`    | `protokolle:schreiben` | `ProtokollArchivAendern` → DTO; stößt den Neuaufbau an                                                    |
  | `DELETE /api/protokolle/archiv/:id` | `protokolle:schreiben` | löscht die Zeilen und das S3-Objekt (S3 nach der DB, außerhalb der Transaktion); stößt den Neuaufbau an   |
  | `GET /api/protokolle` (erweitert)   | `protokolle:lesen`     | zusätzlich `archiv: ProtokollArchivListeEintragDto[]` (`id`, `titel`, `datum`, `art`)                     |

- `PUT /:id/status` (Abschließen und Wieder-Öffnen) und das Erstellen der offiziellen Kopie rufen nach Erfolg
  `deps.protokollSuche.neuAufbauenAnstossen()` auf. Ein Fehler beim Anstoßen wird geloggt, lässt die Anfrage aber nicht scheitern,
  der nächtliche Aufbau holt es nach. Speichern eines Entwurfs stößt nichts an.
- Tests:
  - Unit-Tests für `protokollKlartext`, `suchNormalisieren`/`fundstelle` und `protokollSuche`: Umlaute, Präfix, Tippfehler, Phrase,
    Filter, Gruppierung, Entwürfe nicht im Index, Neuladen bei geändertem ETag, überholter Aufbau überschreibt keinen neueren,
    veraltete `optionen`-Version führt zum Neuaufbau.
  - Mess-Skript (nicht in CI): baut den Index aus der dev-Datenbank und gibt die Größe unkomprimiert, mit gzip und mit Brotli sowie
    die Zeiten für Aufbau, Packen, Entpacken und `loadJSON` aus. Danach misst ein Testaufruf auf dev die Ladezeit in der Lambda
    (Log-Zeile `suchindex geladen` mit Dauer und Größe).
  - Routen-Tests in `app.test.ts`: Rechte, 400 und 404.

## Infra

- `infra/modules/app/main.tf:168-172`: Präfixe `protokollarchiv/*` und `suchindex/*` in die IAM-Liste der Lambda. Wenn die
  ListBucket-Condition (Zeile 191-193) Präfixe aufzählt, kommen sie dort ebenfalls hinein. Für das Archiv braucht die Lambda nur GET
  und DELETE, für den Suchindex GET, HEAD und PUT. Der Import läuft lokal mit `AWS_PROFILE=C4`.
- Nächtlicher Schedule `${local.name}-suchindex` (Muster `finanz_export`), Ziel ist die API-Lambda mit dem Auftrag
  `{ art: 'suchindex' }`.
- `memory_size` nur nach Messung erhöhen (siehe oben).

## Import-Skript (`packages/api/src/db/protokollArchiv-cli.ts`)

Script in `packages/api/package.json`: `"archiv-import": "tsx --env-file-if-exists=.env.local src/db/protokollArchiv-cli.ts"`. Root:
`"protokolle:archiv": "pnpm --filter @c4/api archiv-import"`. Neue Abhängigkeit `pdfjs-dist` in `packages/api` als
devDependency (gleiche Version wie im Web, Import aus `pdfjs-dist/legacy/build/pdf.mjs`).

1. `pnpm protokolle:archiv lesen <ordner> [--manifest archiv.csv]`
   - Liest alle `*.pdf` rekursiv ein, berechnet SHA-256, Seitenzahl und Text je Seite. Den Text speichert es neben dem Manifest
     als Cache `<manifest>.texte/<sha256>.json`, damit `importieren` nicht erneut parst.
   - Schreibt die CSV (`;`-getrennt, UTF-8 mit BOM, damit Excel sie korrekt öffnet) mit den Spalten `datei;sha256;datum;art;titel;
seiten;textzeichen;datum_quelle;hinweis`.
     - `datum_quelle` ist `dateiname`, `text` oder leer.
     - `hinweis` ist z. B. „kein Text“, „Datum fehlt“, „Duplikat von …“ oder „schon importiert“ (Abgleich gegen die Datenbank).
   - Am Ende gibt es eine Zusammenfassung aus: Anzahl, ohne Text, ohne Datum, Gesamtmenge Text in MB.
2. Du prüfst und korrigierst die CSV. Zeilen, die nicht importiert werden sollen, löschst du.
3. `pnpm protokolle:archiv importieren --manifest archiv.csv [--trockenlauf]`
   - Prüft alle Zeilen (Datum gültig, `art` in `PROTOKOLL_ARTEN`, Titel nicht leer, `textzeichen > 0` oder `--ohne-text`).
     Bei einem Fehler bricht der Import **vor** dem ersten Schreiben mit einer Liste aller Fehler ab.
   - Je Datei: PutObject `protokollarchiv/<sha256>.pdf` (`ContentType application/pdf`), dann `anlegen` in einer Transaktion
     (Archiv-Zeile plus Seiten). Schon vorhandene `sha256` werden übersprungen.
   - Gibt den Fortschritt aus. Abbrechen und erneut starten ist gefahrlos.
   - Baut am Ende den Suchindex mit `indexBauen` und schreibt ihn nach S3. Es gibt Größe und Dauer aus, das ist die erste Messung.

- Die Umgebung kommt aus `.env.local` (`pnpm dev:env` für dev). Für prod läuft das Skript mit der prod-Env, `markEnvironment` gibt
  die Umgebung deutlich aus, und es fragt vor dem Schreiben nach („Nach <env> importieren? (j/N)“). Ablauf: zuerst dev, prüfen,
  dann prod.
- Der Kopf der Datei dokumentiert die Nutzung. Dazu kommt ein Abschnitt in `docs/protokolle.md`.

## Web

- `packages/web/src/PdfSeiten.tsx`: neue Prop `seite?: number`. Nach `replaceChildren` wird
  `container.children[seite-1].scrollIntoView({ block: 'start' })` aufgerufen. `BelegDatei` bleibt unverändert.
- Neue Seite `pages/ProtokollSuchePage.tsx` (`/protokolle/suche`)
  - Oben steht ein Suchfeld (`TextInput` `type="search"`, Größe `md`). Gesucht wird beim Absenden (Enter oder Schaltfläche) und
    zusätzlich nach 400 ms ohne Eingabe ab 2 Zeichen.
  - Darunter stehen die Filter:
    - „Von“ und „Bis“ als Jahres-Auswahl
    - „Art“: Alle / Sitzung / Mitgliederversammlung
    - „Quelle“: `SegmentedControl` mit Alle / App / Archiv
  - Am Handy sind die Filter in einem einklappbaren Bereich, ab `sm` stehen sie in einer Zeile, unten ausgerichtet.
  - Der Zustand liegt in der URL (`?q=&von=&bis=&art=&quelle=`), damit „Zurück“ die Treffer wieder zeigt.
  - Treffer erscheinen als Karten (die ganze Karte ist klickbar): Titel, Datum, Badge „Archiv“ bzw. „Offiziell“, darunter die
    Fundstellen mit `ort` und dem Ausschnitt, in dem die `markierungen` mit `<Mark>` hervorgehoben sind.
  - Leer-, Lade- und Fehlerzustand auf Deutsch, z. B. „Keine Treffer für …“.
  - Ziele: Bei App-Protokollen `/protokolle/:id`, bei Archiv-Einträgen `/protokolle/archiv/:id?seite=N`.
- Neue Seite `pages/ProtokollArchivPage.tsx` (`/protokolle/archiv/:id`)
  - `ZurueckLink` zu `/protokolle`.
  - Titel, Datum, Art und Originaldateiname.
  - Schaltflächen „PDF öffnen“ (neuer Tab, presigned URL) und „Herunterladen“.
  - Darunter `PdfSeiten` mit `seite` aus der Query.
  - Mit Schreibrecht kommt ein Menü dazu:
    - „Bearbeiten“ öffnet einen Dialog mit Datum, Art und Titel.
    - „Löschen“ öffnet einen Bestätigungsdialog mit dem Text „Das PDF wird endgültig gelöscht.“
  - Dialoge, Datumsfeld und Auswahl kommen aus den vorhandenen Bausteinen (`docs/ui-bausteine.md` vorher lesen).
- `ProtokollePage.tsx`
  - Die Archiv-Einträge aus `archiv` werden nach Jahr gruppiert und mit den App-Protokollen nach Datum zusammengeführt.
  - Sie bekommen das Badge „Archiv“ und führen zu `/protokolle/archiv/:id`.
  - In der Kopfzeile kommt die Schaltfläche „Suchen“ (Icon Lupe) dazu.
- Router: `routes/protokolleRouten.tsx` bekommt `suche` und `archiv/:id`, beide vor `:id` und mit `protokolle:lesen`. Hooks und
  API-Aufrufe kommen in `protokollDaten.ts` bzw. in das vorhandene Query-Muster.
- Die Navigation bleibt unverändert, die Suche ist über `/protokolle` erreichbar.

## E2E

- `packages/e2e/routen.ts`: `/protokolle/suche` und `/protokolle/archiv/:id`.
- `setup/idQuellen.ts`: Für `archiv/:id` kommt die Id aus `/api/protokolle` (Feld `archiv`). Ist das Archiv auf dev leer, wird die
  Route mit `ueberspringen` und Begründung markiert, bis der dev-Import gelaufen ist.
- Prüfabläufe (Spec-Regeln aus CLAUDE.md):
  - Suche (Spec: protokoll-suche.spec.ts, liest nur Daten, deckt aber Filter und Navigation ab, die der Layout-Test nicht abdeckt)
  - Archiv-Metadaten ändern (Spec: protokoll-suche.spec.ts)
  - Archiv löschen (Spec: protokoll-suche.spec.ts, mit einem eigens importierten E2E-PDF, Titel-Präfix `E2E`)

## Doku

- `docs/protokolle.md`: Überblick, Seiten, Datenmodell, Dateien und API erweitern. Neuer Abschnitt `## Suche und Archiv` (Index,
  Normalisierung, TTL, Import-Ablauf). Alternativ eine eigene Unterseite `docs/protokolle/suche-archiv.md` mit Verweis.
- `docs/datenbank.md`: Migrationen 0333–0335.
- `docs/ui-bausteine.md`: `PdfSeiten` mit der neuen Prop `seite`. Wird die Ausschnitt-Hervorhebung ein allgemeiner Baustein
  (`Fundstelle`), kommt er dort auch hinein.
- `docs/e2e.md`: nur falls `ueberspringen` nötig ist.

## Phasen (je ein frischer `implementer`)

1. Shared und API: Migrationen, Schema, Stores und Fakes, `protokollKlartext`, Normalisierung, Suche mit Indexdatei und Neuaufbau,
   Routen, Tests, Infra (IAM, Schedule), Mess-Skript.
2. Import-Skript und Doku zum Import, danach Testimport von 2–3 Beispiel-PDFs auf dev (lokaler Stack). Nach deinem vollständigen
   dev-Import misst das Mess-Skript die Kompressionsvarianten, die gewählte Variante wird festgelegt.
3. Web: `PdfSeiten`-Prop, Suchseite, Archivseite, Liste, Router, `routen.ts` und `idQuellen.ts`.
4. Doku vervollständigen, `pnpm e2e` (Layout) und `browser-check` der neuen Flows am Handy.

## Offene Punkte

- Der echte Bestandsimport auf dev und später prod läuft durch dich (die PDFs liegen bei dir). Das Skript läuft lokal.
- Hervorhebung im PDF und semantische Suche (Embeddings) sind bewusst nicht enthalten. Beides lässt sich später auf der gleichen
  Text-Tabelle aufbauen.

## Stand der Umsetzung

Abgeschlossen: vom Nutzer nach drei Feedback-Runden abgenommen, PR https://github.com/jSebestyen590/C4/pull/149 (Branch
`protokoll-suche`) nach grünem CI gemergt. Flow-Specs: `packages/e2e/protokoll-suche.spec.ts` (alle vier Prüfabläufe, gegen dev
grün; „Archiv löschen“ importiert sein PDF selbst per Import-Skript, braucht `packages/api/.env.local` und AWS-Zugang).

### Wichtige Dateien

- DB: Migrationen `0333`–`0335`, Schema `packages/api/src/db/schema.ts` (`protokollArchiv`, `protokollArchivSeiten`).
- Shared: `packages/shared/src/protokollSuche.ts` (Klartext, Normalisierung, `fundstelle`, DTOs, Schemas).
- API: `packages/api/src/protokollArchiv.ts` (+ `.fake.ts`), `packages/api/src/protokollSuche.ts` (Index, Laden, Neuaufbau, Suche),
  Routen in `packages/api/src/routes/protokolle.ts`, Auftrag in `packages/api/src/lambda.ts`, Verdrahtung `bootstrap.ts`.
- Skripte: `packages/api/src/db/protokollArchiv-cli.ts` (Import), Logik `packages/api/src/protokollArchivImport.ts`,
  `packages/api/src/db/suchindexMessen-cli.ts` (Messung).
- Web: `pages/ProtokollSuchePage.tsx`, `pages/ProtokollArchivPage.tsx`, `ProtokollePage.tsx`, `Fundstelle.tsx`, `protokollListe.ts`,
  `protokollDaten.ts`, `PdfSeiten.tsx` (Prop `seite`), `routes/protokolleRouten.tsx`.
- Infra: `infra/modules/app/main.tf` (IAM `protokollarchiv/*`, `suchindex/*`; Schedule `c4-<env>-suchindex`).

### Abweichungen vom Plan

- `GET /api/protokolle` liefert `{ protokolle, archiv }` statt eines Arrays.
- Lambda-Auftrag heißt `{ c4: 'suchindex' }` (der Handler erkennt Aufträge am Feld `c4`), auch im Schedule.
- `indexDatei.kopf()` statt `etag()`: ein HeadObject liefert ETag und `stand` (S3-Metadatum). HEAD auf fehlenden Key gibt ohne
  `ListBucket` 403, das zählt als „Datei fehlt“.
- `anlegen` schreibt erst die Seiten, dann den Eintrag (keine Transaktion, Aufräumen bei Fehler); `indexBauen` ignoriert verwaiste Seiten.
- Titel-Vorschlag im Import: „<Art> <TT.MM.JJJJ>“. Relative Pfade im Skript gegen `INIT_CWD`, daher absolute Pfade verwenden.
- Phrasensuche prüft höchstens 300 Protokolle × 20 Treffer nach.
- Log-Zeilen: `suchindex geladen: <ms> ms, <Bytes> Bytes, stand …`, `suchindex neu aufgebaut: <ms> ms, <n> Dokumente, stand …`,
  `suchindex verworfen: überholt, …`.

### Messwerte (dev, 3 Mini-PDFs + App-Protokolle, 21 Dokumente)

- Mess-Skript: Aufbau aus DB 1262 ms (lokal gegen dev), Index unkomprimiert 0,03 MB, gzip 0,01 MB (Packen 4 ms, Entpacken 1 ms),
  Brotli 0,01 MB (8 ms / 0 ms), `loadJSON` 4 ms, heapUsed 81 MB.
- Lambda `c4-dev-api`: 512 MB, arm64, Timeout 900 s, Event-Retries 0. Schedule `c4-dev-suchindex` `cron(30 3 * * ? *)` Europe/Berlin.
- Neuaufbau in der Lambda (4 Läufe, warm): Billed 356 / 313 / 480 / 698 ms, Max Memory 178–199 MB → Ø 0,23 GB-s ≈ 3,3·10⁻⁶ $.
- Laden bei der Suche (6 Läufe): 45–92 ms, Ø 70 ms (≈ 0,035 GB-s).
- Keine Schleife: 4 Neuaufbauten für 4 Auslöser im Messfenster.
- Monat heute: 40 Neuaufbauten ≈ 9 GB-s + Laden bei ≤ 1930 Kaltstarts ≈ 68 GB-s → ≈ 0,001 $.
- Hochrechnung echter Bestand (5–15 MB Text, Schätzung, Dauer höchstens linear): Neuaufbau ≤ 85–250 s je Lauf (< 900 s Timeout),
  zusammen realistisch 0,03–0,1 $/Monat, pessimistisch < 1 $. Speicher voraussichtlich < 512 MB; nach dem echten Import einmal
  `Max Memory Used` des Neuaufbaus prüfen.
- **Kompression:** bei 0,03 MB nicht aussagekräftig. Die Datei bleibt unkomprimiert (Entscheidung Nutzer). Nach dem echten dev-Import
  `pnpm --filter @c4/api suchindex-messen` erneut laufen lassen und die Ladezeit (`suchindex geladen`) prüfen; erst bei Ladezeiten
  deutlich über 1 s gzip erwägen (Änderung nur in `packen`/`entpacken` in `protokollSuche.ts`).

### Feedback-Runde 1

- Treffer öffnen in einer Vorschau (`protokoll/TrefferVorschau.tsx`, Drawer rechts, am Telefon Vollbild) statt auf der
  Protokollseite. URL-Parameter `offen=<quelle>:<id>` und `f=<Fundstellen-Index>`. Geöffnet wird per Push, Zurück schließt die
  Vorschau, ◀ ▶ wechseln per replace zwischen den Treffern. Der Zähler zählt Treffer, nicht Fundstellen.
- Die Vorschau springt zur Fundstelle (App: `[data-id=<knotenId>]`, PDF: Seite bzw. erster Treffer) und markiert die
  Suchbegriffe über die CSS Custom Highlight API (`textHervorheben.ts`, auch über Textknoten hinweg). `PdfSeiten` bekommt die Prop
  `begriffe` und rendert dafür die pdf.js-Textebene. Der Sprung berücksichtigt die Kopfhöhe (`scroll-padding-top`).
- `useDokumentEingabe` fasst den Aufbau der Dokument-Eingabe zusammen; `ProtokollPage` und die Vorschau nutzen ihn gemeinsam.
- Fundstellen von App-Treffern tragen `knotenId` und `pfad` (Gliederungstitel, Event- und Kategorienamen serverseitig). Die
  Titel-Logik liegt jetzt in `shared/src/protokollTitel.ts`.
- PDF-Gliederung: Der Import leitet die Überschriften je Seite ab (`api/src/pdfGliederung.ts`, `pdfLesen.ts`): Lesezeichen, sonst
  Schrift/Größe, Wörterliste (Ebene 1) und nummerierte Punkte (Ebene 2), mit Rauschfiltern. Gespeichert wird in der Spalte
  `protokoll_archiv_seiten.ueberschriften` (Migration `0336`, text/JSON, weil DSQL kein jsonb kennt). Die Suche bildet daraus den
  Pfad. Ergebnis über die 212 PDFs des Nutzers: mit Gliederung 81 % (2008–13, nur nummerierte Punkte), 90 % (2014–17), 97–100 %
  (ab 2018). Ebene 2 enthält etwas Restrauschen. Bereits importierte Einträge haben keine Überschriften; sie müssen mit
  frischem `lesen` neu importiert werden.
- Zu 45 Word-Vorlagen gibt es kein gleichnamiges PDF, vor allem 2006–2009 (dort ist nur ein PDF vorhanden). Der Import liest nur
  PDFs.

### Feedback-Runde 2

- Suchseite: Infotext und „Zur Liste“ entfernt; Info-Popover (`FeldLabel`) mit der Syntax am Label „Suchbegriff“.
- Von/Bis bieten nur Jahre mit Protokollen an (aus `useProtokolle()`, `protokollJahre` in `protokoll/sucheLogik.ts`); Von > Bis
  zieht das andere Feld nach (`jahrBereichAnpassen`). Art ist ein SegmentedControl (am Telefon vertikal).
- Vorschau: zweites Pfeilpaar „Stelle im Protokoll k / n“ über alle markierten Vorkommen (lokaler Zustand, kein URL-Parameter),
  aktuelle Stelle orange (`protokoll-treffer-aktiv`). Die Fundstellen-Zeile folgt der aktuellen Stelle (App: Pfad aus `dto.inhalt`
  über `stellenOrte`, PDF: Seite). Markieren in `protokoll/useStellenMarkierung.ts` (stabile Abhängigkeiten, MutationObserver
  für spätes Nachrendern, dabei kein erneutes Scrollen).
- `ProtokollDokumentAnsicht` umschließt jeden Baustein mit `<div data-baustein-id style="display:contents">`; der Anker
  `span[data-id]` davor bleibt für Gliederungssprünge.
- Archiv-Bestand des Nutzers (`~/Downloads/Protokolle`): 41 Word-Protokolle ohne PDF per Word in PDF gewandelt, alle Dateien
  auf `yyyy-mm-dd_<Sitzungsart>[_Zusatz]` umbenannt (Liste `~/Downloads/Protokolle-Umbenennung-2026-12-11.tsv`). Bei Terminen mit
  mehreren Fassungen (`_offiziell`/`_inoffiziell`) ist noch offen, welche importiert wird.

### Feedback-Runde 3

- Art-Filter komplett entfernt (UI, URL, API, Index-Feld; `SUCHINDEX_OPTIONEN_VERSION` = 2 → einmaliger Neuaufbau).
- Pfeile für Stellen und Treffer laufen um; ausgegraut nur bei ≤ 1. Alle Fundstellen je Protokoll (keine Begrenzung auf 3;
  Phrasen-Nachprüfung weiter höchstens 20 Abschnitte/Seiten).
- Startstelle und Ort-Zeile kennen Todo-Punkte (`li[data-id]`), Abschnitte und den Kopf (`.pk-dok-kopf`).
- Tippfehler-Treffer werden markiert (`trefferBereiche` mit denselben Fuzzy-Konstanten wie die Suche, in shared).
- Mindestlänge 3 Zeichen (`SUCHE_MIN_ZEICHEN`). Neue Syntax `*teil` (auch in Phrasen): Abgleich gegen das Index-Vokabular
  (`index.toJSON().index`, gecacht), höchstens 500 Terme, exakte ODER-Suche; markiert wird nur der Teil. Kein zweiter Index.

### Offene Punkte

- Bestandsimport dev erledigt (2026-12-11): 241 PDFs (eine Fassung je Termin; Scan 2014-09-02 ohne Text, `--ohne-text`).
  `suchindex-messen` danach: 925 Dokumente, 1,52 MB (gzip 0,38 MB), Aufbau aus der DB 2,8 s, Laden 56 ms, heap lokal 248 MB.
  Lambda (dev, warmer Container, 2026-12-12): `suchindex geladen: 1092 ms` (1,6 MB aus S3), Request 2,2 s, Max Memory Used
  178 → 213 MB von 512 MB. Die Zeit geht fast ganz in den S3-Download (Parsen lokal 56 ms); gzip (0,38 MB) würde vor allem den
  verkürzen. Vorerst nicht nötig, nur das erste Suchen je Container wartet; bei spürbarer Wartezeit gzip ergänzen.
- Bestandsimport prod durch den Nutzer, sobald prod aufgesetzt ist (README Schritt 10, `pnpm dev:env prod`); danach dieselbe Messung.
- Archivseite zeigt bei unbekannter Id nur „Das Protokoll konnte nicht geladen werden.“ (generisch, kein eigenes „nicht gefunden“).
- Flow-Specs für die vier Prüfabläufe sind geschrieben (`packages/e2e/protokoll-suche.spec.ts`, Helfer `helfer/protokollArchiv.ts`);
  „Archiv löschen“ importiert sein E2E-PDF selbst per Import-Skript.
- Flaky Smoke `[phone] /protokolle/:id` beobachten.

## Prüfabläufe

### Protokoll-Suche

Route: /protokolle · Breite: Telefon · Spec: protokoll-suche.spec.ts (rein lesend, aber neuer Flow mit URL-Zustand, Filtern und Navigation; als stabile Regression sinnvoll)
Vorbedingung: Archiv-Protokolle „E2E Sitzung 12.03.2008" (2 Seiten; Seite 1 „Erste Seite Sitzung Vorstand", Seite 2 „Zweite Seite"), „E2E Mitgliederversammlung 05.06.2009" und „E2E Löschtest 31.01.2010" sind eingespielt. Außerdem gibt es ein abgeschlossenes App-Protokoll, dessen Text „Vorstand" enthält. Login als Testuser2.

1. Seite /protokolle öffnen
2. Erwartet sichtbar: Link „Suchen"; Überschriften „2010", „2009", „2008" mit je einem Eintrag mit Badge „Archiv"
3. Klick Link "Suchen"
4. Öffne /protokolle/suche?von=2008&bis=2009 (dev hat viele echte Archiv-PDFs, die E2E-Sitzung läge sonst hinter der ersten Seite), Feld "Suchbegriff" = "vorstand" (nicht absenden, Debounce abwarten)
5. Erwartet: URL enthält `q=vorstand`; Treffer „E2E Sitzung 12.03.2008" mit Badge „Archiv", „Seite 1", Text „Erste Seite Sitzung Vorstand"; „Vorstand" hervorgehoben (mark)
6. Feld "Suchbegriff" = "Vorsta", Erwartet: gleicher Archiv-Treffer; Feld = "Vorstnad", Erwartet: gleicher Archiv-Treffer
7. Feld "Suchbegriff" = "\"zweite seite\"", Erwartet: Treffer „E2E Sitzung 12.03.2008" mit „Seite 2"
8. Klick Info-Icon am Label „Suchbegriff“. Erwartet: Popover mit der Syntax (Anführungszeichen, Wortanfang, Tippfehler), nicht über den Rand; kein Infotext zu App/Archiv und kein Link „Zur Liste“ auf der Seite
9. Feld "Suchbegriff" = "vorstand"; Klick Button "Filter" (klappt auf). Erwartet: „Von (Jahr)“/„Bis (Jahr)“ bieten nur Jahre mit Protokollen an (z. B. 2026, 2009, 2008)
10. Auswahl "Von (Jahr)" = jüngstes Jahr, dann "Bis (Jahr)" = "2008". Erwartet: „Von“ springt auf 2008, URL `von=2008&bis=2008`, nur der Archiv-Treffer 2008 bleibt, Filter-Button zeigt Zähler. Danach beide zurücksetzen
11. Segment "Quelle" = "App". Erwartet: URL enthält `quelle=app`, kein Treffer mit Badge „Archiv", App-Protokoll „Sitzung" sichtbar
12. Segment "Quelle" = "Alle"; kein Filter „Art“ vorhanden
13. Feld "Suchbegriff" = "ab". Erwartet: Hinweis „Bitte gib mindestens 3 Zeichen ein.“, keine Anfrage an `/api/protokolle/suche`
14. Feld "Suchbegriff" = "*stand". Erwartet: Treffer „E2E Sitzung 12.03.2008“, im Ausschnitt nur „stand“ in „Vorstand“ markiert; Feld = "stand" (ohne Sternchen) liefert diesen Treffer nicht
15. Feld "Suchbegriff" = "\"sitzung *stand\"" (Phrase mit Wortteil). Erwartet: Treffer „E2E Sitzung 12.03.2008“, „Sitzung Vorstand“ markiert; Feld = "\"seite *stand\"" liefert keinen Treffer (zwischen „Seite“ und „Vorstand“ steht „Sitzung“)
16. Feld "Suchbegriff" = "Vorstnad". Erwartet: „Vorstand“ im Ausschnitt markiert (Tippfehler-Treffer)
17. Feld "Suchbegriff" = "vorstand" (App- und Archiv-Treffer). Erwartet: über der Trefferliste ein Segment „Sortierung“ (Neueste zuerst / Älteste zuerst), „Neueste zuerst“ aktiv, das App-Protokoll steht vor dem Archiv-Treffer 2008. Klick „Älteste zuerst“: URL `sortierung=alt`, Archiv-Treffer zuerst; zurück auf „Neueste zuerst“: kein `sortierung` in der URL. Das Segment steht nur bei mehr als einem Treffer da. Die Vorschau-Pfeile folgen der angezeigten Reihenfolge.
18. Feld "Suchbegriff" = "vorstand" ohne Filter (mehr als 20 Treffer). Erwartet: über der Liste „20 von N Protokollen“, 20 Karten, unter der Liste Button „Weitere Treffer laden“ (volle Breite); Klick lädt weiter (40 Karten bzw. alle, Zähler „40 von N Protokollen“, bei allen „N Protokolle“), der Button verschwindet, wenn alles geladen ist. In der Vorschau steht „n / N“ (N = Gesamtzahl); „Nächster Treffer“ bei der letzten geladenen Karte lädt die nächste Seite und springt auf deren ersten Treffer.
    Erwartet insgesamt: kein horizontales Scrollen, Eingabe-Schrift ≥ 16px, Touch-Ziele ≥ 42px, keine Konsolenfehler.
    Das Öffnen der Treffer (Overlay) deckt der Ablauf „Protokoll-Suche mit Treffer-Vorschau“ ab.

### Protokoll-Suche mit Treffer-Vorschau

Route: /protokolle/suche · Breite: Telefon · Spec: protokoll-suche.spec.ts (ändert keine Daten, aber URL-/Overlay-Verhalten mit Browser-Zurück ist fehleranfällig; läuft gegen feste E2E-Testdaten)
Vorbedingung: Archiv-Eintrag „E2E Sitzung 12.03.2008“ (PDF mit Seite 1 „Erste Seite Sitzung Vorstand“, Seite 2 „Zweite Seite“) und mindestens ein App-Protokoll mit „Vorstand“ im Text. Login als Testuser2.

1. Öffne /protokolle/suche?von=2008&bis=2009 (dev hat viele echte Archiv-PDFs; die E2E-Sitzungen liegen sonst hinter der ersten Seite), Feld „Suchbegriff“ = „vorstand“ (Debounce abwarten)
2. Klick auf die Trefferkarte „E2E Sitzung 12.03.2008“ (Titel)
3. Prüfe: URL enthält `offen=archiv:`; Dialog mit Titel „E2E Sitzung 12.03.2008“, Button „Vorschau schließen“, Link „Protokoll öffnen“, Zähler „n / m“; Fundstellen-Zeile „Seite 1“ im Kopf
4. Klick Button „Nächster Treffer“, prüfe Zähler +1 und URL enthält `offen=app:`; Fundstellen-Zeile „Ort · Pfad“; Markierung (`CSS.highlights.get('protokoll-treffer').size` > 0) im Sichtfeld und nicht vom Kopf verdeckt; Klick „Vorheriger Treffer“, prüfe Zähler wieder wie vorher
5. Klick Button „Vorschau schließen“; prüfe Dialog zu, URL ohne `offen`, Trefferliste noch sichtbar
6. Klick auf die einzelne Fundstelle „Erste Seite Sitzung Vorstand“ (Seite 1); prüfe URL enthält `offen=archiv:<id>` (`f=` nur bei einer Fundstelle ab der zweiten), Markierung > 0
7. Browser-Zurück; prüfe Dialog zu und keine neue Anfrage an `/api/protokolle/suche`
8. Feld „Suchbegriff“ = „seite“, Klick Trefferkarte „E2E Sitzung 12.03.2008“; prüfe 2 Canvas-Seiten, „Stelle im Protokoll k / 2“, aktuelle Stelle orange (`protokoll-treffer-aktiv`), Canvas-Text darunter lesbar; „Vorherige/Nächste Stelle“ wechseln zwischen Seite 1 und 2 und laufen am Rand um (Startstelle je nach Trefferreihenfolge), die Fundstellen-Zeile folgt („Seite 1“/„Seite 2“)
   8a. Feld „Suchbegriff“ = „vorstand“, Klick in der Karte des App-Treffers auf die zweite Fundstelle; prüfe Startstelle liegt in diesem Baustein (orange), Fundstellen-Zeile „Abschnitt · Pfad“ wie in der Karte; „Nächste Stelle“ bis zum Ende: jede Stelle unter dem Kopf sichtbar, Zeile folgt, am Ende läuft „Nächste Stelle“ um
   8b. Suche „gedruckt“, Treffer „E2E Mitgliederversammlung 05.06.2009“ öffnen; prüfe „Stelle im Protokoll 1 / 1“, beide Stellen-Pfeile deaktiviert
9. Öffne direkt `/protokolle/suche?q=vorstand&offen=archiv:<id>&f=0`; prüfe Dialog offen; Klick „Vorschau schließen“; Liste bleibt, URL `?q=vorstand`
10. Erneut öffnen, Klick Link „Protokoll öffnen“; prüfe URL `/protokolle/archiv/<id>?seite=…` bzw. bei App-Treffer `/protokolle/<id>`
    Erwartet insgesamt: kein horizontales Scrollen, Kopf-Buttons ≥ 42px, keine Konsolenfehler.

### Archiv-Metadaten ändern

Route: /protokolle/archiv/:id · Breite: Telefon · Spec: protokoll-suche.spec.ts (ändert Daten)
Vorbedingung: Archiv-Eintrag „E2E Mitgliederversammlung 05.06.2009" (Art Mitgliederversammlung, Datum 05.06.2009, PDF mit dem Text „Gedruckt"), Login als Admin (Testuser2)

1. Öffne /protokolle, Klick auf Eintrag „E2E Mitgliederversammlung 05.06.2009" (Badge „Archiv")
2. Prüfe: Link „Protokolle", Überschrift „E2E Mitgliederversammlung 05.06.2009", Text „Fr, 05.06.2009 · Mitgliederversammlung", „Datei: Protokoll MV.pdf", Links „PDF öffnen" und „Herunterladen" mit href, PDF-Canvas sichtbar
3. Klick auf das Aktionsmenü (Button „Weitere Aktionen“ neben dem Titel), dann auf den Menüeintrag „Bearbeiten"
4. Im Dialog „Archiv-Protokoll bearbeiten": Feld „Titel" = „E2E MV geändert"
5. Feld „Datum" = 06.06.2009 (Date-Input, Wert 2009-06-06)
6. Feld „Art" (Select): Klick, Option „Sitzung" wählen
7. Klick Button „Speichern"
   Erwartet: Dialog schließt sich; Seite zeigt „E2E MV geändert" und „Sa, 06.06.2009 · Sitzung"
8. Öffne /protokolle: Eintrag „E2E MV geändert" mit „Sa, 06.06.2009" steht unter der Überschrift „2009", mit Badge „Archiv"
9. Öffne /protokolle/suche?q=Gedruckt
   Erwartet: Treffer „E2E MV geändert" mit „Sa, 06.06.2009 · Sitzung", „Seite 1" und Snippet mit „Gedruckt" (der Index wird asynchron aktualisiert, ggf. warten und neu laden)
10. Aufräumen: zurück auf die Archivseite, „Bearbeiten", Titel = „E2E Mitgliederversammlung 05.06.2009", Datum = 05.06.2009, Art = „Mitgliederversammlung", „Speichern"
    Erwartet: Seite zeigt wieder „E2E Mitgliederversammlung 05.06.2009" und „Fr, 05.06.2009 · Mitgliederversammlung"
    Hinweise für die Spec: „Art" ist ein Mantine-Select (Optionen erst nach Klick sichtbar); „Bearbeiten" ist ein Menüeintrag, kein Button.

### Archiv löschen

Route: /protokolle/archiv/:id · Breite: Telefon · Spec: protokoll-suche.spec.ts (ändert Daten; die Spec importiert das E2E-PDF vorher selbst per Import-Skript)
Vorbedingung: Eigens importiertes E2E-PDF als Archiv-Eintrag „E2E Löschtest 31.01.2010" (Text „Nur Text ohne irgendein Datum"), Testuser2 (Admin) eingeloggt. Der Eintrag ist durch die Suche „irgendein" auffindbar.

1. Öffne /protokolle/suche?q=irgendein
2. Prüfe: Treffer „E2E Löschtest 31.01.2010" (Badge „Archiv")
3. Öffne /protokolle, Klick auf Eintrag „E2E Löschtest 31.01.2010" (Id aus URL merken)
4. Klick Button „Weitere Aktionen", Klick Menüeintrag „Löschen"
5. Dialog „Archiv-Protokoll löschen" mit Text „Das PDF wird endgültig gelöscht."; Klick Button „Abbrechen"
6. Erwartet: Dialog zu, URL bleibt `/protokolle/archiv/<id>`, Titel „E2E Löschtest 31.01.2010" sichtbar
7. Klick Button „Weitere Aktionen", Klick „Löschen", im Dialog Klick Button „Löschen"
8. Erwartet: Weiterleitung nach `/protokolle`; Liste enthält „E2E Löschtest 31.01.2010" nicht mehr; Gruppe „2010" nicht mehr vorhanden (falls einziger Eintrag)
9. Öffne `/protokolle/archiv/<id>` direkt
10. Erwartet: Meldung „Das Protokoll konnte nicht geladen werden.", Link „Protokolle"; kein weißer Bildschirm
11. Öffne `/protokolle/suche?q=irgendein` (ggf. bis ca. 30 s wiederholen, Index wird asynchron neu gebaut)
12. Erwartet: kein Treffer „E2E Löschtest 31.01.2010" mehr
    Erwartet insgesamt: keine Konsolenfehler außer dem 404 in Schritt 9; kein horizontales Scrollen; Dialog-Buttons ≥ 42px.
