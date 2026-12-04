-- The single rights of a Überlassung. Deleted together with the Überlassung by the store (no cascade in DSQL).
CREATE TABLE IF NOT EXISTS rechte_ueberlassung_rechte (
  ueberlassung_id text NOT NULL REFERENCES rechte_ueberlassungen (id),
  recht text NOT NULL,
  PRIMARY KEY (ueberlassung_id, recht)
)
