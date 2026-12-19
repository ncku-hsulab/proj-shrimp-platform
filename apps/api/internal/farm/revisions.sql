-- Compute the existing per-site totals once during the v4 upgrade. Keeping
-- them in the same transaction as paper writes avoids scanning the full
-- history of paper readings for every sensor observation or heartbeat.
CREATE TABLE IF NOT EXISTS paper_revisions (
    site TEXT PRIMARY KEY CHECK (site IN ('annan','hualien')),
    revision INTEGER NOT NULL CHECK (revision >= 0)
) STRICT;

WITH sites(site) AS (VALUES ('annan'), ('hualien')),
totals AS (
    SELECT site, COUNT(*) AS n FROM paper_forms GROUP BY site
    UNION ALL
    SELECT f.site, COUNT(*) FROM paper_rows r
    JOIN paper_forms f ON f.id=r.paper_id
    WHERE r.entry_id IS NOT NULL GROUP BY f.site
)
INSERT OR REPLACE INTO paper_revisions(site, revision)
SELECT s.site, COALESCE(SUM(t.n),0) FROM sites s
LEFT JOIN totals t ON t.site=s.site GROUP BY s.site;

CREATE TRIGGER IF NOT EXISTS paper_issued_revision
AFTER INSERT ON paper_forms
BEGIN
    UPDATE paper_revisions SET revision=revision+1 WHERE site=NEW.site;
END;

CREATE TRIGGER IF NOT EXISTS paper_posted_revision
AFTER UPDATE OF entry_id ON paper_rows
WHEN OLD.entry_id IS NULL AND NEW.entry_id IS NOT NULL
BEGIN
    UPDATE paper_revisions SET revision=revision+1
    WHERE site=(SELECT site FROM paper_forms WHERE id=NEW.paper_id);
END;
