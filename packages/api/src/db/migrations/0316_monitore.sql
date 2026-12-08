-- Monitor: a screen in the club. Only the sha256 hash of the secret link token is stored. plan_id is a soft reference to monitor_plaene.
CREATE TABLE IF NOT EXISTS monitore (
  id text PRIMARY KEY,
  name text NOT NULL,
  seitenverhaeltnis_breite integer NOT NULL CHECK (seitenverhaeltnis_breite BETWEEN 1 AND 100),
  seitenverhaeltnis_hoehe integer NOT NULL CHECK (seitenverhaeltnis_hoehe BETWEEN 1 AND 100),
  plan_id text,
  token_hash text NOT NULL,
  zuletzt_gesehen_am timestamptz,
  erstellt_am timestamptz NOT NULL DEFAULT now()
)