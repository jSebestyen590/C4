# Buch: Anfangssaldo, Prüfabläufe

Doku: [buch.md](../buch.md).

## Prüfabläufe

### Anfangssaldo beim Anlegen

Route: /finanzen/buch · Breite: Desktop 1440x900 · Spec: buch-anfangssaldo.spec.ts
Vorbedingung: Benutzer mit Finanzrechten (Testuser2)

1. Klick Button "Seite anlegen"
2. Im Dialog "Seite anlegen" Auswahl "Extern" wählen
3. Feld "Externer Name" = "E2E Anfangssaldo A"
4. Feld "Anfangssaldo aus dem Buch (optional)" = "abc", Feld verlassen. Erwartet: "Bitte gib einen Betrag wie 1,10 oder 1.234,56 ein.", Button "Anlegen" gesperrt
5. Auswahl "Schulden" (Vorgabe), Feld = "12,50"
6. Klick Button "Anlegen"

Erwartet: Seite der neuen Buchseite; Saldo "−12,50 €"; Verlauf mit Badge "Anfangssaldo" und Button "Stornieren"; kein Button "Anfangssaldo nachtragen"

### Anfangssaldo nachtragen, stornieren, neu nachtragen

Route: /finanzen/buch · Breite: Desktop 1440x900 · Spec: buch-anfangssaldo.spec.ts
Vorbedingung: wie oben

1. Klick Button "Seite anlegen", "Extern", Feld "Externer Name" = "E2E Anfangssaldo B", Betrag leer, Klick "Anlegen"
2. Erwartet: Saldo "0,00 €", "Noch keine Einträge.", Button "Anfangssaldo nachtragen"
3. Klick Button "Anfangssaldo nachtragen"; Button "Nachtragen" ist bei leerem Feld, "abc" und "0" gesperrt
4. Auswahl "Guthaben", Feld "Betrag aus dem Buch" = "20,00". Erwartet: "Saldo: 0,00 € → 20,00 €"
5. Klick Button "Nachtragen". Erwartet: Saldo "20,00 €", Eintrag "+20,00 €", Button "Anfangssaldo nachtragen" weg
6. Klick Button "Stornieren", im Dialog "Eintrag stornieren" Feld "Begründung" = "E2E Testkorrektur", Klick "Jetzt stornieren"
7. Erwartet: Meldung "Der Eintrag wurde storniert."; Saldo "0,00 €"; Badges "Storno" und "Storniert"; Button "Anfangssaldo nachtragen" wieder da
8. Klick "Anfangssaldo nachtragen", "Schulden", Betrag "5,00". Erwartet: "Saldo: 0,00 € → −5,00 €"; Klick "Nachtragen". Erwartet: Saldo "−5,00 €"
9. Route /buch öffnen. Erwartet: Tabelle "Rangliste" enthält keine "E2E Anfangssaldo"-Seite
10. Aufräumen je Testseite: "Stornieren" mit Begründung, Klick "Seite archivieren", im Dialog "Archivieren". Erwartet: Saldo "0,00 €", Badge "Archiviert"
