-- Thread of a Feedback: comments and the events closed / reopened (feedback_id without a foreign key, deleted together with the Feedback).
CREATE TABLE IF NOT EXISTS feedback_eintraege (
  id text PRIMARY KEY,
  feedback_id text NOT NULL,
  typ text NOT NULL CHECK (typ IN ('kommentar', 'abgeschlossen', 'wiedergeoeffnet')),
  autor text NOT NULL,
  text text,
  erstellt_am timestamptz NOT NULL DEFAULT now(),
  bearbeitet_am timestamptz
)