-- DSQL cannot drop columns; the values are emptied (the next fetch fills them again).
UPDATE angebote SET app_grundpreis_cent = NULL WHERE app_grundpreis_cent IS NOT NULL
