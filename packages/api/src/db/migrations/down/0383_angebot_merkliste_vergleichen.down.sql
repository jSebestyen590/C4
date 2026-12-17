-- DSQL cannot drop columns; the values are emptied.
UPDATE angebot_merkliste SET vergleichen = NULL WHERE vergleichen IS NOT NULL
