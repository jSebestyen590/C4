-- Angebote: one fetch of the offers of one market (the newest 'ok' fetch per market is what is shown).
CREATE TABLE IF NOT EXISTS angebot_abrufe (
  id text PRIMARY KEY,
  markt text NOT NULL,
  gestartet_am timestamptz NOT NULL,
  beendet_am timestamptz,
  status text NOT NULL,
  anzahl integer,
  fehler text
)
