package farm

import (
	"errors"
	"path/filepath"
	"strings"
	"testing"

	"github.com/google/uuid"
)

func TestFamilyFollowsActualBatchWithoutRewritingStock(t *testing.T) {
	o := startOperations(t, ":memory:")
	ctx := t.Context()
	const origin, dest = "annan", "hualien"
	body := stockBody("家系跨場", 500)
	body.Stock.Batch.Genes = "示例甲"
	first := o.save(o.command(origin, "NR1-1", "", "03-01T08:00", body))
	batch := first.BatchID
	c := ProfileChange{Site: dest, RequestID: uuid.NewString(), Info: FamilyInfo{Family: "示例新系", Generation: "F2", Genes: " 標記乙 "}, Reason: "原紙複核"}
	save := func(member Actor, change ProfileChange) (ProfileVersion, error) {
		return o.db.SaveProfile(ctx, member, batch, change)
	}
	sent := o.save(o.command(origin, "NR1-1", batch, "03-02T08:00", moved("send", 100)))
	if _, err := save(operator(dest), c); !errors.Is(err, ErrForbidden) {
		t.Fatal("in transit edit", err)
	}
	receipt := Receipt{ShipmentID: sent.ID, Received: 100, Basis: "counted", Destinations: []Allocation{{Pond: "12A-1", Count: 50}, {Pond: "12A-2", Count: 50}}}
	o.save(o.command(dest, "12A-1", batch, "03-03T10:00", Payload{Receive: &receipt}))
	for _, actor := range []Actor{operator(origin), {Name: "reader", Role: "viewer"}, {Name: "device", Role: "sensor", Site: dest}} {
		if _, err := save(actor, c); !errors.Is(err, ErrForbidden) {
			t.Fatal(err)
		}
	}
	before := o.board()
	change, err := save(operator(dest), c)
	if err != nil || change.Version != 1 || change.Info.Genes != "標記乙" {
		t.Fatal(change, err)
	}
	if replay, err := save(operator(dest), c); err != nil || replay != change {
		t.Fatal(replay, err)
	}
	for _, modify := range []func(*ProfileChange){
		func(x *ProfileChange) { x.Reason = "其他原因" },
		func(x *ProfileChange) { x.RequestID = uuid.NewString() },
		func(x *ProfileChange) { x.Version = 1; x.RequestID = uuid.NewString(); x.Reason = " " },
		func(x *ProfileChange) {
			x.Version = 1
			x.RequestID = uuid.NewString()
			x.Info.Genes = strings.Repeat("字", 161)
		},
	} {
		invalid := c
		modify(&invalid)
		if _, err := save(operator(dest), invalid); err == nil {
			t.Fatalf("unexpected save %+v", invalid)
		}
	}
	after := o.board()
	if after.Revision != before.Revision+1 || len(after.Batches) != 1 || after.ProfileVersions[batch] != 1 || after.Batches[0].Family != c.Info.Family || after.Batches[0].Genes != "標記乙" {
		t.Fatal("unexpected projection")
	}
	for i, p := range after.Ponds {
		if before.Ponds[i].Version != p.Version {
			t.Fatal("stock version changed", p.Code)
		}
	}
	if v, err := o.db.RevisionSnapshot(ctx); err != nil || v.shared.Board != after.Revision {
		t.Fatal("out of sync", err)
	}
	o.month(dest, "2028-03")
	if rows := o.events(Filter{Search: "標記乙", Kind: "stock"}).Items; len(rows) != 1 || rows[0].Data.Stock.Batch.Genes != "示例甲" || rows[0].Data.Stock.Batch.Family != "ExampleFamily" {
		t.Fatal("source changed", rows)
	}
	v2 := c
	v2.Site = origin
	v2.RequestID = uuid.NewString()
	v2.Version = 1
	v2.Info.Generation = "F3"
	if _, err := save(operator(origin), v2); err != nil {
		t.Fatal(err)
	}
	trace, err := o.db.Trace(ctx, batch)
	if err != nil || len(trace.Profiles) != 3 || trace.Profiles[0].Version != 2 || trace.Profiles[1] != change || trace.Profiles[2].Info.Genes != "示例甲" || len(trace.Stays) != 3 {
		t.Fatal(trace, err)
	}
	if replay, err := save(operator(dest), c); err != nil || replay != change {
		t.Fatal(replay, err)
	}
}

func TestFamilyUpgradeAndSpawnLink(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v6.sqlite")
	f := newBroodFixture(t, path)
	if err := f.s.Prepare(false); err != nil {
		t.Fatal(err)
	}
	parent := f.stock("M1", "原始親本", 2)
	f.record("M1", parent, BroodCommand{Action: "tag", Tag: "PROF1", Sex: "F"})
	f.record("M1", "", BroodCommand{Action: "visit", Tag: "PROF1", To: "SP1"})
	e := f.record("SP1", "", BroodCommand{Action: "spawn", Tag: "PROF1", Eggs: broodPtr(100), Father: "公蝦一", Method: "原單"})
	f.record("SP1", "", BroodCommand{Action: "return", Tag: "PROF1"})
	f.record("SP1", "", BroodCommand{Action: "hatch", SpawnID: e.ID, N2: 80})
	child := f.record("SP1", "", BroodCommand{Action: "distribute", SpawnID: e.ID, N5: 50, Family: "原家系", Generation: "F1", Allocations: []BroodAllocation{{Pond: "LR1", Count: 30, Version: broodPtr(0)}, {Pond: "LR2", Count: 20, Version: broodPtr(0)}}})
	if _, err := f.s.db.Exec("DROP VIEW current_batch_profiles; DROP TABLE batch_profiles; PRAGMA user_version=6"); err != nil {
		t.Fatal(err)
	}
	if err := f.s.Close(); err != nil {
		t.Fatal(err)
	}
	o := startOperations(t, path)
	ctx := t.Context()
	trace, err := o.db.Trace(ctx, child.BatchID)
	if err != nil || !trace.FromSpawn || len(trace.Profiles) != 1 || trace.Profiles[0].Info.Mother != "PROF1" || trace.Profiles[0].Info.Family != "原家系" {
		t.Fatal(trace, err)
	}
	c := ProfileChange{Site: "annan", RequestID: uuid.NewString(), Info: trace.Profiles[0].Info, Reason: "補登資料"}
	c.Info.Mother = "OTHER"
	if _, err := o.db.SaveProfile(ctx, operator("annan"), child.BatchID, c); err == nil {
		t.Fatal("source parent was overwritten")
	}
	c.Info = trace.Profiles[0].Info
	c.Info.Genes = "範例"
	if _, err := o.db.SaveProfile(ctx, operator("annan"), child.BatchID, c); err != nil {
		t.Fatal(err)
	}
}
