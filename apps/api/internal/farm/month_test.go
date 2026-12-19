package farm

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
)

func (o *operationTest) month(site, month string) MonthReport {
	o.t.Helper()
	r, err := o.db.Month(o.t.Context(), site, month)
	if err != nil {
		o.t.Fatal(err)
	}
	if r.Site != site || r.Month != month || r.GeneratedAt != timestamp(o.db.now()) || r.Revision != o.board().Revision || r.Rows == nil {
		o.t.Fatalf("invalid report header %+v", r)
	}
	for _, row := range r.Rows {
		n := row.OpeningCount + row.Stocked + row.MovedIn + row.Received - row.Harvested - row.MovedOut - row.Sent - row.Retired - row.Lost
		if row.ClosingCount != n || n < 0 || row.BatchIDs == nil || row.FeedDays+row.MissingFeedDays != row.ActiveDays || row.MissingFeedDays < 0 {
			o.t.Fatalf("unbalanced row %+v", row)
		}
		metrics := o.detail(PondQuery{Site: site, Pond: row.Pond, Cycle: row.Cycle.ID, Month: month}).Metrics
		if row.FeedDays != metrics.RecordedDays || row.FCRReason != metrics.FCRReason || row.MissingOffers != metrics.MissingOffers || row.SampleDays != metrics.SampleDays {
			o.t.Fatalf("month disagrees with detail %+v %+v", row, metrics)
		}
	}
	encoded, err := json.Marshal(r)
	if err != nil || strings.Contains(string(encoded), `"payload":`) {
		o.t.Fatal("invalid month JSON", err)
	}
	return r
}

func monthRow(t *testing.T, report MonthReport, pond string) MonthRow {
	t.Helper()
	for _, row := range report.Rows {
		if row.Pond == pond {
			return row
		}
	}
	t.Fatalf("missing pond %s in %+v", pond, report)
	return MonthRow{}
}

func TestMonthValidation(t *testing.T) {
	o := startOperations(t, ":memory:")
	for _, bad := range [][2]string{{"annan", ""}, {"other", "2028-01"}, {"hualien", "2028-1"}, {"annan", "2028-13"}, {"annan", "1899-01"}, {"annan", "2028-04"}} {
		if _, err := o.db.Month(t.Context(), bad[0], bad[1]); err == nil {
			t.Errorf("accepted invalid request %v", bad)
		}
	}
	if r := o.month("annan", "2028-03"); len(r.Rows) != 0 || r.AsOf != r.GeneratedAt {
		t.Fatalf("empty report %+v", r)
	}
}

func TestMonthArchiveReopenAndCoverage(t *testing.T) {
	const site, pond = "hualien", "12A-1"
	o := startOperations(t, ":memory:")
	cmd := func(at string, p Payload) Command { return o.command(site, pond, "", at, p) }
	old := o.save(cmd("01-30T09:00", stockBody("上期", 100))).BatchID
	cycle := o.pond(site, pond).CycleID
	o.save(cmd("01-31T09:00", waterReading(7.2)))
	o.save(cmd("01-31T10:00", dailyGrams(50)))
	reading := o.save(cmd("02-01T08:00", waterReading(7)))
	edit := cmd("02-01T08:00", waterReading(7.1))
	edit.Supersedes, edit.Note = reading.ID, "水質訂正"
	o.save(edit)
	if _, err := o.db.Apply(t.Context(), Actor{Name: "test device", Site: site, Role: "sensor"}, cmd("02-01T09:00", waterReading(7.2))); err != nil {
		t.Fatal(err)
	}
	feed := o.save(cmd("02-01T10:00", dailyGrams(15)))
	edit = cmd("02-01T10:00", dailyGrams(18))
	edit.Supersedes, edit.Note = feed.ID, "實投重量訂正"
	o.save(edit)
	o.save(cmd("02-02T10:00", recorded(Observation{Feed: &Feed{Mode: "daily", Stopped: true}})))
	o.save(cmd("02-03T00:00", changeStatus("hold")))
	o.save(cmd("02-04T08:00", waterReading(7.3)))
	o.save(cmd("02-05T12:00", changeStatus("resume")))
	o.save(cmd("02-06T17:00", weighed(120, 10, 85)))
	o.save(o.command(site, pond, old, "02-07T08:00", harvested(100)))
	o.save(cmd("02-07T08:00", changeStatus("close")))
	fresh := o.save(cmd("02-07T08:00", stockBody("同秒新期", 50))).BatchID
	nextCycle := o.pond(site, pond).CycleID
	o.save(cmd("02-29T23:59", dailyGrams(0)))
	o.save(o.command(site, pond, fresh, "03-01T00:00", harvested(50)))
	o.save(cmd("03-01T00:00", changeStatus("close")))
	o.save(cmd("03-01T00:00", stockBody("三月新期", 30)))
	if rows := o.month("annan", "2028-02").Rows; len(rows) != 0 {
		t.Fatal("other site leaked")
	}
	report := o.month(site, "2028-02")
	if len(report.Rows) != 2 || report.AsOf != "2028-02-29T23:59:59+08:00" {
		t.Fatalf("month cutoff %+v", report)
	}
	first, last := report.Rows[0], report.Rows[1]
	if first.Cycle.ID != cycle || first.Cycle.ClosedAt != last.Cycle.OpenedAt || first.Status != "closed" || first.OpeningCount != 100 || first.Stocked != 0 || first.Harvested != 100 || first.ClosingCount != 0 || !slices.Equal(first.BatchIDs, []string{old}) {
		t.Fatalf("old cycle missing or duplicated %+v", first)
	}
	if first.ActiveDays != 5 || first.FeedDays != 2 || first.MissingFeedDays != 3 || first.StoppedDays != 1 || first.WaterCount != 3 || first.SensorWaterCount != 1 || first.SampleDays != 1 || first.EstimatedCount == nil || *first.EstimatedCount != 85 {
		t.Fatalf("wrong days or bleed %+v", first)
	}
	assertAmount(t, first.OfferedG, 18)
	assertAmount(t, first.LatestWeightG, 12)
	if last.Cycle.ID != nextCycle || last.Cycle.ClosedAt != "" || last.Cycle.Reason != "" || last.Status != "active" || last.ActiveDays != 23 || last.FeedDays != 1 || last.StoppedDays != 0 || last.OpeningCount != 0 || last.Stocked != 50 || last.ClosingCount != 50 || last.Harvested != 0 || last.WaterCount != 0 || last.EstimatedCount != nil || last.LatestWeightG != nil || !slices.Equal(last.BatchIDs, []string{fresh}) {
		t.Fatalf("new cycle inherited old observations or future closure %+v", last)
	}
	assertAmount(t, last.OfferedG, 0)
	march := o.month(site, "2028-03")
	if len(march.Rows) != 2 || march.Rows[0].Cycle.ID != nextCycle || march.Rows[0].ActiveDays != 0 || march.Rows[0].OpeningCount != 50 || march.Rows[0].Harvested != 50 || march.Rows[0].Status != "closed" || march.Rows[1].Stocked != 30 || march.Rows[1].ActiveDays != 15 {
		t.Fatalf("midnight closure not reconciled %+v", march.Rows)
	}
}

func TestMonthSignedAllocations(t *testing.T) {
	const source, target, origin = "annan", "hualien", "NR1-1"
	o := startOperations(t, ":memory:")
	a := o.save(o.command(source, origin, "", "02-01T08:00", stockBody("同批分池", 200))).BatchID
	b := o.save(o.command(target, "12A-2", "", "01-20T08:00", stockBody("在養批", 50))).BatchID
	sent := o.save(o.command(source, origin, a, "02-02T08:00", moved("send", 100)))
	o.save(o.command(source, origin, a, "02-02T09:00", moved("retain", 20, Allocation{Pond: "NR1-2", Count: 20})))
	version := o.pond(source, origin).Version
	o.save(o.command(source, origin, a, "02-02T10:00", moved("separate", 80, Allocation{Pond: origin, Version: version, Count: 50, Sex: "male"}, Allocation{Pond: origin, Version: version, Count: 30, Sex: "female"})))
	receipt := Receipt{ShipmentID: sent.ID, Received: 96, Basis: "counted", Explanation: "計數差異待核", Destinations: []Allocation{
		{Pond: "12A-1", Count: 40}, {Pond: "12A-2", Count: 56, Version: o.pond(target, "12A-2").Version},
	}}
	o.save(o.command(target, "12A-1", a, "02-03T08:00", Payload{Receive: &receipt}))
	o.save(o.command(target, "12A-2", a, "02-05T08:00", moved("transfer", 10, Allocation{Pond: "12A-1", Count: 10, Version: o.pond(target, "12A-1").Version})))
	o.save(o.command(target, "12A-1", a, "02-06T08:00", harvested(20)))
	loss := o.command(target, "12A-2", b, "02-06T08:10", moved("loss", 3))
	loss.Note = "登記減損"
	o.save(loss)
	from := o.month(source, "2028-02")
	dispatch, retained := monthRow(t, from, origin), monthRow(t, from, "NR1-2")
	if dispatch.Stocked != 200 || dispatch.Sent != 100 || dispatch.MovedOut != 20 || dispatch.MovedIn != 0 || dispatch.ClosingCount != 80 || retained.MovedIn != 20 {
		t.Fatalf("duplicate same-pond sex separation %+v", from)
	}
	to := o.month(target, "2028-02")
	one, two := monthRow(t, to, "12A-1"), monthRow(t, to, "12A-2")
	if one.Received != 40 || two.Received != 56 || one.Harvested != 20 || one.MovedIn != 10 || two.MovedOut != 10 || two.Lost != 3 || one.Lost != 0 || two.OpeningCount != 50 || one.ClosingCount != 30 || two.ClosingCount != 93 || len(two.BatchIDs) != 2 {
		t.Fatalf("shipment or discrepancy counted twice %+v", to)
	}
}

func TestMonthShiftAndMissingUnits(t *testing.T) {
	const site, pond = "annan", "LR4"
	o := startOperations(t, ":memory:")
	cmd := func(at string, body Payload) Command { return o.command(site, pond, "", at, body) }
	o.save(cmd("02-27T08:00", stockBody("跨月逐餐", 50)))
	g := .12
	o.save(cmd("03-01T01:30", recorded(Observation{Feed: &Feed{Mode: "meal", Meal: 2, Day: "2028-02-29", Lines: []FeedLine{{Code: "顆粒", Unit: "kg", Offered: &g}}}})))
	o.save(cmd("03-01T08:00", recorded(Observation{Feed: &Feed{Mode: "meal", Meal: 1, Lines: []FeedLine{{Code: "液體", Unit: "mL", Offered: &g}}}})))
	o.save(cmd("03-01T09:00", recorded(Observation{Feed: &Feed{Mode: "meal", Meal: 2, Lines: []FeedLine{{Code: "顆粒", Unit: "kg", Planned: &g}}}})))
	feb := monthRow(t, o.month(site, "2028-02"), pond)
	assertAmount(t, feb.OfferedG, 120)
	if feb.ActiveDays != 3 || feb.FeedDays != 1 || feb.MissingFeedDays != 2 || feb.OtherUnits || feb.MissingOffers != 0 {
		t.Fatalf("wrong working day %+v", feb)
	}
	march := monthRow(t, o.month(site, "2028-03"), pond)
	if march.OfferedG != nil || !march.OtherUnits || march.FeedDays != 1 || march.FeedReason == "" || march.MissingOffers != 1 || march.MissingFeedDays != 14 {
		t.Fatalf("unweighed or planned entries counted as grams %+v", march)
	}
	o.save(cmd("03-01T10:00", recorded(Observation{Feed: &Feed{Mode: "meal", Meal: 3, Lines: []FeedLine{{Code: "顆粒", Unit: "kg", Offered: &g}}}})))
	march = monthRow(t, o.month(site, "2028-03"), pond)
	if !march.OtherUnits || march.FeedReason == "" {
		t.Fatal("mixed units should be disclosed")
	}
	assertAmount(t, march.OfferedG, 120)
}

func TestMonthFCRExcludesLaterStock(t *testing.T) {
	const site, pond = "hualien", "6-5"
	o := startOperations(t, ":memory:")
	cmd := func(at string, body Payload) Command { return o.command(site, pond, "", at, body) }
	lot := o.save(cmd("01-05T08:00", stockBody("跨月推估", 100))).BatchID
	o.save(cmd("01-31T08:00", weighed(10, 1, 100)))
	o.save(cmd("02-01T08:00", dailyGrams(300)))
	o.save(cmd("02-02T08:00", weighed(12, 1, 100)))
	o.save(o.command(site, pond, lot, "03-01T08:00", harvested(10)))
	m := monthRow(t, o.month(site, "2028-02"), pond)
	assertAmount(t, m.FCR, 1.5)
	assertAmount(t, m.LatestADG, 1)
	if m.FCRStart != "2028-01-31" || m.FCREnd != "2028-02-02" || m.FCRMissingDays != 1 || m.FCRReason != "" || m.EstimateDate != "2028-02-02" || m.ClosingCount != 100 {
		t.Fatalf("inventory or feed coverage crossed month %+v", m)
	}
}

func TestMonthCountsTaggedAnimalsExactlyOnce(t *testing.T) {
	const site = "annan"
	o := startOperations(t, ":memory:")
	lot := o.save(o.command(site, "M1", "", "02-01T07:00", stockBody("標記測試", 3))).BatchID
	act := func(pond, at string, c BroodCommand) {
		t.Helper()
		o.save(o.command(site, pond, lot, at, Payload{Brood: &c}))
	}
	act("M1", "02-01T08:00", BroodCommand{Action: "tag", Sex: "F", Tag: "TEST-A"})
	act("M1", "02-01T09:00", BroodCommand{Action: "tag", Sex: "M", Tag: "TEST-B"})
	act("M1", "02-04T09:00", BroodCommand{Action: "visit", Tag: "TEST-A", To: "SP2"})
	act("M1", "02-04T10:00", BroodCommand{Action: "move", Tag: "TEST-B", To: "M2"})
	act("SP2", "02-05T09:00", BroodCommand{Action: "return", Tag: "TEST-A"})
	act("M2", "02-06T09:00", BroodCommand{Action: "retire", Tag: "TEST-B", Reason: "結束追蹤"})
	m := o.month(site, "2028-02")
	home, visit, dest := monthRow(t, m, "M1"), monthRow(t, m, "SP2"), monthRow(t, m, "M2")
	if home.Stocked != 3 || home.MovedOut != 2 || home.MovedIn != 1 || home.ClosingCount != 2 || visit.MovedIn != 1 || visit.MovedOut != 1 || visit.ClosingCount != 0 || dest.MovedIn != 1 || dest.Retired != 1 || dest.Lost != 0 || dest.ClosingCount != 0 {
		t.Fatalf("tagging or temporary visits created or lost stock %+v", m)
	}
}

func TestMonthHoldAndClosedBeforeStart(t *testing.T) {
	const site, pond = "hualien", "2-2"
	o := startOperations(t, ":memory:")
	a := o.save(o.command(site, pond, "", "01-02T08:00", stockBody("封存", 3))).BatchID
	o.save(o.command(site, pond, a, "01-05T08:00", harvested(3)))
	o.save(o.command(site, pond, "", "01-05T08:00", changeStatus("close")))
	if r := o.month(site, "2028-02"); len(r.Rows) != 0 {
		t.Fatalf("previous archive returned %+v", r)
	}
	o.save(o.command(site, pond, "", "01-18T08:00", stockBody("整月蓄養", 12)))
	o.save(o.command(site, pond, "", "01-22T08:00", changeStatus("hold")))
	o.save(o.command(site, pond, "", "02-01T08:00", waterReading(8.1)))
	o.save(o.command(site, pond, "", "03-05T08:00", changeStatus("resume")))
	r := monthRow(t, o.month(site, "2028-02"), pond)
	if r.OpeningCount != 12 || r.ClosingCount != 12 || r.Status != "holding" || r.WaterCount != 1 || r.ActiveDays != 0 || r.MissingFeedDays != 0 || r.FeedReason == "" {
		t.Fatalf("whole month on hold %+v", r)
	}
}
