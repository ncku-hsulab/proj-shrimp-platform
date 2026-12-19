-- The printed identity and target rows are immutable. The first successful
-- submission fixes observed_at. Each row may then acquire exactly one event.
CREATE TABLE IF NOT EXISTS paper_forms (
    id TEXT PRIMARY KEY,
    site TEXT NOT NULL CHECK (site IN ('annan','hualien')),
    work_date TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('water','feed','weigh','checklist')),
    feed_code TEXT NOT NULL,
    meal INTEGER NOT NULL CHECK (meal >= 0),
    issued_at TEXT NOT NULL,
    issued_by TEXT NOT NULL,
    observed_at TEXT NOT NULL DEFAULT ''
) STRICT;
CREATE INDEX IF NOT EXISTS recent_paper ON paper_forms(site, issued_at DESC);
CREATE TABLE IF NOT EXISTS paper_rows (
    paper_id TEXT NOT NULL REFERENCES paper_forms(id),
    row_index INTEGER NOT NULL CHECK (row_index BETWEEN 0 AND 15),
    pond TEXT NOT NULL,
    cycle_id TEXT NOT NULL REFERENCES cycles(id),
    tag TEXT NOT NULL,
    animal_id TEXT REFERENCES brood_animals(id),
    batch_id TEXT REFERENCES batches(id),
    entry_id TEXT UNIQUE REFERENCES events(id),
    reading TEXT,
    PRIMARY KEY (paper_id, row_index),
    CHECK ((tag = '' AND animal_id IS NULL AND batch_id IS NULL)
        OR (tag <> '' AND animal_id IS NOT NULL AND batch_id IS NOT NULL)),
    CHECK ((entry_id IS NULL AND reading IS NULL)
        OR (entry_id IS NOT NULL AND reading IS NOT NULL AND json_valid(reading)))
) STRICT;
