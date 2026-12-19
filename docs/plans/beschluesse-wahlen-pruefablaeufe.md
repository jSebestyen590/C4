# Beschlüsse und Wahlen: Prüfabläufe

Listen `/beschluesse` und `/wahlen` (siehe [protokolle.md](../protokolle.md#beschlüsse-und-wahlen)).

## Prüfabläufe

### Beschlüsse durchsuchen, sortieren und im Drawer öffnen

Route: /beschluesse · Breite: Telefon (375px) und Desktop · Spec: beschluesse-wahlen.spec.ts
Vorbedingung: Abgeschlossene Protokolle mit Beschluss-Bausteinen, z. B. "Strobi darf ein Planschbecken kaufen?" (mehrere Sitzungen) und "Der Lichtbringer-Posten möge abgeschafft werden".

1. Seite /beschluesse öffnen
2. Feld "Beschlüsse durchsuchen" = "planschbecken"
3. Auswahl "Richtung" = "Aufsteigend"
4. Klick auf die erste Karte (am Desktop: erste Tabellenzeile)
5. Klick Button "Protokoll öffnen"
6. Schließen des oberen Drawers (X)
7. Browser-Zurück

Erwartet:

- Nach Schritt 2 enthält die URL `q=planschbecken`, die Liste zeigt nur "Strobi darf ein Planschbecken kaufen?" (Einträge vom 16., 17. und 18.11.2026).
- Nach Schritt 3 enthält die URL `richtung=auf`, die Reihenfolge ist 16.11., 17.11., 18.11.
- Nach Schritt 4 enthält die URL `baustein=<protokollId>:<bausteinId>`, der Drawer "Beschluss" zeigt "Testsitzung · 16.11.2026", "Ja 5 · Nein 0 · Enthaltung 0 – angenommen", "(5 von 8 Mitgliedern anwesend)", Button "Protokoll öffnen" und Link "In neuem Tab" (href `/app/protokolle/<id>`, target `_blank`).
- Nach Schritt 5 liegt der Protokoll-Drawer über dem Beschluss-Drawer und ist zum Baustein gescrollt (Baustein sichtbar unter dem Drawer-Kopf), die URL bleibt unverändert. Der Link "In neuem Tab" endet auf `?stelle=<bausteinId>`.
- Nach Schritt 6 ist der Beschluss-Drawer noch offen.
- Nach Schritt 7 ist der Drawer zu und `baustein` aus der URL entfernt.

Zusätzlich: `/beschluesse?baustein=x:y` zeigt im Drawer "Das Protokoll konnte nicht geladen werden." ohne Absturz und ohne die Buttons "Protokoll öffnen"/"In neuem Tab". Am Desktop sortiert ein Klick auf den Spaltenkopf "Beschluss" mit `sort=beschluss&richtung=auf`.

### Wahlen-Liste ansehen und Wahl im Drawer öffnen

Route: /wahlen · Breite: Telefon (danach Desktop) · Spec: beschluesse-wahlen.spec.ts
Vorbedingung: abgeschlossenes Protokoll mit einer Wahl, z. B. „Testsitzung“ vom 16.11.2026 mit Posten „Buchhaltung“ und Gewähltem „kyra“. Die beiden anderen Sitzungen vom 17. und 18.11.2026 haben „Kein Ergebnis“.

1. Seite /wahlen öffnen.
2. Feld „Wahlen durchsuchen“ = "kyra".
3. Auf einer Karte (Telefon) oder in einer Tabellenzeile (Desktop): Klick auf die Zeile mit Datum "16.11.2026" und Posten "Buchhaltung".
4. Im Drawer „Wahl“: Klick Button „Protokoll öffnen“ und warten, bis der Protokoll-Drawer geladen ist.
5. Taste Escape drücken.
6. Taste Escape erneut drücken.

Erwartet:

- Nach Schritt 2 steht `?q=kyra` in der URL und genau 1 Treffer mit "kyra" (fett, Statusfarbe, kein Link) wird gezeigt. Standardsortierung Datum absteigend steht nicht in der URL.
- Nach Schritt 3 steht `baustein` in der URL und der Drawer „Wahl“ zeigt "Testsitzung · 16.11.2026" und "Wahl: Buchhaltung". Dort sind die Buttons „Protokoll öffnen“ und „In neuem Tab“ sichtbar.
- Nach Schritt 4 ist der Protokoll-Drawer zum Baustein der Wahl gescrollt.
- Nach Schritt 5 ist nur der Protokoll-Drawer zu, der Drawer „Wahl“ und `baustein` bleiben.
- Nach Schritt 6 ist der Drawer „Wahl“ zu und `baustein` aus der URL entfernt.
- Spaltenkopf „Posten“ (Desktop) bzw. Select „Sortieren nach“ = "Posten" setzt `sort=posten`. Die Select-Felder haben kein Leeren-X.
