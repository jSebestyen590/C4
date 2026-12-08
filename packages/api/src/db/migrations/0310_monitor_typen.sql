-- Monitor (see docs/monitor.md): types of the resources (Eventwerbung, ...); archived types are no longer played. No FKs (Aurora DSQL), the store keeps the references.
CREATE TABLE IF NOT EXISTS monitor_typen (
  id text PRIMARY KEY,
  name text NOT NULL,
  archiviert_am timestamptz,
  erstellt_am timestamptz NOT NULL DEFAULT now()
)