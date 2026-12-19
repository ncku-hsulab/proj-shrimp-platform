-- 眼標只在當次有效期間識別個體。親緣及歷次往返始終引用獨立的個體 ID。
CREATE TABLE IF NOT EXISTS brood_animals (
    id TEXT PRIMARY KEY,
    tag TEXT COLLATE NOCASE NOT NULL CHECK (length(trim(tag)) > 0),
    sex TEXT NOT NULL CHECK (sex IN ('F', 'M')),
    batch_id TEXT NOT NULL REFERENCES batches(id),
    pond TEXT NOT NULL,
    tagged_at TEXT NOT NULL,
    updated_at TEXT NOT NULL CHECK (updated_at >= tagged_at),
    retired_at TEXT,
    reason TEXT,
    CHECK ((retired_at IS NULL AND reason IS NULL) OR
           (retired_at IS NOT NULL AND retired_at = updated_at AND reason IS NOT NULL AND length(trim(reason)) > 0))
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS brood_active_tag ON brood_animals(tag) WHERE retired_at IS NULL;
CREATE INDEX IF NOT EXISTS brood_tag_history ON brood_animals(tag, retired_at);
CREATE INDEX IF NOT EXISTS brood_present ON brood_animals(pond, tag) WHERE retired_at IS NULL;

-- 起點的 from_pond 留空，往返產卵桶另以 brood_visits 成對保存。
CREATE TABLE IF NOT EXISTS brood_movements (
    id TEXT PRIMARY KEY,
    animal_id TEXT NOT NULL REFERENCES brood_animals(id),
    from_pond TEXT NOT NULL,
    pond TEXT NOT NULL CHECK (pond != from_pond),
    at TEXT NOT NULL,
    actor TEXT NOT NULL
) STRICT;

-- 待產、確實產卵、回原缸分開記。未產也可回缸，在桶內死亡不偽造回缸事件。
CREATE TABLE IF NOT EXISTS brood_visits (
    id TEXT PRIMARY KEY,
    animal_id TEXT NOT NULL REFERENCES brood_animals(id),
    from_pond TEXT NOT NULL,
    pond TEXT NOT NULL CHECK (pond != from_pond),
    departed_at TEXT NOT NULL,
    returned_at TEXT CHECK (returned_at >= departed_at),
    retired_at TEXT CHECK (retired_at >= departed_at),
    CHECK (returned_at IS NULL OR retired_at IS NULL)
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS brood_mother_away ON brood_visits(animal_id)
    WHERE returned_at IS NULL AND retired_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS brood_busy_bucket ON brood_visits(pond)
    WHERE returned_at IS NULL AND retired_at IS NULL;

CREATE TABLE IF NOT EXISTS brood_spawns (
    id TEXT PRIMARY KEY,
    visit_id TEXT NOT NULL UNIQUE REFERENCES brood_visits(id),
    spawned_at TEXT NOT NULL,
    eggs INTEGER CHECK (eggs >= 0),
    fertility_pct REAL CHECK (fertility_pct BETWEEN 0 AND 100),
    method TEXT NOT NULL,
    father TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('spawned', 'hatched', 'ended', 'distributed')),
    hatched_at TEXT CHECK (hatched_at >= spawned_at),
    n2 INTEGER CHECK (n2 > 0),
    n5 INTEGER CHECK (n5 > 0),
    ended_at TEXT CHECK (ended_at >= coalesce(hatched_at, spawned_at)),
    reason TEXT,
    distributed_at TEXT CHECK (distributed_at >= hatched_at),
    batch_id TEXT UNIQUE REFERENCES batches(id),
    name TEXT,
    family TEXT,
    generation TEXT,
    CHECK ((hatched_at IS NULL) = (n2 IS NULL)),
    CHECK (status NOT IN ('hatched', 'distributed') OR hatched_at IS NOT NULL),
    CHECK (status != 'spawned' OR hatched_at IS NULL),
    CHECK ((status = 'ended') = (ended_at IS NOT NULL)),
    CHECK (status != 'ended' OR (reason IS NOT NULL AND length(trim(reason)) > 0)),
    CHECK ((status = 'distributed') = (distributed_at IS NOT NULL)),
    CHECK ((status = 'distributed') = (batch_id IS NOT NULL)),
    CHECK ((status = 'distributed') = (n5 IS NOT NULL))
) STRICT;

-- 分配保存產卵批次剛入 LR 時的尾數，後續異動由群體庫存接手。
CREATE TABLE IF NOT EXISTS brood_allocations (
    spawn_id TEXT NOT NULL REFERENCES brood_spawns(id),
    pond TEXT NOT NULL,
    count INTEGER NOT NULL CHECK (count > 0),
    PRIMARY KEY (spawn_id, pond)
) STRICT;

CREATE TABLE IF NOT EXISTS brood_observations (
    id TEXT PRIMARY KEY,
    animal_id TEXT NOT NULL REFERENCES brood_animals(id),
    pond TEXT NOT NULL,
    at TEXT NOT NULL,
    actor TEXT NOT NULL,
    weight_g REAL CHECK (weight_g > 0),
    ovary_stage REAL CHECK (ovary_stage >= 0),
    note TEXT NOT NULL,
    CHECK (weight_g IS NOT NULL OR ovary_stage IS NOT NULL)
) STRICT;
CREATE INDEX IF NOT EXISTS brood_measurements ON brood_observations(animal_id, at DESC);
CREATE INDEX IF NOT EXISTS brood_event_order ON events(seq) WHERE kind='brood';
CREATE INDEX IF NOT EXISTS brood_egg_readings ON events(json_extract(payload,'$.brood.spawnId'),at DESC,seq DESC)
    WHERE kind='brood' AND json_extract(payload,'$.brood.action')='recordEggs';
