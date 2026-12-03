-- Schulungen: link between a Schulung and its event (soft reference, no FK on events, like privatpartys.event_id).
-- abgeschlossen_seq = seq of the Abschluss entry; the only mutable column (guards against a second Abschluss).
CREATE TABLE IF NOT EXISTS schulung_termine (
  id text PRIMARY KEY,
  schulung_id text NOT NULL REFERENCES schulungen (id),
  event_id text NOT NULL,
  einladen_monate integer NOT NULL,
  abgeschlossen_seq bigint
)