package farm

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
)

const labReportSchema = `
CREATE TABLE IF NOT EXISTS lab_reports (
 id TEXT PRIMARY KEY,
 event_id TEXT NOT NULL REFERENCES events(id),
 filename TEXT NOT NULL CHECK(length(filename) BETWEEN 1 AND 180),
 uploaded_by TEXT NOT NULL,
 uploaded_at TEXT NOT NULL,
 digest BLOB NOT NULL CHECK(length(digest)=32),
 content BLOB NOT NULL CHECK(length(content) BETWEEN 1 AND 10485760),
 UNIQUE(event_id,digest)
) STRICT;
`
const MaxLabBytes = 10 << 20

type LabReport struct {
	ID         string `json:"id" format:"uuid"`
	EventID    string `json:"eventId" format:"uuid"`
	Filename   string `json:"filename"`
	UploadedBy string `json:"uploadedBy"`
	UploadedAt string `json:"uploadedAt"`
	Size       int    `json:"size"`
}

func reportAccess(actor Actor, site string) bool {
	return actor.Name != "" && (actor.Site == "" || actor.Site == site) && (actor.Role == "viewer" || actor.Role == "admin" || actor.Role == "operator")
}
func (s *Store) labAccess(ctx context.Context, actor Actor, event string) error {
	var site string
	if err := s.db.QueryRowContext(ctx, "SELECT site FROM events WHERE id=? AND kind='lab'", event).Scan(&site); err != nil {
		return err
	}
	if !reportAccess(actor, site) {
		return ErrForbidden
	}
	return nil
}

const reportFields = "id,event_id,filename,uploaded_by,uploaded_at,length(content)"

func (r *LabReport) scan(row interface{ Scan(...any) error }) error {
	return row.Scan(&r.ID, &r.EventID, &r.Filename, &r.UploadedBy, &r.UploadedAt, &r.Size)
}

func (s *Store) AttachReport(ctx context.Context, actor Actor, event, name string, data []byte) (LabReport, error) {
	var r LabReport
	if actor.Role != "operator" && actor.Role != "admin" {
		return r, ErrForbidden
	}
	if err := s.labAccess(ctx, actor, event); err != nil {
		return r, err
	}
	name = strings.TrimSpace(name)
	if !utf8.ValidString(name) || utf8.RuneCountInString(name) > 180 || strings.ContainsAny(name, "/\\") || strings.IndexFunc(name, unicode.IsControl) >= 0 || !strings.HasSuffix(strings.ToLower(name), ".pdf") {
		return r, errors.New("請選擇 PDF，檔名限 180 字")
	}
	// A file signature is not a safety guarantee. Serve only as an attachment.
	if len(data) > MaxLabBytes || !bytes.HasPrefix(data, []byte("%PDF-")) || !bytes.HasSuffix(bytes.TrimSpace(data), []byte("%%EOF")) {
		return r, errors.New("請選擇 10 MiB 以內的完整 PDF")
	}
	digest := sha256.Sum256(data)
	_, err := s.db.ExecContext(ctx, `INSERT INTO lab_reports(id,event_id,filename,uploaded_by,uploaded_at,digest,content)
 SELECT ?,id,?,?,?,?,? FROM events WHERE id=? AND kind='lab' AND replaced_by=''
 ON CONFLICT(event_id,digest) DO NOTHING`, uuid.NewString(), name, actor.Name, timestamp(s.now()), digest[:], data, event)
	if err != nil {
		return r, err
	}
	err = r.scan(s.db.QueryRowContext(ctx, "SELECT "+reportFields+" FROM lab_reports WHERE event_id=? AND digest=?", event, digest[:]))
	if errors.Is(err, sql.ErrNoRows) {
		return r, conflict("原送檢紀錄已更正，請附加至最新版")
	}
	return r, err
}

// A corrected result keeps access to previously filed documents without
// silently moving them from the original version.
func (s *Store) LabReports(ctx context.Context, actor Actor, event string) ([]LabReport, error) {
	if err := s.labAccess(ctx, actor, event); err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx, `WITH RECURSIVE versions(id) AS (
 SELECT id FROM events WHERE id=?
 UNION SELECT prev.id FROM events prev JOIN events cur ON prev.id=cur.supersedes JOIN versions v ON v.id=cur.id
 WHERE prev.kind='lab' AND prev.site=cur.site
 ) SELECT `+reportFields+` FROM lab_reports WHERE event_id IN (SELECT id FROM versions) ORDER BY rowid DESC`, event)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []LabReport{}
	for rows.Next() {
		var r LabReport
		if err = r.scan(rows); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}
func (s *Store) ReportContent(ctx context.Context, actor Actor, id string) ([]byte, error) {
	var event string
	if err := s.db.QueryRowContext(ctx, "SELECT event_id FROM lab_reports WHERE id=?", id).Scan(&event); err != nil {
		return nil, err
	}
	if err := s.labAccess(ctx, actor, event); err != nil {
		return nil, err
	}
	var data []byte
	err := s.reads.QueryRowContext(ctx, "SELECT content FROM lab_reports WHERE id=?", id).Scan(&data)
	return data, err
}
