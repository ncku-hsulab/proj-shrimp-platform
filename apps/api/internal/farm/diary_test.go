package farm

import (
	"fmt"
	"testing"
)

func TestDiaryKeepsFullMonthOfEffectiveNotes(t *testing.T) {
	o := startOperations(t, ":memory:")
	const site, pond = "hualien", "12E-1"
	o.save(o.command(site, pond, "", "02-29T09:00", stockBody("東池", 100)))
	log := func(text string) Payload {
		return recorded(Observation{Journal: &Journal{Kind: "handover", Text: text}})
	}
	o.save(o.command(site, pond, "", "02-29T23:59", log("上月")))
	old := o.save(o.command(site, pond, "", "03-01T00:00", log("原始記事")))
	fix := o.command(site, pond, "", "03-01T00:00", log("修訂記事"))
	fix.Supersedes, fix.Note = old.ID, "核對原單"
	o.save(fix)
	o.save(o.command(site, pond, "", "03-01T01:00", waterReading(7)))
	for i := 0; i < 301; i++ {
		o.save(o.command(site, pond, "", "03-14T13:00", log(fmt.Sprintf("記事 %d", i))))
	}
	o.save(o.command(site, "6-1", "", "03-01T01:00", stockBody("同場其他池", 10)))
	o.save(o.command(site, "6-1", "", "03-02T01:00", log("其他池")))
	o.save(o.command("annan", "LR1", "", "03-01T01:00", stockBody("另一場", 10)))
	o.save(o.command("annan", "LR1", "", "03-03T01:00", log("其他場")))
	q := DiaryQuery{Site: site, Pond: pond, Month: "2028-03"}
	d, err := o.db.Diary(t.Context(), q)
	if err != nil || len(d.Notes) != 302 || len(d.Days) != 2 || d.Days[0] != (DayCount{"2028-03-14", 301}) || d.Days[1] != (DayCount{"2028-03-01", 2}) {
		t.Fatalf("diary days %v notes %d err %v", d.Days, len(d.Notes), err)
	}
	seen := map[string]bool{}
	for _, e := range d.Notes {
		if seen[e.ID] || e.ID == old.ID {
			t.Fatal(e)
		}
		seen[e.ID] = true
	}
	if !seen[fix.ID] {
		t.Fatal("missing revision")
	}
	q.Pond = ""
	d, err = o.db.Diary(t.Context(), q)
	if err != nil || len(d.Notes) != 303 || len(d.Days) != 3 || d.Days[2].Count != 3 {
		t.Fatalf("whole-site days %v notes %d err %v", d.Days, len(d.Notes), err)
	}
	q.Pond = "LR1"
	if _, err = o.db.Diary(t.Context(), q); err == nil {
		t.Fatal("foreign pond accepted")
	}
	q.Pond = ""
	q.Month = "2028-13"
	if _, err = o.db.Diary(t.Context(), q); err == nil {
		t.Fatal("invalid month accepted")
	}
}

func TestManualInspectionSharesPaperReportWithoutChangingStock(t *testing.T) {
	o := startOperations(t, ":memory:")
	const site, pond = "annan", "MT1-1"
	o.save(o.command(site, pond, "", "03-01T10:00", stockBody("肥育池", 50)))
	o.save(o.command("hualien", "6-1", "", "03-01T10:00", stockBody("育成池", 50)))
	entry := func(v Inspection) Payload {
		return recorded(Observation{Journal: &Journal{Kind: "operation", Text: "肥育巡檢", Inspection: &v}})
	}
	for _, bad := range []Inspection{{}, {Count: number(-1)}, {Count: number(3), FemaleCount: number(3), MaleCount: number(2)}, {ResidualK: "?"}} {
		o.reject(o.command(site, pond, "", "03-10T09:00", entry(bad)), nil)
	}
	v := Inspection{Count: number(49), Deaths: number(1), Molts: number(0), ResidualM: "no"}
	o.reject(o.command("hualien", "6-1", "", "03-10T09:00", entry(v)), nil)
	old := o.save(o.command(site, pond, "", "03-10T09:00", entry(v)))
	v.ResidualK = "yes"
	rev := o.command(site, pond, "", "03-10T09:00", entry(v))
	rev.Supersedes, rev.Note = old.ID, "補上 K"
	o.save(rev)
	report := o.detail(PondQuery{Site: site, Pond: pond, Month: "2028-03"})
	if len(report.Checklists) != 1 {
		t.Fatal(report.Checklists)
	}
	row := report.Checklists[0]
	if row.PaperID != "" || row.ID != rev.ID || row.Reading.ResidualK != "yes" || *row.Reading.Deaths != 1 || *row.Reading.Molts != 0 || row.Reading.Note != rev.Note {
		t.Fatal(row)
	}
	if n := o.pond(site, pond).Holdings[0].Count; n != 50 {
		t.Fatal("inspection changed inventory", n)
	}
}
