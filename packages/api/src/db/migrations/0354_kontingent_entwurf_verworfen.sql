-- Kontingente: a Rechnungsentwurf Vermerk whose draft was discarded (insert-only). The Vermerk then no longer counts.
CREATE TABLE IF NOT EXISTS kontingent_entwurf_verworfen (
  id text PRIMARY KEY,
  vermerk_id text NOT NULL REFERENCES kontingent_rechnungsentwuerfe (id),
  verworfen_von text NOT NULL,
  verworfen_am timestamptz NOT NULL
)
