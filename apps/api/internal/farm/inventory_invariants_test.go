package farm

import (
	"testing"
)

// Entry is shared by all write routes. An explicit lot must never be silently
// ignored in favour of an unrelated new lot or the lot on another shipment.
func TestInventoryExplicitSourceLot(t *testing.T) {
	t.Run("opening a second pond is not a transfer", func(t *testing.T) {
		o := startOperations(t, ":memory:")
		a := o.save(o.command("annan", "LR1", "", "02-02T08:00", stockBody("來源群", 10))).BatchID
		cmd := o.command("annan", "LR2", a, "02-03T08:00", stockBody("第二缸來源群", 10))
		o.reject(cmd, nil)
		expectHoldings(t, o.pond("annan", "LR1"), Holding{a, "mixed", 10})
		expectHoldings(t, o.pond("annan", "LR2"))
	})
	t.Run("receipt disagrees with actual shipment", func(t *testing.T) {
		o := startOperations(t, ":memory:")
		a := o.save(o.command("annan", "LR1", "", "02-02T08:00", stockBody("寄送群", 10))).BatchID
		other := o.save(o.command("hualien", "12E-1", "", "02-02T08:00", stockBody("原池群", 30))).BatchID
		sent := o.save(o.command("annan", "LR1", a, "02-02T09:00", moved("send", 10)))
		r := Receipt{ShipmentID: sent.ID, Basis: "counted", Received: 10, Destinations: []Allocation{{Pond: "12E-1", Version: o.pond("hualien", "12E-1").Version, Count: 10}}}
		cmd := o.command("hualien", "12E-1", other, "02-03T10:00", Payload{Receive: &r})
		o.reject(cmd, nil)
		cmd.BatchID = a
		o.save(cmd)
		expectHoldings(t, o.pond("hualien", "12E-1"), Holding{a, "mixed", 10}, Holding{other, "mixed", 30})
	})
}

// Replacing a value must not move the original operation behind subsequent
// inventory events which happen to share the same timestamp.
func TestInventoryCorrectSameInstant(t *testing.T) {
	const site, source, when = "annan", "LR1", "02-15T12:00"
	t.Run("later lot must not inherit an earlier sample", func(t *testing.T) {
		o := startOperations(t, ":memory:")
		a := o.save(o.command(site, source, "", "02-13T08:00", stockBody("先到", 10))).BatchID
		original := o.save(o.command(site, source, "", when, weighed(9, 1, 10)))
		b := o.save(o.command(site, source, "", when, stockBody("後到", 15))).BatchID
		if got := o.trace(b).Stays[0].Samples; len(got) != 0 {
			t.Fatalf("later lot already has earlier samples: %+v", got)
		}
		edit := o.command(site, source, "", when, weighed(12, 1, 10))
		edit.Supersedes, edit.Note = original.ID, "僅訂正重量"
		o.save(edit)
		if got := o.trace(a).Stays[0].Samples; len(got) != 1 || got[0].WeightG != 12 {
			t.Fatalf("original lot lost corrected sample: %+v", got)
		}
		if got := o.trace(b).Stays[0].Samples; len(got) != 0 {
			t.Fatalf("correction attached sample to a later arrival: %+v", got)
		}
	})
	t.Run("later departure must not invalidate prior sample", func(t *testing.T) {
		o := startOperations(t, ":memory:")
		a := o.save(o.command(site, source, "", "02-13T08:00", stockBody("先量後移", 10))).BatchID
		original := o.save(o.command(site, source, a, when, weighed(9, 1, 10)))
		o.save(o.command(site, source, a, when, moved("transfer", 10, Allocation{Pond: "LR2", Count: 10})))
		edit := o.command(site, source, a, when, weighed(12, 1, 10))
		edit.Supersedes, edit.Note = original.ID, "訂正採樣重量"
		o.save(edit)
		if got := o.trace(a).Stays[0].Samples; len(got) != 1 || got[0].WeightG != 12 {
			t.Fatalf("corrected sample missing: %+v", got)
		}
		// A genuinely new sample at the same time still follows the departure.
		o.reject(o.command(site, source, a, when, weighed(14, 1, 10)), nil)
	})
}

func TestInventoryMultiLotMeasurementScope(t *testing.T) {
	const site, pond = "hualien", "12A-1"
	o := startOperations(t, ":memory:")
	a := o.save(o.command(site, pond, "", "02-01T08:00", stockBody("分開量測 A", 100))).BatchID
	b := o.save(o.command(site, pond, "", "02-01T09:00", stockBody("未量測 B", 300))).BatchID
	o.save(o.command(site, pond, a, "02-29T10:00", weighed(10, 1, 100)))
	o.save(o.command(site, pond, "", "03-01T08:00", dailyGrams(300)))
	o.save(o.command(site, pond, a, "03-01T10:00", weighed(12, 1, 100)))
	m := o.detail(PondQuery{Site: site, Pond: pond, Month: "2028-03"}).Metrics
	if len(m.Growth) != 1 || m.Growth[0].BatchID != a || m.Growth[0].EstimatedCount == nil || *m.Growth[0].EstimatedCount != 100 {
		t.Fatalf("must retain batch-specific counts and growth: %+v", m.Growth)
	}
	if m.EstimatedCount != nil {
		t.Errorf("A's count reported as the whole pond's estimate: %d", *m.EstimatedCount)
	}
	if m.FCR != nil || m.FCRReason == "" {
		t.Errorf("pond feed cannot be divided by only A's gain: %+v", m)
	}
	expectHoldings(t, o.pond(site, pond), Holding{a, "mixed", 100}, Holding{b, "mixed", 300})
}

// Same-time retests remain distinct measurements after repeated corrections.
// The audit log still orders the actual writes, not their effective sequence.
func TestInventoryRetestOrderAndPagination(t *testing.T) {
	const site, pond, when = "hualien", "12B-2", "03-10T09:30"
	o := startOperations(t, ":memory:")
	lot := o.save(o.command(site, pond, "", "03-09T07:00", stockBody("同時序", 60))).BatchID
	first := o.save(o.command(site, pond, "", when, waterReading(7.2)))
	second := o.save(o.command(site, pond, "", when, waterReading(8.2)))
	correct := func(id string, at string, payload Payload) Saved {
		t.Helper()
		e := o.command(site, pond, "", at, payload)
		e.Supersedes, e.Note = id, "更正第一筆讀數"
		return o.save(e)
	}
	once := correct(first.ID, when, waterReading(7.3))
	twice := correct(once.ID, when, waterReading(7.4))
	p := o.pond(site, pond)
	if p.Water == nil {
		t.Fatal("water missing")
	}
	assertAmount(t, p.Water.PH, 8.2)
	d := o.detail(PondQuery{Site: site, Pond: pond})
	if len(d.Water) != 2 {
		t.Fatalf("duplicate retests: %+v", d.Water)
	}
	assertAmount(t, d.Water[0].Data.PH, 7.4)
	assertAmount(t, d.Water[1].Data.PH, 8.2)
	f := Filter{Cycle: p.CycleID, Kind: "water", Limit: 1}
	page := o.events(f)
	if len(page.Items) != 1 || page.Items[0].ID != second.ID || page.Next != second.ID {
		t.Fatalf("later retest lost priority %+v", page)
	}
	f.Before = page.Next
	page = o.events(f)
	if len(page.Items) != 1 || page.Items[0].ID != twice.ID || page.Next != "" {
		t.Fatalf("bad effective cursor %+v", page)
	}
	f.Before, f.Limit, f.Audit = "", 20, true
	if audit := o.events(f); len(audit.Items) != 4 || audit.Items[0].ID != twice.ID || audit.Items[3].ID != first.ID {
		t.Fatalf("physical write history lost %+v", audit)
	}
	// Explicitly correcting the time repositions the measurement.
	correct(twice.ID, "03-10T10:00", waterReading(7.9))
	assertAmount(t, o.pond(site, pond).Water.PH, 7.9)
	weight := o.save(o.command(site, pond, "", when, weighed(10, 1, 60)))
	o.save(o.command(site, pond, "", when, weighed(12, 1, 60)))
	o.save(o.command(site, pond, "", "03-11T09:30", weighed(15, 1, 60)))
	correct(weight.ID, when, weighed(11, 1, 60))
	metrics := o.detail(PondQuery{Site: site, Pond: pond}).Metrics
	assertAmount(t, metrics.LatestADG, 3)
	if samples := o.trace(lot).Stays[0].Samples; len(samples) != 3 || samples[0].WeightG != 11 || samples[1].WeightG != 12 || samples[2].WeightG != 15 {
		t.Fatalf("trace disagrees with growth order: %+v", samples)
	}
}

func TestInventoryBatchEstimateWhileMerged(t *testing.T) {
	const site, pond = "hualien", "12C-2"
	o := startOperations(t, ":memory:")
	a := o.save(o.command(site, pond, "", "02-01T09:00", stockBody("長期在池", 100))).BatchID
	b := o.save(o.command(site, "12C-1", "", "02-01T09:00", stockBody("短期併池", 150))).BatchID
	o.save(o.command(site, "12C-1", b, "02-04T09:00", moved("transfer", 150, Allocation{Pond: pond, Count: 150, Version: o.pond(site, pond).Version})))
	o.save(o.command(site, pond, "", "02-29T09:00", weighed(10, 1, 250)))
	o.save(o.command(site, pond, a, "02-29T10:00", weighed(30, 1, 100)))
	o.save(o.command(site, pond, "", "03-01T07:00", dailyGrams(500)))
	o.save(o.command(site, pond, "", "03-01T10:00", weighed(12, 1, 250)))
	o.save(o.command(site, pond, a, "03-01T11:00", weighed(33, 1, 100)))
	// B has since left, but lot-specific readings taken before it left remain partial.
	o.save(o.command(site, pond, b, "03-02T08:00", harvested(150)))
	monthly := func() Metrics { return o.detail(PondQuery{Site: site, Pond: pond, Month: "2028-03"}).Metrics }
	m := monthly()
	if m.EstimatedCount == nil || *m.EstimatedCount != 250 {
		t.Fatalf("partial count replaced pond observation %+v", m)
	}
	assertAmount(t, m.FCR, 1) // 500 g / (12-10 g) / 250
	if len(m.Growth) != 2 || m.Growth[1].BatchID != a {
		t.Fatalf("should preserve individual observations: %+v", m.Growth)
	}
	assertAmount(t, m.Growth[1].ADG, 3)
	o.save(o.command(site, pond, a, "03-03T08:00", weighed(36, 1, 99)))
	m = monthly()
	if m.EstimatedCount == nil || *m.EstimatedCount != 99 || m.FCR != nil || m.FCRReason == "" {
		t.Fatalf("new single-lot scope or harvest failed: %+v", m)
	}
}

func TestInventorySameDayEstimateBoundary(t *testing.T) {
	const site, pond = "hualien", "12D-1"
	o := startOperations(t, ":memory:")
	a := o.save(o.command(site, pond, "", "02-01T08:00", stockBody("月末間捕", 100))).BatchID
	count := 100
	o.save(o.command(site, pond, "", "02-20T08:00", recorded(Observation{Sample: &Sample{EstimatedCount: &count}})))
	o.save(o.command(site, pond, a, "02-20T09:00", harvested(50)))
	weight := func(g float64) Payload { v := weighed(g, 1, 50); v.Observation.Sample.EstimatedCount = nil; return v }
	o.save(o.command(site, pond, "", "02-29T09:00", weight(10)))
	o.save(o.command(site, pond, "", "03-01T08:00", dailyGrams(100)))
	o.save(o.command(site, pond, "", "03-01T09:00", weight(12)))
	metrics := func() Metrics { return o.detail(PondQuery{Site: site, Pond: pond, Month: "2028-03"}).Metrics }
	if before := metrics(); before.FCR != nil || before.FCRReason == "" {
		t.Fatal("February's estimate was taken before the harvest and cannot be reused")
	}
	// A backdated count later on the very same day as the harvest is valid.
	count = 50
	o.save(o.command(site, pond, "", "02-20T10:00", recorded(Observation{Sample: &Sample{EstimatedCount: &count}})))
	assertAmount(t, metrics().FCR, 1)
	// Adding a weighing from before the harvest makes the monthly mean unfit.
	o.save(o.command(site, pond, "", "02-19T10:00", weight(9)))
	if m := metrics(); m.FCR != nil || m.FCRReason == "" {
		t.Fatal("must not average across stock changes in the baseline month")
	}
}
func TestInventoryRecordedSexAndSameDayHarvest(t *testing.T) {
	const site, pond = "hualien", "12C-1"
	o := startOperations(t, ":memory:")
	a := o.save(o.command(site, pond, "", "02-01T08:00", stockBody("拆分群", 100))).BatchID
	sample := weighed(110, 10, 80)
	sample.Observation.Sample.Sex = "female"
	o.save(o.command(site, pond, a, "02-18T08:00", sample)) // the mixed group can contain females
	p := o.pond(site, pond)
	o.save(o.command(site, pond, a, "02-19T08:00", moved("separate", 100, Allocation{Pond: pond, Version: p.Version, Count: 80, Sex: "male"}, Allocation{Pond: "12C-2", Count: 20, Sex: "female"})))
	o.reject(o.command(site, pond, a, "02-20T08:00", sample), nil)
	o.save(o.command(site, "12C-2", a, "02-20T08:00", sample))
	o.save(o.command(site, pond, "", "02-29T08:00", weighed(10, 1, 80)))
	o.save(o.command(site, pond, "", "03-01T08:00", weighed(11, 1, 80)))
	o.save(o.command(site, pond, "", "03-01T09:00", dailyGrams(80)))
	query := PondQuery{Site: site, Pond: pond, Month: "2028-03"}
	assertAmount(t, o.detail(query).Metrics.FCR, 1)
	harvest := o.command(site, pond, a, "03-01T10:00", harvested(10))
	harvest.Sex = "male"
	o.save(harvest)
	if m := o.detail(query).Metrics; m.FCR != nil || m.FCRReason == "" {
		t.Fatal("daily ration cannot be attributed across a same-day harvest")
	}
}

func TestInventoryCorrectBeforeHold(t *testing.T) {
	const site, pond, when = "hualien", "12D-2", "02-27T08:00"
	o := startOperations(t, ":memory:")
	o.save(o.command(site, pond, "", "02-26T08:00", stockBody("蓄養校正", 50)))
	meal := o.save(o.command(site, pond, "", when, dailyGrams(10)))
	o.save(o.command(site, pond, "", when, changeStatus("hold")))
	o.save(o.command(site, pond, "", "03-02T08:00", changeStatus("resume")))
	edit := o.command(site, pond, "", when, dailyGrams(15))
	edit.Supersedes, edit.Note = meal.ID, "投餵發生在同時刻轉蓄養前"
	o.save(edit)
	assertAmount(t, o.detail(PondQuery{Site: site, Pond: pond}).Metrics.OfferedG, 15)
}
