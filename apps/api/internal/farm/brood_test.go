package farm

import (
	"database/sql"
	"errors"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"github.com/google/uuid"
)

// Drive the real event entry point so rollback, idempotency and signed group
// balances are tested together with the brood-specific state transitions.
type broodFixture struct {
	t     *testing.T
	s     *Store
	actor Actor
	now   time.Time
}

func newBroodFixture(t *testing.T, path string) *broodFixture {
	t.Helper()
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	f := &broodFixture{t: t, s: s, actor: Actor{Name: "種蝦測試", Role: "operator", Site: "annan"}, now: time.Date(2001, 2, 3, 7, 0, 0, 0, taipei)}
	t.Cleanup(func() {
		if err := f.s.Close(); err != nil {
			t.Error(err)
		}
	})
	return f
}

func (f *broodFixture) number(query string, args ...any) int {
	f.t.Helper()
	var n int
	if err := f.s.db.QueryRow(query, args...).Scan(&n); err != nil {
		f.t.Fatal(err)
	}
	return n
}

func (f *broodFixture) entry(pond, batch string) Entry {
	f.t.Helper()
	f.now = f.now.Add(time.Minute)
	return Entry{ID: uuid.NewString(), Site: "annan", Pond: pond, BatchID: batch, At: timestamp(f.now),
		Version: f.number("SELECT version FROM ponds WHERE site='annan' AND code=?", pond)}
}

func (f *broodFixture) save(cmd Command) Saved {
	f.t.Helper()
	result, err := f.s.Apply(f.t.Context(), f.actor, cmd)
	if err != nil || result.Summary == "" {
		f.t.Fatalf("save %+v (%+v): %+v, %v", cmd.Entry, cmd.Brood, result, err)
	}
	return result
}

func (f *broodFixture) stock(pond, name string, count int) string {
	f.t.Helper()
	return f.save(Command{Entry: f.entry(pond, ""), Payload: Payload{Stock: &Stocking{
		Batch: Batch{Name: name, Family: "示例母系", Generation: "F3"}, Count: count, Basis: "counted",
	}}}).BatchID
}

func (f *broodFixture) record(pond, batch string, cmd BroodCommand) Saved {
	f.t.Helper()
	return f.save(Command{Entry: f.entry(pond, batch), Payload: Payload{Brood: &cmd}})
}

func (f *broodFixture) read() BroodView {
	f.t.Helper()
	tx, err := f.s.db.Begin()
	if err != nil {
		f.t.Fatal(err)
	}
	defer tx.Rollback()
	view, err := ReadBrood(tx)
	if err != nil {
		f.t.Fatal(err)
	}
	return view
}

func (f *broodFixture) awaiting(pond string) bool {
	f.t.Helper()
	pending, err := read(f.t.Context(), f.s, func(tx *sql.Tx) (bool, error) {
		return AwaitingBroodReturn(tx, pond)
	})
	if err != nil {
		f.t.Fatal(err)
	}
	return pending
}

func (f *broodFixture) reject(cmd Command) error {
	f.t.Helper()
	before := f.read()
	const snapshot = "SELECT (SELECT count(*) FROM events) + (SELECT sum(version) FROM ponds) + (SELECT count(*) FROM legs) + (SELECT count(*) FROM batches)"
	n := f.number(snapshot)
	_, err := f.s.Apply(f.t.Context(), f.actor, cmd)
	if err == nil {
		f.t.Fatalf("accepted invalid %+v (%+v)", cmd.Entry, cmd.Brood)
	}
	if f.number(snapshot) != n || !reflect.DeepEqual(f.read(), before) {
		f.t.Fatal("failed command changed ledger, inventory, or brood state")
	}
	return err
}

func (f *broodFixture) rejectBrood(pond, batch string, cmd BroodCommand) error {
	f.t.Helper()
	return f.reject(Command{Entry: f.entry(pond, batch), Payload: Payload{Brood: &cmd}})
}

func broodPtr[T any](v T) *T { return &v }

func TestBroodMotherReturnAndNurseryDistribution(t *testing.T) {
	path := filepath.Join(t.TempDir(), "brood.sqlite")
	f := newBroodFixture(t, path)
	if v := f.read(); v.Animals == nil || v.Spawns == nil || v.Visits == nil || v.Observations == nil {
		t.Fatal("empty views must contain arrays")
	}
	parent := f.stock("MT1-1", "測試批甲", 3)
	tag := Command{Entry: f.entry("MT1-1", parent), Payload: Payload{Brood: &BroodCommand{Action: "tag", Tag: " demoA ", Sex: "F", WeightG: broodPtr(41.5)}}}
	first := f.save(tag)
	if again := f.save(tag); !again.Duplicate || again.ID != first.ID {
		t.Fatal("duplicate request should replay the receipt")
	}
	if f.number("SELECT sum(delta) FROM legs WHERE batch_id=?", parent) != 2 {
		t.Fatal("tag must debit exactly one untagged animal")
	}
	f.record("MT1-1", "", BroodCommand{Action: "move", Tag: "DEMOA", To: "M1", ToVersion: broodPtr(0)})
	f.record("M1", "", BroodCommand{Action: "observe", Tag: "DEMOA", OvaryStage: broodPtr(0.0), Note: "保留實測零"})
	v := f.read()
	a := v.Animals[0]
	if len(v.Animals) != 1 || a.ID != first.ID || a.BatchID != parent || a.Pond != "M1" || a.WeightG == nil || *a.WeightG != 41.5 || a.OvaryStage == nil || *a.OvaryStage != 0 {
		t.Fatalf("current animal projection: %+v", a)
	}
	if len(v.Observations) != 2 || v.Observations[0].WeightG != nil || v.Observations[0].Note != "保留實測零" || v.Observations[0].Actor != f.actor.Name {
		t.Fatalf("independent measurements: %+v", v.Observations)
	}
	if f.number("SELECT version FROM ponds WHERE code='MT1-1'") != 3 || f.number("SELECT version FROM ponds WHERE code='M1'") != 2 {
		t.Fatal("both ends of movement must advance once")
	}
	visit := f.record("M1", "", BroodCommand{Action: "visit", Tag: "DEMOA", To: "SP1"})
	if !f.awaiting("M1") || f.awaiting("M2") {
		t.Fatal("pending mother must refer to her originating tank")
	}
	if current := f.read().Animals[0]; current.Pond != "SP1" || current.VisitID != visit.ID {
		t.Fatal("mother did not move to SP1")
	}
	spawn := f.record("SP1", "", BroodCommand{Action: "spawn", Tag: "DEMOA", Eggs: broodPtr(900), FertilityPct: broodPtr(85.5), Father: "示例父系", Method: "已核對"})
	f.record("SP1", "", BroodCommand{Action: "return", Tag: "DEMOA"})
	if f.awaiting("M1") {
		t.Fatal("completed visit should release the originating tank")
	}
	f.now = f.now.AddDate(0, 0, 1)
	f.record("SP1", "", BroodCommand{Action: "hatch", SpawnID: spawn.ID, N2: 600})
	child := f.record("SP1", "", BroodCommand{Action: "distribute", SpawnID: spawn.ID, N5: 510, Family: "示例新系", Generation: "F1",
		Allocations: []BroodAllocation{{Pond: "LR1", Count: 250, Version: broodPtr(0)}, {Pond: "LR2", Count: 260, Version: broodPtr(0)}}})
	v = f.read()
	if v.Animals[0].Pond != "M1" || v.Animals[0].VisitID != "" || v.Visits[0].ReturnedAt == "" || v.Visits[0].SpawnID != spawn.ID {
		t.Fatalf("mother and visit: %+v / %+v", v.Animals, v.Visits)
	}
	s := v.Spawns[0]
	if len(v.Movements) != 2 || v.Movements[0].From != "MT1-1" || v.Movements[0].Pond != "M1" || v.Movements[1].From != "" {
		t.Fatalf("missing tag or transfer history: %+v", v.Movements)
	}
	if s.Status != "distributed" || s.BatchID != child.BatchID || s.Name != "DEMOA_20010203" || s.Family != "示例新系" || s.Generation != "F1" || s.N2 != 600 || s.N5 != 510 || len(s.Allocations) != 2 {
		t.Fatalf("offspring: %+v", s)
	}
	analysis, err := f.s.Analysis(t.Context(), "annan")
	if err != nil {
		t.Fatal(err)
	}
	var stays int
	for _, row := range analysis.Lineages {
		if row.BatchID != child.BatchID {
			continue
		}
		stays++
		if row.HatchedDay != "2001-02-04" {
			t.Fatalf("expected hatch day after spawning, got %+v", row)
		}
	}
	if stays != 2 {
		t.Fatalf("missing hatch date on split stays: %d", stays)
	}
	if child.BatchID == parent || f.number("SELECT count(*) FROM batches WHERE id=? AND n5=510 AND mother='DEMOA' AND father='示例父系' AND spawn_date='2001-02-03' AND stage='N5'", child.BatchID) != 1 {
		t.Fatal("a single child batch must keep the mother's spawn date and its own generation")
	}
	if f.number("SELECT sum(delta) FROM legs WHERE batch_id=?", child.BatchID) != 510 || f.number("SELECT count(DISTINCT pond) FROM legs WHERE batch_id=?", child.BatchID) != 2 {
		t.Fatal("N5 was duplicated or lost")
	}
	if err := f.s.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	f.s = reopened
	if !reflect.DeepEqual(v, f.read()) {
		t.Fatal("persistence mismatch after reopen")
	}
	f.rejectBrood("SP1", "", BroodCommand{Action: "end", SpawnID: spawn.ID, Reason: "重複結束"})
}

func TestBroodGuardrailsAndUnspawnedReturn(t *testing.T) {
	f := newBroodFixture(t, ":memory:")
	b := f.stock("MT2-2", "測試批乙", 3)
	for _, cmd := range []BroodCommand{
		{Action: "tag", Sex: "F"}, {Action: "tag", Tag: "A"}, {Action: "tag", Tag: "A", Sex: "M", OvaryStage: broodPtr(1.0)},
		{Action: "tag", Tag: "A", Sex: "F", WeightG: broodPtr(0.0)},
	} {
		f.rejectBrood("MT2-2", b, cmd)
	}
	for tag, sex := range map[string]string{"T1": "F", "T2": "F", "T3": "M"} {
		f.record("MT2-2", b, BroodCommand{Action: "tag", Tag: tag, Sex: sex})
		f.rejectBrood("MT2-2", b, BroodCommand{Action: "visit", Tag: tag, To: "SP2"})
		f.record("MT2-2", b, BroodCommand{Action: "move", Tag: tag, To: "M2"})
	}
	f.rejectBrood("MT2-2", b, BroodCommand{Action: "tag", Tag: "T4", Sex: "F"})
	f.rejectBrood("M2", b, BroodCommand{Action: "visit", Tag: "T3", To: "SP2"})
	f.rejectBrood("M2", b, BroodCommand{Action: "observe", Tag: "T3", OvaryStage: broodPtr(1.0)})
	f.rejectBrood("M2", b, BroodCommand{Action: "observe", Tag: "T2"})
	f.rejectBrood("M2", b, BroodCommand{Action: "move", Tag: "T2", To: "SP2"})
	f.rejectBrood("M2", b, BroodCommand{Action: "visit", Tag: "T2", To: "SP3"})
	f.rejectBrood("M2", b, BroodCommand{Action: "spawn", Tag: "T1"})
	f.rejectBrood("M3", b, BroodCommand{Action: "visit", Tag: "T2", To: "SP2"})
	f.rejectBrood("M2", "其他批", BroodCommand{Action: "visit", Tag: "T2", To: "SP2"})
	if err := f.rejectBrood("M2", b, BroodCommand{Action: "visit", Tag: "T1", To: "SP2", ToVersion: broodPtr(1)}); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	f.record("M2", b, BroodCommand{Action: "visit", Tag: "T1", To: "SP2"})
	f.rejectBrood("M2", b, BroodCommand{Action: "visit", Tag: "T2", To: "SP2"})
	f.rejectBrood("SP2", b, BroodCommand{Action: "move", Tag: "T1", To: "M4"})
	f.rejectBrood("SP2", b, BroodCommand{Action: "return", Tag: "T1", To: "M4"})
	f.reject(Command{Entry: f.entry("SP2", ""), Payload: Payload{Lifecycle: &Lifecycle{Action: "close", Reason: "尚有母蝦"}}})
	early := f.entry("SP2", b)
	early.At = timestamp(f.now.Add(-time.Hour))
	f.reject(Command{Entry: early, Payload: Payload{Brood: &BroodCommand{Action: "return", Tag: "T1"}}})
	f.record("SP2", b, BroodCommand{Action: "return", Tag: "T1"})
	v := f.read()
	if len(v.Spawns) != 0 || v.Visits[0].ReturnedAt == "" || v.Visits[0].SpawnID != "" {
		t.Fatal("a visit does not imply spawning")
	}
	f.record("M2", b, BroodCommand{Action: "visit", Tag: "T2", To: "SP2"})
	f.record("SP2", b, BroodCommand{Action: "retire", Tag: "T2", Reason: "個體死亡"})
	v = f.read()
	if len(v.Animals) != 2 || v.Visits[0].ReturnedAt != "" || v.Visits[0].RetiredAt == "" || v.Visits[0].Reason != "個體死亡" {
		t.Fatal("a death must close the visit without inventing a return")
	}
}

func TestBroodSpawnFailuresAndTagHistory(t *testing.T) {
	f := newBroodFixture(t, ":memory:")
	parent := f.stock("M4", "測試批丙", 2)
	other := f.stock("M3", "測試批丁", 1)
	f.record("M4", parent, BroodCommand{Action: "tag", Tag: "T5", Sex: "F"})
	f.rejectBrood("M3", other, BroodCommand{Action: "tag", Tag: "t5", Sex: "M"})
	f.record("M4", "", BroodCommand{Action: "visit", Tag: "T5", To: "SP5"})
	f.rejectBrood("SP5", "", BroodCommand{Action: "spawn", Tag: "T5", FertilityPct: broodPtr(102.0)})
	ev := f.record("SP5", "", BroodCommand{Action: "spawn", Tag: "T5", FertilityPct: broodPtr(0.0)})
	f.rejectBrood("SP5", "", BroodCommand{Action: "spawn", Tag: "T5"})
	f.record("SP5", "", BroodCommand{Action: "return", Tag: "T5"})
	early := f.entry("M3", other)
	f.record("M4", "", BroodCommand{Action: "retire", Tag: "T5", Reason: "離場"})
	f.reject(Command{Entry: early, Payload: Payload{Brood: &BroodCommand{Action: "tag", Tag: "T5", Sex: "M"}}})
	f.record("M3", other, BroodCommand{Action: "tag", Tag: "T5", Sex: "M"})
	f.rejectBrood("SP5", "", BroodCommand{Action: "end", SpawnID: ev.ID, Reason: " "})
	f.rejectBrood("SP6", "", BroodCommand{Action: "end", SpawnID: ev.ID, Reason: "未孵化"})
	f.record("SP5", "", BroodCommand{Action: "end", SpawnID: ev.ID, Reason: "未孵化"})
	f.rejectBrood("SP5", "", BroodCommand{Action: "hatch", SpawnID: ev.ID, N2: 4})
	v := f.read()
	s := v.Spawns[0]
	if s.Status != "ended" || s.Reason != "未孵化" || s.Eggs != nil || s.FertilityPct == nil || *s.FertilityPct != 0 || s.BatchID != "" || s.Name != "" || len(s.Allocations) != 0 {
		t.Fatalf("unhatched spawn: %+v", s)
	}
	if v.Visits[0].AnimalID == v.Animals[0].ID || v.Animals[0].Sex != "M" || len(v.Retired) != 1 || v.Retired[0].ID != v.Visits[0].AnimalID {
		t.Fatal("eye tag reuse must not relink old visits")
	}
}

func TestBroodAllocationRejectsInvalidAndStaleTargets(t *testing.T) {
	f := newBroodFixture(t, ":memory:")
	b := f.stock("M4", "測試批戊", 2)
	f.record("M4", b, BroodCommand{Action: "tag", Tag: "T6", Sex: "F"})
	f.record("M4", b, BroodCommand{Action: "visit", Tag: "T6", To: "SP7"})
	ev := f.record("SP7", b, BroodCommand{Action: "spawn", Tag: "T6"})
	dist := BroodCommand{Action: "distribute", SpawnID: ev.ID, Family: "示例家系", Generation: "F2", N5: 4, Allocations: []BroodAllocation{{Pond: "LR2", Count: 4}}}
	f.rejectBrood("SP7", "", dist)
	f.rejectBrood("SP7", "", BroodCommand{Action: "hatch", SpawnID: ev.ID, N2: 0})
	f.record("SP7", "", BroodCommand{Action: "hatch", SpawnID: ev.ID, N2: 6})
	f.rejectBrood("SP7", "", BroodCommand{Action: "hatch", SpawnID: ev.ID, N2: 7})
	for _, entries := range [][]BroodAllocation{
		nil, {{Pond: "LR1", Count: -1}}, {{Pond: "LR1", Count: 3}}, {{Pond: "LR1", Count: 5}}, {{Pond: "NR4-1", Count: 4}},
		{{Pond: "LR1", Count: 2}, {Pond: "LR1", Count: 2}}, {{Pond: "LR1", Count: 2}, {Pond: "LR11", Count: 2}},
		{{Pond: "LR1", Count: 2}, {Pond: "LR2", Count: 2, Version: broodPtr(1)}},
	} {
		wrong := dist
		wrong.Allocations = entries
		f.rejectBrood("SP7", "", wrong)
	}
	dist.Name = "測試批戊"
	f.rejectBrood("SP7", "", dist)
	f.record("SP7", "", BroodCommand{Action: "end", SpawnID: ev.ID, Reason: "本批停止育苗"})
	if s := f.read().Spawns[0]; s.N2 != 6 || s.Status != "ended" || s.BatchID != "" {
		t.Fatal("early close must retain N2 without a daughter batch")
	}
}

func TestBroodSameMinuteOrder(t *testing.T) {
	f := newBroodFixture(t, ":memory:")
	b := f.stock("M3", "測試批己", 1)
	var ids []string
	for _, action := range []string{"tag", "visit", "return", "visit", "spawn", "return", "recordEggs", "recordEggs", "hatch", "distribute", "retire"} {
		pond := "SP9"
		c := BroodCommand{Action: action, Tag: "T9"}
		switch action {
		case "tag":
			c.Sex = "F"
			pond = "M3"
		case "visit":
			c.To = "SP9"
			pond = "M3"
		case "recordEggs":
			c.SpawnID = ids[4]
			c.Eggs = broodPtr(12)
		case "hatch":
			c.SpawnID = ids[4]
			c.N2 = 4
		case "distribute":
			c.SpawnID = ids[4]
			c.N5 = 3
			c.Family = "測試"
			c.Generation = "F2"
			c.Allocations = []BroodAllocation{{Pond: "LR7", Count: 3}}
		case "retire":
			c.Reason = "離場"
			pond = "M3"
		}
		e := f.entry(pond, b)
		e.At = "2001-02-03T09:00:00+08:00"
		ids = append(ids, f.save(Command{Entry: e, Payload: Payload{Brood: &c}}).ID)
	}
	order := f.read().SameTimeOrder
	previous := 0
	for _, key := range []string{
		"tag-" + ids[0], "visit-" + ids[1], "return-" + ids[1], "visit-" + ids[3], "spawn-" + ids[4],
		"return-" + ids[3], "recordEggs-" + ids[6], "recordEggs-" + ids[7], "hatch-" + ids[4],
		"distribute-" + ids[4], "retire-" + ids[0],
	} {
		if order[key] <= previous {
			t.Fatalf("incorrect same-time ordering for %s: %+v", key, order)
		}
		previous = order[key]
	}
}

func TestBroodSeparateEggReadings(t *testing.T) {
	f := newBroodFixture(t, ":memory:")
	b := f.stock("M4", "測試批庚", 1)
	f.record("M4", b, BroodCommand{Action: "tag", Tag: "F002", Sex: "F"})
	f.record("M4", b, BroodCommand{Action: "visit", Tag: "F002", To: "SP7"})
	spawn := f.record("SP7", b, BroodCommand{Action: "spawn", Tag: "F002", Eggs: broodPtr(50)})
	f.record("SP7", b, BroodCommand{Action: "return", Tag: "F002"})
	f.rejectBrood("SP7", b, BroodCommand{Action: "recordEggs", SpawnID: spawn.ID})
	f.rejectBrood("SP7", b, BroodCommand{Action: "recordEggs", SpawnID: spawn.ID, FertilityPct: broodPtr(-1.0)})
	f.record("SP7", "", BroodCommand{Action: "recordEggs", SpawnID: spawn.ID, Eggs: broodPtr(54), Note: "複點"})
	f.record("SP7", "", BroodCommand{Action: "recordEggs", SpawnID: spawn.ID, FertilityPct: broodPtr(0.0)})
	v := f.read()
	s := v.Spawns[0]
	if v.Animals[0].Pond != "M4" || s.Eggs == nil || *s.Eggs != 50 || s.FertilityPct != nil || len(s.Readings) != 2 {
		t.Fatalf("original visit or measurements changed: %+v", s)
	}
	last, previous := s.Readings[0], s.Readings[1]
	if last.Eggs != nil || last.FertilityPct == nil || *last.FertilityPct != 0 || previous.FertilityPct != nil || previous.Eggs == nil || *previous.Eggs != 54 || previous.Note != "複點" {
		t.Fatalf("readings should be independent: %+v", s.Readings)
	}
	f.record("SP7", "", BroodCommand{Action: "end", SpawnID: spawn.ID, Reason: "未孵化"})
	f.rejectBrood("SP7", "", BroodCommand{Action: "recordEggs", SpawnID: spawn.ID, Eggs: broodPtr(45)})
}

func TestBroodSpawnRetainsOriginalCycleAfterBucketReopens(t *testing.T) {
	f := newBroodFixture(t, ":memory:")
	b := f.stock("M4", "測試批辛", 2)
	f.record("M4", b, BroodCommand{Action: "tag", Tag: "F1", Sex: "F"})
	f.record("M4", b, BroodCommand{Action: "tag", Tag: "F2", Sex: "F"})
	f.record("M4", b, BroodCommand{Action: "visit", Tag: "F1", To: "SP7"})
	spawn := f.record("SP7", b, BroodCommand{Action: "spawn", Tag: "F1"})
	f.record("SP7", b, BroodCommand{Action: "return", Tag: "F1"})
	f.save(Command{Entry: f.entry("SP7", ""), Payload: Payload{Lifecycle: &Lifecycle{Action: "close", Reason: "測試清池"}}})
	f.record("M4", b, BroodCommand{Action: "visit", Tag: "F2", To: "SP7"})
	count := f.record("SP7", b, BroodCommand{Action: "recordEggs", SpawnID: spawn.ID, Eggs: broodPtr(16)})
	hatch := f.record("SP7", b, BroodCommand{Action: "hatch", SpawnID: spawn.ID, N2: 14})
	early := timestamp(f.now)
	f.record("SP7", b, BroodCommand{Action: "recordEggs", SpawnID: spawn.ID, FertilityPct: broodPtr(91.0)})
	e := f.entry("SP7", b)
	e.At = early
	f.reject(Command{Entry: e, Payload: Payload{Brood: &BroodCommand{Action: "end", SpawnID: spawn.ID, Reason: "時間過早"}}})
	child := f.record("SP7", b, BroodCommand{Action: "distribute", SpawnID: spawn.ID, N5: 12, Family: "測試新系", Generation: "F1",
		Allocations: []BroodAllocation{{Pond: "LR3", Count: 12}}})
	for _, followup := range []Saved{count, hatch, child} {
		if f.number(`SELECT count(*) FROM events e JOIN event_ponds p ON p.event_id=e.id
			WHERE e.id=? AND p.pond='SP7' AND e.cycle_id=p.cycle_id AND e.cycle_id=(SELECT cycle_id FROM events WHERE id=?)
			AND e.cycle_id<>(SELECT cycle_id FROM ponds WHERE site='annan' AND code='SP7')`, followup.ID, spawn.ID) != 1 {
			t.Fatalf("follow-up associated with a different visit: %+v", followup)
		}
	}
	if f.number("SELECT count(*) FROM brood_animals WHERE tag='F2' AND pond='SP7' AND retired_at IS NULL") != 1 ||
		f.number("SELECT sum(delta) FROM legs WHERE batch_id=? AND pond='LR3'", child.BatchID) != 12 {
		t.Fatal("old spawn processing changed the new visit or failed to stock nursery")
	}
}

func TestBroodOptionalShellAndMissingStageKeepIdentity(t *testing.T) {
	f := newBroodFixture(t, ":memory:")
	b := f.stock("M3", "代碼重用測試", 2)
	put := func(c BroodCommand) Saved {
		t.Helper()
		c.Tag = " test-A "
		e := f.entry("M3", b)
		e.At = "2001-02-03T09:00:00+08:00"
		return f.save(Command{Entry: e, Payload: Payload{Brood: &c}})
	}
	first := put(BroodCommand{Action: "tag", Sex: "F"})
	put(BroodCommand{Action: "observe", OvaryStage: broodPtr(0.0), WeightG: broodPtr(56.2)})
	put(BroodCommand{Action: "observe", StageNotMeasured: " 本班未測 ", ShellStatus: "unmarked"})
	put(BroodCommand{Action: "observe", ShellStatus: "pending", ShellNote: " 僅留待核紀錄 "})
	put(BroodCommand{Action: "observe", ShellStatus: "changed", ShellPrevious: "舊殼標", ShellCurrent: "新殼標"})
	v := f.read()
	a := v.Animals[0]
	if a.ID != first.ID || a.Tag != "TEST-A" || a.OvaryStage == nil || *a.OvaryStage != 0 || a.WeightG == nil || *a.WeightG != 56.2 || len(v.Observations) != 4 {
		t.Fatalf("non-numeric records must not replace a prior reading or tag: %+v", v)
	}
	if f.number("SELECT count(*) FROM brood_observations") != 1 {
		t.Fatal("a missing measurement must not enter the numeric observation table")
	}
	put(BroodCommand{Action: "retire", Reason: "示範移除"})
	next := put(BroodCommand{Action: "tag", Sex: "M"})
	put(BroodCommand{Action: "observe", ShellNote: "僅待核，不推定標號"})
	entries := f.read().Observations
	if len(entries) != 5 || entries[0].AnimalID != next.ID || entries[0].ShellNote == "" || entries[0].ShellStatus != "" {
		t.Fatalf("isolated shell note missing or misattributed: %+v", entries)
	}
	for _, o := range entries[1:] {
		if o.AnimalID != first.ID || o.Tag != "TEST-A" {
			t.Fatalf("tag reuse relinked old event: %+v", o)
		}
	}
	if entries[1].ShellCurrent != "新殼標" || entries[1].ShellPrevious != "舊殼標" || entries[2].ShellStatus != "pending" || entries[2].ShellNote != "僅留待核紀錄" || entries[3].StageNotMeasured != "本班未測" || entries[3].OvaryStage != nil || entries[3].ShellStatus != "unmarked" || entries[4].OvaryStage == nil || *entries[4].OvaryStage != 0 {
		t.Fatalf("shell or missing observation projection: %+v", entries)
	}
	f.now = f.now.Add(4 * time.Hour)
	f.rejectBrood("M3", b, BroodCommand{Action: "observe", Tag: "TEST-A", StageNotMeasured: "不適用"})
}

func TestBroodOptionalHatchHandoverHasNoStockEffect(t *testing.T) {
	f := newBroodFixture(t, ":memory:")
	b := f.stock("M2", "備缸測試", 1)
	f.record("M2", b, BroodCommand{Action: "tag", Tag: "T8", Sex: "F"})
	for _, c := range []BroodCommand{
		{Action: "observe", Tag: "T8", OvaryStage: broodPtr(0.0), StageNotMeasured: "未測"},
		{Action: "observe", Tag: "T8", ShellStatus: "unknown"},
		{Action: "observe", Tag: "T8", ShellNote: "   "},
		{Action: "observe", Tag: "T8", WeightG: broodPtr(50.0), Handover: "其他作業"},
		{Action: "visit", Tag: "T8", To: "SP5", ShellNote: "其他作業"},
	} {
		f.rejectBrood("M2", b, c)
	}
	f.record("M2", b, BroodCommand{Action: "observe", Tag: "T8", WeightG: broodPtr(50.0), StageNotMeasured: "未量測", ShellNote: "僅記說明"})
	f.record("M2", b, BroodCommand{Action: "visit", Tag: "T8", To: "SP5"})
	s := f.record("SP5", b, BroodCommand{Action: "spawn", Tag: "T8"})
	f.record("SP5", b, BroodCommand{Action: "return", Tag: "T8"})
	f.record("SP5", b, BroodCommand{Action: "hatch", SpawnID: s.ID, N2: 22, TemporaryLocation: " 示範位置 ", NurseryPrep: "LR2 待確認", Handover: "早班接手"})
	view := f.read()
	if len(view.Observations) != 1 || view.Observations[0].WeightG == nil || view.Observations[0].StageNotMeasured != "未量測" || view.Observations[0].ShellNote != "僅記說明" {
		t.Fatalf("combined record: %+v", view.Observations)
	}
	if f.number("SELECT count(*) FROM ponds WHERE site='annan' AND code='LR2' AND status='empty' AND version=0") != 1 {
		t.Fatal("a preparation note must not reserve a nursery or open a cycle")
	}
	f.record("SP5", b, BroodCommand{Action: "distribute", SpawnID: s.ID, N5: 20, Family: "示範家系", Generation: "F4", Allocations: []BroodAllocation{{Pond: "LR1", Count: 20}}})
	x := f.read().Spawns[0]
	if x.TemporaryLocation != "示範位置" || x.NurseryPrep != "LR2 待確認" || x.Handover != "早班接手" || len(x.Allocations) != 1 || x.Allocations[0].Pond != "LR1" {
		t.Fatalf("handover must remain distinct from actual allocation: %+v", x)
	}
}
