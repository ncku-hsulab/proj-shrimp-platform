package farm

import (
	"context"
	"database/sql"
	"errors"
	"testing"
)

func TestReadCanceledBetweenNextAndScan(t *testing.T) {
	o := startOperations(t, ":memory:")
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	value, err := read(ctx, o.db, func(tx *sql.Tx) (int, error) {
		err := each(tx, "SELECT 1", func(rows *sql.Rows) error {
			// Force the ordering where database/sql closes the cursor first.
			cancel()
			if err := rows.Close(); err != nil {
				return err
			}
			var n int
			return rows.Scan(&n)
		})
		return 1, err
	})
	if !errors.Is(err, context.Canceled) || value != 0 {
		t.Fatalf("canceled read returned %d, %v", value, err)
	}
	if _, err := read(t.Context(), o.db, func(tx *sql.Tx) (int, error) {
		return 0, tx.QueryRow("SELECT 1 WHERE 0").Scan(new(int))
	}); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("lost query error on next read: %v", err)
	}
}
