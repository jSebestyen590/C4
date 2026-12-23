-- Offer images are no longer stored; the unused column `bild_url` is emptied (DSQL cannot drop columns).
UPDATE angebote SET bild_url = NULL WHERE bild_url IS NOT NULL
