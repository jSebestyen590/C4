# Statistik

## Überblick

Größe des Projekts über die Zeit, eine Zeile pro Tag. Abschnitte: Erfassen, Kennzahlen, Verlauf.

## Erfassen

`pnpm stats` zeigt die aktuellen Zahlen, `pnpm stats --speichern` hängt sie als Zeile unten an
(ein zweiter Lauf am selben Tag ersetzt die Zeile). Danach die Datei committen, z. B. beim Release
oder einmal im Monat. Skript: `scripts/stats.mjs`, zählt nur von git erfasste Dateien.

## Kennzahlen

- **Code / web / api / shared**: Zeilen in `.ts`/`.tsx` ohne Tests (inkl. Leer- und Kommentarzeilen).
- **Tests**: Zeilen in `*.test.ts(x)`/`*.spec.ts(x)`; **Testfälle**: Anzahl `it(`/`test(`.
- **API-Endpunkte**: Routen-Definitionen in `packages/api/src/routes`.
- **Seiten-Routen**: `<Route path=…>` im Web (ohne `*`).
- **Tabellen**: `create table` minus `drop table` in den Up-Migrationen; **Migrationen**: Up-Dateien.
- **Doku-Zeilen**: Zeilen der Markdown-Dateien in `docs/`.

## Verlauf

| Datum      | Commit  | Code   | web   | api   | shared | Tests | Testfälle | API-Endpunkte | Seiten-Routen | Tabellen | Migrationen | Doku-Zeilen |
| ---------- | ------- | ------ | ----- | ----- | ------ | ----- | --------- | ------------- | ------------- | -------- | ----------- | ----------- |
| 2026-11-29 | 4825853 | 131971 | 75828 | 39252 | 16891  | 47012 | 2464      | 332           | 98            | 126      | 279         | 7430        |
