package farm

import (
	"encoding/json"
	"errors"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
)

// Exercise the public commands and projections against an empty field database.
// No test depends on a pre-populated demo batch or a real clock.
type operationTest struct {
	t  *testing.T
	db *Store
}

func startOperations(t *testing.T, path string) *operationTest {
	t.Helper()
	db, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := db.Close(); err != nil {
			t.Error(err)
		}
	})
	db.now = func() time.Time { return time.Date(2028, 3, 15, 17, 0, 0, 0, taipei) }
	if err := db.Prepare(false); err != nil {
		t.Fatal(err)
	}
	return &operationTest{t, db}
}

func operator(site string) Actor { return Actor{Name: "test-" + site, Role: "operator", Site: site} }

func (o *operationTest) command(site, pond, batch, local string, body Payload) Command {
	o.t.Helper()
	e := Entry{ID: uuid.NewString(), Site: site, Pond: pond, BatchID: batch, At: "2028-" + local + ":00+08:00"}
	if err := o.db.db.QueryRow("SELECT version,cycle_id FROM ponds WHERE site=? AND code=?", site, pond).Scan(&e.Version, &e.CycleID); err != nil {
		o.t.Fatal(err)
	}
	return Command{Entry: e, Payload: body}
}

func (o *operationTest) save(cmd Command) Saved {
	o.t.Helper()
	got, err := o.db.Apply(o.t.Context(), operator(cmd.Site), cmd)
	if err != nil || got.ID != cmd.ID || got.Summary == "" {
		o.t.Fatalf("save event %+v: %+v, %v", cmd.Entry, got, err)
	}
	return got
}

func (o *operationTest) board() Board {
	o.t.Helper()
	board, err := o.db.Board(o.t.Context())
	if err != nil {
		o.t.Fatal(err)
	}
	return board
}

func (o *operationTest) pond(site, code string) Pond {
	o.t.Helper()
	for _, p := range o.board().Ponds {
		if p.Site == site && p.Code == code {
			return p
		}
	}
	o.t.Fatalf("missing pond %s/%s", site, code)
	return Pond{}
}

func (o *operationTest) events(f Filter) Page {
	o.t.Helper()
	p, err := o.db.Events(o.t.Context(), f)
	if err != nil {
		o.t.Fatal(err)
	}
	return p
}

func (o *operationTest) detail(q PondQuery) Detail {
	o.t.Helper()
	d, err := o.db.Detail(o.t.Context(), q)
	if err != nil {
		o.t.Fatal(err)
	}
	return d
}

// Detect leaked writes even when a failed multi-pond allocation would leave
// the same net inventory. The visible state is asserted separately.
func (o *operationTest) ledger() [11]int {
	o.t.Helper()
	var n [11]int
	err := o.db.db.QueryRow(`SELECT
        (SELECT COUNT(*) FROM events),(SELECT COUNT(*) FROM event_ponds),
        (SELECT COUNT(*) FROM legs),(SELECT COALESCE(SUM(ABS(delta)),0) FROM legs),
        (SELECT COUNT(*) FROM cycles),(SELECT COUNT(*) FROM cycles WHERE closed_at IS NOT NULL),
        (SELECT COUNT(*) FROM shipments),(SELECT COUNT(*) FROM shipments WHERE received IS NOT NULL),
        (SELECT COUNT(*) FROM batches),(SELECT SUM(version) FROM ponds),
        (SELECT COUNT(*) FROM events WHERE replaced_by<>'')`).
		Scan(&n[0], &n[1], &n[2], &n[3], &n[4], &n[5], &n[6], &n[7], &n[8], &n[9], &n[10])
	if err != nil {
		o.t.Fatal(err)
	}
	return n
}

func (o *operationTest) rejectAs(a Actor, cmd Command, want error) {
	o.t.Helper()
	before := o.ledger()
	_, err := o.db.Apply(o.t.Context(), a, cmd)
	if err == nil || want != nil && !errors.Is(err, want) {
		o.t.Fatalf("expected rejection (%v) for %+v, got %v", want, cmd.Entry, err)
	}
	if after := o.ledger(); after != before {
		o.t.Fatalf("failed write changed state %v -> %v", before, after)
	}
}

func (o *operationTest) reject(cmd Command, want error) {
	o.t.Helper()
	o.rejectAs(operator(cmd.Site), cmd, want)
}

func stockBody(name string, count int) Payload {
	return Payload{Stock: &Stocking{Batch: Batch{Name: name, Family: "ExampleFamily", Stage: "PL12"}, Count: count, Basis: "counted"}}
}
func moved(kind string, count int, dest ...Allocation) Payload {
	return Payload{Move: &Movement{Reason: kind, Basis: "counted", Count: count, Destinations: dest}}
}
func harvested(n int) Payload {
	return Payload{Harvest: &Harvest{Count: n, MeanWeightG: 12.5, Destination: "測試去向", Purpose: "food"}}
}
func changeStatus(action string) Payload {
	return Payload{Lifecycle: &Lifecycle{Action: action, Reason: "測試用途"}}
}
func recorded(data Observation) Payload { return Payload{Observation: &data} }
func weighed(grams float64, n, estimate int) Payload {
	return recorded(Observation{Sample: &Sample{TotalWeightG: &grams, SampleCount: &n, EstimatedCount: &estimate}})
}
func waterReading(ph float64) Payload {
	return recorded(Observation{Water: &Water{Kind: "routine", PH: &ph}})
}
func dailyGrams(g float64) Payload {
	return recorded(Observation{Feed: &Feed{Mode: "daily", Lines: []FeedLine{{Code: "0", Unit: "g", Offered: &g}}}})
}
func expectHoldings(t *testing.T, p Pond, want ...Holding) {
	t.Helper()
	if len(p.Holdings) != len(want) {
		t.Fatalf("%s has %v, want %v", p.Code, p.Holdings, want)
	}
	for _, h := range want {
		if !slices.Contains(p.Holdings, h) {
			t.Fatalf("%s has %v, missing %v", p.Code, p.Holdings, h)
		}
	}
}

func TestOperationsSplitMergeSeparationLoss(t *testing.T) {
	const site = "annan"
	o := startOperations(t, ":memory:")
	a := o.save(o.command(site, "LR1", "", "02-25T08:00", stockBody("批 A", 100))).BatchID
	b := o.save(o.command(site, "LR2", "", "02-25T08:00", stockBody("批 B", 70))).BatchID
	if a == b || a == "" || b == "" {
		t.Fatal("stocking did not assign distinct IDs")
	}
	original := o.pond(site, "LR2")
	split := o.save(o.command(site, "LR1", a, "02-26T08:00", moved("retain", 80,
		Allocation{Pond: "LR2", Version: original.Version, Count: 45}, Allocation{Pond: "LR3", Count: 35})))
	expectHoldings(t, o.pond(site, "LR1"), Holding{a, "mixed", 20})
	expectHoldings(t, o.pond(site, "LR2"), Holding{a, "mixed", 45}, Holding{b, "mixed", 70})
	expectHoldings(t, o.pond(site, "LR3"), Holding{a, "mixed", 35})
	for _, code := range []string{"LR1", "LR2", "LR3"} {
		log := o.events(Filter{Site: site, Pond: code, Kind: "move", Batch: a})
		if len(log.Items) != 1 || log.Items[0].ID != split.ID {
			t.Fatalf("split not visible in %s: %+v", code, log)
		}
	}
	match := o.events(Filter{Site: site, Pond: "LR2", Cycle: original.CycleID, Kind: "move"})
	mismatch := o.events(Filter{Site: site, Pond: "LR3", Cycle: original.CycleID, Kind: "move"})
	if len(match.Items) != 1 || len(mismatch.Items) != 0 {
		t.Fatal("a single allocation matched the wrong pond/cycle pair")
	}
	second := o.pond(site, "LR2")
	if second.CycleID != original.CycleID || second.Version != original.Version+1 {
		t.Fatal("mixing batches must not replace the occupied cycle")
	}
	o.save(o.command(site, "LR3", a, "02-27T08:00", moved("transfer", 35, Allocation{Pond: "LR2", Count: 35, Version: second.Version})))
	expectHoldings(t, o.pond(site, "LR3"))
	merged := o.pond(site, "LR2")
	expectHoldings(t, merged, Holding{a, "mixed", 80}, Holding{b, "mixed", 70})

	// The first destination has already created a new cycle when the second
	// destination is found to be stale. Everything must be rolled back.
	first := Allocation{Pond: "LR4", Count: 10}
	stale := Allocation{Pond: "LR2", Count: 5, Version: second.Version}
	o.reject(o.command(site, "LR1", a, "02-27T09:00", moved("transfer", 15, first, stale)), ErrConflict)
	for _, invalid := range []Payload{
		moved("transfer", 12, first),
		moved("transfer", 20, first, first),
		moved("transfer", 10, Allocation{Pond: "LR1", Count: 10, Version: 2}),
		moved("transfer", 21, Allocation{Pond: "LR4", Count: 21}),
		moved("send", 10, first),
		moved("loss", 1),
	} {
		o.reject(o.command(site, "LR1", a, "02-27T10:00", invalid), nil)
	}
	if p := o.pond(site, "LR4"); p.Status != "empty" || p.CycleID != "" || p.Version != 0 {
		t.Fatalf("leaked destination %+v", p)
	}
	expectHoldings(t, o.pond(site, "LR1"), Holding{a, "mixed", 20})
	o.reject(o.command(site, "LR1", b, "02-27T11:00", harvested(1)), nil)
	o.save(o.command(site, "LR2", a, "02-28T08:00", moved("separate", 80,
		Allocation{Pond: "LR2", Count: 35, Sex: "male", Version: merged.Version},
		Allocation{Pond: "LR2", Count: 45, Sex: "female", Version: merged.Version})))
	invalid := o.command(site, "LR2", a, "02-28T09:00", moved("transfer", 5, Allocation{Pond: "LR4", Count: 5, Sex: "male"}))
	invalid.Sex = "female"
	o.reject(invalid, nil)
	loss := o.command(site, "LR2", b, "02-28T10:00", moved("loss", 10))
	loss.Note = "測試盤點減損"
	o.save(loss)
	expectHoldings(t, o.pond(site, "LR2"), Holding{a, "male", 35}, Holding{a, "female", 45}, Holding{b, "mixed", 60})
	byBatch := o.events(Filter{Batch: b})
	if len(byBatch.Items) != 2 || byBatch.Items[0].ID != loss.ID || byBatch.Items[0].Note != loss.Note {
		t.Fatalf("loss crossed batch boundary %+v", byBatch)
	}
}

func TestOperationsDispatchReceiptAndDiscrepancy(t *testing.T) {
	const source = "annan"
	const target = "hualien"
	o := startOperations(t, ":memory:")
	lot := o.save(o.command(source, "LR5", "", "02-24T08:00", stockBody("交接批", 200))).BatchID
	sent := o.save(o.command(source, "LR5", lot, "02-27T08:00", moved("send", 100)))
	expectHoldings(t, o.pond(source, "LR5"), Holding{lot, "mixed", 100})
	pending := o.board().Shipments
	if len(pending) != 1 || pending[0].ID != sent.ID || pending[0].Received != nil || pending[0].Receipt != nil || pending[0].Target != target {
		t.Fatalf("shipment did not remain pending %+v", pending)
	}
	r := Receipt{ShipmentID: sent.ID, Received: 96, Basis: "counted", Destinations: []Allocation{{Pond: "12E-1", Count: 40}, {Pond: "12E-2", Count: 56}}}
	arrival := o.command(target, "12E-1", "", "02-27T13:00", Payload{Receive: &r})
	o.reject(arrival, nil) // mismatch needs an explanation
	r.Explanation = "兩場實際計數差異待核"
	o.reject(o.command(source, "LR5", "", "02-27T12:00", Payload{Receive: &r}), nil)
	o.reject(o.command(target, "12E-1", "", "02-27T07:00", Payload{Receive: &r}), nil)
	o.reject(o.command(target, "12E-2", "", "02-27T12:00", Payload{Receive: &r}), nil)
	r.Destinations[1].Count = 55
	o.reject(arrival, nil)
	r.Destinations[1].Count = 56
	if !reflect.DeepEqual(pending, o.board().Shipments) {
		t.Fatal("failed receipt changed the pending shipment")
	}
	received := o.save(arrival)
	if received.BatchID != lot {
		t.Fatal("receipt must preserve original batch")
	}
	if retry := o.save(arrival); !retry.Duplicate || retry.ID != received.ID {
		t.Fatal("retry duplicated receipt")
	}
	o.reject(o.command(target, "12E-1", "", "02-27T13:05", Payload{Receive: &r}), ErrConflict)
	expectHoldings(t, o.pond(target, "12E-1"), Holding{lot, "mixed", 40})
	expectHoldings(t, o.pond(target, "12E-2"), Holding{lot, "mixed", 56})
	filed := o.board().Shipments[0]
	if filed.Received == nil || *filed.Received != 96 || filed.Sent != 100 || filed.Explanation != r.Explanation || filed.Receiver != operator(target).Name || filed.Sender != operator(source).Name || !reflect.DeepEqual(filed.Receipt, &r) {
		t.Fatalf("receipt lost original dispatch, allocation or actors %+v", filed)
	}
	o.reject(o.command(target, "12E-1", lot, "02-27T14:00", moved("retain", 1, Allocation{Pond: "12C-1", Count: 1})), nil)
	logs := o.events(Filter{Batch: lot})
	if len(logs.Items) != 3 || logs.Items[0].ID != received.ID || logs.Items[1].ID != sent.ID {
		t.Fatalf("missing cross-site trail %+v", logs)
	}
	secondCycle := o.pond(target, "12E-2").CycleID
	byCycle := o.events(Filter{Cycle: secondCycle})
	if len(byCycle.Items) != 1 || byCycle.Items[0].ID != received.ID {
		t.Fatal("receipt not linked to second destination")
	}
}

func TestOperationsHoldingArchiveAndReopen(t *testing.T) {
	const site, pond = "hualien", "12D-1"
	o := startOperations(t, ":memory:")
	cmd := func(at string, p Payload) Command { return o.command(site, pond, "", at, p) }
	o.save(cmd("02-23T11:00", changeStatus("disable")))
	o.reject(cmd("02-23T10:00", changeStatus("enable")), nil)
	o.reject(cmd("02-23T12:00", stockBody("應回滾", 10)), nil)
	o.save(cmd("02-23T13:00", changeStatus("enable")))
	if o.pond(site, pond).Status != "empty" {
		t.Fatal("re-enabling must leave the pond empty")
	}
	lot := o.save(cmd("02-24T08:00", stockBody("第一期", 100))).BatchID
	cycle := o.pond(site, pond).CycleID
	o.reject(cmd("02-24T07:00", waterReading(8)), nil)
	o.reject(cmd("02-24T09:00", changeStatus("close")), nil)
	o.reject(o.command(site, pond, lot, "02-24T10:00", changeStatus("hold")), nil)
	o.save(o.command(site, pond, lot, "02-25T09:00", weighed(100, 10, 100)))
	o.reject(cmd("02-25T08:00", changeStatus("hold")), nil)
	o.reject(o.command(site, pond, lot, "02-25T08:00", harvested(100)), nil)
	o.save(cmd("02-26T08:00", changeStatus("hold")))
	o.reject(cmd("02-26T09:00", dailyGrams(1)), nil)
	o.reject(cmd("02-26T09:00", weighed(50, 2, 80)), nil)
	o.save(cmd("02-26T09:00", waterReading(7.9)))
	o.save(cmd("02-27T08:00", changeStatus("resume")))
	o.reject(cmd("02-26T09:30", dailyGrams(10)), nil)
	o.save(cmd("02-27T09:00", dailyGrams(125)))
	partial := o.save(o.command(site, pond, lot, "02-28T08:00", harvested(15)))
	p := o.pond(site, pond)
	expectHoldings(t, p, Holding{lot, "mixed", 85})
	if p.Status != "active" || p.CycleID != cycle {
		t.Fatal("partial harvest ended the cycle")
	}
	o.save(o.command(site, pond, lot, "03-01T09:00", weighed(120, 10, 85)))
	d := o.detail(PondQuery{Site: site, Pond: pond, Month: "2028-03"})
	if d.Metrics.FCR != nil || !strings.Contains(d.Metrics.FCRReason, "存量異動") || len(d.Metrics.Growth) != 1 || !d.Metrics.Growth[0].StockChanged {
		t.Fatalf("harvest not reflected in metrics %+v", d.Metrics)
	}
	assertAmount(t, d.Metrics.LatestADG, 0.4)
	o.save(o.command(site, pond, lot, "03-02T08:00", harvested(85)))
	o.reject(cmd("03-01T19:00", changeStatus("close")), nil)
	closeCmd := cmd("03-02T09:00", changeStatus("close"))
	o.save(closeCmd)
	if p := o.pond(site, pond); p.Status != "empty" || p.CycleID != "" || p.Water != nil || p.Sample != nil {
		t.Fatalf("previous cycle leaked %+v", p)
	}
	o.reject(cmd("03-02T09:10", waterReading(8)), nil)
	var raw string
	if err := o.db.db.QueryRow("SELECT snapshot FROM cycles WHERE id=?", cycle).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	var snapshot struct {
		Entries  []string
		ClosedBy string
	}
	if err := json.Unmarshal([]byte(raw), &snapshot); err != nil || !slices.Contains(snapshot.Entries, partial.ID) || snapshot.ClosedBy != operator(site).Name {
		t.Fatalf("incomplete archive: %v", err)
	}
	o.save(cmd("03-02T10:00", stockBody("第二期", 20)))
	stale := cmd("03-02T11:00", waterReading(8))
	stale.CycleID = cycle
	o.reject(stale, ErrConflict)
	o.reject(o.command(site, pond, lot, "03-02T11:00", weighed(70, 2, 20)), nil)
	now := o.detail(PondQuery{Site: site, Pond: pond})
	if len(now.Cycles) != 2 || now.Current == cycle || len(now.Water) != 0 || len(now.Metrics.Feeding) != 0 || len(now.Metrics.Growth) != 0 {
		t.Fatalf("new cycle inherited data %+v", now)
	}
	old := o.detail(PondQuery{Site: site, Pond: pond, Cycle: cycle})
	if old.Current != cycle || len(old.Water) != 1 || len(old.Metrics.Growth) != 2 || old.Cycles[1].ClosedAt != closeCmd.At {
		t.Fatalf("archived cycle not readable %+v", old)
	}
	if _, err := o.db.Detail(t.Context(), PondQuery{Site: site, Pond: "12D-2", Cycle: cycle}); err == nil {
		t.Fatal("wrong pond was allowed to access another pond's cycle")
	}
}

func TestOperationsZeroReceiptBelongsOnlyToShipment(t *testing.T) {
	const source, target = "annan", "hualien"
	o := startOperations(t, ":memory:")
	lot := o.save(o.command(source, "LR1", "", "02-25T09:00", stockBody("零收貨測試", 50))).BatchID
	o.save(o.command(target, "12B-2", "", "02-25T09:00", stockBody("不同批次", 7)))
	sent := o.save(o.command(source, "LR1", lot, "02-26T11:00", moved("send", 35)))
	r := Receipt{ShipmentID: sent.ID, Received: 0, Destinations: []Allocation{}, Basis: "counted"}
	cmd := Command{Entry: Entry{ID: uuid.NewString(), Site: target, At: "2028-02-26T14:00:00+08:00"}, Payload: Payload{Receive: &r}}
	o.reject(cmd, nil)
	r.Explanation = "未收到，待核對物流"
	invalid := cmd
	invalid.Site = source
	o.reject(invalid, nil)
	o.reject(o.command(target, "12B-2", "", "02-26T14:00", Payload{Receive: &r}), nil)
	invalid = cmd
	invalid.Version = 1
	o.reject(invalid, nil)
	r.Destinations = []Allocation{{Pond: "12B-1", Count: 1}}
	o.reject(cmd, nil)
	r.Destinations = []Allocation{}
	before := o.board()
	saved := o.save(cmd)
	if got := o.save(cmd); !got.Duplicate || got.ID != saved.ID {
		t.Fatal("duplicate zero receipt changed the shipment")
	}
	if saved.BatchID != lot {
		t.Fatal("receipt lost shipment batch")
	}
	repeat := cmd
	repeat.ID = uuid.NewString()
	o.reject(repeat, ErrConflict)
	after := o.board()
	if !reflect.DeepEqual(before.Ponds, after.Ponds) || !reflect.DeepEqual(before.Batches, after.Batches) {
		t.Fatal("zero receipt changed a pond, cycle or batch")
	}
	if len(after.Shipments) != 1 {
		t.Fatal("unexpected shipment count")
	}
	shipment := after.Shipments[0]
	if shipment.Received == nil || *shipment.Received != 0 || shipment.Sent != 35 || shipment.Receipt == nil || len(shipment.Receipt.Destinations) != 0 || shipment.Receiver != operator(target).Name || shipment.Explanation != r.Explanation {
		t.Fatalf("zero receipt became unconfirmed %+v", shipment)
	}
	history := o.events(Filter{Site: target, Batch: lot, Kind: "receive"}).Items
	if len(history) != 1 || history[0].ID != saved.ID || history[0].Pond != "" || history[0].CycleID != "" || history[0].Data.Receive.Received != 0 {
		t.Fatalf("expected shipment-only receipt, got %+v", history)
	}
	var linked int
	if err := o.db.db.QueryRow("SELECT COUNT(*) FROM event_ponds WHERE event_id=?", saved.ID).Scan(&linked); err != nil || linked != 0 {
		t.Fatalf("receipt attached to a pond: %d, %v", linked, err)
	}
	expectHoldings(t, o.pond(source, "LR1"), Holding{lot, "mixed", 15})
}
