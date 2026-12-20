package farm

import (
	"errors"
	"slices"
	"testing"
	"time"
)

func TestSiteTimeline(t *testing.T) {
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if err = s.Prepare(false); err != nil {
		t.Fatal(err)
	}
	s.now = func() time.Time { return time.Date(2026, 1, 2, 0, 0, 0, 0, time.UTC) }
	for i, day := range []string{"1900-01-01", "1899-01-01", "2026-01", "2026-01-02", "2026-01-02", "2026-01-03", "2025-02-29", ""} {
		if _, err = s.db.Exec(`INSERT INTO source_records(site,day,pond,kind,source,fields)
			VALUES('annan',?,'LR2','水質',?,'{}')`, day, i); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = s.db.Exec(`INSERT INTO source_records(site,day,pond,kind,source,fields)
		VALUES('annan','2026-01-02','LR2','水質','other','{"日期待核":"待查"}'),
		('hualien','2026-01-01','','水質','other','{}')`); err != nil {
		t.Fatal(err)
	}
	for i, at := range []string{"2026-01-01T23:30:00+08:00", "2026-01-02T05:00:00+08:00", "2026-01-02T06:00:00+08:00", "2026-01-02T07:00:00+08:00", "2026-01-02T09:00:00+08:00"} {
		replaced := ""
		if i == 3 {
			replaced = "2"
		}
		if _, err = s.db.Exec(`INSERT INTO events(id,actor,source,site,cycle_id,batch_id,kind,at,recorded,summary,note,payload,request_hash,replaced_by)
			VALUES(?,'a','','annan','','','receive',?,'','','','{}','',?)`, i, at, replaced); err != nil {
			t.Fatal(err)
		}
	}
	a := Actor{Role: "viewer", Site: "annan"}
	out, err := s.Timeline(t.Context(), a, "annan")
	want := []TimelineDay{{"2026-01-02", 2, 2, "2026-01-02T06:00:00+08:00"}, {"2026-01-01", 0, 1, "2026-01-01T23:30:00+08:00"}, {"1900-01-01", 1, 0, ""}}
	if err != nil || !slices.Equal(out.Days, want) {
		t.Fatal(out, err)
	}
	p, err := s.Archive(t.Context(), a, ArchiveQuery{Site: "annan", Day: "2026-01-02"})
	if err != nil || p.Total != 2 || len(p.Items) != 2 {
		t.Fatal(p, err)
	}
	for _, u := range []Actor{a, {Role: "sensor"}} {
		if _, err = s.Timeline(t.Context(), u, "hualien"); !errors.Is(err, ErrForbidden) {
			t.Fatal(err)
		}
	}
}
