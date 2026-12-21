package farm

import (
	"context"
	"time"
)

// One revision is shared by current board, exports and the change stream.
// An identity edit changes the board, never the pond's stock version.
const boardRevisionSQL = `SELECT (SELECT COALESCE(MAX(seq),0) FROM events) + (SELECT COUNT(*) FROM batch_profiles WHERE version>0)`

// Revisions is the complete public shape of a change notification. A version
// identifies a newer snapshot, never a row, user, account, or device.
type Revisions struct {
	Board     int    `json:"board"`
	Work      int    `json:"work"`
	Paper     int    `json:"paper"`
	Photos    int    `json:"photos"`
	Materials int    `json:"materials"`
	Day       string `json:"day"`
}

// Keep both site counts private even if the unfiltered snapshot is marshalled.
type RevisionSnapshot struct {
	shared         Revisions
	annan, hualien int
}

func (v RevisionSnapshot) VisibleTo(actor Actor) Revisions {
	visible := v.shared
	if paperAccess(actor, "annan") {
		visible.Paper += v.annan
	}
	if paperAccess(actor, "hualien") {
		visible.Paper += v.hualien
	}
	return visible
}

// A single statement takes one consistent SQLite snapshot and releases the
// local node's only connection before any network I/O. Starting a job also
// appends a work step. A paper row can acquire an entry exactly once.
func (s *Store) RevisionSnapshot(ctx context.Context) (RevisionSnapshot, error) {
	var v RevisionSnapshot
	err := s.reads.QueryRowContext(ctx, boardRevisionSQL+`,
			(SELECT COALESCE(MAX(seq),0) FROM work_steps),
			(SELECT COUNT(*) FROM event_photos),
			(SELECT COALESCE(MAX(seq),0) FROM material_versions),
			(SELECT revision FROM paper_revisions WHERE site='annan'),
			(SELECT revision FROM paper_revisions WHERE site='hualien')`).
		Scan(&v.shared.Board, &v.shared.Work, &v.shared.Photos, &v.shared.Materials, &v.annan, &v.hualien)
	v.shared.Day = s.now().In(taipei).Format(time.DateOnly)
	return v, err
}
