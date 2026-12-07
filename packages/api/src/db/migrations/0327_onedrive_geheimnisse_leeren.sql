-- Client id, secret and base folder moved to the shared Secrets Manager secret (section `onedrive`); the old columns are no longer read. Tokens stay in the DB.
UPDATE onedrive_verbindung SET client_id = NULL, client_secret = NULL, basis_pfad = ''
