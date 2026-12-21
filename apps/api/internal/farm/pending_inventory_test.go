package farm

import "testing"

func TestPondOnlyRegistration(t *testing.T) {
	o := startOperations(t, ":memory:")
	const site, pond = "annan", "LR1"
	entry := func(code string, body Payload) Command {
		c := o.command(site, code, "", "03-15T09:00", body)
		c.PondOnly = true
		return c
	}
	o.reject(entry(pond, waterReading(7)), ErrConflict)
	if _, err := o.db.db.Exec(`INSERT INTO source_records(site,pond,day,kind,source,fields) VALUES('annan','LR2','2025-01-01','水質','test','{}')`); err != nil {
		t.Fatal(err)
	}
	if !o.pond(site, pond).PendingInventory || o.pond("hualien", "6-1").PendingInventory {
		t.Fatal("archive registration scope")
	}
	o.reject(o.command(site, pond, "", "03-15T09:00", waterReading(7)), nil)
	o.reject(entry(pond, waterReading(88)), nil)
	o.reject(entry(pond, stockBody("bad", 100)), nil)
	o.rejectAs(Actor{Name: "test", Role: "sensor"}, entry(pond, waterReading(7)), ErrForbidden)
	c := entry(pond, waterReading(7))
	first := o.save(c)
	if !o.save(c).Duplicate {
		t.Fatal("retry must not duplicate the measurement")
	}
	other := entry("LR2", waterReading(8))
	other.Supersedes, other.Note = first.ID, "wrong pond"
	o.reject(other, ErrConflict)
	correction := entry(pond, waterReading(7.5))
	correction.Note, correction.Supersedes = "測量更正", first.ID
	o.save(correction)
	add := o.material(product(site, "additive", "A1", "mL"))
	o.save(entry(pond, recorded(Observation{Additive: &Additive{Material: MaterialRef{ID: add.ID, Version: add.Version}, Code: add.Code, Unit: add.Unit, Amount: 1}})))
	o.save(entry(pond, recorded(Observation{Journal: &Journal{Kind: "operation", Text: "換水"}})))
	o.save(entry(pond, Payload{Lab: &LabRecord{Item: "篩檢", Reference: "sample-1", Result: "pending"}}))
	o.save(entry(pond, weighed(10, 2, 100)))
	o.save(entry(pond, recorded(Observation{Check: &Check{SampleCount: observationPtr(0)}})))
	meal := recorded(Observation{Feed: &Feed{Mode: "meal", Meal: 1, Stopped: true}})
	o.save(entry(pond, meal))
	o.reject(entry(pond, meal), ErrConflict)
	o.save(entry("LR2", meal))
	p := o.pond(site, pond)
	if p.CycleID != "" || !p.PendingInventory || len(p.Holdings) != 0 || p.Water == nil || *p.Water.PH != 7.5 || p.TodayFeeds != 1 || p.Sample == nil {
		t.Fatalf("wrong summary: %+v", p)
	}
	if o.pond(site, "LR2").Water != nil {
		t.Fatal("another pond inherited an observation")
	}
	d := o.detail(PondQuery{Site: site, Pond: pond})
	if len(d.Recent) != 7 || len(d.Cycles) != 0 || d.Current != "" {
		t.Fatalf("unbound entries became a cycle: %+v", d)
	}
	for _, e := range d.Recent {
		if e.CycleID != "" || e.BatchID != "" || e.Pond != pond {
			t.Fatal(e)
		}
	}
	stale := entry(pond, waterReading(8))
	stock := o.save(o.command(site, pond, "", "03-15T10:00", stockBody("stock", 100)))
	o.reject(stale, ErrConflict)
	if next := o.pond(site, pond); next.PendingInventory || next.Water != nil || next.TodayFeeds != 0 || next.Sample != nil {
		t.Fatal("new cycle inherited old observations")
	}
	o.save(o.command(site, pond, stock.BatchID, "03-15T11:00", harvested(100)))
	o.save(o.command(site, pond, "", "03-15T12:00", changeStatus("close")))
	if o.pond(site, pond).PendingInventory {
		t.Fatal("closed pond re-entered pending inventory")
	}
	o.reject(entry(pond, waterReading(7)), nil)
}

func TestConfirmInventory(t *testing.T) {
	o := startOperations(t, ":memory:")
	makeCmd := func(pond, action string, groups ...Stocking) Command {
		return o.command("annan", pond, "", "03-15T09:00", Payload{Lifecycle: &Lifecycle{Action: action, Groups: groups}})
	}
	g := Stocking{Batch: Batch{Name: "甲", Sex: "female"}, Count: 23, Basis: "counted"}
	o.reject(makeCmd("LR1", "inventory", g), ErrConflict)
	if _, err := o.db.db.Exec("INSERT INTO source_records(site,pond,day,kind,source,fields) VALUES('annan','LR1','2025-03-01','水質','test','{}')"); err != nil {
		t.Fatal(err)
	}
	o.reject(makeCmd("LR1", "inventory"), nil)
	o.reject(makeCmd("LR1", "vacant", g), nil)
	o.reject(makeCmd("LR1", "inventory", g, g), nil)
	if !o.pond("annan", "LR1").PendingInventory || len(o.board().Batches) != 0 {
		t.Fatal("partial inventory committed")
	}
	c := makeCmd("LR1", "inventory", g)
	o.rejectAs(Actor{Name: "viewer", Role: "viewer"}, c, ErrForbidden)
	result := o.save(c)
	if !o.save(c).Duplicate || result.BatchID == "" {
		t.Fatal("lost receipt")
	}
	p := o.pond("annan", "LR1")
	if p.PendingInventory || p.CycleID == "" || len(p.Holdings) != 1 || p.Holdings[0].Count != 23 {
		t.Fatal(p)
	}
	o.save(o.command("annan", "LR1", "", "03-15T09:30", waterReading(7)))
	o.reject(makeCmd("LR1", "vacant"), ErrConflict)
	g.Batch.ID = result.BatchID
	other := g
	other.Batch = Batch{Name: "乙"}
	o.save(makeCmd("LR2", "inventory", g, other))
	p = o.pond("annan", "LR2")
	if len(p.Holdings) != 2 || len(o.board().Batches) != 2 {
		t.Fatal(p)
	}
	stale := makeCmd("LR3", "inventory", g)
	o.save(makeCmd("LR3", "vacant"))
	o.reject(stale, ErrConflict)
	o.reject(makeCmd("LR3", "inventory", g), ErrConflict)
	if p = o.pond("annan", "LR3"); p.PendingInventory || p.CycleID != "" || p.Status != "empty" {
		t.Fatal(p)
	}
	o.save(o.command("annan", "LR3", "", "03-15T10:00", stockBody("丙", 5)))
}
