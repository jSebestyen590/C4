-- Kontingente: the global list of preset amounts (the only changeable Kontingent table; PUT replaces the list).
CREATE TABLE IF NOT EXISTS kontingent_betraege (
  id text PRIMARY KEY,
  bezeichnung text,
  betrag_cent bigint NOT NULL,
  position integer NOT NULL,
  erstellt_am timestamptz NOT NULL
)
