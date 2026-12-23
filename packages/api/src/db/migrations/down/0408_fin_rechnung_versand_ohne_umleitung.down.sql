-- Finanzen: dispatch log of Rechnungen with the column umgeleitet_an again (the rows are not restored)
CREATE TABLE IF NOT EXISTS fin_rechnung_versand (
  id text PRIMARY KEY,
  rechnung_id text NOT NULL REFERENCES fin_rechnungen (id),
  art text NOT NULL CHECK (art IN ('mail', 'manuell')),
  an text NOT NULL,
  cc text NOT NULL,
  betreff text NOT NULL,
  text text NOT NULL,
  umgeleitet_an text,
  anhang_name text,
  anhang_sha256 text,
  message_id text,
  fehler text,
  gesendet_von text NOT NULL,
  gesendet_am timestamptz NOT NULL
)