# UI-Bausteine

Wiederverwendbare Komponenten, Hooks und Helfer im Web (`packages/web/src`) und die globalen Defaults aus `theme.ts`.

## Überblick

Bevor du ein Feld, einen Dialog, eine Liste oder ein Verhalten (z. B. „Dropdown öffnet erst bei Klick oder Eingabe“) neu
baust, schau hier nach, ob es das schon gibt, auch in einem anderen Feature. Wer einen Baustein anlegt, ändert oder ein
Verhalten aus einem Feature allgemein nutzbar macht, trägt ihn hier im selben Change ein: Datei, wofür, wichtige Props.
Verhalten, das an mehreren Stellen gleich sein soll, gehört in den Baustein oder ins Theme, nicht als Prop-Kombination an
einzelne Aufrufe.

Abschnitte: Theme-Defaults, Auswahlfelder, Zahlen und Beträge, Datum und Zeit, Mitglieder und Status, Listen und Layout,
Dialoge und Hinweise, Wörter, Rich-Text und Vollbild-Overlays, Sortieren, Entwürfe und Netz, Was es (noch) nicht gibt

## Theme-Defaults

`packages/web/src/theme.ts`, gilt für alle Aufrufe ohne eigene Props:

- Eingaben und Buttons (`Button`, `TextInput`, `Textarea`, `Select`, `MultiSelect`, `NumberInput`, `Autocomplete`,
  `TagsInput`, `FileInput`, `PasswordInput`, `Checkbox`, `Chip`): `size: 'md'` (42px hoch, 16px Schrift, kein iOS-Zoom).
- `cursorType: 'pointer'`: Links (`Anchor`), Schalter und Checkboxen zeigen den Klick-Cursor (Mantine-Standard ist `default`).
  `Badge` erbt den Cursor, damit er in klickbaren Zeilen und Tabs nicht zum Pfeil wird.
- `TextInput` und `Textarea`: `autoComplete: 'off'`, damit iOS im Feld „Name“ einer Schulung, eines Events usw. nicht den
  eigenen Namen vorschlägt. Felder für echte Personendaten setzen explizite Tokens (`username`, `given-name`, `family-name`,
  `tel`, `street-address`, `bday`, `email` wie in `ProfilPage`/`EmailAendern`); kein `name="name"` an Sachformularen.
- `Select` und `MultiSelect`: `autoComplete: 'off'`, `openOnFocus: false`. Die Liste öffnet erst bei Klick oder Eingabe;
  Enter springt per Tastatur zum nächsten Feld.
- `Popover` (und damit Dropdowns von Select/MultiSelect/Autocomplete/TagsInput, Menüs): `floatingStrategy: 'fixed'`, damit
  Listen in Modal/Drawer nach dem kurzen iOS-Fokus-Scroll nicht versetzt sitzen.
- `Combobox` (Listen von Select/MultiSelect/Autocomplete/TagsInput): Auf Touch-Geräten darf die Liste auch offen die Seite wechseln
  (Mantine friert sie sonst beim Öffnen ein) und wird nur so hoch wie der sichtbare Platz (`maxDropdownHeight` im Theme), damit sie nicht hinter der
  Handytastatur liegt. Sie wird auch nicht ausgeblendet, wenn das Feld als verdeckt gilt (`hideDetached: false`; iOS meldet das beim Aufklappen der Tastatur). Wer `comboboxProps.middlewares` oder `maxDropdownHeight` setzt, hebt das auf.
- `NativeSelect` für kurze, feste Listen in Dialogen am Handy (Vorbild „Kasse“ in `EventKasse.tsx`): Auf dem iPhone gingen dort Taps auf die
  Optionen eines `Select` verloren (in Chromium mit Touch nicht nachstellbar).
- Kein `inputMode` an Selects: Nicht durchsuchbare sind `readOnly` und öffnen keine Tastatur, durchsuchbare sollen sie
  am Handy öffnen.
- 42px-Touch-Ziele für `CloseButton`, `InputClearButton` (aria-label „Leeren“; das Kreuz eines `Select` ist `aria-hidden`, für Specs `clearButtonProps` mit eigenem Namen und `'aria-hidden': false` setzen), `Tabs`, `Switch`, `SegmentedControl`
  (Label), `Chip`, Umschalter im `PasswordInput`; `Pill` hat das aria-label „Entfernen“.
- `Switch`: Das Label sitzt immer vertikal mittig zum Schalter (Theme, `labelWrapper` mit `justifyContent: 'center'`,
  da Mantine ihn als Spalte anlegt). Keine eigenen `mt`/`mb` zum Ausrichten; in einer Zeile mit Feldern reicht
  `Group align="flex-end"`, der Switch ist wie ein `md`-Feld 42px hoch.

## Auswahlfelder

- `ListenSelect` / `ListenMultiSelect` (`ListenSelect.tsx`): durchsuchbares Select bzw. MultiSelect, dessen Liste sich per
  Chevron oder zweitem Klick ins Feld wieder schließt. `ListenMultiSelect` hat `schliessenNachWahl` (Liste schließt nach
  jeder Wahl, damit „Fertig“ im Dialog am Handy erreichbar bleibt). Für die Auswahl mehrerer Personen im Dialog:
  `ListenMultiSelect` mit `data-autofocus` und `schliessenNachWahl` (Vorbild `protokoll/BausteinFormulare.tsx`,
  `DienstEintragenModal.tsx`).
- `useListeUmschalten` (`ListenSelect.tsx`): derselbe Mechanismus als Hook (`{ offen, schliessen, props }` zum Spreaden),
  wenn Select/MultiSelect direkt gebraucht werden (z. B. `PersonenKnopf.tsx`).
- `MitgliedSelect` (`MitgliedSelect.tsx`): `ListenSelect` zur Wahl eines Mitglieds per `sub` aus einer Mitgliederliste
  (`mitgliedOptionen`), Optionen fett in Statusfarbe; z. B. „An“ in den Schlüssel-Übergabe-Dialogen.
  `MitgliederMultiSelect` (gleiche Datei): Mehrfachauswahl (Werte = `sub`, `ListenMultiSelect`; mit übergebenem `dropdownOpened`
  das Listenverhalten des Aufrufers). Beide: `mitglieder` (`email` optional), `optionenAendern` für Zusatz-/Sperr-Optionen oder
  Label-Zusätze; `mitgliedRenderOption(statusProValue)` für Selects mit eigenen Werten (z. B. Historie, Rechnungsempfänger).
  **Jede Mitglied-Auswahl nutzt diese Bausteine**, kein eigenes `Select` mit `mitgliedOptionen`.
- `RechteUeberlassungDialog` (`RechteUeberlassungDialog.tsx`): Dialog zum Überlassen bzw. Vergeben von Rechten (Mitglied-Select,
  Rechte als Checkboxen, Start/Ende) und, mit `ueberlassung`, zum Ändern und Beenden. `postenId` = aus der eigenen Besetzung
  (Rechte = Postenrechte), sonst direkte Vergabe (Rechte = eigene); `empfaenger` legt die Person fest. Dazu
  `useUeberlassungBeenden` und `useUeberlassungenAktualisieren` (Queries, `me` und `can()` neu laden).
- `PersonenKnopf` (`PersonenKnopf.tsx`): Icon-Knopf mit Anzahl, öffnet einen Dialog zum Eintragen der Personen eines
  Dienstes (Mitglieder, Anwärter:innen, EMs); im Schicht-Editor des Protokolls und beim Anlegen eines Events.
- `AdressFelder` (`AdressFelder.tsx`): Gruppe Straße, PLZ + Ort + Land (Ländercode, wird groß geschrieben) mit `werte`, `onAendern(patch)`, `fehler`, `disabled`; PLZ/Ort/Land stehen unten ausgerichtet in einer Zeile und brechen am Handy um. Rechnungs-Einstellungen und Empfänger-Dialog.
- `PfadSelect` (`PfadSelect.tsx`): Select für lange Pfad-Labels („Lager › Regal › Brett“), gewähltes Label umbrochen darunter.
- Häufige Props am rohen `Select`: `searchable`, `allowDeselect={false}`, `nothingFoundMessage`, `selectFirstOptionOnChange`.

## Zahlen und Beträge

- `ZahlFeld` (`ZahlFeld.tsx`): statt `NumberInput`; große -/+ Buttons, die die Tastatur nicht öffnen.
- `AnfangssaldoEingabe` (`AnfangssaldoEingabe.tsx`): Betrag mit Richtung (`SegmentedControl` „Schulden“/„Guthaben“ plus `BetragFeld`), `onWert(cent mit Vorzeichen, gueltig)`, `label`. Für Salden, bei denen das Vorzeichen nicht vertippt werden darf; im Buch (Seite anlegen, Anfangssaldo nachtragen).
- `BetragFeld` (`BetragFeld.tsx`): Eurobetrag in ganzen Cent (`value: number | null`), `onWert(cent, exaktCent?, formel?)`,
  `negativ`, `rechnen` (Rechnen im Feld), `formel`, `ergebnisAnzeigen` (mit `rechnen`: Ergebnis einer Rechnung als „= 4,50 €“
  unter dem Feld). Mit `rechnen` liest der Parser auch × ÷ − `:` und Klammern; auf Touch-Geräten erscheint die `RechenTastatur`.
- `RechenTastatur` (`RechenTastatur.tsx` + `.module.css`): Rechentastatur für `BetragFeld` mit `rechnen`, nur bei `(pointer: coarse)`
  (Handy/Tablet) und nicht disabled/readOnly; am Desktop bleibt `inputMode="decimal"`. Das Feld bekommt `inputMode="none"`
  (keine System-Tastatur), solange es fokussiert ist, liegt unten ein fixiertes Tastenfeld (Portal, z-index 300, fährt von unten ein,
  Safe-Area, Raster max. 480 px): `( ) ⌫ ÷ / 7 8 9 × / 4 5 6 − / 1 2 3 + / , 0 Fertig`, Tasten 52 px, Operatoren `light`,
  „Fertig“ gefüllt. Fügt an der Cursorposition ein (`zeichenEinfuegen`/`zeichenLoeschen`), Tasten halten den Fokus im Feld. ⌫ löscht
  Auswahl bzw. ein Zeichen, lang (500 ms) das ganze Feld (mit Vibration). „Fertig“ und Tipp außerhalb blurren das Feld (Wert
  wird wie sonst übernommen). Solange offen: `body`-Padding unten in Höhe des Tastenfelds und das Feld samt Ergebniszeile wird
  sichtbar gescrollt (gerechnet mit der Endhöhe `innerHeight - Höhe`, nicht mit der noch einfahrenden Oberkante). Ein Container mit `data-rechentastatur-ziel` um das Feld
  erweitert den sichtbar gehaltenen Bereich, z. B. um den zugehörigen Absende-Knopf (Kontingent-Seite). Das Tastenfeld hängt am `visualViewport`
  (`bottom` nach `resize`/`scroll`, Sichtbarkeit gerechnet mit dessen Unterkante); `BetragFeld` fokussiert das Feld bei einem
  Touch-Tipp selbst ohne Browser-Scroll (`focus({ preventScroll: true })`, sonst scrollt iOS es Richtung Mitte). Das Padding
  bleibt nach dem Schließen bis zum Ende des Tipps (`click`, Fallback 600 ms) stehen, sonst springt die gescrollte Seite und der
  Knopf, der das Tastenfeld geschlossen hat, löst nicht aus; ein Tipp genügt.
- `BetragTasten` (`BetragTasten.tsx` + `BetragTasten.module.css`): Raster großer Betrags-Tasten (`SimpleGrid` 3/4 Spalten,
  mind. 64 px) mit sofortigem Buchen pro Tipp. `useAbstreichen({ buchen, stornieren })` hält die Logik: serielle Warteschlange
  (`SeriellWarteschlange` aus `abstreichLogik.ts`), eigener Idempotenz-Schlüssel je Tipp, Vibration (`haptik.ts`:
  `vibrieren(muster)`, abgesichert, iOS ohne), grünes Aufleuchten sofort beim Tipp (optimistisch, ohne Drück-Animation; `leuchtKlasse(a, key)`, `standKlasse(a)` erst nach
  Bestätigung; bei `prefers-reduced-motion` nur Farbwechsel), bei Fehler ein großer Dialog „Nicht abgestrichen“ (bleibt bis OK,
  mehrere Fehler teilen sich einen Dialog). `<BetragTasten betraege restCent abstreichen onGesperrt>`
  graut Tasten über dem Rest aus und zählt schnelles Mehrfachtippen auf dieselbe Taste (Pause ≤ 1,5 s, optimistisch): ab dem 2. Tipp eine Blase „2×“, „3×“ … auf der Oberkante der Taste (absolut, `pointer-events: none`, kein Layout-Sprung), poppt je
  Tipp, blendet nach der Pause aus (`prefers-reduced-motion`: nur Ein-/Ausblenden); `<AbstreichMeldung>` rendert den Fehlerdialog (keine Rückgängig-Leiste, Fehltipps
  werden per Storno im Verlauf zurückgenommen). Genutzt auf der Kontingent-Seite (`pages/KontingentPage.tsx`).
- `BetragAuswahl` (`BetragAuswahl.tsx`): antippbare Checkbox-Zeilen (`Checkbox.Card`, ganze Zeile, ≥ 42 px, Bezeichnung links, Betrag
  rechts, tabular-nums) zur Auswahl aus einer Betragsliste. `<BetragAuswahl pool value onChange kannVerwalten laedt>`;
  Reihenfolge = Pool, Werte, die nicht mehr im Pool stehen, mit „nicht mehr in den Vorgaben“ (nur abwählbar); leerer Pool: Hinweis
  mit Link zur Pflege. Genutzt beim Anlegen und „Beträge anpassen“ eines Kontingents.
- `centAnzeigen` (`@c4/shared`): Cent als `3,10 €`, negativ mit „−“ (U+2212); kein eigenes Vorzeichen davorbauen (nur „+“, wo
  eines stehen soll). `formatEuro` ist dasselbe; `euroZuCent` liest „−“ wie „-“. CSV: `betragCsv`, Eingabefeld: `centZuEuroText`.
- `useStartFokus(bereit, ziel)` (`useStartFokus.ts`): fokussiert beim Laden einmal ein Feld, nur am Desktop
  (`(pointer: fine)` und ab 48em, `amDesktop`); `erstesLeeres(form)` liefert das erste leere `data-nav`-Feld.
  Genutzt auf Buchen, den Bargeld-Formularen und den Abrechnungen.
- `StueckelungFeld` (`StueckelungFeld.tsx`): Bargeld-Stückelung. Pfeil hoch/runter springt in derselben Spalte zur
  vorigen/nächsten Stückelung, Pfeil links/rechts zur Nachbarspalte (nur bei markiertem Inhalt oder Cursor am
  jeweiligen Rand, ohne Shift/Alt/Strg/Meta); die Zielzelle berechnet `zielZelle` (`zielZelle.ts`).

## Datum und Zeit

- `DatumFeld` (`DatumFeld.tsx`): Wert als ISO-String, `onWert`, `loeschbar` (Default true), `tippbar` (TT.MM.JJJJ mit
  Kalender-Popover, für Desktop-Seiten), `min`. Dazu `datumParsen`, `datumAlsIso`, `datumTextAlsIso`, `datumWertAlsIso`.
- `ZeitFeld` (`ZeitFeld.tsx`): Uhrzeit als String; `ZeitraumFeld` (`ZeitraumFeld.tsx`): Von/bis-Paar mit Handy-Layout.
- `datum.ts`: `formatDatum`, `formatDatumZeit` (Stile z. B. `ohneJahr`, `mittel`), `formatZeit` in `Europe/Berlin`, `formatTagKurz` (`YYYY-MM-DD` als „Sa 19.12.“).
  Reine Datumsstrings (`YYYY-MM-DD`) über `datumAnzeigen` aus `@c4/shared`.

## Mitglieder und Status

- `StatusName` (`StatusAnzeige.tsx`): jede Erwähnung eines Mitglieds, fett in Statusfarbe, mit `mitgliedLink` (`mitglied.ts`)
  zur Mitgliedsseite. Daneben `StatusBadge`, `StatusTitel`, `StatusFeld`, `useStatusFarbe`.
- `mitglied.ts`: `anzeigename`, `mitgliedName`, `nebenname` (Username mit Fallback auf den Namen, ganz ohne Namen „Ohne Namen“ = `OHNE_NAMEN`; `anzeigename` nimmt davor die E-Mail), `kontaktangaben`.
- `KontaktkanalIcons`, `KontaktkanalAuswahl`, `KontaktSpeichernButton` (`KontaktkanalIcons.tsx`), `ProfilbildAnzeige`,
  `RollenAnzeige`.

## Listen und Layout

- `FilterBereich` (`FilterBereich.tsx`): Filter einer Liste. Unter `sm` ein Knopf „Filter“ (Badge mit der Zahl aktiver Filter,
  `aria-label` „2 aktiv“) mit Collapse, ab `sm` die Kinder direkt. Props `aktiv`, `children`, optional `neben` (immer sichtbar, unter `sm` in einer Zeile
  mit dem Knopf, etwa „Sortieren nach“). Die Suche bleibt außerhalb.
  Genutzt in `ProtokollSuchePage` und `InventarPage`.
- `useBreit` (`useBreit.ts`): wahr ab `sm`, schon beim ersten Rendern (kein Flackern), wenn sich Inhalt statt nur CSS
  unterscheidet.
- `KennzahlKachel`, `tageAnzeige` (`KennzahlKachel.tsx`): kleine Karte mit Bezeichnung, großem Wert und Zusatzzeile in einem
  `SimpleGrid` (Auswertung „Auslagen“, „Meine Belege“); `tageAnzeige` formatiert „12,5 Tage“.
- `KartenOderTabelle` (`KartenOderTabelle.tsx`): Karten unter `sm`, Tabelle (in `Table.ScrollContainer` mit `minWidth`) ab
  `sm` (Prop `ab="md"` verschiebt die Grenze auf `md`, z. B. Angebote); die Seite liefert `karte`, `kopf`, `zeile`. Ohne `minWidth` ohne Scroll-Container (Finanzen-Arbeitsseiten).
  Handgeschrieben, weil nicht passend: Journal, Kontenplan, Bargeld. `KlickKarte`: ganze Karte als Link (`to`).
- `RechteUeberlassungListe` (`RechteUeberlassungListe.tsx`): Überlassungen als Karten (Handy) bzw. Tabelle ab `sm` über
  `KartenOderTabelle`; nicht wirksame Rechte grau mit Hinweis, ganze Karte/Zeile öffnet den Dialog bei `darfBearbeiten`.
  Props `eintraege`, `empfaengerZeigen`, `zurueckgeben` (Knopf „Zurückgeben“ statt Bearbeiten, für die eigene Liste).
- `ERechnungAnsicht` (`ERechnungAnsicht.tsx`): schreibgeschützte Ansicht einer E-Rechnung (Modell `ERechnung` aus `@c4/shared`): Kopf mit
  Typ-/Profil-Badge, Parteien, Positionen (Karten unter `sm`, Tabelle darüber; `schmal` = immer Karten; mit Positionsrabatt zeigt der Preis den effektiven Einzelpreis, darunter klein die Herleitung „= 11,69 € − 3,30 € Mengenrabatt“; Einheiten mit Singular/Plural nach Menge), Nachlässe/Zuschläge, Steuer,
  Summen, Zahlung, Prüfergebnis und „Original herunterladen“. Props `modell` (null = nur Prüfergebnis), `pruefung`, `dateiUrl`,
  `dateiName`, `privatPositionen`, `onPrivat` (zeigt je Position den Schalter „privat“ für die Teilübernahme), `bezugBeleg` (Link auf den gebuchten Beleg der Vorrechnung). Genutzt im Beleg-Entwurf, auf der Beleg-Detailseite und lesend auf der Mitglieder-Seite `MeinBelegPage` (bei XML ohne zusätzliche `BelegVorschau`). Gutschrift (381): oranger Alert, alle Beträge aus Vereinssicht negativ (Faktor `vz`); 384 und negative 380: oranger Alert, Beträge unverändert; „Bezieht sich auf Rechnung X vom Y“ aus `bezuege`. Daneben
  `ERechnungPruefungAnzeige` (farbiger Hinweis ok/Hinweise/Formatfehler; Schematron-Meldungen direkt als Liste mit deutschem Kurztext aus `regelText`/`eRechnungRegeln.ts`, darunter klein die englische Originalmeldung mit Regel-ID, unbekannte Regeln nur mit Original) und `BelegERechnung`
  (`BelegERechnung.tsx`: Block im Beleg-Entwurf mit Dublettenwarnung, „Rechnungssteller anlegen“, „Aus E-Rechnung übernehmen“, Ansicht
  und Privatanteil). `BelegVorschau` zeigt für XML nur den Hinweis „E-Rechnung (XML)“ mit Download.
- `PruefstufeBadge` (in `PosteingangReiter.tsx`, Farben/Texte aus `pruefstufeAnzeige` in `posteingangLogik.ts`): kleines Badge für das Prüfergebnis einer
  E-Rechnung („E-Rechnung geprüft“ grün, Hinweise gelb, Formatfehler rot; ohne E-Rechnung nichts). Prop `stufe`; in Posteingang-Liste und -Detailseite, überall nutzbar, wo ein Eintrag eine E-Rechnung trägt.
- `usePosteingangEntscheidung` und `PosteingangVerwerfenDialog` (`PosteingangAktionen.tsx`): Übernehmen, Verwerfen, Wieder öffnen; Posteingang-Liste und -Detailseite.
- `ERSTE_SPALTE_STIL` (`auswertungen/Bausteine.tsx`): erste Spalte einer seitlich scrollenden Tabelle bleibt stehen (`sticky`, deckender Hintergrund), auf `Th`, `Td` und Fußzeile setzen. Auswertungen und Zähltabelle der Kassenabrechnung.
- `BetragHinweis` (`auswertungen/Bausteine.tsx`): Zeile „Beträge brutto/netto“ über Tabellen der Auswertungen; `Betrag` mit `neutral` färbt Negatives nicht rot.
- `PosteingangMailKopf` (`PosteingangMailKopf.tsx`, Props `eintrag` (`PosteingangDetailDto`), `zumEintrag`): Block „Mail“ eines Posteingang-Eintrags
  (Von, Eingang, Betreff, Rechnungszusammenfassung, Original-Mail herunterladen); mit `zumEintrag` zusätzlich „Zum Posteingang-Eintrag“. Auf
  der Posteingang-Detailseite und auf der Entwurf-Seite eines Mail-Eingangs. Dazu in `posteingangLogik.ts`: `STATUS_BADGE`, `eintragZiel`
  (gebuchte Einträge verlinken den Beleg), `anhangText` („Anhang n von m“), `doppelteNummerText`.
- `AngebotAnzeige.tsx` (Angebote): `AngebotPreis` (Preis, bei App-Preis der App-Preis mit `AppBadge` „mit App“ und klein „ohne App …“, durchgestrichener statt-Preis, Grundpreis, „bis Sa 19.12.“; `gross`; mit `gebindePreis` + `standardGebinde` groß „11,28 € je Kasten“ samt Herkunftszeile), `AngebotBild`, `AngebotTitel`, `AbrufStand` (Standzeile je Markt mit gelbem Hinweis bei Fehler oder Daten älter als 2 Tage); Helfer in `angeboteDaten.ts`.
- `FeldZeile` (`FeldZeile.tsx`): Felder einer Zeile gleich hoch, unten ausgerichtet, Platz für Fehlertexte (`platz`).
- `BereichLink` (`BereichLink.tsx`): Link von einer Finanzen-Seite in einen anderen Bereich (Event, Ware, Mitglied), öffnet
  in neuem Tab mit kleinem Pfeil-Symbol; `to` plus Anchor-Props (`inherit`, `fw`, `underline`). Links innerhalb der
  Finanzen bleiben normale `Anchor component={Link}`.
- Auswertungen (`auswertungen/Bausteine.tsx`): URL-Filter-Hooks `useZeitraumFilter`, `useJahrFilter`, `useJahreFilter`
  (Von/Bis-Jahr), `useTextParam(name, standard)` (Standardwert nicht in der URL) und `setzer` zum Schreiben der Query mit
  `replace`; Filterleisten `ZeitraumLeiste`, `JahrLeiste`, `JahreLeiste` (je mit `extra` für weitere Felder) mit `CsvKnopf` (Prop `label` für weitere Exporte, an `ZeitraumLeiste` als `csvLabel`); `BetragSchalter` + `useBetragParam` (Brutto/Netto, Query `betrag`, Standard Brutto; Einkauf und G+V); `Betrag`; `AuswertungTabelle`
  (scrollende Tabelle mit `container-type: inline-size`, sodass aufgeklappte Detailzeilen mit `position: sticky` und
  `100cqw` auf die sichtbare Breite passen, Vorbild `EinkaufTab.tsx`). CSV-Download über `csvHerunterladen.ts`.
- Dateien unter lesbarem Namen speichern: `DateiSichernKnopf` (`DateiSichernKnopf.tsx`, Props `url`, `name`, `schluessel`) lädt eine
  Archivdatei (Presigned-URL) vorab und speichert sie per Klick über `dateiSichern` (`dateiHerunterladen.ts`): am Handy über den
  Teilen-Dialog („In Dateien sichern“), sonst als Download. Nötig, weil iOS ein PDF in der Vorschau öffnet und es nach der URL (Hash)
  benennt. Nutzung: Rechnungs-PDF und -XML auf der Rechnungsdetailseite. `dateiHerunterladen(blob, name)` für erzeugte Dateien (CSV).
- `ZurueckLink` (`ZurueckLink.tsx`): Zurück-Link am Seitenanfang; Rücksprung-Ziele über `ruecksprung.ts`.
- `AktionsMenue` (`AktionsMenue.tsx`): „…“-Menü; Einträge vom Typ `Aktion` (`text`, `icon`, `onClick`, `color`,
  `disabled`, `sichtbar`, `primaer`, `trenner`, `beschreibung` = kleiner grauer Untertitel im Menüpunkt), rendert nichts ohne Einträge.
  Genutzt auch als Kopf-Menü „Weitere Kalender-Seiten“ auf `/kalender`. Hätte eine Listenzeile immer nur einen
  Eintrag, kommt stattdessen ein Knopf mit Text (ohne Platz: `ActionIcon size={42}` mit sprechendem `aria-label`);
  haben nur manche Zeilen einen Eintrag, bleibt das Menü, damit die Zeilen gleich aussehen.
- `DetailAktionen` / `TitelZeile` (`AktionsMenue.tsx`): Aktionen in der Titelzeile einer Detailseite. Props `bearbeiten`
  (`{ to }` als Link oder `{ onClick }`, optional `sichtbar`), `aktionen` (`Aktion[]`), `label` (des Menüs). Mit
  „Bearbeiten“ steht es als Knopf da und alle weiteren Aktionen (auch nur Löschen) im „…“-Menü daneben; ohne
  „Bearbeiten“ wird eine einzige Aktion zum Knopf mit Text (rot `light`, sonst `default`), ab zwei ein Menü.
  `TitelZeile` (`children`, `aktionen`) lässt die Aktionen unter einen langen Titel umbrechen.
- `KommentarListe` (`themen/KommentarListe.tsx`): Kommentare unter einem Eintrag: Liste (Verfasser:in als `StatusName` ohne Link, Zeit,
  „bearbeitet“), Eingabe unten (`Textarea` + „Kommentieren“), eigene bearbeiten, eigene bzw. mit Recht löschen über `AktionsMenue`.
  Props `kommentare` (`ThemaKommentarDto[]`), `onKommentieren`, `onAendern`, `onLoeschen` (async, Fehler erscheinen am Feld bzw.
  im Bestätigen-Dialog). `ThemaKommentare` (`themaId`, `kommentare`) hängt sie an die Themen-API. Dazu `ThemaVerlauf`
  (`themen/ThemaVerlauf.tsx`, Props `verlauf`, `ohneProtokollId`): Notizen der Protokolle zu einem Thema, gerendert mit
  `ProtokollNotizenAnsicht` (`protokoll/ProtokollDokumentAnsicht.tsx`, Props `knoten`: Freitext eines Bausteins außerhalb eines Protokolls).
- `ThemenDrawer` (`protokoll/ThemenDrawer.tsx`, Props `themaId`, `titel`, `tab`, `protokollId`, `onEinfuegen?`, `onClose`): `Drawer` von rechts
  (`min(52rem, 100%)`) mit den Tabs „Beschreibung“ (Einreicher:in ohne Link, Datum), „Kommentare“ (`ThemaKommentare`) und „Frühere Notizen“
  (`ThemaVerlauf`); mit `onEinfuegen` zusätzlich der Button „An aktueller Position einfügen“. Geöffnet über `ThemaKnoepfe`
  (`protokoll/SitzungsthemaBaustein.tsx`, beide Buttons stehen auch auf dem Handy in einer Zeile) und über `OffeneThemen`
  (`protokoll/OffeneThemen.tsx`: Liste offener Themen unter der Gliederung mit „Einfügen“ bzw. Badge „Im Protokoll“). `MitgliedName`
  (`themen/ThemaAnzeige.tsx`): Name als `StatusName` ohne Link (Einreicher:in, Schließer:in). Siehe [themen.md](./themen.md).
- Zweite Navigationsebene (Seitenleiste und Burger-Menü, `onNavigiert` schließt das Menü): `NavGruppe` nimmt `zusatz` (weitere Einträge unter den Kindern); `FinanzenUntermenue.tsx`
  zeigt damit die Gruppen aus `finanzenGruppen.ts` (Gruppen mit `ziel` verhalten sich wie `NavGruppe`: Name navigiert und
  klappt auf, `NavChevron` klappt auf/zu). Bei verschachtelten Pfaden bestimmt `aktivesZiel` (`navigation.ts`) den
  einen aktiven Eintrag (längster Pfad, Query-Treffer zuerst, zusätzliche Pfade in `auch`).
- Ausklappbarer Navigationseintrag (`NavGruppe` in `AppLayout.tsx`, Logik `navigation.ts`: `navSichtbar`, `pfadAktiv`, `aktivesKind`, `kindAktiv`): Eintrag mit
  `kinder` (z. B. „Sitzungen“ > Protokolle, Themen, Todos). Gruppe mit eigener Seite (`to`, z. B. „Kalender“ > Privatpartys,
  „Lager“ > Inventar, Verleih, Waren, „Finanzen“ > Mein Buch, Meine Belege): `show` gilt nur für diese Seite, Klick auf den Namen führt dorthin; ohne
  Das `to` eines Kindes darf eine Query tragen (z. B. „Lager“ > Verleih → `/inventar?ansicht=verliehen`); `aktivesKind(kinder, pathname, search)`
  liefert höchstens ein aktives Kind, ein Query-Treffer gewinnt vor Pfad-Treffern. Ohne
  sichtbare Kinder ist sie ein normaler Link ohne Pfeil. Gruppe ohne eigene Seite: Klick navigiert zum ersten sichtbaren Kind, ohne sichtbare
  Kinder verschwindet sie. Klick auf den Namen klappt auf, der Pfeil (`NavChevron.tsx`) klappt nur auf/zu (42px Touch-Ziel); offen und aktiv, solange die eigene
  Seite oder ein Kind die aktuelle Seite ist.
- `PullToRefresh` (nur in `AppLayout`), `WischZumGelesen` (Wischgeste „gelesen“).

## Dialoge und Hinweise

- `ZuordnungsAktionen` (`ZuordnungsAktionen.tsx`): Icon-Aktionen an einem Posten einer E-Rechnung (nicht Leergut): Schalter „Zuordnung merken“ und bei Kategorie-Posten „Ware zuordnen“. Props `p` (`art`, `eRechnungPosition`, `zuordnungMerken`), `groesse` (36 Tabelle, 42 Handy), `onMerken`, `onWareZuordnen`; `hatZuordnung(p)` sagt, ob sie erscheinen. Genutzt in `BelegPostenTabellen.tsx` und `BelegPostenZeile.tsx`.
- `BelegWareBearbeiten` (`BelegWareBearbeiten.tsx`): Wrapper wie `BelegNeueWare`, öffnet das `WareFormular` einer vorhandenen Ware (lädt `GET /waren/:id` und die Stammdaten) zum Bearbeiten, vor allem für neue Gebinde. Props `wareId`, `onGespeichert`, `onClose`; nur gemountet, solange offen, und außerhalb des Beleg-`<form>`. Genutzt auf der Belegseite (Stift neben der Gebinde-Auswahl in `BelegPostenTabellen`/`BelegPostenZeile`) und im `WareZuordnenDialog`.
- `WareFormular`/`WareFelder`: Knopf „Gebinde anlegen“ (Prop `onNeuesGebinde` der Felder) öffnet das `GebindeFormular`; dessen neuer Callback `onGespeichert(gebinde)` liefert das gespeicherte Gebinde samt Id (Nutzung in `GebindeTab` unverändert); `WareFormular` hat zusätzlich `onGespeichert(ware)` nach jedem Speichern.
- `WareZuordnenDialog` (`WareZuordnenDialog.tsx`): Modal „Ware zuordnen“ mit der Rechnungsposition, Ware- und Gebinde-Auswahl (mit Stift „Ware bearbeiten“ neben der Ware über `BelegWareBearbeiten`, wenn `wareBearbeitenErlaubt`) und Ergebniszeile (Anzahl = Rechnungsmenge, Preis je Gebinde). Props `position`, `waren`, `wareBearbeitenErlaubt`, `onZuordnen(wareId, gebindeId)`, `onClose`; nur gemountet, solange er offen ist. Genutzt in `FinanzenBelegPage`.
- `RechnungsstellerZuordnungen` (`RechnungsstellerZuordnungen.tsx`): Modal mit den gemerkten Zuordnungen eines Rechnungsstellers (Tabelle ab `sm`, Karten auf dem Handy), Löschen nach Rückfrage (`BestaetigenDialog`) mit `darfLoeschen`. Props `rechnungssteller`, `darfLoeschen`, `onClose`. Genutzt in `FinanzenRechnungsstellerPage`.
- `PosteingangGrundDialog` (`PosteingangGrundDialog.tsx`): `BestaetigenDialog` mit Pflicht-Begründung (`Textarea`, höchstens 500 Zeichen); mit `schnellwahl`
  zusätzlich Buttons für häufige Gründe (`VERWERF_SCHNELLWAHL` in `posteingangLogik.ts`), die das Textfeld füllen. Props `titel`, `bestaetigenText`, `hinweis`,
  `onBestaetigt(grund)`. Genutzt für Verwerfen und Wieder öffnen eines Posteingang-Eintrags.
- `BestaetigenDialog` (`BestaetigenDialog.tsx`): Bestätigung vor destruktiven Aktionen, zeigt den API-Fehlertext;
  `titel`, `bestaetigenText`, `color`, `gesperrt`, `groesse`, `onBestaetigt` (async). Kein `window.confirm`.
- `SchulungZustandBadge` (`schulungAnzeige.tsx`): Badge für den Fälligkeitszustand (`nie`, `abgelaufen`, `laeuft_ab`, `gueltig`) in Farbe
  und deutschem Label; auf „Meine Schulungen“ und in der Fällig-Liste der Schulungsseite.
- `SchulungAntwortButtons` / `SchulungAntwortBadge` (`schulungAnzeige.tsx`): die zwei einmaligen, endgültigen Antwort-Buttons
  („Ich habe teilgenommen“ / „Ich war nicht dabei“, mit `BestaetigenDialog`) und das Antwort-Badge; auf „Meine Schulungen“ und
  im Abschnitt „Schulung“ der Event-Seite (`EventSchulung.tsx`).
- `SchulungEinladungFelder` (`SchulungEinladungFelder.tsx`): Abschnitt „Schulung“ mit `ZahlFeld` „Einladen, wenn die Gültigkeit innerhalb
  von … Monaten abläuft“ und Checkbox „Auch EMs mit ablaufender Schulung einladen“; zusammen mit `useEinladungsvorschlag`
  (`schulungDaten.ts`) im Event- und im Umfrage-Formular.
- Kopieren-Knopf: Mantine `CopyButton` mit `ActionIcon size={42}`, `IconCopy`/`IconCheck` (`timeout={1500}`; der Icon-Wechsel zum Haken ist die Rückmeldung, ein Tooltip erscheint auf dem iPhone nicht). Vorbild `HashAnzeige.tsx` (dort mit Tooltip), genutzt auch in den Status-Kacheln auf `/mitglieder` (E-Mail-Adressen für Admins) und als Monitor-Link (`MonitorLink`: readOnly-`TextInput` mit dem Knopf als `rightSection`; in der Monitor-Liste als eigener Knopf, der die Klick-Karte nicht öffnet).
- `useVerwerfenWarnung(ungespeichert, speichern?)` (`useVerwerfenWarnung.tsx`): warnt beim Verlassen mit ungespeicherten Eingaben (`useBlocker` für Navigation in der App, `beforeunload` für Reload/Schließen). Gibt `dialog` (in die Seite rendern; ohne `speichern` „Eingabe verwerfen?“ mit „Verwerfen“ / „Weiter bearbeiten“), `abgeschlossen()` (nach erfolgreichem Speichern aufrufen, wenn danach noch navigiert wird), `ohneWarnung` und `offen` zurück. Die Warnung liegt per `zIndex` über allen Dialogen der Seite; hat die Seite einen eigenen Dialog, bekommt er `offen`, um solange Escape zu ignorieren. Mit `speichern` (Autosave-Variante) speichert eine Navigation zuerst und fragt nur bei Fehlschlag. Genutzt beim Bargeld zählen/umbuchen, in der Angebote-Merkliste und im Event-Formular (Startwerte als State, Vergleich per `JSON.stringify`; der automatische Einladungsvorschlag zieht die Startwerte mit).
- `istGeaendert(werte, start)` / `useGeaendert(werte)` (`startwerte.ts`): Vergleich der Eingaben mit dem Startstand (JSON; Zahl und Zahl-String gelten als gleich, Ändern und Zurückändern ist wieder „unverändert“). `useGeaendert` hält den ersten Stand fest und liefert das `ungespeichert` für `useVerwerfenWarnung`. Alle Anlegen-/Bearbeiten-Formulare (Feedback, Schulung, Anleitung neu, Protokoll neu, Thema, Privatparty, Umfrage, Ausleihe) warnen so vor Eingabeverlust; `abgeschlossen()` nach Erfolg, vor `navigate`. Werden Felder erst nach dem Mounten vorbelegt (Ausleihe: Organisator, `?gegenstand=`), führt die Seite den Startstand an genau diesen Stellen mit (eigener State statt `useGeaendert`). Pro Seite genau ein Aufruf (React Router erlaubt nur einen Blocker).
- Grund unter gesperrtem Knopf: kurzer Satz `<Text size="sm" c="dimmed">` mit `id`, am Knopf per `aria-describedby` verknüpft, nur solange der Knopf gesperrt ist und sagt, was zu tun ist (Privatparty „Zusagen“/„Umfrage anlegen“ ohne Wunschtermin, SumUp „Buchen“ ohne Auswahl bzw. bei Summe 0 €).
- Erfolgsmeldung nach Speichern/Löschen: `notifications.show({ color: 'green', message: 'Der/Die/Das X wurde …' })`, wenn das Ergebnis nicht direkt sichtbar ist (Formulare, Löschen); nicht bei Kommentaren und Statuswechseln.
- `InventurLeiste` (`InventurLeiste.tsx`): allgemein nutzbare Leiste unten (sticky, Safe-Area) für die Hauptaktionen einer Seite, `Group grow`, Buttons Größe `md`; Inventur, Bargeld zählen, Angebote-Merkliste („Speichern (n)“ / „Verwerfen“).
- `LoeschenDialog` (`LoeschenDialog.tsx`): Löschen mit Angebot „stattdessen archivieren“ bei 409.
- `InfoHinweis` / `FeldLabel` (`InfoHinweis.tsx`): Hilfetext per Info-Icon an einem Feld bzw. Label mit Hilfe (Popover, antippbar; auch für die Such-Syntax der Protokoll-Suche). Breite nach Inhalt, höchstens `min(36rem, 100vw - 2rem)`; `\n` im Text wird als Zeilenumbruch gezeigt.
- Fehlertexte: `fehlerText(e, standard)` und `fehlerAnzeigen(e)` aus `warenApi.ts`; Feldfehler aus zod über
  `zodFeldFehler(...ergebnisse)` (`zodFehler.ts`, erste Meldung je Feld für `error={fehler.feld}`).
- Ladefehler von Abfragen: Eine fehlgeschlagene Abfrage ohne eigene Anzeige meldet global („Nicht alles konnte geladen werden“, ID `ladefehler`, nur einmal). Wer den Fehler selbst zeigt (`isError`-Alert) oder ein Scheitern erwartet (Polling, Hintergrund, externe Dienste), setzt `meta: { eigeneFehlermeldung: true }`; gemeinsame Hooks nehmen dafür `AbfrageOptionen` (`queryClient.ts`). Keine Meldung bei vorhandenen Daten, 401/403/404 und ohne Observer. Details: `docs/querschnitt.md`.
- Bild-Upload: `bildSkalieren` (verkleinert auf 2000 px, immer JPEG) und `bildPut` (PUT auf die presigned URL mit Fortschritt) aus `bildLogik.ts` (`packages/web/src/bildLogik.ts`, allgemein nutzbar); im Protokoll-Editor, im Feedback-Formular (`feedbackBildHochladen` in `feedbackDaten.ts`) und im Anleitungen-Formular.
- Fokus im Modal: `data-autofocus` am ersten Feld.
- `NeuerTabLink` (`NeuerTabLink.tsx`) / `BereichLink` (mit Icon): interner Link, der die Zielseite im `TabDrawer` (`TabDrawer.tsx`, Drawer von rechts) öffnet, damit die aktuelle Seite bleibt. Normaler Linksklick = Drawer; Mittelklick, Cmd/Ctrl/Shift-Klick = Browser-Standard (neuer Tab, `href` bleibt). „Hier öffnen“ navigiert das Hauptfenster; Ein `NeuerTabLink`/`BereichLink` im Drawer öffnet einen zweiten Drawer über dem ersten (Stapel); X, Escape und Overlay schließen nur die oberste Ebene. Jede Navigation des Hauptfensters (auch „Hier öffnen“ jeder Ebene, normale Links im Drawer, Browser-Zurück) schließt den ganzen Stapel. `ZurueckLink` ist im Drawer ausgeblendet (`useImTabDrawer()`). Option `touch`: eigenständiger Link auf eigener Zeile mit 42 px Touch-Höhe (`mih=42`, `inline-flex`), nicht im Fließtext. Interne Links „daneben öffnen“ immer darüber, nie rohes `target="_blank"` mit `Link`.
- Kopfleiste rechts (`AppLayout.tsx`): Feedback-Icon (Link auf `/feedback/neu`, siehe [feedback.md](./feedback.md)), Teilen, Profilbild; die Liste `/feedback` steht im normalen Menü; alle als `ActionIcon size={42} radius="xl"`.
- Teilen: `TeilenKnopf` (`AppLayout.tsx`) in der Kopfleiste neben dem Profilbild teilt die aktuelle Seite über den Teilen-Dialog des Systems (`navigator.share`, wichtig in der Homescreen-App ohne Browserleiste); ohne Web Share API wird der Link in die Zwischenablage kopiert. Das Icon oben im iOS-Teilen-Dialog ist nicht steuerbar (Kompass); die Link-Vorschau beim Empfänger kommt aus den `og:`-Tags in `index.html` (Logo `icon-512.png`; der Deploy macht den Bildpfad absolut, sonst zeigt Telegram kein Bild).

- `ModalFussleiste` (`ModalFussleiste.tsx`): feste Leiste unten im `Modal`-Body (sticky, hebt das Body-Padding auf, Safe-Area), nur der Inhalt scrollt; für Buttons und Fehlermeldungen von Dialogen. Genutzt in `RechnungVersandDialog`.
- `WarengruppeKategorieDialog` (`WarengruppeKategorieDialog.tsx`): kleiner Dialog „Kategorie der Warengruppe“ (Select mit Aufwandskonten, leeren = Zuordnung entfernen, Kreuz „Kategorie leeren“, Hinweis „Geerbt von …“; am Touch-Gerät nicht durchsuchbar, damit die Liste nicht hinter der Tastatur liegt) samt Hook `useWarengruppeKategorieSpeichern`; genutzt im Ware-Formular (`WareFelder`). `StandardKategorieSpeichern` (Icon im Belegformular) nutzt denselben Hook.
- `BaumKnotenFormular` `useZusatz` (`BaumZusatzHook`): optionales Zusatzfeld im Baum-Formular, hier „Kategorie“ im Warengruppen-Formular (`useWarengruppeKategorieZusatz`, nur mit `finanzen:buchen`); `erbtVon` aus dem `WarengruppeKategorieDialog` liefert den Hinweis „Geerbt von …“. Das Kategorie-Feld ist am Touch-Gerät (`pointer: coarse`) nicht durchsuchbar, damit die Liste nicht hinter der Tastatur liegt (Name ist fokussiert). Tabs mit URL-Zustand: `WarenPage` (`?tab=`, `replace` beim Wechsel).
- **Modals nie in Modals verschachteln:** Ein Modal als Kind eines anderen Modals lässt sich auf dem iPhone nicht scrollen (Scroll-Sperre des äußeren). Zustand nach oben heben und das innere Modal als Geschwister im Fragment rendern (so `WareFormular` mit `GebindeFormular`/`WarengruppeKategorieDialog`, `WareZuordnenDialog` mit `BelegWareBearbeiten`).
- **Vollbild-Modal am Telefon:** Hook `useVollbildModal(mobil, offen)` (`modalProps.ts`) gibt `vollbildModalProps(mobil)` zurück und ruft `useSeitenScrollSperre` (`seitenScrollSperre.ts`) auf: Die Seite dahinter wird per `position: fixed` am `body` (mit `top: -scrollY`, Wiederherstellung der Scroll-Position, Referenzzählung für mehrere offene Modals) gesperrt, weil `overflow: hidden` auf iOS Safari nicht reicht. `vollbildModalProps` liefert `fullScreen`, `lockScroll: false` und `overscrollBehavior: contain` am Content (am Telefon auch `inner` bis unten, damit die Seite über der Tastatur nicht durchscheint). Grund für `lockScroll: false`: Auf iOS Safari blockiert die Scroll-Sperre (react-remove-scroll) das Touch-Scrollen im Vollbild-Modal. Genutzt in `WareFormular`, `WarenlisteModal`, `MonitorVorschauModal`.
- **Escape bei Geschwister-Modals:** Das untere Modal bekommt `closeOnEscape={!kindOffen}`, sonst schließt Escape im oberen auch das untere (`WareFormular`, `WareZuordnenDialog`).
- `AdressenFeld` (`AdressenFeld.tsx`): Liste von E-Mail-Adressen als Chips (An, CC). Komma, Semikolon, Leerzeichen, Zeilenumbruch und Enter machen den Text sofort zum Eintrag, auch mit Handytastatur und beim Einfügen; Duplikate fallen weg. Prüfung über `fehler`. Für Adresslisten statt `TagsInput` verwenden. `onRest` meldet getippten Text, der noch kein Eintrag ist (für Verlustwarnungen).
- `RechnungVersandDialog` (`RechnungVersandDialog.tsx`): Dialog „Rechnung senden“ in zwei Schritten (Bearbeiten, dann Vorschau, dann „Senden“). Adressen (An, CC) als `TagsInput`, geprüft mit `rechnungVersandLogik.ts` (gültige E-Mail, Anzahl); „Vorschau“ ist erst mit Adresse, Betreff und Nachricht aktiv. Adressen werden sofort beim Tippen zum Eintrag (Komma, Semikolon, Leerzeichen, Enter, Einfügen mehrerer; `adressenUebernehmen`, weil Mantines `splitChars` nur im keydown wirkt, das Handytastaturen nicht melden); Buttons in der festen `ModalFussleiste`, Sendefehler stehen in der Leiste; beim Senden sind Eingaben und Knöpfe gesperrt. Dazu `RechnungVersandManuellDialog` („Als versendet markieren“ mit optionaler Notiz). Geänderte Eingaben fragen beim Schließen nach; über `onGeaendert`/`seitenwarnungOffen` füttert die Seite ihr `useVerwerfenWarnung`. Genutzt auf `FinanzenRechnungDetailPage`.
- `RechnungVersandListe` (`RechnungVersandListe.tsx`): Verlauf der Versände einer Rechnung als Karten (in allen Breiten): Art, Zeit, `StatusName` der sendenden Person (bewusst ohne Link), An/CC, Betreff, Fehler als Badge, Text im `Spoiler`.

- **Knopf-Reihenfolge:** Abbrechen bzw. die sichere Wahl („Weiter bearbeiten“, „Bleiben“, `variant="default"`) links,
  die Hauptaktion rechts, in `<Group grow preventGrowOverflow={false}>` (rechtsbündige Zeilen ohne `grow` sind auch
  in Ordnung). Zwei Knöpfe stehen nebeneinander. Ausnahme: Bei drei Wahlmöglichkeiten (Serien-Fragen) stehen sie
  untereinander, Abbrechen zuletzt.
- **Löschknöpfe:** Auslöser mit Text, die löschen, entfernen, verwerfen, stornieren, ablehnen oder absagen, sind
  `color="red" variant="light"`; der Bestätigungsknopf im Dialog ist gefüllt rot, `ActionIcon`s bleiben `subtle`.
  Kein Löschknopf in diesem Sinn: „Verwerfen“ der Angebote-Merkliste (setzt nur die ungespeicherten Änderungen zurück).
- **Verlustwarnung in einem Dialog:** Schließen (X, Escape, daneben, Abbrechen) fragt bei Änderungen per
  `BestaetigenDialog` als Geschwister nach; `PrivatpartyPersonFormular` meldet den Stand zusätzlich über `onGeaendert`
  an die Seite, die damit ihr `useVerwerfenWarnung` füttert.

## Wörter

Gleiche Aktion, gleiches Wort. Menüpunkt und Seitentitel heißen gleich.

- Neu anlegen: „… anlegen“ (Überschrift und Knopf zum Öffnen), „Anlegen“ (Absendeknopf). „Speichern“ nur beim Bearbeiten.
- „Hinzufügen“ nur für Zeilen in einem Formular oder für Zuordnungen.
- Archivieren rückgängig: „Wiederherstellen“. Vorgang beenden und rückgängig machen: „Abschließen“ / „Wieder öffnen“.
- „Einstellungen“ heißt die Seite oder der Menüpunkt; „einrichten“ nur für die erstmalige Einrichtung (Passkey,
  Kalender-Abo, OneDrive).
- Fachliche Ausnahmen: Verleihen, Einreichen, Umfrage beenden, Event absagen, Buchseite reaktivieren, Dokument oder
  Datei erstellen (PDF, Export, Stornorechnung), „Erstellt von“.

## Rich-Text und Vollbild-Overlays

- `RichTextEditor` / `RichTextAnzeige` (`RichTextEditor.tsx`): schlanker TipTap-Editor (StarterKit + Link; Toolbar Fett, Kursiv, Listen, Link, Knöpfe 42px) und schreibgeschützte Anzeige desselben JSON. Unabhängig vom Protokoll-Editor; genutzt für Anleitungen ([anleitungen.md](./anleitungen.md)).
- Lesemodus-Overlay (`pages/AnleitungLesenPage.tsx`, Logik `lesemodusLogik.ts`): Muster für ein Vollbild-Overlay innerhalb von `AppLayout` (Login bleibt nötig): `position: fixed`, `zIndex` 150 über Kopfleiste und Navigation, Body-Scroll gesperrt, `role="dialog"` (damit `PullToRefresh` es ignoriert), Safe-Area-Abstände, Schritt per `replace` in der URL (`?schritt=`, kein History-Eintrag; Schließen per `navigate(-1)`, wenn die Übersicht mit `state.vonUebersicht` eingestiegen ist), Wischen/Pfeiltasten/Escape, Wake Lock, Bild-Vollansicht per `Modal fullScreen`.
- `ZoomBild` (`ZoomBild.tsx`, `react-zoom-pan-pinch`): Bild mit Zoom und Verschieben, begrenzt auf seinen Rahmen (`overflow: hidden`). `modus="rahmen"`: nur Pinch, bei Zoom 1 bleibt Seiten-Scrollen/Wischen (`touch-action: pan-y`), `onGezoomt` meldet Zoom > 1 (dann Schritt-Wischen aus), `onTap` nicht direkt nach einer Geste. `modus="vollbild"`: füllt den Platz, Mausrad, Doppeltipp, Pan, `touch-action: none`.
- `BonScanner` (`belegScan/BonScanner.tsx`): Vollbild-Modal (`100dvh`, Safe-Area) zum Scannen langer Kassenbons: Kamera mit Führungsrahmen und eingeblendeter Überlappung, Auslöser, Miniaturen (neu aufnehmen/löschen), Vorschau mit Pflicht-Checkbox, Ergebnis ein mehrseitiges PDF (`onFertig(file)`). Abschnitte lassen sich auf der unbearbeiteten Basis zuschneiden: `ZuschnittEditor` (`belegScan/ZuschnittEditor.tsx`, `react-image-crop`, freies Rechteck, 42-px-Griffe, aktueller Zuschnitt vorbelegt, Abbrechen/Zurücksetzen/Übernehmen) steht im Vollbild-`ZuschnittDialog` (Aufnahme-Ansicht) und inline in der Übersicht unter jedem Abschnitt („Zuschneiden“, nur ein Bild gleichzeitig; Übernehmen setzt die Bestätigung zurück). `ZuschnittDialog` mit eigenem `hinweis` dient auch in `BelegDateiFeld` für jedes einzelne Bild aus Kamera, Mediathek/Datei-Auswahl oder Drag & Drop (ohne Zuschnitt bleibt das Original; PDFs und nicht dekodierbare Bilder wie HEIC ohne Zuschnitt). Eingebunden in `BelegDateiFeld`.
- `PdfSeiten` (`PdfSeiten.tsx`, `pdfjs-dist`): alle Seiten eines PDFs als Canvas untereinander (Breite = Containerbreite, `devicePixelRatio`-scharf; Prop `seite` scrollt nach dem Rendern zu dieser Seite, genutzt auf `ProtokollArchivPage`), weil Handys im iframe nur Seite 1 zeigen. Genutzt von `BelegVorschau` (Zoom-Buttons gelten auch für PDFs; Erfassung, Beleg-Detail, Mein Beleg, Rechnung).
- `Fundstelle` (`Fundstelle.tsx`, Logik `fundstelleLogik.ts`): Ausschnitt eines Suchtreffers mit Ortszeile und den `markierungen` als Mantine `Mark`; Props `fundstelle` (`ProtokollFundstelleDto`). Genutzt in den Treffer-Karten der Protokoll-Suche (`ProtokollSuchePage`), allgemein für Volltext-Treffer nutzbar.; zeigt `ort · Pfad → …`, wenn `pfad` gesetzt ist (`ortZeile`).
- `TrefferVorschau` (`protokoll/TrefferVorschau.tsx`): Overlay (Mantine `Drawer.Root`, rechts, `size="min(52rem, 100%)"`, `zIndex` 300) mit Kopf (Titel, Datum · Art, zwei beschriftete Pfeilpaare „Protokoll ◀ n / m ▶“ und „Stelle im Protokoll ▲ k / n ▼“, „Protokoll öffnen“, X; Knöpfe 42 px; darunter klein und gedimmt die Fundstelle als `ortZeile`, bei Archiv mit „Seite n“) und dem Dokument eines Suchtreffers; Muster für „Treffer in der Liste ansehen, ohne die Liste zu verlassen“ (Zustand in der URL, Öffnen per Push, siehe [protokolle.md](./protokolle.md#suche-und-archiv)). Der Kopf liegt über dem Scroll-Container; seine gemessene Höhe (ResizeObserver) steht als `scroll-padding-top` am Container, damit Sprünge das Ziel nicht verdecken. Die PDF-Markierung ist halbtransparent (Textebene über dem Canvas). Die aktuelle Stelle ist orange (`aktiveStelleMarkieren`, `::highlight(protokoll-treffer-aktiv)`), Inhalte melden ihre Ranges per `onStellen` (`PdfSeiten`, `AppInhalt`); Logik in `protokoll/sucheLogik.ts`, Markieren in `protokoll/useStellenMarkierung.ts`; die Ortszeile im Kopf folgt der aktuellen Stelle.
- `textHervorheben.ts` (`textHervorheben(container, begriffe)`, `trefferRanges`, `zuRangeScrollen`): markiert Suchbegriffe in gerendertem Text per CSS Custom Highlight API (`::highlight(protokoll-treffer)` in `textHervorheben.css`, gelb); TreeWalker über die Textknoten, Treffererkennung `trefferBereiche` aus `@c4/shared` (Umlaute, Groß-/Kleinschreibung, Wortanfang, Phrase). Gibt die Ranges und `aufraeumen()` zurück; ohne Highlight-API wird nichts markiert.
- `PdfSeiten` Prop `begriffe`: rendert je Seite die pdf.js-`TextLayer` (transparent über dem Canvas, minimales CSS in `textHervorheben.css`), markiert die Treffer mit `textHervorheben` und scrollt zum ersten Treffer auf Seite `seite`.
- `BausteinDrawer` (`protokoll/BausteinDrawer.tsx`): Drawer rechts (`size="min(52rem, 100%)"`), offen solange Query `baustein=<protokollId>:<bausteinId>` gesetzt ist; zeigt per `ProtokollBausteinAnsicht` (`ProtokollDokumentAnsicht.tsx`, gleicher Kontext wie die Dokumentansicht, `null` bei unbekannter Id) einen einzelnen Baustein samt Notizen. `zIndex` 190, also unter dem `TabDrawer` (200): „Protokoll öffnen" ruft `useTabDrawer().oeffnen` auf, ohne die URL zu ändern (sonst würde der TabDrawer-Stapel geschlossen). Escape wird selbst behandelt und ignoriert, solange ein weiterer Dialog offen ist. Öffnen per Push (`useBausteinOeffnen` in `BausteinListeKopf.tsx`, `state.bausteinDrawer`), Schließen per `navigate(-1)`, sonst Parameter entfernen. Genutzt von `BeschluessePage`, `WahlenPage`.
- `useDokumentEingabe(dto, inhalt, kopf, bilder)` (`protokoll/useDokumentEingabe.ts`): baut die `DokumentEingabe` für `ProtokollDokumentAnsicht` (Mitglieder, Betrachter:in, Kategorien, Bilder); genutzt von `ProtokollPage` (Live-Daten) und `TrefferVorschau` (gespeicherter Stand).

### Erst-Abfragen nach der Anmeldung

`PasskeyAbfrage.tsx` und `PushAbfrage.tsx` (beide in `App.tsx`, in dieser Reihenfolge) fragen einmalig per Modal („Später“ / „Nein danke“).
Gemeinsame Helfer in `erstAbfragen.ts`: `lesen`/`schreiben` (`c4.passkey.nein`, `c4.push.nein` in localStorage = dauerhaft;
`c4.passkey.spaeter`, `c4.push.spaeter` in sessionStorage = bis zum nächsten Browserstart). Bedingungen beider: angemeldet mit
`profil:bearbeiten`, Profil vollständig (Username, Vorname), nicht `/auth/*`. Passkey zusätzlich: Browser kennt WebAuthn und
`GET /api/me/passkeys` meldet `anzahl === 0`. Die Passkey-Abfrage hat Vorrang: `PushAbfrage` zeigt nichts, solange
`usePasskeyAbfrageOffen()` nicht `false` ist (lädt oder offen). Die E2E-Anmeldung setzt beide `nein`-Schlüssel (`abfragenUnterdruecken`).

## Sortieren

- `sortierung.tsx`: `useSortierung`, `useSortierungParam(eintraege, spalten, standard)` (gleiche Rückgabe, Zustand in `sort`/`richtung` der URL per `replace`, Standard nicht in der URL; Listen „Beschlüsse“/„Wahlen“), `SortierKopf` (Tabellenkopf), `SortierAuswahl` (Auswahl am Handy), `sortiere`.
- `useTextParam(name, standard)` (`urlParameter.ts`): Query-Parameter als Text (Suchfeld u. ä.), Standard nicht in der URL, `replace`, andere Parameter bleiben.
- `SortierbareListe` (`SortierbareListe.tsx`): Drag-and-drop-Liste mit `Griff`, `umsortieren`.
- `feldReihenfolge.ts`: Reihenfolge von Zeilen/Spalten.

## Entwürfe und Netz

- `entwurfSpeicher.ts`: lokaler Entwurf (`lokalSpeichern`, `lokalLesen`, `lokalLoeschen`, `lokalIstNeuer`).
- `fetchWiederholen.ts`: `fetchMitWiederholung` (Wiederholung nach 400/1200 ms). Query-Keys siehe `querschnitt.md`.

## Monitor-Vorschau

- `monitor/MonitorVorschau.tsx`: `MonitorVorschau` (Rahmen im Monitor-Seitenverhältnis, füllt die Breite, misst sich selbst; `playlist` spielt einen Plan, `eintrag` zeigt eine Ressource; `maxHoehe` als CSS-Länge) und `MonitorVorschauModal` (Vollbild, Plan).
- `monitor/MonitorFolie.tsx` (ein Eintrag in Pixelgröße), `MonitorAbspieler.tsx` (Playlist abspielen), `abspielLogik.ts` (Mischen/Weiterschalten). `aufloesen` bildet URLs auf Object-URLs ab (Kiosk).
- `BildZuschnitt.tsx`: Modal zum Zuschneiden mit festem Seitenverhältnis (`datei`, `aspect` = Breite/Höhe, `rund?`, `titel?`, `onUebernehmen(datei, ausschnitt)`); `ProfilbildZuschnitt` ist die runde 1:1-Variante. `monitor/MonitorBildFeld.tsx`: Bildauswahl mit Zuschnitt (`aspect` oder `null` = nicht zuschneiden), Verkleinerung (`bildVerarbeitung.ts`: JPEG, max. Kante, 10 MB), Vorschau, "Neu zuschneiden" aus dem aktuellen Bild; Upload erst beim Speichern (`monitorBildHochladen`).
- `monitor/QrStilAuswahl.tsx` (Radio-Karten mit Mini-QR je Option), `monitor/QrSeitenbildFormat.tsx` (Slider Anteil 20-80 % gekoppelt mit Breite:Höhe-`ZahlFeld`ern, Logik in `ressourcenLogik.ts`).

## Was es (noch) nicht gibt

Kein eigener Baustein für Leerzustand, Seitenkopf, Lade- oder Fehleranzeige (Mantine `Loader` direkt; Absturzseiten: `FehlerSeite`, `NichtGefundenPage`, siehe [querschnitt.md](./querschnitt.md#routen-im-web)), Datei-Upload
(Mantine `FileInput`). Die Handy-Abfrage
`useMediaQuery('(max-width: 48em)')` steht einzeln in den Dateien. Wer so etwas ein zweites Mal braucht, macht daraus
einen Baustein und trägt ihn hier ein.
