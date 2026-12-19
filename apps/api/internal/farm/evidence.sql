-- Photos are immutable attachments to the exact operation, even after a
-- correction. Board and timeline reads never have to fetch the image bytes.
CREATE TABLE IF NOT EXISTS event_photos (
    id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL REFERENCES events(id),
    view TEXT NOT NULL CHECK (view IN ('top','side','bottom','other')),
    caption TEXT NOT NULL CHECK (length(caption) <= 240),
    content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg','image/png')),
    width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 8192),
    height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 8192),
    uploaded_by TEXT NOT NULL CHECK (length(uploaded_by) > 0),
    uploaded_at TEXT NOT NULL,
    digest BLOB NOT NULL CHECK (length(digest) = 32),
    image_data BLOB NOT NULL CHECK (length(image_data) BETWEEN 1 AND 6291456),
    CHECK (width * height <= 25165824),
    UNIQUE (event_id, view, digest)
) STRICT;
