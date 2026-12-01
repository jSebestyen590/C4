# Tab-Drawer in der Homescreen-App: Prüfabläufe

## Prüfabläufe

### Interner Link öffnet im Standalone-Drawer
Route: /finanzen/auswertungen/events · Breite: Telefon und Desktop · Spec: nein (read-only, braucht Standalone-Emulation)
Vorbedingung: standalone emuliert (`navigator.standalone` true, vor dem Rendern der Links); mindestens ein Event im Zeitraum
1. Klick Link "Test Sitzung 03.11." in der Tabelle/Liste
2. Erwartet: Drawer von rechts, Titel "Test Sitzung 03.11.", Button "Schließen" und Button "Hier öffnen"; URL bleibt /finanzen/auswertungen/events; Breite voll (Telefon) bzw. 720px (Desktop)
3. Klick Button "Schließen"
4. Erwartet: Drawer zu, URL unverändert
5. Klick Link "Test Sitzung 03.11." erneut, dann Button "Hier öffnen"
6. Erwartet: URL /kalender/events/<id>, Drawer zu
7. Variante: im Drawer einen Mitglied-Link anklicken
8. Erwartet: Hauptfenster navigiert zu /mitglieder/<id>, Drawer zu
Ohne Emulation: Link hat target="_blank"
