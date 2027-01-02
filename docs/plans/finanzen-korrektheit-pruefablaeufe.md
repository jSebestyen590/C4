# Prüfabläufe: Finanzen, Korrektheit (Review Paket 2a, PR #177)

Durchlaufen am 25.12.2026 auf dev. Format und Umgang: `CLAUDE.md`, Abschnitt „E2E tests“.

## Prüfabläufe

### Beleg einreichen mit verlorener Antwort

Route: /belege/einreichen · Breite: Telefon · Spec: beleg-einreichen.spec.ts
Vorbedingung: angemeldetes Mitglied; die erste Antwort auf `POST /api/finanzen/einreichungen` bricht ab, der Request kommt aber an

1. Button „Datei wählen“, PNG wählen, im Dialog „Abschnitt zuschneiden“ Button „Übernehmen“
2. „Betrag“ = 22,22, „Notiz“ = „E2E Beleg“
3. Button „Einreichen“. Erwartet: „Der Beleg konnte nicht eingereicht werden.“
4. Button „Einreichen“ ohne Änderung

Erwartet: „Dein Beleg wurde eingereicht.“; zweiter POST mit gleichem `idempotenzSchluessel` und Status 200; genau eine neue Einreichung unter „Meine Belege“. Derselbe Beleg danach frisch eingereicht: neuer Schlüssel, 201, zweite Einreichung.

### Beleg-Entwurf anlegen, ändern, verwerfen

Route: /finanzen/belege/neu · Breite: Telefon · Spec: beleg-einreichen.spec.ts
Vorbedingung: Finanzer:in

1. „Rechnungsnummer“ = „E2E Entwurf“, Feld verlassen. Erwartet: „Entwurf gespeichert“, URL `/finanzen/belege/entwurf/…`
2. „Belegsumme (brutto)“ = 3,33, Feld verlassen
3. Button „Entwurf verwerfen“, im Dialog „Entwurf verwerfen?“ Button „Verwerfen“

Erwartet: zurück auf /finanzen/belege, der Entwurf ist weg.

### Eingereichten Beleg mit Grund verwerfen

Route: /finanzen/belege · Breite: Telefon · Spec: beleg-einreichen.spec.ts
Vorbedingung: eine eigene Einreichung „E2E“

1. Einreichung in der Liste „Eingereicht“ öffnen, Button „Verwerfen“
2. Im Dialog „Eingereichten Beleg verwerfen?“ „Begründung“ = „E2E Grund“, Button „Verwerfen“

Erwartet: Status verworfen mit Grund „E2E Grund“.

### Erstatteten Auslagen-Beleg stornieren

Route: /finanzen/belege/neu · Breite: Desktop · Spec: finanzen-korrektheit.spec.ts
Vorbedingung: Mitglied Testuser2, PNG-Datei

1. Datei hochladen, im Dialog „Abschnitt zuschneiden“ Button „Übernehmen“
2. „Rechnungssteller“ = „E2E Laden“ (neu anlegen), „Belegdatum“ = heute, „Belegsumme (brutto)“ = 1,00
3. Zeile: „Artikel“ = „E2E Artikel“, „Kategorie“ = „Einkauf“, „Anzahl“ = 1, „Einzelpreis“ = 1,00
4. „Zahlweg“ = „Auslage eines Mitglieds“, „Mitglied (hat bezahlt)“ = Testuser2; „Prüfen und buchen“, „Buchen“
5. Offene Auslagen: „Beleg B-… wählen“, „1 erstatten (1,00 €)“, „Erstattung buchen“
6. Buchung des Belegs im Journal stornieren (Begründung, Bestätigung anhaken). Erwartet: „Der Beleg ist schon erstattet. Storniere zuerst die Erstattung Nr. …, dann den Beleg.“
7. Erstattung stornieren, dann den Beleg erneut stornieren

Erwartet: Der Beleg zeigt „STORNIERT“.

### Konto mit Saldo archivieren

Route: /finanzen/konten · Breite: Desktop · Spec: finanzen-korrektheit.spec.ts

1. „Konto anlegen“: „Name“ = „E2E Fach“, „Art“ = Bargeld, „Übergeordnetes Konto“ = Safe
2. Umbuchung 1,00 von „Bank (Fyrst)“ nach „E2E Fach“
3. Kontenplan: „Aktionen für E2E Fach“, „Archivieren“. Erwartet: „Das Konto „E2E Fach“ hat noch einen Saldo von 1,00 €. Buche ihn zuerst um.“
4. Umbuchung stornieren, erneut archivieren

Erwartet: Konto nicht mehr in der Liste; „Aktionen für Safe“ enthält kein „Archivieren“.

### SumUp-Tag buchen und stornieren

Route: /finanzen/sumup · Breite: Desktop · Spec: finanzen-korrektheit.spec.ts
Vorbedingung: offener, buchbarer Tag

1. „Buchen“ in der Zeile, im Dialog „SumUp-Zahlungen buchen“ Button „Jetzt buchen“. Erwartet: Tag verschwindet, Saldo steigt
2. Am Event des Tages ansehen. Erwartet: Zeile „SumUp (Karte)“ mit dem Betrag
3. Buchung im Journal stornieren

Erwartet: Der Tag ist wieder buchbar, Saldo wie vorher.

### Zwei Kassenabrechnungen für ein Event

Route: /finanzen/kassen · Breite: Desktop · Spec: finanzen-korrektheit.spec.ts

1. „Kasse anlegen“: „Name“ = „E2E Kasse“, Standard-Erlöskonto und Standard-Ziel-Fach wählen, Grundbestand 1 x 5,00 €
2. Event anlegen (Sonderevent), dort „Kasse zählen“: E2E Kasse, 5,00 € einmal, „Weiter“, „Speichern“
3. Kasse „Abrechnen“: „Ist 5,00 €“ = 1 (Transfer wird berechnet), „Prüfen und abrechnen“, Warnung anhaken, „Abrechnen und buchen“
4. Am Event erneut zählen (die alten Werte sind vorausgefüllt; 8,00 €) und erneut abrechnen (3,00 € gehen ins Ziel-Fach). Erwartet: Karte der Kasse mit Badge „abgerechnet“, Zeile „Finanzer:in“ zeigt „8,00 €“ (Summe 5 + 3)
5. Zweite Abrechnung im Journal stornieren und in der App zum Event zurück, ohne neu zu laden. Erwartet: „5,00 €“
6. Erste stornieren

Erwartet: „vorläufig“; die Kasse lässt sich im Kontenplan archivieren.
