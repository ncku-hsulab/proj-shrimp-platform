-- IDs are immutable. All effective times use fixed-width UTC+08 ISO strings.
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS ponds(
  site TEXT NOT NULL CHECK(site IN ('annan','hualien')), code TEXT NOT NULL, zone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'empty' CHECK(status IN ('active','holding','empty','disabled')),
  version INTEGER NOT NULL DEFAULT 0, cycle_id TEXT NOT NULL DEFAULT '', last_change TEXT NOT NULL DEFAULT '',
  area_m2 REAL CHECK(area_m2>0), PRIMARY KEY(site, code)
) STRICT;
CREATE TABLE IF NOT EXISTS cycles(
  id TEXT PRIMARY KEY, site TEXT NOT NULL, pond TEXT NOT NULL, opened_at TEXT NOT NULL,
  closed_at TEXT, close_note TEXT, snapshot TEXT, FOREIGN KEY(site,pond) REFERENCES ponds(site,code),
  CHECK(closed_at IS NULL OR closed_at>=opened_at)
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS current_cycle ON cycles(site,pond) WHERE closed_at IS NULL;
CREATE TABLE IF NOT EXISTS batches(
  id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, family TEXT NOT NULL, generation TEXT NOT NULL,
  mother TEXT NOT NULL, father TEXT NOT NULL, spawn_date TEXT NOT NULL, method TEXT NOT NULL,
  stage TEXT NOT NULL, raw TEXT NOT NULL, sex TEXT NOT NULL, n5 INTEGER NOT NULL CHECK (n5>=0)
) STRICT;
-- Corrections keep the original entry and link a new event to it.
CREATE TABLE IF NOT EXISTS events(
  seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, actor TEXT NOT NULL, source TEXT NOT NULL,
  site TEXT NOT NULL, pond TEXT, cycle_id TEXT NOT NULL, batch_id TEXT NOT NULL, kind TEXT NOT NULL CHECK(pond IS NOT NULL OR kind='receive'),
  at TEXT NOT NULL, recorded TEXT NOT NULL, summary TEXT NOT NULL, note TEXT NOT NULL, payload TEXT NOT NULL,
  supersedes TEXT NOT NULL DEFAULT '', replaced_by TEXT NOT NULL DEFAULT '', slot TEXT NOT NULL DEFAULT '',
  request_hash TEXT NOT NULL, FOREIGN KEY(site,pond) REFERENCES ponds(site,code)
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS current_slot ON events(cycle_id,kind,slot) WHERE slot<>'' AND replaced_by='';
CREATE INDEX IF NOT EXISTS event_time ON events(at DESC,seq DESC);
CREATE INDEX IF NOT EXISTS event_batch ON events(batch_id,at);
CREATE TABLE IF NOT EXISTS event_ponds(
  event_id TEXT NOT NULL REFERENCES events(id), site TEXT NOT NULL, pond TEXT NOT NULL, cycle_id TEXT NOT NULL,
  at TEXT NOT NULL, PRIMARY KEY(event_id,site,pond), FOREIGN KEY(site,pond) REFERENCES ponds(site,code)
) STRICT;
CREATE INDEX IF NOT EXISTS pond_time ON event_ponds(site,pond,at DESC);
CREATE INDEX IF NOT EXISTS cycle_time ON event_ponds(cycle_id,at DESC);
-- A movement is one event and one or more signed, site-specific legs.
CREATE TABLE IF NOT EXISTS legs(
  id INTEGER PRIMARY KEY, event_id TEXT NOT NULL, at TEXT NOT NULL,
  site TEXT NOT NULL, pond TEXT NOT NULL, cycle_id TEXT NOT NULL REFERENCES cycles(id),
  batch_id TEXT NOT NULL REFERENCES batches(id), sex TEXT NOT NULL, delta INTEGER NOT NULL CHECK(delta<>0),
  reason TEXT NOT NULL, FOREIGN KEY(site,pond) REFERENCES ponds(site,code)
) STRICT;
CREATE INDEX IF NOT EXISTS leg_cycle ON legs(cycle_id,batch_id,sex,at);
CREATE INDEX IF NOT EXISTS leg_lot ON legs(batch_id,at);
CREATE INDEX IF NOT EXISTS leg_event ON legs(event_id);
CREATE TABLE IF NOT EXISTS shipments(
  id TEXT PRIMARY KEY, at TEXT NOT NULL, source TEXT NOT NULL, pond TEXT NOT NULL,
  target TEXT NOT NULL, batch_id TEXT NOT NULL REFERENCES batches(id), sex TEXT NOT NULL, sent INTEGER NOT NULL CHECK(sent>0),
  received INTEGER CHECK(received>=0), arrived_at TEXT NOT NULL DEFAULT '', receipt TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '', note TEXT NOT NULL, basis TEXT NOT NULL, sender TEXT NOT NULL,
  receiver TEXT NOT NULL DEFAULT '', FOREIGN KEY(source,pond) REFERENCES ponds(site,code)
) STRICT;
CREATE INDEX IF NOT EXISTS shipment_target ON shipments(target,arrived_at);
CREATE INDEX IF NOT EXISTS current_metrics ON events(cycle_id,kind,at DESC,seq DESC) WHERE replaced_by='';
