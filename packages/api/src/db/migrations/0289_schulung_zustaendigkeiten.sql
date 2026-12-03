-- Schulungen: which Posten is responsible for a Schulung, with history (end_datum inclusive, null = open).
CREATE TABLE IF NOT EXISTS schulung_zustaendigkeiten (
  id text PRIMARY KEY,
  schulung_id text NOT NULL REFERENCES schulungen (id),
  posten_id text NOT NULL REFERENCES posten (id),
  start_datum date NOT NULL,
  end_datum date
)