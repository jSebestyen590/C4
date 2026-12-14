-- Kontingente: Abschluss of a Kontingent (insert-only). art: rest_ausgezahlt | bar_bezahlt | rechnung. betrag_cent is negative on a Storno row (storno_von = the original).
CREATE TABLE IF NOT EXISTS kontingent_abschluesse (
  id text PRIMARY KEY,
  kontingent_id text NOT NULL REFERENCES kontingente (id),
  art text NOT NULL,
  betrag_cent bigint NOT NULL,
  notiz text,
  storno_von text,
  storno_begruendung text,
  idempotenz_schluessel text NOT NULL,
  erstellt_von text NOT NULL,
  erstellt_am timestamptz NOT NULL
)
