# Prüfabläufe: E-Mail-Adressen je Status kopieren

## Prüfabläufe

### E-Mail-Adressen einer Status-Kachel kopieren

Route: /mitglieder · Breite: Telefon · Spec: nein (nur lesend, ändert keine Daten; Seite ist vom Layout-Smoke-Test abgedeckt)
Vorbedingung: Admin angemeldet; mindestens ein aktives Mitglied mit E-Mail je Status.

1. Seite "Mitglieder" öffnen; Kachel "Mitglieder" zeigt Zahl N
2. Klick Button "E-Mail-Adressen der Mitglieder kopieren"
3. Zwischenablage lesen (`navigator.clipboard.readText`)
   Erwartet: Tooltip "Kopiert" (Icon wechselt zum Haken); Zwischenablage hat N Zeilen (minus Mitglieder ohne E-Mail), jede Zeile eine E-Mail-Adresse, alphabetisch sortiert. Gleiches gilt für "E-Mail-Adressen der Anwärter:innen kopieren", "… der EMs kopieren", "… der Externe kopieren". Button ist deaktiviert, wenn kein Status-Mitglied eine Adresse hat.
