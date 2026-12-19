package farm

import (
	"context"
	"testing"
	"time"
)

func TestDemo(t *testing.T) {
	db, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.now = func() time.Time { return time.Date(2026, 12, 18, 16, 35, 0, 0, taipei) }
	if err = db.Prepare(true); err != nil {
		t.Fatal(err)
	}
	if err = db.Prepare(true); err != nil {
		t.Fatal(err)
	}
	if err = db.Prepare(false); err == nil {
		t.Fatal("mode should not change")
	}
	ctx := context.Background()
	b, err := db.Board(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(b.Ponds) != 92 || len(b.Shipments) != 2 || b.Revision < 600 {
		t.Fatalf("incomplete site %d, shipments %d, revision %d", len(b.Ponds), len(b.Shipments), b.Revision)
	}
	d, err := db.Detail(ctx, PondQuery{Site: "annan", Pond: "NR2-3"})
	if err != nil {
		t.Fatal(err)
	}
	if len(d.Metrics.Growth) != 10 || len(d.Water) < 14 || len(d.Recent) == 0 {
		t.Fatal("incomplete history")
	}
}
