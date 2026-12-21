package farm

import (
	"context"
	"path/filepath"
	"testing"
	"time"
)

// A slow report must not hold up the board, and a reader must never write.
func TestReadsDoNotWaitForWriter(t *testing.T) {
	s, err := Open(filepath.Join(t.TempDir(), "farm.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = tx.Exec("UPDATE ponds SET zone='尚未提交' WHERE site='annan' AND code='LR1'"); err != nil {
		t.Fatal(err)
	}
	zone := func() (v string) {
		if err := s.reads.QueryRowContext(ctx, "SELECT zone FROM ponds WHERE site='annan' AND code='LR1'").Scan(&v); err != nil {
			t.Fatal(err)
		}
		return
	}
	if got := zone(); got == "尚未提交" {
		t.Fatal("uncommitted value is visible")
	}
	if _, err := s.Timeline(ctx, Actor{Role: "viewer"}, "annan"); err != nil {
		t.Fatal(err)
	}
	if err = tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if got := zone(); got != "尚未提交" {
		t.Fatalf("committed value is missing: %q", got)
	}
	if _, err = s.reads.Exec("DELETE FROM ponds"); err == nil {
		t.Fatal("read pool accepted a write")
	}
}
