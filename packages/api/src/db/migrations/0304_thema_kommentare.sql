-- Comments on a Thema (flat list). verfasst_von is a Cognito sub; geaendert_am NULL = never edited; no foreign keys.
CREATE TABLE IF NOT EXISTS thema_kommentare (
  id text PRIMARY KEY,
  thema_id text NOT NULL,
  verfasst_von text NOT NULL,
  text text NOT NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  geaendert_am timestamptz
)
