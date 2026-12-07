-- Anleitungen (see docs/anleitungen.md): title, short description, ordered steps (anleitung_schritte).
-- erstellt_von / geaendert_von are Cognito subs without a foreign key.
CREATE TABLE IF NOT EXISTS anleitungen (
  id text PRIMARY KEY,
  titel text NOT NULL,
  beschreibung text,
  erstellt_von text NOT NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  geaendert_von text NOT NULL,
  geaendert_am timestamptz NOT NULL DEFAULT now()
)
