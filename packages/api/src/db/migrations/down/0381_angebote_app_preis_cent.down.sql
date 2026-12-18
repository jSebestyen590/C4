-- DSQL cannot drop columns; the values are emptied (the next fetch fills them again).
UPDATE angebote SET app_preis_cent = NULL WHERE app_preis_cent IS NOT NULL
