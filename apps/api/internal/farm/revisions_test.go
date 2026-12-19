package farm

import (
	"path/filepath"
	"testing"
	"time"
)

func TestRevisionScopeReplayAndTaipeiDay(t *testing.T) {
	o := startOperations(t, ":memory:")
	o.save(o.command("annan", "LR1", "", "03-01T08:00", stockBody("南批", 40)))
	o.save(o.command("hualien", "6-1", "", "03-01T08:00", stockBody("東批", 20)))
	issue := testSheet("annan", "water", "LR1")
	o.issue(issue)
	o.issue(issue)
	o.issue(testSheet("hualien", "water", "6-1"))
	o.issue(testSheet("hualien", "water", "6-1"))
	clock := time.Date(2028, 3, 15, 15, 59, 59, 0, time.UTC)
	o.db.now = func() time.Time { return clock }
	v, err := o.db.RevisionSnapshot(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for actor, n := range map[Actor]int{
		operator("annan"): 1, operator("hualien"): 2, operator(""): 3,
		{Name: "主管", Role: "admin"}: 3, {Name: "主管", Role: "admin", Site: "annan"}: 1,
		{Name: "訪客", Role: "viewer"}: 0, {Name: "機台", Role: "sensor", Site: "hualien"}: 0, {}: 0,
	} {
		want := Revisions{Day: "2028-03-15", Board: 2, Paper: n}
		if got := v.VisibleTo(actor); got != want {
			t.Errorf("scope %v got %+v want %+v", actor, got, want)
		}
	}
	clock = clock.Add(time.Second)
	next, err := o.db.RevisionSnapshot(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if got := next.VisibleTo(operator("")); got != (Revisions{Board: 2, Paper: 3, Day: "2028-03-16"}) {
		t.Fatal("Taipei date did not roll over", got)
	}
}

func TestRevisionUpgradeFromPopulatedV4AndAtomicSubmission(t *testing.T) {
	path := filepath.Join(t.TempDir(), "paper.sqlite")
	old := startOperations(t, path)
	id := old.save(old.command("annan", "LR1", "", "03-01T08:00", stockBody("甲批", 40))).ID
	old.save(old.command("annan", "LR2", "", "03-01T08:00", stockBody("乙批", 40)))
	old.save(old.command("hualien", "6-1", "", "03-01T08:00", stockBody("東批", 20)))
	if _, err := old.db.StartWork(t.Context(), operator("annan"), firstTask()); err != nil {
		t.Fatal(err)
	}
	if _, err := old.db.AddPhoto(t.Context(), operator("annan"), id, syntheticPhoto(t, "image/png")); err != nil {
		t.Fatal(err)
	}
	if _, err := old.db.db.Exec(`
		DROP TRIGGER paper_issued_revision;
		DROP TRIGGER paper_posted_revision;
		DROP TABLE paper_revisions;
		PRAGMA user_version=4`); err != nil {
		t.Fatal(err)
	}
	// A v4 file can have unused forms, partly completed forms and older
	// events. Each must preserve its version and content across the upgrade.
	old.issue(testSheet("hualien", "water", "6-1"))
	form := old.issue(testSheet("annan", "water", "LR1", "LR2"))
	first := PaperReading{Index: 0, Version: 1, Temperature: number(25.)}
	second := PaperReading{Index: 1, Version: 1, PH: number(0.)}
	form = old.submit(form, PaperSubmit{At: sheetTime, Confirmed: true, Rows: []PaperReading{second}})
	if err := old.db.Close(); err != nil {
		t.Fatal(err)
	}

	current := startOperations(t, path)
	check := func(db *Store, board, paper int) {
		t.Helper()
		state, err := db.RevisionSnapshot(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		want := Revisions{Board: board, Work: 1, Paper: paper, Photos: 1, Day: "2028-03-15"}
		if got := state.VisibleTo(operator("annan")); got != want {
			t.Fatalf("upgraded state %+v, want %+v", got, want)
		}
		if got := state.VisibleTo(operator("hualien")); got.Paper != 1 {
			t.Fatalf("cross-site totals: %+v", got)
		}
	}
	check(current.db, 4, 2)
	wrong := second
	wrong.PH = number(3.)
	current.rejectPaper(form, PaperSubmit{At: sheetTime, Confirmed: true, Rows: []PaperReading{first, wrong}}, ErrConflict)
	check(current.db, 4, 2)
	all := PaperSubmit{At: sheetTime, Confirmed: true, Rows: []PaperReading{first, second}}
	current.submit(form, all)
	current.submit(form, all)
	check(current.db, 5, 3)
	if err := current.db.Close(); err != nil {
		t.Fatal(err)
	}
	check(startOperations(t, path).db, 5, 3)
}
