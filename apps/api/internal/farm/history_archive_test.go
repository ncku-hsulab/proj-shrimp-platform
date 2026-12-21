package farm

import (
	"slices"
	"strings"
	"testing"
)

func TestHistoryArchiveCoverage(t *testing.T) {
	o := startOperations(t, ":memory:")
	const cutoff = "2028-03-10T01:00:00Z" // 09:00 in Taipei
	_, err := o.db.db.Exec(`INSERT INTO source_records(site,pond,day,kind,source,fields) VALUES
 ('annan','RW1','2027-12-20','水質','1','{"pH":"6.2"}'),
 ('annan','RW1','2028-01-15','水質','2','{"pH":"7.6"}'),
 ('annan','RW1','2028-01-16','水質','3','{"pH":"8.0","日期待核":"待查"}'),
 ('annan','RW1','2028-02-30','水質','4','{}'),
 ('annan','RW1','2028-03','水質','5','{}'),
 ('annan','RW1','2028-03-11','水質','6','{}'),
 ('annan','M1','2028-03-09','日投料','7','{"日投料量（g）":"0"}'),
 ('annan','M1','2028-03-10','日投料','8','{"日投料量（g）":"10"}'),
 ('annan','M1','2028-03-10','水質','9','{"pH":"7.0","09:00 pH":"7.5","09:00 溶氧（mg/L）":"NaN","17:00 pH":"8"}'),
 ('annan','','2028-03-10','水質','10','{}'),
 ('hualien','M1','2028-03-10','水質','11','{}')`)
	if err != nil {
		t.Fatal(err)
	}
	view, err := o.db.HistoryFor(t.Context(), Actor{Role: "operator", Site: "annan"}, "annan", cutoff)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(view.ArchiveKinds, []ArchiveKindCount{{"水質", 2}, {"日投料", 1}}) || len(view.Archive) != 2 {
		t.Fatalf("%+v %+v", view.ArchiveKinds, view.Archive)
	}
	for _, p := range view.Archive {
		switch p.Pond {
		case "RW1":
			if !slices.Equal(p.Days, []ArchiveCountDay{{"2028-01-15", 1}}) || len(p.Readings) != 2 || p.Readings[1].At != "2028-01-15" || *p.Readings[1].PH != 7.6 {
				t.Fatalf("%+v", p)
			}
		case "M1":
			if !slices.Equal(p.Days, []ArchiveCountDay{{"2028-03-09", 1}, {"2028-03-10", 2}}) || len(p.Readings) != 2 || *p.Readings[0].FeedG != 0 || p.Readings[1].At != view.At || *p.Readings[1].PH != 7.5 || p.Readings[1].Oxygen != nil {
				t.Fatalf("%+v", p)
			}
		default:
			t.Fatal(p.Pond)
		}
	}
	for _, actor := range []Actor{{Role: "sensor"}, {Role: "operator", Site: "hualien"}} {
		hidden, err := o.db.HistoryFor(t.Context(), actor, "annan", cutoff)
		if err != nil || len(hidden.ArchiveKinds)+len(hidden.Archive) > 0 {
			t.Fatal("archive permission bypass", err)
		}
	}
}

func TestHistoryArchiveOldReadings(t *testing.T) {
	o := startOperations(t, ":memory:")
	_, err := o.db.db.Exec(`WITH RECURSIVE d(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM d WHERE i<30)
 INSERT INTO source_records(site,pond,day,kind,source,fields)
 SELECT 'annan','RW1',printf('2026-01-%02d',i),'水質',i,json_object('09:00 pH',7.5) FROM d`)
	if err != nil {
		t.Fatal(err)
	}
	view, err := o.db.HistoryFor(t.Context(), Actor{Role: "operator", Site: "annan"}, "annan", "2028-03-10T01:00:00Z")
	if err != nil || len(view.Archive) != 1 {
		t.Fatal(err)
	}
	p := view.Archive[0]
	if len(p.Days) != 1 || p.Days[0].Day != "2026-01-30" || len(p.Readings) != 24 || p.Readings[0].At != "2026-01-07T09:00:00+08:00" || p.Readings[23].At != "2026-01-30T09:00:00+08:00" {
		t.Fatalf("%+v", p)
	}
}

func TestHistoryArchiveMigrationAndOrdering(t *testing.T) {
	o := startOperations(t, ":memory:")
	db := o.db
	if _, err := db.db.Exec(`DROP INDEX source_pond_day; PRAGMA user_version=10;`); err != nil {
		t.Fatal(err)
	}
	if err := db.migrate(); err != nil {
		t.Fatal(err)
	}
	rows, err := db.db.Query("EXPLAIN QUERY PLAN "+previousArchiveSQL, "annan", "RW1", "2026-12-05")
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	indexed := false
	for rows.Next() {
		var id, parent, unused int
		var detail string
		if err := rows.Scan(&id, &parent, &unused, &detail); err != nil {
			t.Fatal(err)
		}
		t.Log(detail)
		if strings.Contains(detail, "TEMP B-TREE") {
			t.Fatalf("unexpected sort: %s", detail)
		}
		if strings.Contains(detail, "source_pond_day") && strings.Contains(detail, "day<?") {
			indexed = true
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if !indexed {
		t.Fatal("missing bounded pond history lookup")
	}
}
