-- Drops the themen table of the first version (with `abschnitt`) so that 0308 recreates it without; dev data is discarded, prod never had the table.
DROP TABLE IF EXISTS themen
