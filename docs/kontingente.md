# Kontingente

## Überblick

Für manche Events vereinbart eine Gastgeberin vorab ein **Kontingent**: Sie zahlt die Getränke ihrer Gäste bis zu einer Summe. Die App ersetzt die Papierliste: Kontingent am Event anlegen, am Handy per Tipp abstreichen, abschließen. Es ist ein Nebenbuch wie das Buch ([buch.md](./buch.md)): keine Journalbuchungen, keine Konten. Alles Geld läuft bar über die Eventkasse. Plan: [plans/kontingente.md](./plans/kontingente.md).

Abschnitte: Arten und Ablauf, Bargeld, Rechte, Abstreichen, Storno und Abschluss, Rechnungsentwurf, Betragsliste und Tasten, Event löschen, Datenmodell, API, Seiten, Benachrichtigungen, Wichtige Dateien

## Arten und Ablauf

- **Vorauszahlung** (`vorauszahlung`): Anlegen mit Empfänger und erster Einzahlung (Pflicht, > 0). Abstreichen verbraucht den Rest (Σ Einzahlungen − Σ Verbrauch, nie < 0). Aufstocken ist eine weitere Einzahlung. Abschluss „Rest auszahlen“ (Betrag = Rest, auch 0).
- **Nachträglich** (`nachtraeglich`): Anlegen nur mit Empfänger. Abstreichen ohne Grenze, die Summe ist Σ Verbrauch. Abschluss „Bar bezahlt“ oder „Per Rechnung“ (optional Notiz für weitere Posten).
- Empfänger ist ein Mitglied (`StatusName`) oder ein externer Name, genau eins. Je Event gibt es mehrere Kontingente; der Empfänger wird nicht auf Eindeutigkeit geprüft.
- Abgesagte Events und Events, die länger als 7 Tage vorbei sind (`kassenzaehlungOffen` wie beim Kassenzählen, der Server erzwingt es): keine neuen Kontingente, vorhandene bleiben bedienbar.

## Bargeld

Es gibt **keine Journalbuchungen**. Einzahlungen, Aufstocken, Rest-Auszahlung und Barzahlung am Ende laufen bar über die Eventkasse und erscheinen deshalb in deren Zählung und Abrechnung ([finanzen.md](./finanzen.md), „Barkassen“). Jede Bestätigung nennt die Richtung („200,00 € bar in die Eventkasse erhalten?“, „X € bar aus der Eventkasse an <Name> zurückgeben?“). Der Event-Abschnitt zeigt zur Nachvollziehbarkeit „Bar über die Kasse: +… / −…“. „Per Rechnung“ ist kein Bargeld, sondern markiert das Kontingent für die Finanzer:in.

## Rechte

Alles am Event (anlegen, aufstocken, abstreichen, stornieren, abschließen, Beträge anpassen, Betragsliste lesen): `kasse:zaehlen`. Übersicht unter Finanzen: `finanzen:lesen`. Betragsliste pflegen: `finanzen:verwalten`. Rechnungsentwurf anlegen: `finanzen:buchen`.

## Abstreichen

- Auf der Kontingent-Seite sind die **gewählten Beträge des Kontingents** (`tasten`, siehe „Betragsliste“) große Tasten (`BetragTasten`, siehe [ui-bausteine.md](./ui-bausteine.md)). **Jeder Tipp bucht sofort** einen eigenen Verbrauchs-Eintrag wie ein Strich auf Papier (`formel` = Bezeichnung und Betrag, z. B. „Bier 1,50“). Die Tipps werden im Client nacheinander gesendet (Warteschlange, `abstreichLogik.ts`), jeder mit eigenem Idempotenz-Schlüssel.
- Mehrere Geräte: Die Kontingent-Seite lädt den Stand selbst neu (`useKontingent` in `kontingentDaten.ts`, nur diese Query; global bleibt `refetchOnWindowFocus` aus): alle 10 s, solange die Seite sichtbar ist, und bei Rückkehr in den Tab/die App. Kein Intervall nach gültigem Abschluss und solange eigene Tipps in der Warteschlange sind (`kontingentNeuladenIntervall`); vor dem Übernehmen einer eigenen Buchung wird ein laufendes Neuladen abgebrochen (`cancelQueries`), damit der Stand nicht auf einen älteren Wert zurückspringt. Ein anderes Gerät sieht neue Striche also nach höchstens ~10 s; Überzug verhindert ohnehin der Server (409).
- Mitglieder auf den Kontingent-Seiten sind nicht verlinkt (nur `StatusName`: fett in Statusfarbe).
- Feedback: Taste leuchtet sofort beim Tipp grün auf (optimistisch, keine Drück-Animation) mit kurzer Vibration (`haptik.ts`, nur wo `navigator.vibrate` existiert, nicht iOS Safari); der Stand leuchtet erst nach der Bestätigung (bei `prefers-reduced-motion` nur Farbwechsel) (keine Rückgängig-Leiste; ein Fehltipp wird über den Knopf **Stornieren** am Eintrag im Verlauf zurückgenommen). Schlägt eine Buchung fehl, öffnet sich ein großer Dialog „Nicht abgestrichen“ (Betrag, Fehlertext, starke Vibration, bleibt bis **OK**; mehrere Fehler in Folge teilen sich einen Dialog, „N Buchungen fehlgeschlagen“). Bei 409 mit Rest bleibt danach der Hinweis „Nur noch X € übrig“ mit „Rest abstreichen“ / „Aufstocken“. Schnelles Mehrfachtippen auf dieselbe Taste (Pause ≤ 1,5 s) zeigt ab dem 2. Tipp eine Blase „2×“, „3×“ … auf der Oberkante der Taste; Pause oder andere Taste beginnt wieder bei 1.
- Freie Eingabe: `BetragFeld` mit `rechnen`, der Rechentastatur auf Touch-Geräten (`RechenTastatur`, weil native Handy-Zahlentastaturen keine Operatoren haben) und `ergebnisAnzeigen` („= 4,50 €“) und darunter ein voller Knopf „Abstreichen“ (leuchtet ebenfalls sofort); der Ausdruck wird als `formel` gespeichert.
- Vorauszahlung erschöpft: Tasten mit Betrag > Rest sind ausgegraut, ein Tipp darauf zeigt „Nur noch X € übrig“ mit „Nur Rest abstreichen (X €)“ und „Aufstocken“; den Rest zahlt der Gast selbst. Die API lehnt Überzug mit 409 und `restCent` ab.

## Storno und Abschluss

- Einträge und Abschlüsse werden nie geändert: Korrektur per Storno (Gegeneintrag mit `storno_von`, negativer Betrag, Begründung Pflicht, im Dialog mit „Vertippt“ vorbelegt). Stornierte Einträge stehen grau durchgestrichen im Verlauf.
- Der **Abschluss** speichert seinen Betrag als Snapshot; der Client schickt den erwarteten Betrag mit, weicht der Stand ab (paralleles Abstreichen), antwortet die API mit 409 „Stand hat sich geändert“. Die Abschluss-Art muss zur Kontingent-Art passen (sonst 400). „Per Rechnung“ über 0,00 € lehnt die API mit 400 ab (im Dialog nicht wählbar), stattdessen „Bar bezahlt“.
- Nach dem Abschluss sind Einzahlung, Abstreichen und Storno von Einträgen gesperrt (409). **Abschluss stornieren** storniert den Abschluss (Begründung), das Kontingent ist wieder offen. Gültiger Abschluss = neuester ohne Storno-Gegenzeile.
- Stand nach „Rest ausgezahlt“: groß „Rest 0,00 €“ mit Zusatz „X € ausgezahlt“ (`kontingentStandAnzeige` in `kontingentDaten.ts`, gilt auf Kontingent-Seite, Event-Karte und Finanzen-Übersicht). Ist ein Rechnungsentwurf angelegt (und nicht verworfen) oder schon die Rechnung gestellt, lässt sich der Abschluss nicht mehr stornieren; die Seite sagt das und verlinkt den Entwurf bzw. „Zur Rechnung Nr. …“ (`finanzen:lesen`). Nach „Entwurf verwerfen“ oder einer Stornorechnung zur gestellten Rechnung gilt das Kontingent wieder als „per Rechnung ohne Entwurf“: Abschluss stornierbar, neuer Entwurf anlegbar.
- Abschließen-Dialog: Betrag mit „Weiter“, dann die Rückfrage zum Bargeld bzw. zur Rechnung. Bei 0,00 € (Rest oder „Bar bezahlt“) entfällt die Rückfrage, der erste Schritt hat direkt „Abschließen“. Ändert sich der Betrag währenddessen auf über 0,00 €, gilt wieder der zweistufige Weg.
- Idempotenz: derselbe Schlüssel liefert 200 mit dem vorhandenen Datensatz.

## Rechnungsentwurf

Unter `/finanzen/kontingente` stehen die „Per Rechnung“-Kontingente. „Rechnungsentwurf anlegen“ (`finanzen:buchen`) legt über `rechnungEntwurfAnlegen` einen Entwurf an ([finanzen.md](./finanzen.md), „Rechnungen“): Empfänger vorbelegt bei Mitglied, sonst leer; Leistungszeitraum = Event-Datum; ein Freitext-Posten „Getränkekontingent <Event> (<Datum>)“ über die Summe. Der Steuersatz ist der Regelsatz aus den gepflegten Steuersatz-Zeiträumen zum heutigen Datum (wie beim Stellen); Leistungszeitraum und Postentext behalten das Event-Datum. Danach geht es zu `/finanzen/rechnungen/entwurf/:id`. Die Entwurfs-Id wird in `kontingent_rechnungsentwuerfe` vermerkt; solange der Entwurf besteht, ist ein zweiter ausgeschlossen (409), und der Abschluss lässt sich nicht stornieren (409). „Entwurf verwerfen“ (`DELETE /api/finanzen/rechnung-entwuerfe/:id`) trägt zusätzlich eine Zeile in `kontingent_entwurf_verworfen` ein; der Store ignoriert beim Lesen Vermerke mit so einer Zeile (insert-only, nichts wird gelöscht). Danach lässt sich ein neuer Entwurf anlegen (neuer Vermerk, der alte bleibt als verworfen stehen). Wird der Entwurf gestellt, schreibt dieselbe Transaktion eine Zeile in `kontingent_entwurf_gestellt` (Vermerk, Rechnung). Der Vermerk bleibt gültig: kein zweiter Entwurf, kein Storno, keine Erinnerung „ohne Rechnungsentwurf“; API und Seiten liefern statt `rechnungsentwurfId` dann `rechnungId`/`rechnungNummer` (Link „Zur Rechnung Nr. …“). Ist die Rechnung storniert (`fin_rechnungen.storno_von` zeigt auf sie), zählt der Vermerk beim Lesen nicht mehr: neuer Entwurf, Abschluss stornierbar, Erinnerung erneut (eigene Marke je Storno).

## Betragsliste und Tasten

Die Finanzen pflegen unter `/finanzen/kontingente/betraege` **einen Pool** möglicher Preise (Bezeichnung optional, Betrag, Reihenfolge, höchstens 30; Pfeile hoch/runter, Speichern ersetzt die ganze Liste), z. B. „Bier Mitglied“ 1,10 € und „Bier extern“ 1,50 €. Beim **Anlegen** eines Kontingents wählt der Ersteller daraus einzeln die passenden Beträge (`BetragAuswahl`, Checkbox-Zeilen, nichts vorausgewählt, optional). Die Auswahl wird als **Kopie** (Bezeichnung + Betrag, keine Referenz) in `kontingent_tasten` gespeichert: Spätere Änderungen am Pool wirken nur auf neue Auswahlen, nicht auf bestehende Kontingente. Alte Kontingente ohne Tasten haben einfach keine.

Auf der Kontingent-Seite zeigen die Tasten nur die gewählten Beträge. „Beträge anpassen“ (offenes Kontingent, `kasse:zaehlen`) öffnet dieselbe Auswahl und ersetzt sie (`PUT /kontingente/:id/tasten`). Angepasst wird nur aus den Vorgaben (eigene Beträge gibt es nur über die freie Eingabe). Server: Jede Taste muss im aktuellen Pool vorkommen (gleiche Bezeichnung und gleicher Betrag) oder schon im Kontingent sein (veraltete lassen sich behalten und entfernen), sonst 400. Abgeschlossen: 409. Ohne Tasten steht „Keine Beträge gewählt, gib den Betrag frei ein oder passe die Beträge an“. Ist der Pool leer, steht in der Auswahl „Die Finanzen haben noch keine Beträge hinterlegt.“

## Event löschen

Ein Event mit Kontingenten lässt sich nicht löschen (409 „Event hat Kontingente, sag es stattdessen ab“); Absagen bleibt möglich.

## Datenmodell

Migrationen `0337`–`0355` und `0415`–`0416` (Indizes `ASYNC`, je eine eigene Datei). Alle Tabellen außer `kontingent_betraege` und `kontingent_tasten` (beide Konfiguration, werden ersetzt) sind **nur INSERT** (Guard `finanzenNurInsert.test.ts`).

| Tabelle                         | Inhalt                                                                                                         |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `kontingent_betraege`           | Betragsliste (`bezeichnung`, `betrag_cent`, `position`); einzige änderbare Tabelle (Konfiguration)             |
| `kontingent_tasten`             | gewählte Beträge je Kontingent (Kopie: `bezeichnung`, `betrag_cent`, `position`), ersetzt per delete + insert  |
| `kontingente`                   | `event_id`, `art`, `mitglied_sub` oder `extern_name`, `notiz`, `idempotenz_schluessel`                         |
| `kontingent_eintraege`          | `typ` (`einzahlung`/`verbrauch`), `betrag_cent` (Storno negativ), `formel`, `storno_von`, `storno_begruendung` |
| `kontingent_abschluesse`        | `art` (`rest_ausgezahlt`/`bar_bezahlt`/`rechnung`), `betrag_cent`, `notiz`, `storno_von`, `storno_begruendung` |
| `kontingent_rechnungsentwuerfe` | `kontingent_id`, `abschluss_id`, `entwurf_id` (je Abschluss mehrere nur, wenn die früheren verworfen sind)     |
| `kontingent_entwurf_verworfen`  | `vermerk_id` (unique): der Entwurf dieses Vermerks wurde verworfen, der Vermerk zählt nicht mehr               |
| `kontingent_entwurf_gestellt`   | `vermerk_id` (unique), `rechnung_id`: aus dem Entwurf wurde diese Rechnung                                     |

Drizzle in `packages/api/src/db/schema.ts`. Rest-Prüfung und Abschluss laufen in einer Transaktion mit `sperreBeruehren(tx, 'kontingent:<id>')`.

## API

| Methode | Pfad                                                     | Recht                | Zweck                                    |
| ------- | -------------------------------------------------------- | -------------------- | ---------------------------------------- |
| GET     | `/api/kontingente?eventId=`                              | `kasse:zaehlen`      | Kontingente eines Events mit Stand       |
| GET     | `/api/kontingente/:id`                                   | `kasse:zaehlen`      | Kontingent mit Einträgen und Abschlüssen |
| POST    | `/api/kontingente`                                       | `kasse:zaehlen`      | anlegen (mit `tasten`)                   |
| PUT     | `/api/kontingente/:id/tasten`                            | `kasse:zaehlen`      | gewählte Beträge ersetzen                |
| POST    | `/api/kontingente/:id/eintraege`                         | `kasse:zaehlen`      | Einzahlung/Verbrauch                     |
| POST    | `/api/kontingente/eintraege/:id/storno`                  | `kasse:zaehlen`      | Eintrag stornieren                       |
| POST    | `/api/kontingente/:id/abschluss`                         | `kasse:zaehlen`      | abschließen                              |
| POST    | `/api/kontingente/abschluesse/:id/storno`                | `kasse:zaehlen`      | Abschluss stornieren                     |
| GET     | `/api/kontingent-betraege`                               | `kasse:zaehlen`      | Betragsliste (Pool)                      |
| PUT     | `/api/kontingent-betraege`                               | `finanzen:verwalten` | Betragsliste ersetzen                    |
| GET     | `/api/finanzen/kontingente?status=offen\|rechnung\|alle` | `finanzen:lesen`     | Übersicht über alle Events               |
| POST    | `/api/finanzen/kontingente/:id/rechnungsentwurf`         | `finanzen:buchen`    | Rechnungsentwurf anlegen                 |

## Seiten

- Event-Seite (`/kalender/events/:id`): Abschnitt „Kontingente“ mit Karten je Kontingent und „Kontingent anlegen“ (nur mit `kasse:zaehlen`).
- `/kalender/events/:id/kontingente/:kontingentId`: Kopf mit Stand, Tasten (gewählte Beträge, „Beträge anpassen“), freie Eingabe, Aufstocken, Abschließen, Verlauf mit Storno (die neuesten 10 Einträge, darunter „Alle n Einträge anzeigen“ / „Weniger anzeigen“), darunter der Graph „Abgestrichen über die Zeit“ (`KontingentVerlaufDiagramm.tsx`, Werte aus `kontingentVerlauf.ts`; bei beiden Arten die Summe der Abstreichungen, Einzahlungen und Auszahlung zählen nicht; erst ab zwei Abstreichungen; Antippen zeigt Zeit, Summe und Änderung). Mobile first.
- `/finanzen/kontingente`: Übersicht (Tabelle ab `md`, Karten darunter), Filter offen / per Rechnung / alle, Rechnungsentwurf. Kachel auf `/finanzen`, Hilfetext `HILFE.kontingente`.
- `/finanzen/kontingente/betraege`: Betragsliste (Pool) pflegen.

## Benachrichtigungen

Zwei abschaltbare Push-Arten (Bereich „Getränke-Kontingente“, Details in [benachrichtigungen.md](./benachrichtigungen.md#kontingente)):

- `kontingente.abschliessen`: Erinnerung „Kontingent abschließen“ bei Event-Ende und am Folgetag um 12:00, solange ein Kontingent des Events
  offen ist. Empfänger sind die Mitglieder der letzten Schicht und die verantwortliche Person, ohne Rechteprüfung. Ein offenes Kontingent
  verlinkt direkt auf die Kontingent-Seite, mehrere auf das Event.
- `kontingente.finanzen`: täglich ab 9:00 an Inhaber:innen von `finanzen:buchen`, nur über neue Fälle (nach Event-Ende offen oder per
  Rechnung ohne Rechnungsentwurf), Link auf `/finanzen/kontingente`.

## Wichtige Dateien

- Shared: `packages/shared/src/kontingente.ts` (Schemas, DTOs, `kontingentStand`, `formelAusAuswahl`).
- API: `packages/api/src/kontingente.ts` (Store, plus `.fake.ts`), `packages/api/src/routes/kontingente.ts`; Löschsperre in `packages/api/src/kalender.ts`; Push in `packages/api/src/kontingentBenachrichtigungen.ts`.
- Web: `EventKontingente.tsx`, `BetragTasten.tsx`, `BetragAuswahl.tsx`, `abstreichLogik.ts`, `haptik.ts`, `kontingentDaten.ts`, `kontingentVerlauf.ts`, `KontingentVerlaufDiagramm.tsx`, `pages/KontingentPage.tsx`, `pages/FinanzenKontingentePage.tsx`, `pages/FinanzenKontingentBetraegePage.tsx` (alle unter `packages/web/src/`).
- E2E: Routen in `packages/e2e/routen.ts`, Id-Quelle in `packages/e2e/setup/idQuellen.ts`.
