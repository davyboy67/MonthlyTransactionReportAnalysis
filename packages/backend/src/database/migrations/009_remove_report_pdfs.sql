-- DROP COLUMN leaves the old values in rows that are never rewritten, so the PDFs are cleared
-- first. That only marks the old rows dead: run VACUUM report_log on its own afterwards, because
-- autovacuum waits for 50 dead rows and this table has far fewer.
UPDATE report_log SET pdf_data = NULL;
ALTER TABLE report_log DROP COLUMN pdf_data;
