-- Kontingente: a drinks quota of one event for one recipient (insert-only). art: vorauszahlung | nachtraeglich. Exactly one of mitglied_sub (Cognito sub, no FK) and extern_name is set.
CREATE TABLE IF NOT EXISTS kontingente (
  id text PRIMARY KEY,
  event_id text NOT NULL REFERENCES events (id),
  art text NOT NULL,
  mitglied_sub text,
  extern_name text,
  notiz text,
  idempotenz_schluessel text NOT NULL,
  erstellt_von text NOT NULL,
  erstellt_am timestamptz NOT NULL
)
