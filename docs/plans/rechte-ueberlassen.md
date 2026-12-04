# Rechte überlassen

Bisher: `Rechte = STATUS_PERMISSIONS[Status] ∪ ROLE_PERMISSIONS[Gruppen] ∪ Rechte der aktuellen Posten`
(`permissionsFor` in `packages/shared/src/roles.ts`, `authenticate` in `packages/api/src/auth.ts`, `rechteVon` in
`packages/api/src/posten.ts`). Neu kommt eine vierte Quelle dazu: **Rechteüberlassungen**.

## Ziel

1. **Postenüberlassung:** Wer einen Posten innehat (innerhalb des Rechtezeitraums seiner Besetzung), kann einzelne Rechte
   dieses Postens einem anderen Mitglied überlassen, optional befristet. Sie endet automatisch, sobald die Besetzung der
   überlassenden Person ihre Rechte verliert (Rechtezeitraum inkl. Übergangsmonat), der Posten archiviert wird oder der
   Posten das Recht nicht mehr gewährt.
2. **Direkte Vergabe:** Wer das neue Recht `rechte:vergeben` hat (Admins und Vorstandsposten), kann jedem Mitglied einzelne Rechte geben, optional befristet,
   ohne Bindung an einen Posten.
3. Die empfangende Person bekommt eine Push-Benachrichtigung (kein Mailversand: das System verschickt keine Mails an Mitglieder).

## Entscheidungen

- **Eigenes Recht `rechte:vergeben`** (nicht `users:manage`): steuert direkte Vergabe und Verwaltung fremder Überlassungen. In `PERMISSIONS`, `POSTEN_RECHTE`, `ROLE_PERMISSIONS.admin` (`packages/shared/src/roles.ts`), Label „Rechte vergeben“ in `i18n.ts`. Eine idempotente Migration gibt es den Vorstandsposten `vorstandsvorsitz`, `stellvertretender-vorstandsvorsitz`, `buchhaltung` (Muster wie `0086`/`0142`). Welche Rechte ein Posten gewährt, setzen weiter nur `users:manage`.
- **Umfang:** Auswahl einzelner Rechte. Wählbar sind bei einer Postenüberlassung nur Rechte, die der Posten aktuell gewährt
  (`posten_rechte`), bei direkter Vergabe alle aus `POSTEN_RECHTE`, aber nur solche, die die vergebende Person selbst hat
  (gleiche Regel wie beim Besetzen: „… gewährt Rechte, die du selbst nicht hast“, 403). Admins haben alle.
- **Wirksamkeit wird bei jedem Request berechnet** (wie Postenrechte), nichts wird bei Besetzungsende aktiv gelöscht.
  Ein Recht aus einer Überlassung gilt heute, wenn
  - `start_datum ≤ heute` und (`end_datum` leer oder `≥ heute`), und
  - bei Postenüberlassung zusätzlich: Besetzung `rechteAktiv(besetzung, heute)`, Posten nicht archiviert, Recht steht noch in `posten_rechte`.
- **Bindung an die Besetzung, nicht an den Posten:** Die Überlassung speichert die `besetzung_id` der überlassenden Person.
  Gibt sie den Posten ab, endet die Überlassung mit dem Rechtezeitraum dieser Besetzung, auch wenn andere den Posten weiter innehaben.
  Wiedergewählte behalten ihre Besetzung (siehe Protokoll-Wahlen), Überlassungen laufen also weiter.
- **Keine Weitergabe:** Überlassene Rechte lassen sich nicht weiter überlassen. Quelle einer Postenüberlassung ist immer eine
  eigene, rechte-aktive Besetzung. Ausnahme ergibt sich nur, wenn jemandem `rechte:vergeben` überlassen wird: dann darf er selbst
  direkt vergeben (bewusst so, aber nur Rechte, die er selbst hat).
- **Verwaltung:** Ändern (Rechte, Zeitraum) und Beenden einer Postenüberlassung dürfen alle Personen, die den Posten aktuell
  (rechte-aktiv) innehaben, sowie `rechte:vergeben`. Direkte Vergaben ändern/beenden nur `rechte:vergeben`. Die empfangende Person darf
  jede Überlassung an sich selbst zurückgeben (DELETE). Die `besetzung_id` bleibt beim Ändern die der ursprünglich überlassenden Person.
- **Beenden = löschen** (keine Historie, kein GoBD-Bezug). `erstellt_von_sub` und `erstellt_am` bleiben zur Nachvollziehbarkeit, solange sie besteht.
- Empfänger:in ≠ vergebende Person; Empfänger:in muss eine Profilzeile haben und aktiv (nicht deaktiviert) sein (400).
  Deaktivierte bekommen ohnehin 403 auf jeder Route; ihre Überlassungen bleiben stehen und werden mit angezeigt.
- Ende ≥ Start (400), Ende nicht in der Vergangenheit beim Anlegen (400). Start default heute, darf in der Zukunft liegen.
- Mehrere Überlassungen an dieselbe Person sind erlaubt (Rechte werden vereinigt), keine Überschneidungsprüfung.
- **Benachrichtigungen an Rechteinhaber:innen:** `inhaberMitRecht` (Privatparty-Benachrichtigungen, Finanzexport) berücksichtigt
  auch Empfänger:innen wirksamer Überlassungen. Wer ein Recht überlassen bekommt, macht die Arbeit und soll benachrichtigt werden.
- **Push:** neue Art `rechte.ueberlassen` in `BENACHRICHTIGUNGS_ARTEN`, abschaltbar, Standard an. Gesendet sofort beim Anlegen
  (nicht beim Ändern), Titel „Rechte überlassen“, Text z. B. „<username> hat dir als <Postenbezeichnung> folgende Rechte überlassen:
  Waren verwalten, Inventar verwalten (bis 31.12.2026).“ bzw. ohne „als …“ bei direkter Vergabe. URL `/app/profil`.
  Fehler beim Versand brechen das Anlegen nicht ab (loggen, wie die anderen Module).

## Datenmodell

DSQL: ein DDL-Statement pro Migration, Down-Migrationen in `packages/api/src/db/migrations/down/`. Nächste Nummer: `0283`.

| Migration                                 | Inhalt                                                                                                                                                                                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `0283_rechte_ueberlassungen.sql`          | `rechte_ueberlassungen`: `id` (uuid, PK), `empfaenger_sub` → `mitglieder`, `besetzung_id` → `posten_besetzungen` (nullable; null = direkte Vergabe), `start_datum` date, `end_datum` date null, `erstellt_von_sub` → `mitglieder`, `erstellt_am` timestamptz |
| `0284_rechte_ueberlassung_rechte.sql`     | `rechte_ueberlassung_rechte`: `ueberlassung_id` → `rechte_ueberlassungen` (on delete cascade, falls DSQL das kann, sonst im Store in einer Transaktion löschen), `recht` text; PK (`ueberlassung_id`, `recht`)                                               |
| `0285_…_empfaenger_idx.sql` (async index) | Index auf `rechte_ueberlassungen(empfaenger_sub)`                                                                                                                                                                                                            |
| `0286_…_besetzung_idx.sql`                | Index auf `rechte_ueberlassungen(besetzung_id)`                                                                                                                                                                                                              |
| `0287_vorstand_rechte_vergeben.sql`       | `posten_rechte`: `rechte:vergeben` für die drei Vorstandsposten (idempotent)                                                                                                                                                                                 |

Muster für Tabellen/Indizes und Drizzle-Schema wie bei `posten_rechte`/`posten_besetzungen` (Schema-Datei des API, dort wo `postenRechte` definiert ist).

**Achtung:** Löschen einer Besetzung (`DELETE /api/posten/:id/besetzungen/:bid`) muss ihre Überlassungen mitlöschen (FK), im selben Transaktionsblock.

## Shared (`packages/shared`)

- Typen `RechteUeberlassung` (DTO: `id`, `empfaenger` {sub, username, vorname, nachname, status, anrede}, `rechte: PostenRecht[]`,
  `start`, `ende|null`, `posten` {id, name, bezeichnung…}|null, `ueberlassenVon` (Mitglied-DTO der Besetzung bzw. `erstellt_von`),
  `erstelltVon` (Mitglied-DTO), `wirksam: boolean` (heute wirksam), `wirksameRechte: PostenRecht[]` (Schnittmenge mit aktuellen Postenrechten), `darfBearbeiten: boolean`)
- Eingabe `RechteUeberlassungDaten` (`empfaengerSub`, `rechte`, `start`, `ende|null`, `postenId|null`) mit Validierung (Zod o. ä. wie die anderen Eingaben).
- Reine Funktion `ueberlassungWirksam(u, heute, besetzung?, postenRechte?)` → wirksame Rechte; mit Tests (`rechteUeberlassung.test.ts`).
- `BENACHRICHTIGUNGS_ARTEN`: Art `rechte.ueberlassen`.

## API (`packages/api`)

- Neuer Store `rechteUeberlassungen.ts` (`createRechteUeberlassungenStore(db)`): `anlegen`, `aendern`, `loeschen`, `laden(id)`,
  `fuerPosten(postenId)`, `fuerMitglied(sub)`, `rechteVon(sub, heute)`, `empfaengerMitRecht(recht, heute)`. `rechteVon` in einer Query
  (Überlassung ⟕ Besetzung ⟕ Posten ⟕ posten_rechte), Filter über die shared-Funktion. Tests `rechteUeberlassungen.test.ts`.
- `auth.ts`/Bootstrap: `postenRechteOf` liefert künftig `posten.rechteVon ∪ ueberlassungen.rechteVon` (beide parallel). Doc-Kommentar anpassen.
- `inhaberMitRecht`: an den Aufrufstellen (`privatpartyBenachrichtigungen.ts`, `privatpartyMail.ts`, `finanzExport.ts`) die Vereinigung
  mit `empfaengerMitRecht` nutzen; am einfachsten eine kleine Funktion `inhaberMitRecht(recht)` im Bootstrap, die beide Stores fragt,
  und die Deps-Typen auf `{ inhaberMitRecht }` belassen. `routes/vcard.ts` nutzt `rechteVon`: prüfen, ob dort die effektiven Rechte gemeint sind (dann ebenfalls vereinigen).
- Testhelfer `test/appTestHelfer.ts` um den neuen Store erweitern.
- Routen `routes/rechteUeberlassungen.ts`:

| Route                                           | Wer                                                                                                    | Hinweise                                                                                                                                                                                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/rechte-ueberlassungen?posten=<id>`    | `posten:lesen`                                                                                         | Überlassungen aus Besetzungen dieses Postens (auch nicht mehr wirksame, solange vorhanden)                                                                                                                                                                           |
| `GET /api/rechte-ueberlassungen?mitglied=<sub>` | `mitglieder:lesen`                                                                                     | an dieses Mitglied (Postenüberlassungen und direkte)                                                                                                                                                                                                                 |
| `POST /api/rechte-ueberlassungen`               | mit `postenId`: rechte-aktive:r Inhaber:in des Postens oder `rechte:vergeben`; ohne: `rechte:vergeben` | Rechte ⊆ Postenrechte bzw. ⊆ eigene Rechte (403). Besetzung = eigene rechte-aktive Besetzung des Postens; Admin ohne Besetzung kann keine Postenüberlassung anlegen (400 „Du hast diesen Posten nicht inne.“) – für Admins gibt es die direkte Vergabe. Danach Push. |
| `PUT /api/rechte-ueberlassungen/:id`            | siehe Verwaltung                                                                                       | `{ rechte, start, ende }`, gleiche Prüfungen                                                                                                                                                                                                                         |
| `DELETE /api/rechte-ueberlassungen/:id`         | siehe Verwaltung + Empfänger:in                                                                        |                                                                                                                                                                                                                                                                      |

Fehlertexte deutsch, du-Form. `darfBearbeiten` im DTO je anfragender Person setzen.

## Web (`packages/web`)

Vor der Umsetzung `docs/ui-bausteine.md` lesen (Dialog-, Mitglied-Auswahl-, Datumsfeld-Bausteine wiederverwenden; Mitglied-Auswahl wie im
`BesetzungDialog`/Schlüssel: „username (Vorname Nachname)“, durchsuchbar). Mobile first.

- **Baustein `RechteUeberlassungDialog`** (neu, eine Datei): Empfänger:in (nur beim Anlegen), Rechte als Checkbox-Liste (Labels aus `i18n.ts`),
  Start (default heute), Ende optional; beim Ändern zusätzlich „Überlassung beenden“ (Bestätigung). In `ui-bausteine.md` eintragen.
- **Baustein `RechteUeberlassungListe`**: Karten (Handy) bzw. Tabelle ab `sm`: Empfänger:in (`StatusName`, verlinkt), Rechte als Badges,
  Zeitraum („seit 01.12.2026“, „bis 31.12.2026“, „unbefristet“), Quelle („von <username> als <Bezeichnung>“ bzw. „direkt von <username>“);
  nicht (mehr) wirksame grau mit Hinweis (z. B. „Posten abgegeben“, „beginnt am …“, „Recht vom Posten entfernt“). Ganze Karte/Zeile klickbar → Dialog, wenn `darfBearbeiten`.
- **`PostenDetailPage.tsx`:** Abschnitt „Überlassene Rechte“ unter „Besetzung“, Button „Rechte überlassen“ für rechte-aktive Inhaber:innen und
  `rechte:vergeben` mit eigener Besetzung; Rechteauswahl = Postenrechte.
- **`MitgliedPage.tsx`:** Abschnitt „Überlassene Rechte“ (an dieses Mitglied), nur wenn vorhanden oder für `rechte:vergeben`; Button
  „Rechte vergeben“ für `rechte:vergeben` (direkte Vergabe, Rechteauswahl = eigene Rechte ∩ `POSTEN_RECHTE`).
- **`ProfilPage.tsx`:** Abschnitt „Mir überlassene Rechte“ (nur wenn vorhanden), mit „Zurückgeben“ (Bestätigung). Ziel der Push-URL.
- Nach Änderungen `me` neu laden (Query invalidieren), damit `can()` sofort stimmt, wenn man sich selbst betrifft (Zurückgeben).
- `i18n.ts`: Label der neuen Benachrichtigungsart.

## Doku (im selben Change)

- `docs/members.md` → „Rechte“: Formel um „∪ wirksame Überlassungen“ ergänzen, Invarianten-Zeile anpassen, Seiten-/API-Tabelle ergänzen.
- `docs/posten.md` → „Rechte“: Abschnitt „Rechte überlassen“ (Kurzfassung der Entscheidungen oben), Routen-Tabelle.
- `docs/benachrichtigungen.md`: neue Art; Überblick-Liste der Nutzer ergänzen.
- `docs/ui-bausteine.md`: neue Bausteine.
- Keine neue Route in der App → kein Eintrag in `packages/e2e/routen.ts` nötig.

## Phasen (je ein `implementer`)

1. Migrationen, Drizzle-Schema, shared Typen/Funktionen + Tests, Store + Tests, `auth`/Bootstrap, `inhaberMitRecht`, Routen + Tests, Push.
2. Web: Bausteine, Posten-Detail, Mitgliedsseite, Profil, i18n.
3. Doku.

Danach `tester` (Typecheck, Unit, Lint, `pnpm e2e` gegen lokalen Stack), dann `browser-check` je Flow:
„Postenüberlassung anlegen/ändern/beenden (Posten-Detail, Handy)“, „direkte Vergabe (Mitgliedsseite)“, „Zurückgeben im Profil“.
**Migrationen → Deploy auf dev nötig** (vorher `gh run list --workflow deploy.yml --limit 5` prüfen, siehe CLAUDE.md).

## Prüfabläufe

### Postenüberlassung anlegen, ändern und beenden

Route: /posten/:id · Breite: Telefon · Spec: rechte-ueberlassen.spec.ts
Vorbedingung: Ein nicht archivierter Posten "E2E Rechte" mit Besetzungsbezeichnung (männlich "Tester", weiblich "Testerin", neutral "Tester:in") und den Rechten "Waren verwalten" und "Inventar verwalten". Testuser2 ist dort über "Zuweisen" mit Start heute besetzt. Ein weiteres Mitglied "Leon (Leon Pinker)" existiert. Der Posten wird über "Posten anlegen" mit Name "E2E Rechte" angelegt und beim Aufräumen archiviert.

1. Auf /posten/<id> Button "Rechte überlassen" klicken (nur sichtbar, wenn der Posten mindestens ein Recht hat und Testuser2 aktiv besetzt ist).
2. Feld "Mitglied": "Leon" tippen, Option "Leon (Leon Pinker)" wählen.
3. Checkbox "Waren verwalten" anhaken. Start ist mit heute vorbelegt.
4. Feld "Ende (optional)" = Datum in ca. einem Monat.
5. Klick Button "Überlassen".
   Erwartet: Meldung "Die Rechte wurden überlassen."; unter "Überlassene Rechte" eine Karte mit "Leon", Badge "Waren verwalten", Text "seit <heute>, bis <Ende>" und "von Testuser2 als Tester:in".
6. Klick auf die Karte (nicht auf den Namenslink "Leon"). Dialog "Überlassung ändern" mit "Für Leon" erscheint.
7. Checkbox "Inventar verwalten" anhaken, Feld "Ende (optional)" leeren, Klick Button "Speichern".
   Erwartet: Meldung "Die Überlassung wurde gespeichert."; Karte zeigt beide Badges und "unbefristet".
8. Karte erneut öffnen, Feld "Ende (optional)" = Datum vor dem Start, Klick Button "Speichern".
   Erwartet: Fehlertext "Das Ende darf nicht vor dem Start liegen." am Feld; Dialog bleibt offen.
9. Klick Button "Überlassung beenden". Bestätigungsdialog "Überlassung beenden?" erscheint, dann Klick Button "Beenden".
   Erwartet: Meldung "Die Überlassung wurde beendet."; Liste zeigt "Es sind keine Rechte überlassen."
10. Zusätzlich: Seite hat keinen horizontalen Scroll, die Konsole hat keine Fehler.
    Aufräumen: Button "Archivieren" auf dem Posten; danach ist "Rechte überlassen" nicht mehr sichtbar.

Hinweis für die Spec: Datumsfelder sind native date-Inputs, Wert über `fill` setzen.

### Direkte Vergabe (Mitgliedsseite)

Route: /mitglieder/<kennung> (z. B. /mitglieder/Leon) · Breite: Telefon · Spec: rechte-ueberlassen.spec.ts
Vorbedingung: Angemeldet als Admin (Testuser2). Ein anderes Mitglied (Leon) ohne aktive Überlassung.

1. Öffne /mitglieder/Leon; Abschnitt "Überlassene Rechte" zeigt "Diesem Mitglied sind keine Rechte überlassen."
2. Klick Button "Rechte vergeben"
3. Dialog "Rechte vergeben": Feld "Mitglied" ist deaktiviert und zeigt "Leon (Leon Pinker)"; Feld "Start" = heutiges Datum
4. Checkbox "Waren verwalten" anhaken
5. Feld "Ende (optional)" = Datum in einer Woche
6. Klick Button "Vergeben"
   Erwartet: Meldung "Die Rechte wurden überlassen."; Dialog zu; Karte mit Badge "Waren verwalten", "seit <heute>, bis <Ende>" und "direkt von Testuser2".
7. Klick auf die Karte; Dialog "Überlassung ändern" mit "Für Leon"
8. Feld "Ende (optional)" = Ende + 1 Tag; Klick Button "Speichern"
   Erwartet: Meldung "Die Überlassung wurde gespeichert."; Karte zeigt neues Ende.
9. Klick auf die Karte, Klick Button "Überlassung beenden", im Dialog "Überlassung beenden?" Klick Button "Beenden"
   Erwartet: Meldung "Die Überlassung wurde beendet."; Abschnitt zeigt wieder "Diesem Mitglied sind keine Rechte überlassen."
10. Öffne /mitglieder/Testuser2 (eigene Seite)
    Erwartet: Kein Button "Rechte vergeben".

### Zurückgeben im Profil

Route: /profil · Breite: Telefon · Spec: nein (braucht eine Überlassung an den eingeloggten Account von einem zweiten Account)
Vorbedingung: Ein zweites Mitglied mit `rechte:vergeben` (oder einer rechte-aktiven Besetzung) hat dem eingeloggten Mitglied ein Recht überlassen.

1. Öffne /profil; Abschnitt "Mir überlassene Rechte" zeigt die Überlassung (Rechte-Badges, Zeitraum, Quelle).
2. Klick Button "Zurückgeben", Bestätigung bestätigen.
   Erwartet: Eintrag verschwindet, Abschnitt verschwindet ohne weitere Einträge; überlassenes Recht ist sofort weg (z. B. Menüpunkt), ohne Neu-Login.
   Ohne Überlassung: Abschnitt "Mir überlassene Rechte" erscheint nicht (geprüft).

## Stand der Umsetzung

Branch `rechte-ueberlassen`, auf dev deployt (Migrationen 0283–0287 laufen dort). Typecheck, Lint, Unit (shared/api/web) und `pnpm e2e` (210) grün; Flows Postenüberlassung und direkte Vergabe im Browser geprüft.

Wichtige Dateien:

- Shared: `packages/shared/src/rechteUeberlassung.ts` (DTO, Schemas, `ueberlassungWirksam`), `roles.ts` (`rechte:vergeben`, `PERMISSION_LABELS` jetzt hier, von `web/src/i18n.ts` re-exportiert).
- API: Store `packages/api/src/rechteUeberlassungen.ts`, Routen `routes/rechteUeberlassungen.ts`, Push `rechteUeberlassungBenachrichtigung.ts`, effektive Rechte `effektiveRechte(sub)` in `routes/kontext.ts` (auch vCard, Kalender-Feed), `mitgliederMitRecht` vereinigt Empfänger:innen, `posten.ts` löscht Überlassungen mit der Besetzung (Transaktion).
- Web: `RechteUeberlassungDialog.tsx`, `RechteUeberlassungListe.tsx`, Abschnitte in `PostenDetailPage.tsx`, `MitgliedPage.tsx`, `ProfilPage.tsx`; `auth.tsx` hat `rechteNeuLaden()` (`me` ist keine react-query-Query).

Abweichungen vom Plan:

- IDs `text` (randomUUID) wie `posten_besetzungen`; DTO hat zusätzlich `hinweis` (Grund der Unwirksamkeit).
- Beim Ändern werden nur neu hinzugefügte Rechte geprüft; Ende darf beim Ändern in der Vergangenheit liegen.
- `GET ?mitglied=` ohne `mitglieder:lesen` erlaubt, wenn es die eigene sub ist (Profil).
- Store-Tests decken nur die reine Funktion `wirkung` ab (keine DB-Testinfrastruktur).

Offen:

- „Zurückgeben im Profil“ und der echte Push-Versand nur mit zweitem Account prüfbar (Re-Test durch User).
- Test-Posten "E2E Rechte" auf dev ist archiviert, die Besetzung von Testuser2 daran bleibt (UI kann sie nicht löschen).

Feedback-Runde 1 (2026-12-02, Commits `45d8e4a`, `d6a5aa3`, auf dev deployt):

- Besetzung mit Überlassungen löschen ging nicht (FK-Reihenfolge) → behoben; Überlassungen enden sofort, Bestätigungsdialog. Gleiches beim Mitgliedwechsel einer Besetzung.
- Liste und Push zeigen das effektive Ende (`ueberlassungEnde`, „bis … (Ende der Postenrechte)“); Übergangsmonat bleibt gewollt.
- Alle Mitglied-Auswahlen nutzen `MitgliedSelect` / neu `MitgliederMultiSelect` (Statusfarben), siehe `docs/ui-bausteine.md`. Nebeneffekt: Umschaltverhalten der Liste und Größe `md` überall.
- Die Besetzung von Testuser2 am Posten „E2E Rechte“ lässt sich jetzt löschen.
