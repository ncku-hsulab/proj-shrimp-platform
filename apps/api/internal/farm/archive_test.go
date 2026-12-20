package farm

import (
	"errors"
	"strings"
	"testing"
)

func TestHistoricalSources(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if err = s.Prepare(false); err != nil {
		t.Fatal(err)
	}
	ctx := t.Context()
	if found, err := s.HasArchive(ctx); err != nil || found {
		t.Fatal(found, err)
	}
	for i := 0; i < 53; i++ {
		_, err = s.db.Exec(`INSERT INTO source_records(site,day,pond,kind,source,fields) VALUES('annan','2026-02','LR2','水質',?, '{"pH":"0"}')`, i)
		if err != nil {
			t.Fatal(err)
		}
	}
	if found, err := s.HasArchive(ctx); err != nil || !found {
		t.Fatal(found, err)
	}
	a := Actor{Role: "viewer", Site: "annan"}
	q := ArchiveQuery{Site: "annan", Month: "2026-02", Pond: "LR2", Kind: "水質", Search: "ph"}
	page, err := s.Archive(ctx, a, q)
	if err != nil || page.Total != 53 || len(page.Items) != 50 || page.Items[0].Fields["pH"] != "0" {
		t.Fatal(err, page.Total)
	}
	summary, err := s.Archive(ctx, a, ArchiveQuery{Site: "annan", Summary: true})
	if err != nil || len(summary.Months) != 1 || summary.Months[0] != (ArchiveMonth{"2026-02", 53, 1}) || len(summary.Items) != 0 {
		t.Fatal("archive months", summary, err)
	}
	q.Offset = 50
	end, err := s.Archive(ctx, a, q)
	if err != nil || len(end.Items) != 3 || end.Items[0].ID >= page.Items[49].ID {
		t.Fatal("page boundary", err)
	}
	q.Site = "hualien"
	if _, err = s.Archive(ctx, a, q); !errors.Is(err, ErrForbidden) {
		t.Fatal("unexpected access", err)
	}
	if other, err := s.Archive(ctx, Actor{Role: "viewer"}, q); err != nil || other.Total != 0 {
		t.Fatal("cross-site leak", err)
	}
}

func TestArchiveImportRollbackAndReplay(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	ctx := t.Context()
	const line = `{"site":"annan","pond":"LR1","day":"2024-02","kind":"秤重","source":"book/sheet/1","fields":{"克":0,"未測":null}}` + "\n"
	load := func(data string) (int64, int64, error) { return s.ImportArchive(ctx, strings.NewReader(data)) }
	if _, _, err = load(line); err == nil {
		t.Fatal("not initialized")
	}
	if err = s.Prepare(false); err != nil {
		t.Fatal(err)
	}
	if _, _, err = load(line + strings.Replace(line, "2024-02", "2023-02-29", 1)); err == nil {
		t.Fatal("invalid date")
	}
	if found, err := s.HasArchive(ctx); err != nil || found {
		t.Fatal("partial import", err)
	}
	if added, dup, err := load(line + line); err != nil || added != 1 || dup != 1 {
		t.Fatal(added, dup, err)
	}
	if added, dup, err := load(line); err != nil || added != 0 || dup != 1 {
		t.Fatal(added, dup, err)
	}
	p, err := s.Archive(ctx, Actor{Role: "viewer"}, ArchiveQuery{Site: "annan"})
	if err != nil || p.Total != 1 || len(p.Items[0].Fields) != 1 || p.Items[0].Fields["克"] != "0" {
		t.Fatal("zero or null", err)
	}
}
