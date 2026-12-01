# Tab-Drawer: Prüfabläufe

## Prüfabläufe

### Interner Link öffnet im Drawer

Route: /finanzen/auswertungen/events · Breite: Telefon und Desktop · Spec: nein (read-only)
Vorbedingung: mindestens ein Event im Zeitraum

1. Klick Link "Test Sitzung 03.11." in der Tabelle/Liste
2. Erwartet: Drawer von rechts, Titel "Test Sitzung 03.11.", Button "Schließen" und Button "Hier öffnen"; Inhalt mit Rand (auch Querformat); URL bleibt /finanzen/auswertungen/events; Breite voll (Telefon) bzw. 720px (Desktop)
3. Im Drawer ein "..."-Menü, Modal oder Select öffnen (z. B. Ware: Einlagern)
4. Erwartet: Menü/Modal liegt sichtbar über dem Drawer
5. Klick Button "Schließen"
6. Erwartet: Drawer zu, URL unverändert
7. Klick Link erneut, dann Button "Hier öffnen"
8. Erwartet: URL /kalender/events/<id>, Drawer zu
9. Browser-Zurück
10. Erwartet: Finanzenseite, Drawer bleibt geschlossen
11. Variante: im Drawer einen normalen Link anklicken (z. B. Mitglied-Link über StatusName)
12. Erwartet: Hauptfenster navigiert zu /mitglieder/<id>, alle Drawer zu; Browser-Zurück zeigt die Seite ohne Drawer
13. Variante: im Drawer einen NeuerTabLink/BereichLink anklicken (z. B. Beleg offen, Klick auf Ware)
14. Erwartet: zweiter Drawer geht über dem ersten auf; Klick auf X (oder Escape) schließt nur den oberen, der erste bleibt; "Hier öffnen" im oberen navigiert und schließt beide
15. Variante: Mittelklick bzw. Cmd/Ctrl-Klick auf den Link
16. Erwartet: Browser öffnet neuen Tab, kein Drawer
