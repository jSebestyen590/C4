-- Themen (see docs/themen.md): topics members collect for the next Sitzungen; open ones can be inserted into a protocol.
-- erstellt_von, geschlossen_von and geaendert_von are Cognito subs, geschlossen_durch is a protocol id (NULL = closed outside a protocol); no foreign keys.
CREATE TABLE IF NOT EXISTS themen (
  id text PRIMARY KEY,
  titel text NOT NULL,
  beschreibung text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'offen' CHECK (status IN ('offen', 'geschlossen')),
  geschlossen_von text,
  geschlossen_am timestamptz,
  geschlossen_durch text,
  erstellt_von text NOT NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  geaendert_von text,
  geaendert_am timestamptz NOT NULL DEFAULT now()
)
