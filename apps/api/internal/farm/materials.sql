-- A key and a site-local code remain stable even after retirement. Only the
-- version rows change. A previously printed or recorded code cannot be reused.
CREATE TABLE IF NOT EXISTS materials (
    id TEXT PRIMARY KEY,
    site TEXT NOT NULL CHECK(site IN ('annan','hualien')),
    code TEXT COLLATE NOCASE NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('feed','fresh','live','additive','carbon')),
    UNIQUE(site, code)
) STRICT;
CREATE TABLE IF NOT EXISTS material_versions (
    seq INTEGER PRIMARY KEY,
    material_id TEXT NOT NULL REFERENCES materials(id),
    version INTEGER NOT NULL CHECK(version>0),
    name TEXT NOT NULL, unit TEXT NOT NULL, pack_kg REAL CHECK(pack_kg>0),
    from_weight_g REAL CHECK(from_weight_g>=0),
    active INTEGER NOT NULL CHECK(active IN (0,1)), note TEXT NOT NULL,
    updated_by TEXT NOT NULL, updated_at TEXT NOT NULL,
    request_id TEXT UNIQUE NOT NULL, request_hash TEXT NOT NULL,
    UNIQUE(material_id,version)
) STRICT;
CREATE VIEW IF NOT EXISTS current_materials AS
  SELECT m.id, m.site, m.code, m.category, v.version, v.name, v.unit,
    v.pack_kg, v.from_weight_g, v.active, v.note, v.updated_by, v.updated_at
  FROM materials m JOIN material_versions v ON v.material_id=m.id
  WHERE v.version=(SELECT MAX(v2.version) FROM material_versions v2 WHERE v2.material_id=m.id);
