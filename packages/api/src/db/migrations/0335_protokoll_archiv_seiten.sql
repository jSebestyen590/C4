CREATE TABLE IF NOT EXISTS protokoll_archiv_seiten (
  archiv_id text NOT NULL,
  seite integer NOT NULL,
  text text NOT NULL,
  PRIMARY KEY (archiv_id, seite)
)
