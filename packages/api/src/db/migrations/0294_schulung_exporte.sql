-- Schulungen: daily export of the chain to the archive bucket (insert-only).
CREATE TABLE IF NOT EXISTS schulung_exporte (
  id text PRIMARY KEY,
  bis_seq bigint NOT NULL,
  kopf_hash text NOT NULL,
  schluessel text NOT NULL,
  erstellt_am timestamptz NOT NULL
)