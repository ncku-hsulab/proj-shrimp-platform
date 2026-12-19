package farm

import (
	"database/sql"
	"errors"
	"fmt"
	"math"
)

// The bucket is reusable as soon as the mother leaves. Subsequent work on
// that spawn belongs in its original event history, not on the bucket's
// physical timeline. N5 allocations are physical events at the LR tanks.
// A closed, disabled or re-enabled pond has no open cycle, so keep lifecycle
// events even when their cycle differs. cycle is a SQL column or placeholder.
func pondActivity(cycle string) string {
	return `e.replaced_by='' AND (t.cycle_id=` + cycle + ` OR e.kind='lifecycle')
		AND NOT (e.kind='brood' AND e.pond=t.pond
			AND json_extract(e.payload,'$.brood.action') IN ('recordEggs','hatch','end','distribute'))`
}

// Corrections do not become new measurements. Reuse the first sequence at
// this instant, stopping if a correction changed the physical timestamp.
// Only edited events traverse the immutable chain, via the unique id index.
// alias is a table alias supplied by our SQL statements, never a filter.
func effectiveSeq(alias string) string {
	return fmt.Sprintf(`(CASE WHEN %[1]s.supersedes='' THEN %[1]s.seq ELSE (
    WITH RECURSIVE revisions(seq,prior) AS (
      SELECT %[1]s.seq,%[1]s.supersedes
      UNION ALL
      SELECT prev.seq,prev.supersedes FROM revisions r JOIN events prev ON prev.id=r.prior
      WHERE prev.at=%[1]s.at AND prev.seq<r.seq
    )
    SELECT min(seq) FROM revisions
  ) END)`, alias)
}

// A new measurement follows all existing operations at the same instant.
// Editing only the measured value retains its original inventory context.
func observationOrder(tx *sql.Tx, supersedes, at string) (int64, error) {
	if supersedes == "" {
		return math.MaxInt64, nil
	}
	var seq int64
	err := tx.QueryRow("SELECT "+effectiveSeq("old")+" FROM events old WHERE old.id=? AND old.at=?", supersedes, at).Scan(&seq)
	if errors.Is(err, sql.ErrNoRows) {
		return math.MaxInt64, nil
	}
	return seq, err
}
