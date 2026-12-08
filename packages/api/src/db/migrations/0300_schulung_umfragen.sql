-- Schulungen: link between a Schulung and the Terminfindung (poll) that finds its date (soft reference, no FK on umfragen, like privatpartys.umfrage_id).
CREATE TABLE IF NOT EXISTS schulung_umfragen (
  umfrage_id text PRIMARY KEY,
  schulung_id text NOT NULL REFERENCES schulungen (id),
  einladen_monate integer NOT NULL,
  em boolean NOT NULL DEFAULT false,
  erstellt_am timestamptz NOT NULL DEFAULT now()
)