-- Kontingente: amount buttons chosen for one Kontingent (copy of the preset list; UI configuration, replaced as a whole).
CREATE TABLE IF NOT EXISTS kontingent_tasten (
  id text PRIMARY KEY,
  kontingent_id text NOT NULL REFERENCES kontingente (id),
  bezeichnung text,
  betrag_cent bigint NOT NULL,
  position integer NOT NULL
)
