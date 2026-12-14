-- Kontingente: the Rechnungsentwurf created from a Per-Rechnung Abschluss (insert-only). entwurf_id: no FK, drafts are deleted when stellen.
CREATE TABLE IF NOT EXISTS kontingent_rechnungsentwuerfe (
  id text PRIMARY KEY,
  kontingent_id text NOT NULL REFERENCES kontingente (id),
  abschluss_id text NOT NULL REFERENCES kontingent_abschluesse (id),
  entwurf_id text NOT NULL,
  erstellt_von text NOT NULL,
  erstellt_am timestamptz NOT NULL
)
