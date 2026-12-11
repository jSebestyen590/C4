CREATE TABLE IF NOT EXISTS protokoll_archiv (
  id text PRIMARY KEY,
  sha256 text NOT NULL,
  datum date NOT NULL,
  art text NOT NULL,
  titel text NOT NULL,
  dateiname text NOT NULL,
  s3_key text NOT NULL,
  groesse integer NOT NULL,
  seiten integer NOT NULL,
  erstellt_am timestamptz NOT NULL,
  geaendert_von text,
  geaendert_am timestamptz NOT NULL
)
