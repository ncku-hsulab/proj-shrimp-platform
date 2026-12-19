package farm

import (
	"errors"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/google/uuid"
)

const sheetTime = "2028-03-12T08:00:00+08:00"

func testSheet(site, kind string, ponds ...string) PaperIssue {
	x := PaperIssue{ID: uuid.NewString(), Site: site, Kind: kind, Date: sheetTime[:10]}
	for _, code := range ponds {
		x.Rows = append(x.Rows, PaperTarget{Pond: code})
	}
	return x
}

func (o *operationTest) issue(x PaperIssue) PaperForm {
	o.t.Helper()
	f, err := o.db.IssuePaper(o.t.Context(), operator(x.Site), x)
	if err != nil || len(f.Rows) != len(x.Rows) || f.ID != x.ID {
		o.t.Fatalf("issue paper: %+v %v", f, err)
	}
	return f
}

func (o *operationTest) submit(f PaperForm, x PaperSubmit) PaperForm {
	o.t.Helper()
	current, err := o.db.SubmitPaper(o.t.Context(), operator(f.Site), f.ID, x)
	if err != nil || current.ID != f.ID {
		o.t.Fatalf("submit paper: %+v %v", current, err)
	}
	return current
}

func (o *operationTest) rejectPaper(f PaperForm, x PaperSubmit, reason error) {
	o.t.Helper()
	before := o.ledger()
	_, err := o.db.SubmitPaper(o.t.Context(), operator(f.Site), f.ID, x)
	if err == nil || reason != nil && !errors.Is(err, reason) {
		o.t.Fatalf("expected rejection %v, got %v", reason, err)
	}
	current, err := o.db.Paper(o.t.Context(), operator(f.Site), f.ID)
	if err != nil || !reflect.DeepEqual(current, f) || before != o.ledger() {
		o.t.Fatalf("failed submission changed rows, time or inventory: %+v %v", current, err)
	}
}

func TestPaperUpgradePartialEntryAndReprint(t *testing.T) {
	ctx := t.Context()
	path := filepath.Join(t.TempDir(), "paper.sqlite")
	old := startOperations(t, path)
	for _, pond := range []string{"LR1", "LR2"} {
		old.save(old.command("annan", pond, "", "03-01T08:00", stockBody(pond, 40)))
	}
	if _, err := old.db.db.Exec("DROP TABLE paper_rows; DROP TABLE paper_forms; PRAGMA user_version=3"); err != nil {
		t.Fatal(err)
	}
	if err := old.db.Close(); err != nil {
		t.Fatal(err)
	}
	o := startOperations(t, path)
	issue := testSheet("annan", "water", "LR1", "LR2")
	f := o.issue(issue)
	if f.Rows[0].CycleID != o.pond("annan", "LR1").CycleID || f.IssuedBy != "test-annan" || f.At != "" {
		t.Fatalf("invalid snapshot %+v", f)
	}
	first := PaperReading{Index: 0, Version: 1, PH: number(0.), Temperature: number(25.3)}
	second := PaperReading{Index: 1, Version: 1, Oxygen: number(0.), Salinity: number(20.), Note: "第二池"}
	x := PaperSubmit{At: sheetTime, Confirmed: true, Rows: []PaperReading{second}}
	f = o.submit(f, x)
	if f.At != sheetTime || f.Rows[0].EntryID != "" || f.Rows[1].EntryID == "" || !reflect.DeepEqual(*f.Rows[1].Reading, second) {
		t.Fatalf("partial submit %+v", f)
	}
	wrong := second
	wrong.Oxygen = number(1.)
	o.rejectPaper(f, PaperSubmit{At: sheetTime, Confirmed: true, Rows: []PaperReading{first, wrong}}, ErrConflict)
	o.rejectPaper(f, PaperSubmit{At: "2028-03-12T08:01:00+08:00", Confirmed: true, Rows: []PaperReading{first}}, ErrConflict)
	admin := Actor{Name: "交班人", Role: "admin"}
	second.Version++
	x.Rows = []PaperReading{second, first}
	x.At = "2028-03-12T00:00:00Z"
	done, err := o.db.SubmitPaper(ctx, admin, f.ID, x)
	if err != nil || done.Rows[0].EnteredBy != admin.Name || !reflect.DeepEqual(done.Rows[1], f.Rows[1]) {
		t.Fatalf("handover lost first author: %+v %v", done, err)
	}
	if replay := o.submit(f, x); !reflect.DeepEqual(replay, done) {
		t.Fatal("duplicate changed the original receipt")
	}
	ledger := o.events(Filter{Search: f.ID})
	if len(ledger.Items) != 2 {
		t.Fatal(ledger)
	}
	for _, event := range ledger.Items {
		if event.PaperID != f.ID || event.PaperIndex == nil || event.ID != done.Rows[*event.PaperIndex].EntryID || event.Data.Observation.Water.Kind != "routine" {
			t.Fatalf("missing indexed provenance %+v", event)
		}
	}
	issue.Rows[0], issue.Rows[1] = issue.Rows[1], issue.Rows[0]
	if _, err = o.db.IssuePaper(ctx, operator("annan"), issue); !errors.Is(err, ErrConflict) {
		t.Fatalf("row rebinding: %v", err)
	}
	issue.Rows[0], issue.Rows[1] = issue.Rows[1], issue.Rows[0]
	if err = o.db.Close(); err != nil {
		t.Fatal(err)
	}
	reopened := startOperations(t, path)
	if again := reopened.issue(issue); !reflect.DeepEqual(done, again) {
		t.Fatal("lost original sheet", again)
	}
	if retrieved, err := reopened.db.Paper(ctx, admin, strings.ToUpper(f.ID)); err != nil || !reflect.DeepEqual(retrieved, done) {
		t.Fatal(retrieved, err)
	}
}

func TestPaperValidationAtomicityAndCycleIdentity(t *testing.T) {
	o := startOperations(t, ":memory:")
	lot := o.save(o.command("annan", "LR1", "", "03-01T08:00", stockBody("第一批", 5))).BatchID
	o.save(o.command("annan", "LR2", "", "03-01T08:00", stockBody("第二批", 6)))
	for _, bad := range []PaperIssue{
		testSheet("annan", "water"), testSheet("annan", "water", "LR1", "lr1"),
		testSheet("annan", "water", "LR1", "LR3"), testSheet("annan", "feed", "LR1"),
		testSheet("annan", "weigh", "LR1"), testSheet("hualien", "checklist", "12A-1"),
		testSheet("annan", "unknown", "LR1"),
	} {
		if _, err := o.db.IssuePaper(t.Context(), operator(bad.Site), bad); err == nil {
			t.Fatalf("bad issue %+v", bad)
		}
	}
	if list, err := o.db.Papers(t.Context(), operator("annan"), "annan"); err != nil || len(list.Items) != 0 {
		t.Fatal(list, err)
	}
	x := testSheet("annan", "water", "LR1", "LR2")
	f := o.issue(x)
	valid := PaperReading{Index: 0, Version: 1, PH: number(7.)}
	for _, bad := range []PaperReading{
		valid, {Index: -1, Version: 1, PH: number(7.)}, {Index: 2, Version: 1, PH: number(7.)},
		{Index: 1, Version: 0, PH: number(7.)}, {Index: 1, Version: 1, PH: number(15.)},
		{Index: 1, Version: 1, PH: number(7.), OfferedG: number(3.)}, {Index: 1, Version: 1},
	} {
		o.rejectPaper(f, PaperSubmit{At: sheetTime, Confirmed: true, Rows: []PaperReading{valid, bad}}, nil)
	}
	o.rejectPaper(f, PaperSubmit{At: sheetTime, Rows: []PaperReading{valid}}, nil)
	o.rejectPaper(f, PaperSubmit{At: "2028-03-11T09:00:00+08:00", Confirmed: true, Rows: []PaperReading{valid}}, nil)
	o.save(o.command("annan", "LR1", lot, "03-10T09:00", harvested(5)))
	o.save(o.command("annan", "LR1", "", "03-10T09:00", changeStatus("close")))
	o.save(o.command("annan", "LR1", "", "03-10T10:00", stockBody("下一期", 10)))
	valid.Version = o.pond("annan", "LR1").Version
	o.rejectPaper(f, PaperSubmit{At: sheetTime, Confirmed: true, Rows: []PaperReading{valid}}, ErrConflict)
	if reprint := o.issue(x); !reflect.DeepEqual(f, reprint) {
		t.Fatal("reprint crossed into another cycle", reprint)
	}
}

func TestPaperFeedingDayUnitsAndSlots(t *testing.T) {
	o := startOperations(t, ":memory:")
	for _, site := range []string{"annan", "hualien"} {
		pond := "LR1"
		if site == "hualien" {
			pond = "12A-1"
		}
		o.save(o.command(site, pond, "", "03-01T08:00", stockBody(site, 40)))
		x := testSheet(site, "feed", pond)
		x.FeedCode = "料 3"
		if site == "annan" {
			x.Meal = 4
		}
		f := o.issue(x)
		post := PaperSubmit{At: "2028-03-13T00:20:00+08:00", Confirmed: true, Rows: []PaperReading{{Version: 1, OfferedG: number(22.5)}}}
		if site == "hualien" {
			o.rejectPaper(f, post, nil)
			post.At = sheetTime
			post.Rows[0].Stopped = broodPtr(true)
			o.rejectPaper(f, post, nil)
			post.Rows[0].OfferedG = nil
		}
		o.submit(f, post)
		events := o.events(Filter{Kind: "feed", Site: site})
		if len(events.Items) != 1 {
			t.Fatal(events)
		}
		feed := events.Items[0].Data.Observation.Feed
		if feed.Day != x.Date || feed.Meal != x.Meal || len(feed.Lines) != 1 || feed.Lines[0].Code != x.FeedCode || feed.Lines[0].Unit != "g" {
			t.Fatal(feed)
		}
		if site == "annan" && (feed.Mode != "meal" || *feed.Lines[0].Offered != 22.5) || site == "hualien" && (feed.Mode != "daily" || !feed.Stopped) {
			t.Fatal(feed)
		}
		x.ID = uuid.NewString()
		post.Rows[0].Version++
		o.rejectPaper(o.issue(x), post, ErrConflict)
	}
}

func TestPaperChecklistKeepsUnknownsAndNeverChangesStock(t *testing.T) {
	o := startOperations(t, ":memory:")
	for _, p := range []string{"MT1-1", "MT1-2"} {
		o.save(o.command("annan", p, "", "03-01T08:00", stockBody(p, 50)))
	}
	f := o.issue(testSheet("annan", "checklist", "MT1-1", "MT1-2"))
	before := o.pond("annan", "MT1-1").Holdings
	for _, bad := range []PaperReading{
		{Count: number(2), FemaleCount: number(3)}, {Count: number(10), FemaleCount: number(4), MaleCount: number(7)},
		{Count: number(14), FemaleCount: number(4), MaleCount: number(7)}, {Deaths: number(-1)}, {ResidualM: "V"}, {ResidualK: "X"}, {},
	} {
		bad.Version = 1
		o.rejectPaper(f, PaperSubmit{At: sheetTime, Confirmed: true, Rows: []PaperReading{bad}}, nil)
	}
	first := PaperReading{Version: 1, FemaleCount: number(28), Molts: number(0), Deaths: number(2), Note: "28F，原記號 V / X 待核對"}
	second := PaperReading{Version: 1, Index: 1, Count: number(11), FemaleCount: number(4), MaleCount: number(7), ResidualM: "yes", ResidualK: "no"}
	result := o.submit(f, PaperSubmit{At: sheetTime, Confirmed: true, Rows: []PaperReading{first, second}})
	if !reflect.DeepEqual(*result.Rows[0].Reading, first) || !reflect.DeepEqual(*result.Rows[1].Reading, second) || !reflect.DeepEqual(before, o.pond("annan", "MT1-1").Holdings) {
		t.Fatalf("lost zeros or changed stock: %+v", result)
	}
	events := o.events(Filter{Kind: "journal", Search: f.ID})
	if len(events.Items) != 2 {
		t.Fatal(events)
	}
	for _, e := range events.Items {
		j := e.Data.Observation.Journal
		if j.Kind != "operation" || e.Pond == "MT1-1" && (e.Note != first.Note || strings.Contains(j.Text, "公 ") || !strings.Contains(j.Text, "死亡 2")) || e.Pond == "MT1-2" && !strings.Contains(j.Text, "M 有殘餌 · K 無殘餌") {
			t.Fatal(e, j)
		}
	}
}

func TestPaperRecentIncludesWholePagesInStableOrder(t *testing.T) {
	o := startOperations(t, ":memory:")
	for _, p := range []string{"LR1", "LR2"} {
		o.save(o.command("annan", p, "", "03-01T08:00", stockBody(p, 10)))
	}
	var ids []string
	for range 31 {
		ids = append(ids, o.issue(testSheet("annan", "water", "LR1", "LR2")).ID)
	}
	list, err := o.db.Papers(t.Context(), operator("annan"), "annan")
	if err != nil || len(list.Items) != 30 {
		t.Fatal(err, len(list.Items))
	}
	for i, item := range list.Items {
		if item.ID != ids[30-i] || len(item.Rows) != 2 || item.Rows[0].Pond != "LR1" {
			t.Fatalf("wrong row order at %d: %+v", i, item)
		}
	}
}

func TestPaperWeighBatchSharesOriginalVersionButKeepsAnimalIdentity(t *testing.T) {
	o := startOperations(t, ":memory:")
	const pond = "MT1-1"
	batch := o.save(o.command("annan", pond, "", "03-01T08:00", stockBody("個體來源", 7))).BatchID
	tag := func(eye, at string) string {
		return o.save(o.command("annan", pond, batch, at, Payload{Brood: &BroodCommand{Action: "tag", Tag: eye, Sex: "F"}})).ID
	}
	first := tag("F-1", "03-01T08:01")
	second := tag("F-2", "03-01T08:01")
	x := testSheet("annan", "weigh", pond, pond)
	x.Rows[0].Tag = " f-1 "
	x.Rows[1].Tag = "F-2"
	sheet := o.issue(x)
	if sheet.Rows[0].AnimalID != first || sheet.Rows[1].AnimalID != second || sheet.Rows[0].BatchID != batch || sheet.Rows[0].Tag != "F-1" {
		t.Fatal(sheet)
	}
	version := o.pond("annan", pond).Version
	post := PaperSubmit{At: sheetTime, Confirmed: true, Rows: []PaperReading{
		{Index: 1, Version: version, WeightG: number(50.3), Note: "複秤"},
		{Index: 0, Version: version + 1, WeightG: number(40.1)},
	}}
	o.rejectPaper(sheet, post, ErrConflict)
	post.Rows[1].Version = version
	done := o.submit(sheet, post)
	if done.Rows[0].EntryID == done.Rows[1].EntryID || o.pond("annan", pond).Version != version+2 {
		t.Fatal("each individual must receive its own event", done)
	}
	if !reflect.DeepEqual(o.submit(sheet, post), done) {
		t.Fatal("repeated weigh-in changed provenance")
	}
	view, err := o.db.Brood(t.Context())
	if err != nil || len(view.Observations) != 2 {
		t.Fatal(view, err)
	}
	for _, v := range view.Observations {
		if v.AnimalID == first && *v.WeightG != 40.1 || v.AnimalID == second && (*v.WeightG != 50.3 || v.Note != "複秤") {
			t.Fatal(v)
		}
	}

	// Reuse the identical tag on another animal of the same batch in the
	// same cycle. A fresh pond version must not rebind the already printed row.
	x.ID = uuid.NewString()
	old := o.issue(x)
	o.save(o.command("annan", pond, batch, "03-12T09:00", Payload{Brood: &BroodCommand{Action: "retire", Tag: "F-1", Reason: "退場"}}))
	newID := tag("F-1", "03-12T09:30")
	if newID == first || !reflect.DeepEqual(old, o.issue(x)) {
		t.Fatal("reprint changed the animal")
	}
	post.At = "2028-03-12T10:00:00+08:00"
	for i := range post.Rows {
		post.Rows[i].Version = o.pond("annan", pond).Version
	}
	o.rejectPaper(old, post, ErrConflict)
	x.ID = uuid.NewString()
	if o.issue(x).Rows[0].AnimalID != newID {
		t.Fatal("new issue did not use the new animal")
	}
}

func TestPaperConcurrentOperatorsRecordExactlyOneEvent(t *testing.T) {
	ctx := t.Context()
	path := filepath.Join(t.TempDir(), "paper.sqlite")
	o := startOperations(t, path)
	o.save(o.command("annan", "LR1", "", "03-01T08:00", stockBody("共用池", 10)))
	other := startOperations(t, path)
	type outcome struct {
		form PaperForm
		err  error
	}
	for _, sameReading := range []bool{true, false} {
		sheet := o.issue(testSheet("annan", "water", "LR1"))
		version := o.pond("annan", "LR1").Version
		start := make(chan struct{})
		results := make(chan outcome, 2)
		for i, db := range []*Store{o.db, other.db} {
			go func() {
				ph := 7.3
				if !sameReading && i == 1 {
					ph = 7.8
				}
				actor := Actor{Name: []string{"甲班", "乙班"}[i], Role: "operator", Site: "annan"}
				post := PaperSubmit{At: sheetTime, Confirmed: true, Rows: []PaperReading{{Version: version, PH: number(ph)}}}
				<-start
				f, err := db.SubmitPaper(ctx, actor, sheet.ID, post)
				results <- outcome{f, err}
			}()
		}
		close(start)
		a, b := <-results, <-results
		if a.err != nil {
			a, b = b, a
		}
		if a.err != nil || sameReading && (b.err != nil || !reflect.DeepEqual(a.form, b.form)) || !sameReading && !errors.Is(b.err, ErrConflict) {
			t.Fatalf("outcomes: %+v %+v", a, b)
		}
		events := o.events(Filter{Search: sheet.ID})
		if len(events.Items) != 1 || events.Items[0].Actor != a.form.Rows[0].EnteredBy || events.Items[0].ID != a.form.Rows[0].EntryID || o.pond("annan", "LR1").Version != version+1 {
			t.Fatal("duplicate, lost or misattributed event", events, a.form)
		}
	}
}
