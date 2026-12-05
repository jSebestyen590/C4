-- Feedback (see docs/feedback.md): reports and ideas of members. erstellt_von and abgeschlossen_von are Cognito subs, bild_key an S3 key, all without a foreign key.
CREATE TABLE IF NOT EXISTS feedback (
  id text PRIMARY KEY,
  art text NOT NULL CHECK (art IN ('problem', 'idee', 'sonstiges')),
  titel text NOT NULL,
  text text NOT NULL,
  seite text,
  geraet text,
  bild_key text,
  erstellt_von text NOT NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  bearbeitet_am timestamptz,
  status text NOT NULL DEFAULT 'offen' CHECK (status IN ('offen', 'abgeschlossen')),
  abgeschlossen_von text,
  abgeschlossen_am timestamptz,
  letzte_aktivitaet timestamptz NOT NULL DEFAULT now()
)