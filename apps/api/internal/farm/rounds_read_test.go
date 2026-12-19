package farm

import (
	"testing"
)

func (o *operationTest) references(site, date string) map[string]RoundReference {
	o.t.Helper()
	ref, err := o.db.RoundReferences(o.t.Context(), site, date)
	if err != nil || ref.Rows == nil || ref.Site != site || ref.Date != date {
		o.t.Fatalf("invalid result %+v, %v", ref, err)
	}
	byPond := map[string]RoundReference{}
	for _, r := range ref.Rows {
		if r.CycleID == "" || r.Entries == nil || r.Version < 1 || byPond[r.Pond].CycleID != "" {
			o.t.Fatalf("invalid pond %+v", r)
		}
		byPond[r.Pond] = r
		for _, e := range r.Entries {
			if e.Site != site || e.Pond != r.Pond || e.At[:10] != date || e.CycleID != r.CycleID || e.ReplacedBy != "" || e.Data.Observation == nil {
				o.t.Fatalf("invalid original %+v", e)
			}
		}
	}
	return byPond
}

func TestRoundReferencesWaterAndSensors(t *testing.T) {
	const site, pond = "hualien", "12A-1"
	o := startOperations(t, ":memory:")
	for _, q := range [][2]string{{"unknown", "2028-01-01"}, {site, "2028-02-30"}, {site, "2028-03-16"}, {site, "1810-12-01"}} {
		if _, err := o.db.RoundReferences(t.Context(), q[0], q[1]); err == nil {
			t.Fatalf("accepted bad date or site %+v", q)
		}
	}
	if n := len(o.references(site, "2028-03-15")); n != 0 {
		t.Fatalf("empty ponds returned %d", n)
	}
	cmd := func(at string, p Payload) Command { t.Helper(); return o.command(site, pond, "", at, p) }
	o.save(cmd("02-01T08:00", stockBody("水質甲", 10)))
	o.save(o.command("annan", "LR1", "", "02-01T08:00", stockBody("水質乙", 99)))
	o.save(o.command("annan", "LR1", "", "02-29T00:00", waterReading(7.2)))
	o.save(o.command(site, "12A-2", "", "02-28T00:00", stockBody("無紀錄對照", 10)))
	o.save(cmd("02-28T23:59", waterReading(2.0)))
	first := cmd("02-29T00:00", waterReading(7.0))
	first.At = "2028-02-28T16:00:00Z"
	old := o.save(first)
	second := o.save(cmd("02-29T00:00", waterReading(8.0)))
	edit := cmd("02-29T00:00", waterReading(0))
	edit.Supersedes, edit.Note = old.ID, "核對原值後訂正"
	corrected := o.save(edit)
	pulse := func(at, kind string) Saved {
		t.Helper()
		c := cmd(at, waterReading(7.4))
		c.Observation.Water.Kind = kind
		saved, err := o.db.Apply(t.Context(), Actor{Name: "合成設備", Role: "sensor", Site: site}, c)
		if err != nil {
			t.Fatal(err)
		}
		return saved
	}
	pulse("02-29T00:10", "routine")
	pulse("02-29T00:11", "routine")
	latest := pulse("02-29T00:11", "routine")
	retest := pulse("02-29T00:12", "retest")
	feed := o.save(cmd("02-29T01:00", dailyGrams(0)))
	o.save(cmd("03-01T00:00", waterReading(7.6)))
	o.save(cmd("03-01T00:05", changeStatus("hold")))
	before := o.ledger()
	list := o.references(site, "2028-02-29")
	if len(list) != 2 || len(list["12A-2"].Entries) != 0 {
		t.Fatalf("wrong ponds %+v", list)
	}
	r := list[pond]
	if len(r.Entries) != 5 || r.OlderSensors["routine"] != 2 || r.OlderSensors["retest"] != 0 {
		t.Fatalf("bad count %+v", r)
	}
	for i, id := range []string{feed.ID, retest.ID, latest.ID, second.ID, corrected.ID} {
		if r.Entries[i].ID != id {
			t.Fatalf("wrong ordering at %d %+v", i, r.Entries)
		}
	}
	w := r.Entries[4]
	if w.Note != edit.Note || w.Supersedes != old.ID || w.Source != "manual" || w.Actor == "" || w.Recorded == "" {
		t.Fatalf("correction missing audit data %+v", w)
	}
	assertAmount(t, w.Data.Observation.Water.PH, 0)
	if a := o.references("annan", "2028-02-29"); len(a) != 1 || len(a["LR1"].Entries) != 1 {
		t.Fatal("site leak")
	}
	if before != o.ledger() {
		t.Fatal("read changed the data")
	}
}

func TestRoundReferencesCodesAndCurrentCycle(t *testing.T) {
	const site, pond, day = "hualien", "12D-2", "2028-02-29"
	o := startOperations(t, ":memory:")
	cmd := func(at string, p Payload) Command { t.Helper(); return o.command(site, pond, "", at, p) }
	code := func(value string) Payload { p := weighed(22, 2, 99); p.Observation.Sample.FeedCode = value; return p }
	lot := o.save(cmd("01-30T08:00", stockBody("餌料對照甲", 100))).BatchID
	o.save(cmd("01-31T09:00", code("上一月")))
	o.save(cmd("02-11T09:00", code(" S1 ")))
	if prev := o.references(site, "2028-02-10")[pond]; prev.FeedCode != "" || prev.SampleAt != "" {
		t.Fatalf("future sample leaked %+v", prev)
	}
	o.save(cmd("02-28T09:00", code("S1")))
	o.save(cmd("02-28T09:10", code("")))
	get := func() RoundReference { return o.references(site, day)[pond] }
	if single := get(); single.FeedCode != "S1" || single.MixedCodes || single.SampleAt != "2028-02-28T09:00:00+08:00" {
		t.Fatalf("bad suggested sample %+v", single)
	}
	wrong := o.save(cmd("02-29T09:00", code("S2")))
	checkAmbiguous := func() {
		t.Helper()
		if r := get(); !r.MixedCodes || r.FeedCode != "" || r.SampleAt != "" {
			t.Fatalf("ambiguous code was offered %+v", r)
		}
	}
	checkAmbiguous()
	fix := cmd("02-29T09:00", code("S1"))
	fix.Supersedes, fix.Note = wrong.ID, "誤植"
	o.save(fix)
	if r := get(); r.FeedCode != "S1" || r.MixedCodes || r.SampleAt != "2028-02-29T09:00:00+08:00" {
		t.Fatalf("wrong after correction %+v", r)
	}
	o.save(cmd("02-29T09:00", dailyGrams(11)))
	o.save(cmd("02-29T09:20", waterReading(8.1)))
	old := get()
	o.save(o.command(site, pond, lot, "02-29T09:30", harvested(100)))
	o.save(cmd("02-29T09:30", changeStatus("close")))
	o.save(cmd("02-29T09:30", stockBody("餌料對照乙", 100)))
	if r := get(); r.CycleID == old.CycleID || len(r.Entries) != 0 || r.FeedCode != "" || r.SampleAt != "" || r.MixedCodes {
		t.Fatalf("previous cycle leak %+v", r)
	}
	o.save(cmd("02-29T10:00", code("S1＋S2")))
	checkAmbiguous()
	if r := o.references(site, "2028-03-01")[pond]; r.FeedCode != "" || r.MixedCodes {
		t.Fatalf("previous month's feed code leaked %+v", r)
	}
}
