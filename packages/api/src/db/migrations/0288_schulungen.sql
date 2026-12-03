-- Schulungen: a training kind (see docs/schulungen.md). archiviert instead of deleting once it has Termine.
CREATE TABLE IF NOT EXISTS schulungen (
  id text PRIMARY KEY,
  name text NOT NULL,
  beschreibung text,
  gueltigkeit_monate integer NOT NULL,
  archiviert boolean NOT NULL DEFAULT false,
  angelegt_am timestamptz NOT NULL
)