-- Monitor: entries of a plan, either a whole type (typ_id) or one resource (ressource_id). Saving a plan replaces all its entries; plan_id / ressource_id are soft references the store cleans up.
CREATE TABLE IF NOT EXISTS monitor_plan_eintraege (
  plan_id text NOT NULL,
  position integer NOT NULL,
  ressource_id text,
  typ_id text,
  dauer_s integer CHECK (dauer_s BETWEEN 1 AND 3600),
  PRIMARY KEY (plan_id, position),
  CHECK ((ressource_id IS NULL) <> (typ_id IS NULL))
)