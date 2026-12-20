-- Version zero snapshots the recorded identity at stocking. The original
-- batch, ledger payload, brood parent links and inventory remain immutable.
CREATE TABLE IF NOT EXISTS batch_profiles (
  batch_id TEXT NOT NULL REFERENCES batches(id),
  version INTEGER NOT NULL CHECK(version>=0),
  family TEXT NOT NULL, generation TEXT NOT NULL, genes TEXT NOT NULL,
  mother TEXT NOT NULL, father TEXT NOT NULL, method TEXT NOT NULL,
  site TEXT NOT NULL CHECK(site IN ('annan','hualien')),
  actor TEXT NOT NULL, at TEXT NOT NULL, reason TEXT NOT NULL,
  request_id TEXT UNIQUE, PRIMARY KEY(batch_id,version),
  CHECK((version=0 AND request_id IS NULL) OR (version>0 AND request_id IS NOT NULL))
) STRICT;
CREATE INDEX IF NOT EXISTS profile_edits ON batch_profiles(version) WHERE version>0;

INSERT INTO batch_profiles(batch_id,version,family,generation,genes,mother,father,method,site,actor,at,reason)
SELECT b.id,0,b.family,b.generation,COALESCE(json_extract(e.payload,'$.stock.batch.genes'),''),b.mother,b.father,b.method,l.site,e.actor,e.at,''
FROM batches b JOIN legs l ON l.id=(
  SELECT id FROM legs WHERE batch_id=b.id AND reason='stock' ORDER BY at,id LIMIT 1
) JOIN events e ON e.id=l.event_id
WHERE NOT EXISTS(SELECT 1 FROM batch_profiles WHERE batch_id=b.id);

CREATE VIEW IF NOT EXISTS current_batch_profiles AS
SELECT p.* FROM batch_profiles p
WHERE p.version=(SELECT MAX(v.version) FROM batch_profiles v WHERE v.batch_id=p.batch_id);
