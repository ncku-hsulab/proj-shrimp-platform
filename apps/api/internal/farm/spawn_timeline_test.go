package farm

import (
	"slices"
	"testing"
)

// One mother has returned from SP1. Another can use it while the first
// spawn still awaits measurements, hatching or distribution.
func returnedSpawn(t *testing.T) (*operationTest, string, string) {
	t.Helper()
	o := startOperations(t, ":memory:")
	b := o.save(o.command("annan", "M1", "", "02-29T07:00", stockBody("母蝦測試", 2))).BatchID
	for _, tag := range []string{"A", "B"} {
		o.save(o.command("annan", "M1", b, "02-29T07:05", Payload{Brood: &BroodCommand{Action: "tag", Tag: tag, Sex: "F"}}))
	}
	o.save(o.command("annan", "M1", "", "02-29T07:10", Payload{Brood: &BroodCommand{Action: "visit", Tag: "A", To: "SP1"}}))
	s := o.save(o.command("annan", "SP1", "", "02-29T07:20", Payload{Brood: &BroodCommand{Action: "spawn", Tag: "A"}}))
	o.save(o.command("annan", "SP1", "", "02-29T07:30", Payload{Brood: &BroodCommand{Action: "return", Tag: "A"}}))
	return o, s.ID, o.pond("annan", "SP1").CycleID
}

func TestSpawnFollowupKeepsBucketPhysicalTime(t *testing.T) {
	for _, reuse := range []string{"same cycle", "reopened"} {
		t.Run(reuse, func(t *testing.T) {
			o, spawn, old := returnedSpawn(t)
			here := func(at string, body Payload) Command { return o.command("annan", "SP1", "", "03-01T"+at, body) }
			if reuse == "reopened" {
				o.save(here("09:00", changeStatus("close")))
			}
			o.save(o.command("annan", "M1", "", "03-01T10:00", Payload{Brood: &BroodCommand{Action: "visit", Tag: "B", To: "SP1"}}))
			current := o.pond("annan", "SP1").CycleID
			o.save(here("10:10", waterReading(7)))
			count := o.save(here("11:00", Payload{Brood: &BroodCommand{Action: "recordEggs", SpawnID: spawn, Eggs: broodPtr(24)}}))
			hatch := o.save(here("12:00", Payload{Brood: &BroodCommand{Action: "hatch", SpawnID: spawn, N2: 20}}))
			child := o.save(here("13:00", Payload{Brood: &BroodCommand{Action: "distribute", SpawnID: spawn, N5: 18, Family: "F", Generation: "F2", Allocations: []BroodAllocation{{Pond: "LR1", Count: 18}}}}))
			for _, p := range []Pond{o.pond("annan", "SP1"), snapshotPonds(t, o, "annan", "03-01T13:00")["SP1"]} {
				if p.LatestAt != "2028-03-01T10:10:00+08:00" || p.CycleID != current || p.Tagged != 1 {
					t.Errorf("old spawn displaced B's latest operation: %+v", p)
				}
			}
			ret := Payload{Brood: &BroodCommand{Action: "return", Tag: "B"}}
			o.reject(here("10:05", ret), nil) // the water reading still protects the occupied bucket
			o.save(here("10:30", ret))
			o.save(here("10:40", changeStatus("close")))
			if p := o.pond("annan", "SP1"); p.LatestAt != "2028-03-01T10:40:00+08:00" || p.Status != "empty" {
				t.Fatalf("old follow-up took precedence over actual closure: %+v", p)
			}
			view := snapshotPonds(t, o, "annan", "03-01T13:00")
			if p := view["SP1"]; p.LatestAt != "2028-03-01T10:40:00+08:00" || p.CycleID != "" || p.Tagged != 0 {
				t.Fatalf("snapshot leaked old SP follow-up: %+v", p)
			}
			for _, p := range []Pond{o.pond("annan", "LR1"), view["LR1"]} {
				expectHoldings(t, p, Holding{child.BatchID, "mixed", 18})
				if p.LatestAt != "2028-03-01T13:00:00+08:00" {
					t.Fatalf("real N5 allocation lost: %+v", p)
				}
			}
			if p := snapshotPonds(t, o, "annan", "03-01T12:59")["LR1"]; p.LatestAt != "" || p.CycleID != "" {
				t.Fatal("premature N5 allocation")
			}
			if p := snapshotPonds(t, o, "annan", "03-01T10:20")["SP1"]; p.CycleID != current || p.Tagged != 1 || p.Water == nil {
				t.Fatalf("B missing before return: %+v", p)
			}
			for _, cycle := range []string{old, current} {
				d := o.detail(PondQuery{Site: "annan", Pond: "SP1", Cycle: cycle})
				for _, f := range []Saved{count, hatch, child} {
					if slices.ContainsFunc(d.Recent, func(e Event) bool { return e.ID == f.ID }) != (cycle == old) {
						t.Fatalf("supplement linked to wrong cycle %q: %s", cycle, f.ID)
					}
				}
			}
			b, err := o.db.Brood(t.Context())
			if err != nil || len(b.Spawns) != 1 || b.Spawns[0].CycleID != old || b.Spawns[0].N5 != 18 {
				t.Fatalf("spawn provenance %+v: %v", b.Spawns, err)
			}
			m := o.month("annan", "2028-03")
			if r := monthRow(t, m, "LR1"); r.Stocked != 18 || r.ClosingCount != 18 {
				t.Fatalf("N5 month row %+v", r)
			}
		})
	}
}

func TestArchivedSpawnDuringBucketDowntime(t *testing.T) {
	o, spawn, old := returnedSpawn(t)
	here := func(at string, body Payload) Command { return o.command("annan", "SP1", "", "03-01T"+at, body) }
	o.save(here("08:00", changeStatus("close")))
	count := Payload{Brood: &BroodCommand{Action: "recordEggs", SpawnID: spawn, Eggs: broodPtr(24)}}
	o.save(here("11:00", count))
	if p := o.pond("annan", "SP1"); p.LatestAt != "2028-03-01T08:00:00+08:00" || p.CycleID != "" {
		t.Errorf("empty bucket inherited a late count: %+v", p)
	}
	o.reject(here("07:59", changeStatus("disable")), nil)
	o.save(here("08:10", changeStatus("disable")))
	o.save(here("11:10", Payload{Brood: &BroodCommand{Action: "hatch", SpawnID: spawn, N2: 22}}))
	o.reject(here("08:09", changeStatus("enable")), nil)
	o.save(here("08:20", changeStatus("enable")))
	visit := Payload{Brood: &BroodCommand{Action: "visit", Tag: "B", To: "SP1"}}
	o.reject(o.command("annan", "M1", "", "03-01T08:19", visit), nil)
	o.save(o.command("annan", "M1", "", "03-01T08:20", visit))
	next := o.save(here("08:21", Payload{Brood: &BroodCommand{Action: "spawn", Tag: "B"}}))
	stale := here("12:00", count)
	o.save(here("08:22", changeStatus("hold")))
	o.reject(stale, ErrConflict)
	o.reject(here("11:30", Payload{Brood: &BroodCommand{Action: "hatch", SpawnID: next.ID, N2: 12}}), nil)
	o.reject(here("11:30", Payload{Brood: &BroodCommand{Action: "return", Tag: "B", SpawnID: spawn}}), nil)
	o.save(here("11:30", Payload{Brood: &BroodCommand{Action: "end", SpawnID: spawn, Reason: "原期結束"}}))
	if p := o.pond("annan", "SP1"); p.Status != "holding" || p.CycleID == old || p.LatestAt != "2028-03-01T08:22:00+08:00" || p.Tagged != 1 {
		t.Fatalf("new cycle changed: %+v", p)
	}
	for at, status := range map[string]string{"08:00": "empty", "08:10": "disabled", "08:20": "active", "08:22": "holding"} {
		p := snapshotPonds(t, o, "annan", "03-01T"+at)["SP1"]
		if p.Status != status || p.LatestAt != "2028-03-01T"+at+":00+08:00" {
			t.Fatalf("wrong physical snapshot at %s: %+v", at, p)
		}
	}
	o.save(here("09:00", changeStatus("resume")))
	o.save(here("09:01", Payload{Brood: &BroodCommand{Action: "return", Tag: "B"}}))
}
