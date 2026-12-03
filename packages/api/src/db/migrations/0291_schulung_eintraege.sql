-- Schulungen: append-only hash chain (insert-only). seq is gapless (counter row in schulung_zaehler).
-- inhalt = the facts as JSON text (snake_case, exactly what is hashed); erstellt_von is a Cognito sub without FK.
CREATE TABLE IF NOT EXISTS schulung_eintraege (
  seq bigint PRIMARY KEY,
  id text NOT NULL,
  typ text NOT NULL,
  termin_id text NOT NULL,
  inhalt text NOT NULL,
  erstellt_von text NOT NULL,
  erstellt_am timestamptz NOT NULL,
  prev_hash text NOT NULL,
  hash text NOT NULL
)