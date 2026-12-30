-- Finanzen: dispatch log of Rechnungen without the redirect column (DSQL cannot drop columns: drop and recreate in 0409/0410; dev data of the log is lost)
DROP TABLE IF EXISTS fin_rechnung_versand
