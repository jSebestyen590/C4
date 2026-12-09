# Bon-Scan: Prüfabläufe

Feature „Langen Bon scannen“ (`packages/web/src/belegScan/`), Doku in [finanzen.md](../finanzen.md) („Belege“,
„Verfahrensdokumentation“).

## Prüfabläufe

### Langen Bon scannen und hochladen (Fallback ohne Kamera)

Route: /belege/einreichen · Breite: Telefon · Spec: bon-scan.spec.ts (ändert Daten; Upload; Testbilder per `setInputFiles` in den versteckten Datei-Input, Kamera in Playwright per Fallback ohne Kamerazugriff)
Vorbedingung: Benutzer mit Beleg-Einreichen-Recht (Testuser2); Chromium ohne Kamera-Berechtigung; drei hochformatige JPEG-Testbilder

1. Klick Button „Langen Bon scannen“
2. Dialog zeigt Text „Kein Kamerazugriff – du nimmst jeden Abschnitt mit der Kamera-App auf.“ und „Fertig (0)“
3. Datei-Input im Dialog: drei Dateien nacheinander setzen
4. Klick Button „Miniatur 2“ (Button „2“) → Klick Button „Löschen“
5. Datei erneut setzen, bis „Fertig (3)“ erscheint
6. Klick Miniatur „1“ → Button „Zuschneiden“ → Rechteck an einer Ecke oder Kante ändern (Dialog ohne Scrollen, Buttons am unteren Rand sichtbar) → Button „Übernehmen“ → erneut „Zuschneiden“: Rechteck ist mit dem Zuschnitt vorbelegt (ganze Basis sichtbar, außen abgedunkelt) → „Abbrechen“ → Abschnitt-Dialog per X schließen
7. Klick Button „Fertig (3)“
8. In der Übersicht unter Abschnitt 2 „Zuschneiden“ (Checkbox vorher angehakt) → Editor erscheint inline, andere „Zuschneiden“ deaktiviert → Ecke ziehen → „Übernehmen“; Bild aktualisiert, Checkbox ist wieder leer
9. Button „Übernehmen“ ist deaktiviert
10. Checkbox „Der Bon ist vollständig und lesbar (jede Zeile mindestens einmal zu sehen).“ anhaken
11. Klick Button „Übernehmen“
    Erwartet: Dialog schließt; Seite zeigt „Bon-Scan_<Datum>.pdf“ mit Buttons „Andere Datei“ und „Entfernen“; PDF hat 3 Seiten; die Vorschau auf der Seite zeigt alle 3 Seiten untereinander; Formular wird nicht eingereicht (Testende: Klick „Entfernen“).

### Foto aufnehmen und zuschneiden

Route: /belege/einreichen · Breite: Telefon · Spec: bon-scan.spec.ts (ändert Daten; Upload; Testbild per `setInputFiles` auf den Capture-Input „Foto aufnehmen“)
Vorbedingung: Benutzer mit Beleg-Einreichen-Recht (Testuser2); ein JPEG-Testbild `E2E-foto.jpg`

1. Testbild in den Input „Foto aufnehmen“ setzen
2. Zuschnitt-Dialog erscheint mit Text „Schneide den Beleg zu, falls nötig. Der ganze Beleg muss lesbar bleiben.“
3. Rechteck an einer Ecke ziehen → Klick Button „Übernehmen“
   Erwartet: Seite zeigt Datei „E2E-foto_zugeschnitten.jpg“ → Klick „Entfernen“.

Variante ohne Zuschnitt: Schritt 3 nur „Übernehmen“ ohne Ziehen. Erwartet: Datei „E2E-foto.jpg“ (Originalname, unverändert) → „Entfernen“. Variante „Abbrechen“: kein Upload, Seite zeigt wieder die Auswahl. Variante „Datei wählen“: Testbild in den Input „Datei wählen“ setzen → gleicher Zuschnitt-Dialog wie oben. Variante PDF: `E2E-beleg.pdf` in „Datei wählen“ → kein Zuschnitt-Dialog, Datei direkt hochgeladen → „Entfernen“.

### Bon-Scanner abbrechen (Finanzen)

Route: /finanzen/belege/neu · Breite: Telefon · Spec: nein (reine Anzeige, keine Datenänderung)
Vorbedingung: Finanzer:in-Recht

1. Klick Button „Langen Bon scannen“
2. Klick Button „Abbrechen“
   Erwartet: Dialog schließt, kein Beleg-Entwurf entsteht.
