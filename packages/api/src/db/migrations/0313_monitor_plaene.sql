-- Monitor: a plan arranges resources into a playlist; modus = reihenfolge | zufall.
CREATE TABLE IF NOT EXISTS monitor_plaene (
  id text PRIMARY KEY,
  name text NOT NULL,
  modus text NOT NULL CHECK (modus IN ('reihenfolge', 'zufall')),
  standard_dauer_s integer NOT NULL CHECK (standard_dauer_s BETWEEN 1 AND 3600),
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  geaendert_am timestamptz NOT NULL DEFAULT now()
)