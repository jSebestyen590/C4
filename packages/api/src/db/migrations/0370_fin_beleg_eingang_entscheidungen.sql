-- Finanzen: decisions about drafts from the Rechnungs-Mail inbox: taken over, discarded, reopened (insert-only).
CREATE TABLE IF NOT EXISTS fin_beleg_eingang_entscheidungen (
  id text PRIMARY KEY,
  entwurf_id text NOT NULL,
  entscheidung text NOT NULL,
  grund text,
  von text NOT NULL,
  am timestamptz NOT NULL,
  datei_sha256 text,
  datei_schluessel text,
  mail_schluessel text,
  absender text,
  betreff text,
  eingang timestamptz
)