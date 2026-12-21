package farm

import (
	"errors"
	"path/filepath"
	"slices"
	"testing"

	"github.com/google/uuid"
)

func TestTraceableFeedCorrectionAndAudit(t *testing.T) {
	const site, pond = "hualien", "12A-2"
	o := startOperations(t, ":memory:")
	cmd := func(at string, body Payload) Command { return o.command(site, pond, "", at, body) }
	lot := o.save(cmd("03-01T08:00", stockBody("訂正測試", 200))).BatchID
	first := o.save(cmd("03-02T12:00", dailyGrams(20)))
	original := o.save(cmd("03-08T12:00", dailyGrams(90)))
	o.reject(cmd("03-08T13:00", dailyGrams(25)), ErrConflict)
	revision := cmd("03-02T11:00", dailyGrams(45))
	revision.Supersedes = original.ID
	o.reject(revision, nil) // explanation required
	revision.Note = "核對原始紀錄後訂正日期及重量"
	o.reject(revision, ErrConflict) // occupied slot must not supersede the original
	current := o.events(Filter{Kind: "feed"}).Items
	if len(current) != 2 || current[0].ID != original.ID || current[1].ID != first.ID {
		t.Fatalf("failed correction changed the feed ledger %+v", current)
	}
	revision.At = "2028-03-03T12:00:00+08:00"
	saved := o.save(revision)
	if got := o.save(revision); !got.Duplicate || got.ID != saved.ID {
		t.Fatal("correction retry duplicated writes")
	}
	if p := o.pond(site, pond); p.LatestAt != revision.At {
		t.Fatalf("superseded date still on dashboard: %s", p.LatestAt)
	}
	current = o.events(Filter{Kind: "feed"}).Items
	if len(current) != 2 || current[0].ID != saved.ID || current[0].Supersedes != original.ID || current[0].Note != revision.Note {
		t.Fatal("missing replacement and reason")
	}
	audit := o.events(Filter{Kind: "feed", Audit: true}).Items
	if len(audit) != 3 || audit[0].ID != original.ID || audit[0].ReplacedBy != saved.ID || audit[0].Recorded == audit[0].At {
		t.Fatalf("lost original or effective time %+v", audit)
	}
	assertAmount(t, audit[0].Data.Observation.Feed.Lines[0].Offered, 90)
	d := o.detail(PondQuery{Site: site, Pond: pond})
	assertAmount(t, d.Metrics.OfferedG, 65)
	if d.Metrics.RecordedDays != 2 {
		t.Fatal("superseded rows counted toward feeding")
	}
	twice := cmd("03-04T08:00", dailyGrams(95))
	twice.Supersedes, twice.Note = original.ID, "再更正"
	o.reject(twice, ErrConflict)
	wrong := cmd("03-04T08:10", waterReading(8))
	wrong.Supersedes, wrong.Note = saved.ID, "不能換成水質紀錄"
	o.reject(wrong, ErrConflict)
	// A correction dated earlier than the original may allow earlier closure.
	o.save(o.command(site, pond, lot, "03-04T12:00", harvested(200)))
	o.save(cmd("03-05T12:00", changeStatus("close")))
	old := o.detail(PondQuery{Site: site, Pond: pond, Cycle: d.Current})
	assertAmount(t, old.Metrics.OfferedG, 65)
	o.save(cmd("03-06T12:00", stockBody("新一期", 4)))
	wrong = cmd("03-06T13:00", dailyGrams(8))
	wrong.Supersedes, wrong.Note = saved.ID, "跨期訂正"
	o.reject(wrong, ErrConflict)
}

func TestTraceableOperationsConcurrentWriters(t *testing.T) {
	// Independent handles also cover the old browser tab / second process case.
	path := filepath.Join(t.TempDir(), "field.sqlite")
	one, two := startOperations(t, path), startOperations(t, path)
	const site, pond = "annan", "LR6"
	type result struct {
		saved Saved
		err   error
	}
	together := func(a, b Command) [2]result {
		start := make(chan struct{})
		out := make(chan result, 2)
		launch := func(s *Store, c Command) {
			<-start
			saved, err := s.Apply(t.Context(), operator(site), c)
			out <- result{saved, err}
		}
		go launch(one.db, a)
		go launch(two.db, b)
		close(start)
		return [2]result{<-out, <-out}
	}
	stock := one.command(site, pond, "", "02-20T08:00", stockBody("同時送出", 400))
	replay := together(stock, stock)
	if replay[0].err != nil || replay[1].err != nil || replay[0].saved.Duplicate == replay[1].saved.Duplicate || replay[0].saved.BatchID != replay[1].saved.BatchID {
		t.Fatalf("expected one fresh and one replayed receipt, got %+v", replay)
	}
	lot := replay[0].saved.BatchID
	changed := stock
	changed.Note = "內容不同"
	one.reject(changed, ErrConflict)
	other := operator(site)
	other.Name = "另一位操作員"
	two.rejectAs(other, stock, ErrConflict)
	a := one.command(site, pond, lot, "02-21T11:00", moved("send", 250))
	b := two.command(site, pond, lot, "02-21T11:00", moved("send", 250))
	race := together(a, b)
	var success, stale int
	for _, r := range race {
		switch {
		case r.err == nil && !r.saved.Duplicate:
			success++
		case errors.Is(r.err, ErrConflict):
			stale++
		default:
			t.Fatalf("unexpected concurrent write result %+v", r)
		}
	}
	if success != 1 || stale != 1 {
		t.Fatalf("successful=%d stale=%d", success, stale)
	}
	if got := two.save(stock); !got.Duplicate || got.BatchID != lot {
		t.Fatal("old retry changed after version increment")
	}
	board := one.board()
	if len(board.Shipments) != 1 || board.Revision != 2 || len(board.Batches) != 1 {
		t.Fatalf("double debit or duplicate event %+v", board.Shipments)
	}
	expectHoldings(t, two.pond(site, pond), Holding{lot, "mixed", 150})
}

func TestTraceableSensorAndManualPermissions(t *testing.T) {
	const site, pond = "annan", "D4"
	o := startOperations(t, ":memory:")
	lot := o.save(o.command(site, pond, "", "02-25T08:00", stockBody("感測測試", 60))).BatchID
	cmd := o.command(site, pond, "", "02-26T08:00", waterReading(8))
	sensor := Actor{Name: "測試來源", Role: "sensor", Site: site}
	for _, a := range []Actor{{Name: "檢視", Role: "viewer"}, operator("hualien"), {}, {Role: "operator"}} {
		o.rejectAs(a, cmd, ErrForbidden)
	}
	o.rejectAs(sensor, o.command(site, pond, lot, "02-26T08:00", moved("send", 2)), ErrForbidden)
	multiple := cmd
	multiple.Lab = &LabRecord{Reference: "case-z", Item: "測項", Result: "pending"}
	o.rejectAs(sensor, multiple, nil)
	o.reject(multiple, nil)
	invalid := cmd
	invalid.BatchID = lot
	o.reject(invalid, nil) // water belongs to the physical pond
	invalid = cmd
	invalid.At = "2028-03-18T01:00:00Z"
	o.reject(invalid, nil)
	invalid = cmd
	invalid.ID = "bad-id"
	o.reject(invalid, nil)
	saved, err := o.db.Apply(t.Context(), sensor, cmd)
	if err != nil {
		t.Fatal(err)
	}
	corrected := o.command(site, pond, "", "02-26T08:15", waterReading(8.1))
	corrected.Supersedes, corrected.Note = saved.ID, "人工比對"
	o.rejectAs(sensor, corrected, ErrForbidden)
	o.reject(corrected, ErrConflict)
	events := o.events(Filter{Kind: "water", Audit: true}).Items
	if len(events) != 1 || events[0].Actor != sensor.Name || events[0].Source != "sensor" || events[0].ReplacedBy != "" {
		t.Fatalf("unexpected sensor history %+v", events)
	}
}

func TestTraceableWorkingDaySlots(t *testing.T) {
	const site, pond = "annan", "LR9"
	o := startOperations(t, ":memory:")
	o.save(o.command(site, pond, "", "03-14T00:15", stockBody("跨日投料", 90)))
	meal := func(at, day string, n int) Command {
		mass := 0.1
		count := 250.0
		f := Feed{Day: day, Mode: "meal", Meal: n, Lines: []FeedLine{{Code: "P", Unit: "kg", Offered: &mass}, {Code: "藻", Unit: "mL", Offered: &count}}}
		return o.command(site, pond, "", at, recorded(Observation{Feed: &f}))
	}
	o.reject(meal("03-14T00:20", "2028-03-13", 6), nil)
	overnight := meal("03-15T00:30", "2028-03-14", 6)
	overnight.At = "2028-03-14T16:30:00Z"
	o.save(overnight)
	if today := o.pond(site, pond); today.TodayFeeds != 0 || today.TodayGrams != 0 {
		t.Fatal("previous shift attributed to today")
	}
	o.reject(meal("03-14T22:55", "", 6), ErrConflict)
	o.save(meal("03-15T08:00", "", 6))
	p := o.pond(site, pond)
	if p.TodayFeeds != 1 || p.TodayGrams != 100 {
		t.Fatalf("wrong daily grams or volume counted as mass %+v", p)
	}
	d := o.detail(PondQuery{Site: site, Pond: pond})
	if len(d.Metrics.Feeding) != 2 || !d.Metrics.OtherUnits || d.Metrics.Feeding[0].Date != "2028-03-14" || d.Recent[1].At != "2028-03-15T00:30:00+08:00" {
		t.Fatalf("lost effective or working date %+v", d.Metrics)
	}
	assertAmount(t, d.Metrics.OfferedG, 200)
}

func TestTraceableCoverageOfIncidentJournalAndLab(t *testing.T) {
	const site, pond = "hualien", "6-3"
	o := startOperations(t, ":memory:")
	lot := o.save(o.command(site, pond, "", "02-23T08:00", stockBody("追蹤來源", 5))).BatchID
	second := o.save(o.command(site, pond, "", "02-23T10:00", stockBody("追蹤來源乙", 4))).BatchID
	incident := Journal{Kind: "incident", Text: "水色變化", Action: "現場複查"}
	first := o.save(o.command(site, pond, lot, "02-24T08:00", recorded(Observation{Journal: &incident})))
	if !o.pond(site, pond).Attention {
		t.Fatal("unresolved incident did not surface")
	}
	incident.Result = "已複測"
	replacement := o.command(site, pond, second, "02-24T08:00", recorded(Observation{Journal: &incident}))
	replacement.Supersedes, replacement.Note = first.ID, "補登追蹤結果"
	o.reject(replacement, ErrConflict)
	replacement.BatchID = lot
	o.save(replacement)
	if o.pond(site, pond).Attention {
		t.Fatal("resolved incident is still active")
	}
	journal := recorded(Observation{Journal: &Journal{Kind: "monthly", Text: "月誌摘要"}})
	o.save(o.command(site, pond, "", "02-25T08:00", journal))
	o.reject(o.command(site, pond, "", "02-29T08:00", journal), ErrConflict)
	o.save(o.command(site, pond, "", "03-01T08:00", journal))
	sample := LabRecord{Reference: "test-reference", Item: "示例測項", Result: "pending"}
	submitted := o.save(o.command(site, pond, lot, "03-02T08:00", Payload{Lab: &sample}))
	if waiting := o.events(Filter{Site: site, AwaitingResult: true}).Items; len(waiting) != 1 || waiting[0].ID != submitted.ID {
		t.Fatalf("sent sample is not awaiting: %+v", waiting)
	}
	sample.Result = "negative"
	sample.ReportDate = "2028-03-01"
	result := o.command(site, pond, lot, "03-02T08:00", Payload{Lab: &sample})
	result.Supersedes, result.Note = submitted.ID, "收到檢測報告"
	o.reject(result, nil)
	sample.ReportDate = "2028-03-08"
	o.save(result)
	current := o.events(Filter{Kind: "lab", Batch: lot}).Items
	if len(current) != 1 || current[0].Supersedes != submitted.ID || current[0].Data.Lab.Result != "negative" {
		t.Fatalf("latest lab report not visible %+v", current)
	}
	if waiting := o.events(Filter{Site: site, AwaitingResult: true}).Items; len(waiting) != 0 {
		t.Fatalf("reported sample still awaiting: %+v", waiting)
	}
}

func TestTraceableStablePagingAndFilters(t *testing.T) {
	const site, pond = "hualien", "6-4"
	o := startOperations(t, ":memory:")
	lot := o.save(o.command(site, pond, "", "02-27T06:00", stockBody("大寫 TEST-SOURCE", 30))).BatchID
	var want []string
	for i := range 5 {
		j := Journal{Kind: "operation", Text: "作業"}
		e := o.command(site, pond, lot, "02-29T08:00", recorded(Observation{Journal: &j}))
		e.Note = "巡池"
		if i == 0 {
			e.At = "2028-02-29T00:00:00Z"
		}
		want = append(want, o.save(e).ID)
	}
	o.save(o.command(site, pond, lot, "03-01T00:00", weighed(21, 2, 28)))
	f := Filter{Site: site, Pond: pond, Kind: "journal", Batch: lot, Search: "test-source", From: "2028-02-29", To: "2028-02-29", Limit: 2}
	var got []string
	for range 4 {
		page := o.events(f)
		for _, event := range page.Items {
			got = append(got, event.ID)
		}
		if page.Next == "" {
			break
		}
		f.Before = page.Next
	}
	slices.Reverse(want)
	if !slices.Equal(got, want) {
		t.Fatalf("events lost or repeated at identical timestamps: got %v want %v", got, want)
	}
	if other := o.events(Filter{Site: "annan", Pond: pond, Search: "巡池"}); len(other.Items) != 0 {
		t.Fatal("site filter leaked other site")
	}
	if wrongBatch := o.events(Filter{Batch: uuid.NewString()}); len(wrongBatch.Items) != 0 {
		t.Fatal("unknown batch matched events")
	}
}

func TestTraceableObservationUsesOccupantsAtMeasurement(t *testing.T) {
	const site, origin, target = "annan", "LR4", "LR5"
	o := startOperations(t, ":memory:")
	a := o.save(o.command(site, origin, "", "02-23T09:00", stockBody("先移出的批次", 40))).BatchID
	b := o.save(o.command(site, origin, "", "02-23T10:00", stockBody("留在原缸的批次", 60))).BatchID
	o.save(o.command(site, origin, a, "02-27T11:00", moved("transfer", 40, Allocation{Pond: target, Count: 40})))
	// Back-entry after a transfer is allowed if the batch occupied the pond
	// at the original time. Current occupancy alone cannot answer this.
	prior := o.save(o.command(site, origin, a, "02-25T12:00", weighed(10, 5, 39)))
	o.reject(o.command(site, origin, a, "02-28T12:00", weighed(15, 5, 38)), nil)
	o.reject(o.command(site, target, a, "02-26T11:00", weighed(15, 5, 38)), nil)
	o.save(o.command(site, target, a, "02-28T12:00", weighed(16, 5, 37)))
	o.save(o.command(site, origin, b, "02-28T12:00", weighed(45, 5, 59)))
	history := o.detail(PondQuery{Site: site, Pond: origin}).Metrics.Growth
	if len(history) != 2 || history[0].ID != prior.ID || history[1].BatchID != b || history[1].ADG != nil {
		t.Fatalf("growth mixed across batches %+v", history)
	}
	expectHoldings(t, o.pond(site, origin), Holding{b, "mixed", 60})
	expectHoldings(t, o.pond(site, target), Holding{a, "mixed", 40})
	if byBatch := o.events(Filter{Batch: a, Kind: "sample"}).Items; len(byBatch) != 2 || byBatch[0].Pond != target || byBatch[1].Pond != origin {
		t.Fatalf("lost cross-pond sampling trail %+v", byBatch)
	}
}

func (o *operationTest) trace(lot string) Trace {
	o.t.Helper()
	result, err := o.db.Trace(o.t.Context(), lot)
	if err != nil {
		o.t.Fatal(err)
	}
	return result
}

func TestTraceableBatchStaysPreserveOrderAndMeasurementScope(t *testing.T) {
	const site, origin, target = "annan", "LR4", "LR5"
	o := startOperations(t, ":memory:")
	if _, err := o.db.Trace(t.Context(), uuid.NewString()); err == nil {
		t.Fatal("unknown batch returned a trace")
	}
	a := o.save(o.command(site, origin, "", "02-23T09:00", stockBody("有多次停留的批次", 40))).BatchID
	// These commands share a timestamp. A time-only join would incorrectly
	// attach the first pond-wide sample to the next batch.
	o.save(o.command(site, origin, "", "02-24T08:00", weighed(10, 2, 40)))
	b := o.save(o.command(site, origin, "", "02-24T08:00", stockBody("稍後入池的批次", 20))).BatchID
	o.save(o.command(site, origin, "", "02-24T08:00", weighed(12, 2, 60)))
	wrong := o.save(o.command(site, origin, a, "02-25T07:00", weighed(990, 10, 40)))
	edit := o.command(site, origin, a, "02-25T07:00", weighed(75, 10, 40))
	edit.Supersedes, edit.Note = wrong.ID, "更正抄錄重量"
	o.save(edit)
	o.save(o.command(site, origin, b, "02-25T08:00", weighed(90, 10, 20)))
	count := 20
	o.save(o.command(site, origin, b, "02-26T06:00", recorded(Observation{Sample: &Sample{EstimatedCount: &count}})))
	movedAll := o.save(o.command(site, origin, a, "02-26T08:00", moved("transfer", 40, Allocation{Pond: target, Count: 40})))
	o.save(o.command(site, origin, "", "02-26T08:00", weighed(11, 1, 20)))
	o.save(o.command(site, target, a, "02-27T11:00", weighed(32, 4, 39)))
	first, second := o.trace(a), o.trace(b)
	if len(first.Stays) != 2 || len(first.Legs) != 3 || first.Survival != nil || first.SurvivalReason == "" {
		t.Fatalf("unexpected batch path %+v", first)
	}
	before, after := first.Stays[0], first.Stays[1]
	if before.Pond != origin || before.Count != 0 || after.Pond != target || after.Count != 40 || before.CycleID == after.CycleID || before.Last != after.First {
		t.Fatalf("invalid stay boundaries %+v", first.Stays)
	}
	debit, credit := first.Legs[1], first.Legs[2]
	if debit.EventID != movedAll.ID || credit.EventID != movedAll.ID || debit.Delta != -40 || credit.Delta != 40 || debit.CycleID != before.CycleID || credit.CycleID != after.CycleID {
		t.Fatalf("movement disconnected from signed legs %+v", first.Legs)
	}
	assertSamples := func(stay Stay, weights []float64, scopes []string) {
		t.Helper()
		if len(stay.Samples) != len(weights) {
			t.Fatalf("unexpected observations at %s: %+v", stay.Pond, stay.Samples)
		}
		for i, sample := range stay.Samples {
			if sample.WeightG != weights[i] || sample.Scope != scopes[i] || sample.Sex != "mixed" {
				t.Fatalf("wrong sample %d on %s: %+v", i, stay.Pond, sample)
			}
		}
	}
	assertSamples(before, []float64{5, 6, 7.5}, []string{"pond", "pond", "batch"})
	assertSamples(after, []float64{8}, []string{"batch"})
	if len(second.Stays) != 1 || second.Stays[0].Count != 20 || second.Stays[0].CycleID != before.CycleID {
		t.Fatalf("missing second lot %+v", second)
	}
	assertSamples(second.Stays[0], []float64{6, 9, 11}, []string{"pond", "batch", "pond"})
}

func TestTraceableNurseryUsesDispatchRatherThanReceipt(t *testing.T) {
	const source, target = "annan", "hualien"
	o := startOperations(t, ":memory:")
	opening := stockBody("出苗分缸", 100)
	opening.Stock.Batch.N5 = 100
	opening.Stock.Batch.Stage = "N5"
	lot := o.save(o.command(source, "LR9", "", "02-21T08:00", opening)).BatchID
	o.save(o.command(source, "LR9", lot, "02-26T07:00", moved("retain", 20,
		Allocation{Pond: "NR2-4", Count: 12}, Allocation{Pond: "NR2-5", Count: 8})))
	if interim := o.trace(lot); interim.Sent != nil || interim.Survival != nil || interim.SurvivalReason == "" {
		t.Fatalf("missing dispatch became a zero %+v", interim)
	}
	loss := o.command(source, "LR9", lot, "02-26T08:00", moved("loss", 20))
	loss.Note = "合成測試"
	o.save(loss)
	shipment := o.save(o.command(source, "LR9", lot, "02-26T10:00", moved("send", 60)))
	receipt := Receipt{ShipmentID: shipment.ID, Received: 57, Basis: "counted", Explanation: "測試差額", Destinations: []Allocation{{Pond: "12D-1", Count: 34}, {Pond: "12D-2", Count: 23}}}
	o.save(o.command(target, "12D-1", "", "02-26T14:00", Payload{Receive: &receipt}))
	o.save(o.command(source, "LR9", "", "02-27T11:00", changeStatus("close")))
	o.save(o.command(source, "LR9", "", "02-27T12:00", stockBody("不同期的批次", 25)))
	o.save(o.command(source, "LR9", "", "02-27T13:00", weighed(20, 4, 22)))
	trace := o.trace(lot)
	if trace.Retained == nil || *trace.Retained != 20 || trace.Sent == nil || *trace.Sent != 60 || trace.SurvivalReason != "" {
		t.Fatalf("invalid nursery counts %+v", trace)
	}
	assertAmount(t, trace.Survival, 80)
	if len(trace.Stays) != 5 || trace.Stays[0].Count != 0 || len(trace.Stays[0].Samples) != 0 {
		t.Fatalf("reused pond leaked into old trace %+v", trace.Stays)
	}
	balance := 0
	for _, leg := range trace.Legs {
		balance += leg.Delta
	}
	if balance != 77 {
		t.Fatalf("expected 20 retained + 57 received, got %d", balance)
	}
	// The return trip from Hualien is not another outbound delivery from Annan.
	o.save(o.command(target, "12D-2", lot, "02-28T09:00", moved("send", 3)))
	returned := o.trace(lot)
	assertAmount(t, returned.Survival, 80)
}

// All of these movements stay below the N5 ceiling. A range check alone
// cannot detect the same animals being counted for a second time.
func TestTraceableNurseryKeepsMovementsButWithholdsAmbiguousRates(t *testing.T) {
	const site = "annan"
	start := func(t *testing.T) (*operationTest, string, string) {
		t.Helper()
		o := startOperations(t, ":memory:")
		body := stockBody("分流測試", 100)
		body.Stock.Batch.N5 = 100
		body.Stock.Batch.Stage = "N5"
		lot := o.save(o.command(site, "LR1", "", "02-21T08:00", body)).BatchID
		o.save(o.command(site, "LR1", lot, "02-26T08:00", moved("retain", 20, Allocation{Pond: "NR2-4", Count: 20})))
		sent := o.save(o.command(site, "LR1", lot, "02-26T10:00", moved("send", 50)))
		assertAmount(t, o.trace(lot).Survival, 70)
		return o, lot, sent.ID
	}
	assertAmbiguous := func(t *testing.T, trace Trace, retained, sent int) {
		t.Helper()
		if trace.Survival != nil || trace.SurvivalReason == "" || trace.Retained == nil || *trace.Retained != retained || trace.Sent == nil || *trace.Sent != sent {
			t.Fatalf("expected gross movement counts and no inferred ratio: %+v", trace)
		}
	}

	t.Run("retained-then-sent", func(t *testing.T) {
		o, lot, _ := start(t)
		o.save(o.command(site, "NR2-4", lot, "02-27T08:00", moved("send", 10)))
		assertAmbiguous(t, o.trace(lot), 20, 60)
	})
	t.Run("redistribution-and-sex-separation", func(t *testing.T) {
		o, lot, _ := start(t)
		o.save(o.command(site, "NR2-4", lot, "02-27T08:00", moved("transfer", 15, Allocation{Pond: "NR2-5", Count: 15})))
		target := o.pond(site, "NR2-5")
		o.save(o.command(site, target.Code, lot, "02-28T07:00", moved("separate", 15,
			Allocation{Pond: target.Code, Count: 10, Sex: "female", Version: target.Version},
			Allocation{Pond: target.Code, Count: 5, Sex: "male", Version: target.Version})))
		assertAmount(t, o.trace(lot).Survival, 70)
		repeat := o.command(site, target.Code, lot, "02-28T08:00", moved("retain", 3, Allocation{Pond: "MT1-1", Count: 3}))
		repeat.Sex = "female"
		o.save(repeat)
		assertAmbiguous(t, o.trace(lot), 23, 50)
	})
	t.Run("mixed-stock", func(t *testing.T) {
		o, lot, _ := start(t)
		dst := o.pond(site, "NR2-4")
		o.save(o.command(site, "LR1", lot, "02-27T08:00", moved("transfer", 10, Allocation{Pond: dst.Code, Count: 10, Version: dst.Version})))
		assertAmbiguous(t, o.trace(lot), 20, 50)
	})
	t.Run("empty-group-has-no-carried-over-classification", func(t *testing.T) {
		o, lot, _ := start(t)
		o.save(o.command(site, "NR2-4", lot, "02-27T08:00", moved("transfer", 20, Allocation{Pond: "NR2-5", Count: 20})))
		dst := o.pond(site, "NR2-4")
		o.save(o.command(site, "LR1", lot, "02-28T08:00", moved("transfer", 5, Allocation{Pond: dst.Code, Count: 5, Version: dst.Version})))
		o.save(o.command(site, dst.Code, lot, "02-28T09:00", moved("send", 5)))
		assertAmount(t, o.trace(lot).Survival, 75)
	})
	t.Run("returned-then-sent-again", func(t *testing.T) {
		o, lot, outbound := start(t)
		incoming := Receipt{ShipmentID: outbound, Received: 50, Basis: "counted", Destinations: []Allocation{{Pond: "12A-1", Count: 50}}}
		o.save(o.command("hualien", "12A-1", "", "02-26T15:00", Payload{Receive: &incoming}))
		returning := o.save(o.command("hualien", "12A-1", lot, "02-27T08:00", moved("send", 10)))
		back := Receipt{ShipmentID: returning.ID, Received: 10, Basis: "counted", Destinations: []Allocation{{Pond: "NR2-5", Count: 10}}}
		o.save(o.command(site, "NR2-5", "", "02-27T15:00", Payload{Receive: &back}))
		assertAmount(t, o.trace(lot).Survival, 70)
		o.save(o.command(site, "NR2-5", lot, "02-28T08:00", moved("send", 5)))
		assertAmbiguous(t, o.trace(lot), 20, 55)
	})
}
