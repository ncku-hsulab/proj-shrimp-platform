package farm

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/google/uuid"
)

// Build the full ledger first. Every lookup must ignore both future stock
// changes and the mutable present-day pond status, including in a reused pond.
func snapshotPonds(t *testing.T, o *operationTest, site, local string) map[string]Pond {
	t.Helper()
	at := "2028-" + local + ":00+08:00"
	v, err := o.db.History(t.Context(), site, at)
	if err != nil {
		t.Fatal(err)
	}
	if v.Site != site || v.At != at || v.Pending == nil {
		t.Fatalf("wrong site/time: %s %s", v.Site, v.At)
	}
	ponds := map[string]Pond{}
	for _, p := range v.Ponds {
		if p.Site != site || p.Version != 0 || p.Holdings == nil || p.LatestAt > at || p.OpenedAt > at {
			t.Fatalf("unexpected pond at %s: %+v", at, p)
		}
		ponds[p.Code] = p
	}
	want := map[string]int{"annan": 72, "hualien": 20}[site]
	if len(ponds) != want || len(v.Ponds) != want {
		t.Fatalf("expected %d unique ponds, got %d / %d", want, len(ponds), len(v.Ponds))
	}
	return ponds
}

func TestHistoryTimeAndReadOnlyContract(t *testing.T) {
	o := startOperations(t, ":memory:")
	for _, q := range [][2]string{
		{"other", timestamp(o.db.now())}, {"annan", "2028-03-15"}, {"annan", "2028-03-15T15:00:00"},
		{"hualien", "2028-02-31T08:00:00+08:00"}, {"hualien", "2028-03-15T09:00:01Z"},
	} {
		if _, err := o.db.History(t.Context(), q[0], q[1]); err == nil {
			t.Fatalf("accepted invalid history query %v", q)
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := o.db.History(ctx, "annan", timestamp(o.db.now())); !errors.Is(err, context.Canceled) {
		t.Fatalf("canceled request: %v", err)
	}
	o.save(o.command("annan", "LR1", "", "03-01T00:00", stockBody("跨日", 3)))
	before := o.ledger()
	v, err := o.db.History(t.Context(), "annan", "2028-02-29T16:00:00Z")
	if err != nil || v.At != "2028-03-01T00:00:00+08:00" {
		t.Fatalf("Taipei boundary: %s %v", v.At, err)
	}
	p := snapshotPonds(t, o, "annan", "02-29T23:59")["LR1"]
	if p.Status != "empty" || p.CycleID != "" || p.LatestAt != "" {
		t.Fatalf("leaked future change: %+v", p)
	}
	if o.ledger() != before {
		t.Fatal("snapshot modified the ledger")
	}
}

func TestHistoryLifecycleAndSameSecondReopening(t *testing.T) {
	const site, pond = "hualien", "12C-1"
	o := startOperations(t, ":memory:")
	save := func(hour, batch string, data Payload) Saved {
		return o.save(o.command(site, pond, batch, "03-01T"+hour+":00", data))
	}
	a := save("06", "", stockBody("原批", 10)).BatchID
	first := o.pond(site, pond).CycleID
	save("07", "", dailyGrams(19))
	save("08", "", changeStatus("hold"))
	save("09", "", waterReading(7.8))
	save("10", "", changeStatus("resume"))
	save("10", "", changeStatus("hold"))
	save("10", "", changeStatus("resume"))
	save("11", a, harvested(10))
	save("12", "", changeStatus("close"))
	save("13", "", changeStatus("disable"))
	save("14", "", changeStatus("enable"))
	b := save("15", "", stockBody("第二批", 5)).BatchID
	save("15", "", dailyGrams(20))
	save("16", b, harvested(5))
	save("16", "", changeStatus("close"))
	c := save("16", "", stockBody("第三批", 8)).BatchID
	view := func(hour string) Pond { return snapshotPonds(t, o, site, "03-01T"+hour+":00")[pond] }
	if p := view("09"); p.Status != "holding" || p.CycleID != first || p.Water == nil || p.TodayGrams != 19 {
		t.Fatalf("lost holding state: %+v", p)
	}
	if p := view("10"); p.Status != "active" || p.CycleID != first {
		t.Fatalf("same-second resume: %+v", p)
	}
	if p := view("11"); p.Status != "active" || len(p.Holdings) != 0 {
		t.Fatalf("harvest alone closed pond: %+v", p)
	}
	for hour, want := range map[string]string{"12": "empty", "13": "disabled", "14": "empty"} {
		p := view(hour)
		if p.Status != want || p.CycleID != "" || p.Water != nil || p.TodayFeeds != 0 {
			t.Fatalf("at %s: %+v", hour, p)
		}
	}
	second, last := view("15"), view("16")
	expectHoldings(t, second, Holding{b, "mixed", 5})
	expectHoldings(t, last, Holding{c, "mixed", 8})
	if second.TodayGrams != 20 || last.TodayFeeds != 0 || last.TodayGrams != 0 || last.CycleID == second.CycleID || last.Water != nil {
		t.Fatalf("mixed two cycles: %+v / %+v", second, last)
	}
}

func TestHistoryDispatchReceiptAndSplit(t *testing.T) {
	o := startOperations(t, ":memory:")
	id := o.save(o.command("annan", "LR1", "", "03-01T07:00", stockBody("同批分養", 100))).BatchID
	o.save(o.command("annan", "LR1", id, "03-01T08:00", moved("separate", 30, Allocation{Pond: "LR2", Count: 10, Sex: "male"}, Allocation{Pond: "LR2", Count: 20, Sex: "female"})))
	sent := o.save(o.command("annan", "LR1", id, "03-01T09:00", moved("send", 70)))
	o.save(o.command("hualien", "6-1", "", "03-01T13:00", Payload{Receive: &Receipt{
		ShipmentID: sent.ID, Basis: "counted", Received: 64, Explanation: "數量待核", Destinations: []Allocation{{Pond: "6-1", Count: 31}, {Pond: "6-2", Count: 33}},
	}}))
	o.save(o.command("hualien", "6-2", id, "03-01T14:00", harvested(8)))
	atSource := snapshotPonds(t, o, "annan", "03-01T08:30")
	expectHoldings(t, atSource["LR1"], Holding{id, "mixed", 70})
	expectHoldings(t, atSource["LR2"], Holding{id, "male", 10}, Holding{id, "female", 20})
	expectHoldings(t, snapshotPonds(t, o, "annan", "03-01T09:00")["LR1"])
	pre := snapshotPonds(t, o, "hualien", "03-01T12:59")
	if pre["6-1"].Status != "empty" || pre["6-2"].LatestAt != "" {
		t.Fatal("credited in-transit shipment")
	}
	post := snapshotPonds(t, o, "hualien", "03-01T13:00")
	expectHoldings(t, post["6-1"], Holding{id, "mixed", 31})
	expectHoldings(t, post["6-2"], Holding{id, "mixed", 33})
	if post["6-2"].LatestAt != "2028-03-01T13:00:00+08:00" {
		t.Fatal("receipt not reflected on secondary destination")
	}
	expectHoldings(t, snapshotPonds(t, o, "hualien", "03-01T14:00")["6-2"], Holding{id, "mixed", 25})
}

func TestHistoryTwoWayTransitAndZeroReceipt(t *testing.T) {
	const a, h = "annan", "hualien"
	o := startOperations(t, ":memory:")
	la := o.save(o.command(a, "LR1", "", "03-01T06:00", stockBody("來源甲", 100))).BatchID
	lh := o.save(o.command(h, "6-1", "", "03-01T06:00", stockBody("來源乙", 60))).BatchID
	send := func(site, pond, batch, at string, n int) Shipment {
		c := o.command(site, pond, batch, "03-01T"+at, moved("send", n))
		c.Note = "交接備註"
		o.save(c)
		target := h
		if site == h {
			target = a
		}
		return Shipment{ID: c.ID, Source: site, Target: target, Pond: pond, BatchID: batch,
			At: c.At, Sent: n, Sender: operator(site).Name, Sex: "mixed", Basis: "counted", Note: c.Note}
	}
	first := send(a, "LR1", la, "08:00", 30)
	second := send(h, "6-1", lh, "08:00", 20)
	third := send(a, "LR1", la, "08:00", 10)
	dest := func(pond string, n int) Allocation {
		return Allocation{Pond: pond, Count: n, Version: o.pond(h, pond).Version}
	}
	o.save(o.command(h, "6-1", "", "03-01T09:00", Payload{Receive: &Receipt{
		ShipmentID: first.ID, Received: 28, Explanation: "核對中", Basis: "counted",
		Destinations: []Allocation{dest("6-1", 10), dest("6-2", 18)},
	}}))
	// The second receiving pond transfers part of the lot in the same second.
	o.save(o.command(h, "6-2", la, "03-01T09:00", moved("transfer", 5, dest("6-1", 5))))
	o.save(Command{Entry: Entry{ID: uuid.NewString(), Site: a, At: "2028-03-01T10:00:00+08:00"},
		Payload: Payload{Receive: &Receipt{ShipmentID: second.ID, Received: 0, Basis: "counted",
			Destinations: []Allocation{}, Explanation: "未收到"}}})
	immediate := send(a, "LR1", la, "11:00", 5)
	o.save(o.command(h, "6-3", "", "03-01T11:00", Payload{Receive: &Receipt{
		ShipmentID: immediate.ID, Received: 5, Basis: "counted", Destinations: []Allocation{dest("6-3", 5)},
	}}))
	o.save(o.command(a, "LR1", la, "03-01T12:00", moved("transfer", 55, Allocation{Pond: "NR4-13", Count: 55})))
	o.save(o.command(a, "LR1", "", "03-01T12:00", changeStatus("close")))
	newLot := o.save(o.command(a, "LR1", "", "03-01T12:00", stockBody("重開", 9))).BatchID
	for _, site := range []string{a, h} {
		for hour, want := range map[string][]Shipment{
			"07:59": {}, "08:00": {first, second, third}, "09:00": {second, third},
			"10:00": {third}, "11:00": {third}, "12:00": {third},
		} {
			snap, err := o.db.History(t.Context(), site, "2028-03-01T"+hour+":00+08:00")
			if err != nil || !reflect.DeepEqual(snap.Pending, want) {
				t.Fatalf("%s %s: expected %+v, got %+v (%v)", site, hour, want, snap.Pending, err)
			}
		}
	}
	before := snapshotPonds(t, o, h, "03-01T08:00")
	expectHoldings(t, before["6-1"], Holding{lh, "mixed", 40})
	expectHoldings(t, before["6-2"])
	after := snapshotPonds(t, o, h, "03-01T09:00")
	expectHoldings(t, after["6-1"], Holding{lh, "mixed", 40}, Holding{la, "mixed", 15})
	expectHoldings(t, after["6-2"], Holding{la, "mixed", 13})
	unreceived := snapshotPonds(t, o, a, "03-01T09:59")
	if !reflect.DeepEqual(unreceived, snapshotPonds(t, o, a, "03-01T10:00")) {
		t.Fatal("zero receipt modified a pond")
	}
	expectHoldings(t, snapshotPonds(t, o, h, "03-01T11:00")["6-3"], Holding{la, "mixed", 5})
	reopened := snapshotPonds(t, o, a, "03-01T12:00")
	expectHoldings(t, reopened["NR4-13"], Holding{la, "mixed", 55})
	expectHoldings(t, reopened["LR1"], Holding{newLot, "mixed", 9})
}

func TestHistorySameSecondCorrectionsKeepOriginalOrder(t *testing.T) {
	o := startOperations(t, ":memory:")
	save := func(body Payload, supersedes string) Saved {
		cmd := o.command("annan", "M1", "", "03-01T09:00", body)
		cmd.Supersedes, cmd.Note = supersedes, "數值核對"
		return o.save(cmd)
	}
	save(stockBody("同秒順序", 40), "")
	first := save(waterReading(7), "")
	sample := save(weighed(12, 5, 40), "")
	save(waterReading(7.5), "")
	save(weighed(15, 5, 40), "")
	revision := save(waterReading(7.1), first.ID)
	save(waterReading(7.2), revision.ID)
	save(weighed(14, 5, 40), sample.ID)
	p := snapshotPonds(t, o, "annan", "03-01T09:00")["M1"]
	if p.Water == nil || *p.Water.PH != 7.5 || p.Sample == nil || *p.Sample.TotalWeightG != 15 {
		t.Fatalf("a correction displaced a subsequent same-second observation: %+v", p)
	}
	now := o.pond("annan", "M1")
	if !reflect.DeepEqual(p.Water, now.Water) || !reflect.DeepEqual(p.Sample, now.Sample) {
		t.Fatal("live and historical views disagree on same-second order")
	}
}

func TestHistoryObservationsUseEffectiveTimeAndCorrections(t *testing.T) {
	const site, pond = "annan", "LR1"
	o := startOperations(t, ":memory:")
	cmd := func(local string, data Payload) Command { return o.command(site, pond, "", local, data) }
	o.save(cmd("03-14T06:00", stockBody("觀測批", 100)))
	o.save(cmd("03-14T08:00", waterReading(7)))
	o.save(cmd("03-14T08:00", waterReading(8)))
	o.save(cmd("03-14T08:00", weighed(20, 10, 100)))
	o.save(cmd("03-14T08:00", weighed(25, 10, 100)))
	o.save(cmd("03-14T13:00", waterReading(9)))
	o.save(cmd("03-14T13:00", weighed(30, 10, 100)))
	o.save(cmd("03-14T08:05", recorded(Observation{Feed: &Feed{Mode: "meal", Meal: 1, Lines: []FeedLine{
		{Code: "A", Unit: "kg", Offered: number(0.2)}, {Code: "B", Unit: "g", Offered: number(30.)},
		{Code: "C", Unit: "mL", Offered: number(100.)}, {Code: "D", Unit: "g", Planned: number(50.)},
	}}})))
	meal := func(day string, meal int, grams float64) Payload {
		return recorded(Observation{Feed: &Feed{Mode: "meal", Meal: meal, Day: day, Lines: []FeedLine{{Code: "P", Unit: "g", Offered: &grams}}}})
	}
	wrong := o.save(cmd("03-14T09:00", meal("", 2, 150)))
	fixed := cmd("03-14T11:00", meal("", 2, 15))
	fixed.Note, fixed.Supersedes = "更正時間、數量", wrong.ID
	o.save(fixed)
	o.save(cmd("03-14T12:00", recorded(Observation{Feed: &Feed{Mode: "meal", Meal: 3, Stopped: true}})))
	o.save(cmd("03-15T00:30", meal("2028-03-14", 4, 20)))
	incident := func(result string) Payload {
		return recorded(Observation{Journal: &Journal{Kind: "incident", Text: "出水較慢", Result: result}})
	}
	original := o.save(cmd("03-14T09:30", incident("")))
	solved := cmd("03-14T09:30", incident("已疏通"))
	solved.Note, solved.Supersedes = "補登結果", original.ID
	o.save(solved)
	o.save(cmd("03-14T12:00", incident("")))
	p := snapshotPonds(t, o, site, "03-14T10:00")[pond]
	if p.Water == nil || p.Water.PH == nil || *p.Water.PH != 8 || p.Sample == nil || *p.Sample.TotalWeightG != 25 || p.Attention || p.TodayFeeds != 1 || p.TodayGrams != 230 || !p.HasWeight || !p.OtherUnits {
		t.Fatalf("wrong effective observations %+v", p)
	}
	p = snapshotPonds(t, o, site, "03-14T23:59")[pond]
	if !p.Attention || p.TodayFeeds != 3 || p.TodayGrams != 245 || *p.Water.PH != 9 || *p.Sample.TotalWeightG != 30 {
		t.Fatalf("wrong day total %+v", p)
	}
	p = snapshotPonds(t, o, site, "03-15T00:30")[pond]
	if p.TodayGrams != 0 || p.TodayFeeds != 0 || p.HasWeight || p.OtherUnits || !p.Attention || p.LatestAt != "2028-03-15T00:30:00+08:00" {
		t.Fatalf("cross-midnight shift %+v", p)
	}
}

func TestHistoryCorrectedReadingsDoNotLeakAcrossCutoff(t *testing.T) {
	const site, pond = "hualien", "6-2"
	o := startOperations(t, ":memory:")
	cmd := func(local string, data Payload) Command { return o.command(site, pond, "", local, data) }
	o.save(cmd("03-12T04:00", stockBody("更正觀測時間", 40)))
	o.save(cmd("03-12T06:00", waterReading(7.1)))
	o.save(cmd("03-12T06:00", weighed(30, 10, 40)))
	w := o.save(cmd("03-12T07:00", waterReading(9)))
	s := o.save(cmd("03-12T07:00", weighed(90, 10, 40)))
	// Both readings belong one second after 08:00. The old entries must not
	// influence values or timestamps, even when the replacements are later.
	for _, pair := range []struct {
		id      string
		payload Payload
	}{{w.ID, waterReading(7.5)}, {s.ID, weighed(35, 10, 40)}} {
		fixed := cmd("03-12T08:00", pair.payload)
		fixed.At = "2028-03-12T00:00:01Z"
		fixed.Supersedes, fixed.Note = pair.id, "更正時間"
		o.save(fixed)
	}
	p := snapshotPonds(t, o, site, "03-12T08:00")[pond]
	if p.LatestAt != "2028-03-12T06:00:00+08:00" || p.WaterAt != p.LatestAt || p.SampleAt != p.LatestAt ||
		p.Water == nil || *p.Water.PH != 7.1 || p.Sample == nil || *p.Sample.TotalWeightG != 30 {
		t.Fatalf("expected fallback to earlier observations: %+v", p)
	}
	snap, err := o.db.History(t.Context(), site, "2028-03-12T09:00:01.500+09:00")
	if err != nil || snap.At != "2028-03-12T08:00:01+08:00" {
		t.Fatalf("unexpected cutoff %s: %v", snap.At, err)
	}
	for _, p := range snap.Ponds {
		if p.Code == pond {
			if p.LatestAt != snap.At || p.WaterAt != snap.At || p.SampleAt != snap.At ||
				p.Water == nil || *p.Water.PH != 7.5 || p.Sample == nil || *p.Sample.TotalWeightG != 35 {
				t.Fatalf("missing corrected observations: %+v", p)
			}
			return
		}
	}
	t.Fatal("missing pond", pond)
}

func TestHistoryTaggedLocationVisitReturnAndRetirement(t *testing.T) {
	const site = "annan"
	o := startOperations(t, ":memory:")
	id := o.save(o.command(site, "M1", "", "03-01T07:00", stockBody("種蝦", 3))).BatchID
	save := func(pond, at string, b BroodCommand) {
		b.Tag = "A1"
		o.save(o.command(site, pond, id, "03-01T"+at+":00", Payload{Brood: &b}))
	}
	save("M1", "08", BroodCommand{Action: "tag", Sex: "F"})
	save("M1", "09", BroodCommand{Action: "move", To: "M2"})
	save("M2", "09", BroodCommand{Action: "move", To: "M3"})
	save("M3", "10", BroodCommand{Action: "visit", To: "SP1"})
	save("SP1", "11", BroodCommand{Action: "return"})
	save("M3", "12", BroodCommand{Action: "visit", To: "SP2"})
	save("SP2", "13", BroodCommand{Action: "retire", Reason: "結束觀察"})
	save("M1", "14", BroodCommand{Action: "tag", Sex: "M"})
	for hour, want := range map[string]string{"07": "", "08": "M1", "09": "M3", "10": "SP1", "11": "M3", "12": "SP2", "13": "", "14": "M1"} {
		ponds := snapshotPonds(t, o, site, "03-01T"+hour+":00")
		for _, p := range ponds {
			if (p.Code == want && p.Tagged != 1) || (p.Code != want && p.Tagged != 0) {
				t.Fatalf("expected %q at %s, got %+v", want, hour, p)
			}
		}
		n := 2
		if hour == "07" {
			n = 3
		} else if hour == "14" {
			n = 1
		}
		expectHoldings(t, ponds["M1"], Holding{id, "mixed", n})
	}
}

func historyDemo(t testing.TB) *Store {
	t.Helper()
	s, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	s.now = func() time.Time { return time.Date(2026, 12, 18, 16, 35, 0, 0, taipei) }
	if err = s.Prepare(true); err != nil {
		t.Fatal(err)
	}
	return s
}

func TestHistoryNowMatchesLiveBoard(t *testing.T) {
	db := historyDemo(t)
	b, err := db.Board(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, site := range []string{"annan", "hualien"} {
		got, err := db.History(t.Context(), site, b.Now)
		if err != nil {
			t.Fatal(err)
		}
		want := []Pond{}
		for _, p := range b.Ponds {
			if p.Site == site {
				p.Version = 0
				want = append(want, p)
			}
		}
		if !reflect.DeepEqual(got.Ponds, want) {
			t.Fatalf("snapshot at current time differs from board for %s", site)
		}
	}
}

func BenchmarkHistory(b *testing.B) {
	s := historyDemo(b)
	at := timestamp(s.now().Add(-day(1)))
	b.ReportAllocs()
	for b.Loop() {
		if _, err := s.History(b.Context(), "annan", at); err != nil {
			b.Fatal(err)
		}
	}
}
