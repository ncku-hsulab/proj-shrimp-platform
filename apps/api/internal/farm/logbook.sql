-- A site-level job is never attributed to a placeholder pond. An optional
-- pond/cycle is a reference, not authority to mutate its inventory or devices.
CREATE TABLE IF NOT EXISTS work_items(
 id TEXT PRIMARY KEY, site TEXT NOT NULL CHECK(site IN ('annan','hualien')),
 pond TEXT, cycle_id TEXT REFERENCES cycles(id), category TEXT NOT NULL, lot TEXT NOT NULL,
 began TEXT NOT NULL, latest TEXT NOT NULL, opening TEXT NOT NULL CHECK(json_valid(opening)),
 version INTEGER NOT NULL CHECK(version>=1),
 status TEXT NOT NULL CHECK(status IN ('open','done','void')),
 stock INTEGER NOT NULL CHECK(stock>=0),
 FOREIGN KEY(site,pond) REFERENCES ponds(site,code)
) STRICT;
CREATE INDEX IF NOT EXISTS work_by_month ON work_items(site,began,latest);
CREATE UNIQUE INDEX IF NOT EXISTS work_lot ON work_items(site,lot COLLATE NOCASE) WHERE lot<>'' AND status<>'void';
CREATE TABLE IF NOT EXISTS work_steps(
 seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, task TEXT NOT NULL REFERENCES work_items(id),
 at TEXT NOT NULL, recorded TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
 detail TEXT NOT NULL, quantity INTEGER CHECK(quantity>0), pond TEXT NOT NULL,
 request_hash TEXT NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS steps_by_task ON work_steps(task,at,seq);
