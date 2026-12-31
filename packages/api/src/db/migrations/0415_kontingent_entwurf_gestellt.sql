-- Kontingente: the Rechnung issued from a noted Rechnungsentwurf (insert-only; the draft row is gone then).
CREATE TABLE IF NOT EXISTS kontingent_entwurf_gestellt (
  id text PRIMARY KEY,
  vermerk_id text NOT NULL REFERENCES kontingent_rechnungsentwuerfe (id),
  rechnung_id text NOT NULL REFERENCES fin_rechnungen (id),
  gestellt_am timestamptz NOT NULL
)
