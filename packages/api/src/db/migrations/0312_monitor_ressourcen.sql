-- Monitor: a resource shown on the monitors, art = bild | qr. bild_key / qr_logo_key are S3 keys (monitorbilder/), qr_stil the style as JSON text. typ_id is a soft reference to monitor_typen. start_am / ablauf_am: validity (ablauf = last millisecond of the Berlin day).
CREATE TABLE IF NOT EXISTS monitor_ressourcen (
  id text PRIMARY KEY,
  titel text NOT NULL,
  typ_id text NOT NULL,
  art text NOT NULL CHECK (art IN ('bild', 'qr')),
  bild_key text,
  qr_inhalt text,
  qr_bild_format double precision,
  qr_logo text,
  qr_logo_key text,
  qr_stil text,
  start_am timestamptz,
  ablauf_am timestamptz,
  erstellt_von text NOT NULL,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  geaendert_am timestamptz NOT NULL DEFAULT now(),
  CHECK (ablauf_am IS NULL OR start_am IS NULL OR ablauf_am > start_am),
  CHECK (
    (art = 'bild' AND bild_key IS NOT NULL AND qr_inhalt IS NULL AND qr_bild_format IS NULL AND qr_logo IS NULL AND qr_logo_key IS NULL AND qr_stil IS NULL)
    OR (
      art = 'qr'
      AND char_length(qr_inhalt) BETWEEN 1 AND 2000
      AND qr_logo IN ('keins', 'c4', 'eigenes')
      AND qr_stil IS NOT NULL
      AND (qr_bild_format IS NULL) = (bild_key IS NULL)
      AND (qr_bild_format IS NULL OR qr_bild_format BETWEEN 0.2 AND 5)
      AND (qr_logo_key IS NOT NULL) = (qr_logo = 'eigenes')
    )
  )
)