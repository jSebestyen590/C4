-- Kontingente: Einzahlungen and Verbrauch (insert-only). betrag_cent is negative on a Storno row (storno_von = the original).
CREATE TABLE IF NOT EXISTS kontingent_eintraege (
  id text PRIMARY KEY,
  kontingent_id text NOT NULL REFERENCES kontingente (id),
  typ text NOT NULL,
  betrag_cent bigint NOT NULL,
  formel text,
  storno_von text,
  storno_begruendung text,
  idempotenz_schluessel text NOT NULL,
  erstellt_von text NOT NULL,
  erstellt_am timestamptz NOT NULL
)
