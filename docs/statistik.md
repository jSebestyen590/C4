# Statistik

## Überblick

Größe des Projekts über die Zeit, eine Zeile pro Tag. Abschnitte: Erfassen, Kennzahlen, Verlauf.

## Erfassen

`pnpm stats` zeigt die aktuellen Zahlen, `pnpm stats --speichern` hängt sie als Zeile unten an
(ein zweiter Lauf am selben Tag ersetzt die Zeile). Eine geplante Claude-Code-Aufgabe (lokaler Rechner, montags 10:00) erfasst die Zeile wöchentlich per PR mit Auto-Merge; Merges, die nur `docs/` ändern, deployen dev nicht neu. Manuell danach die Datei committen, z. B. beim Release
oder einmal im Monat. Skript: `scripts/stats.mjs`, zählt nur von git erfasste Dateien.

## Kennzahlen

- **Code / web / api / shared**: Zeilen in `.ts`/`.tsx` ohne Tests (inkl. Leer- und Kommentarzeilen).
- **Unit-Tests**: Zeilen in `*.test.ts(x)`/`*.spec.ts(x)` außerhalb von `packages/e2e`; **Unit-Testfälle**: Anzahl
  `it(`/`test(` darin.
- **E2E-Tests**: alle Zeilen in `packages/e2e` (Specs samt Routenliste und Setup); **E2E-Testfälle**: Anzahl
  `test(` im Quelltext. Der Smoke-Test erzeugt je Route einen Test, zur Laufzeit sind es also mehr.
- **API-Endpunkte**: Routen-Definitionen in `packages/api/src/routes`.
- **Seiten-Routen**: `<Route path=…>` im Web (ohne `*`).
- **Tabellen**: `create table` minus `drop table` in den Up-Migrationen; **Migrationen**: Up-Dateien.
- **Doku-Zeilen**: Zeilen der Markdown-Dateien in `docs/`.

## Verlauf

| Datum      | Commit  | Code   | web   | api   | shared | Unit-Tests | Unit-Testfälle | E2E-Tests | E2E-Testfälle | API-Endpunkte | Seiten-Routen | Tabellen | Migrationen | Doku-Zeilen |
| ---------- | ------- | ------ | ----- | ----- | ------ | ---------- | -------------- | --------- | ------------- | ------------- | ------------- | -------- | ----------- | ----------- |
| 2026-11-29 | ec8b075 | 131971 | 75828 | 39252 | 16891  | 46904      | 2460           | 794       | 4             | 332           | 98            | 126      | 279         | 7460        |
| 2026-12-14 | 8ad5248 | 162613 | 91536 | 49936 | 21141  | 55480      | 2908           | 4651      | 37            | 408           | 130           | 148      | 336         | 11515       |
| 2026-12-21 | cc01aeb | 182068 | 99732 | 56606 | 25730  | 62105      | 3274           | 8144      | 77            | 442           | 139           | 160      | 405         | 14053       |
