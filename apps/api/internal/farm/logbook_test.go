package farm

import (
	"errors"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
)

func firstTask() WorkStart {
	return WorkStart{ID: uuid.NewString(), Site: "annan", At: "2028-02-29T19:25:00+08:00", Kind: "cleaning", Title: "核對設備清單", Equipment: "測站 1、工具箱", Detail: "請接班人核對", Due: "2028-03-02"}
}

func reply(action string, version int) WorkUpdate {
	return WorkUpdate{ID: uuid.NewString(), At: "2028-03-01T10:00:00+08:00", Version: version, Action: action, Detail: "核對結果"}
}

func TestWorkLogScopeAndHistory(t *testing.T) {
	db := startOperations(t, ":memory:").db
	op := Actor{Name: "日班", Role: "operator", Site: "annan"}
	night := Actor{Name: "夜班", Role: "operator", Site: "annan"}
	task := firstTask()
	for _, a := range []Actor{{Name: "讀", Role: "viewer"}, {Name: "東場", Role: "operator", Site: "hualien"}, {Name: "站", Role: "sensor", Site: "annan"}} {
		if _, err := db.StartWork(t.Context(), a, task); !errors.Is(err, ErrForbidden) {
			t.Fatal("invalid role", err)
		}
	}
	task.Pond = "12A-1"
	if _, err := db.StartWork(t.Context(), op, task); err == nil {
		t.Fatal("wrong site pond")
	}
	task.Pond = "LR1"
	task.CycleID = "not-a-cycle"
	if _, err := db.StartWork(t.Context(), op, task); err == nil {
		t.Fatal("unrelated cycle")
	}
	task.CycleID = ""
	saved, err := db.StartWork(t.Context(), op, task)
	if err != nil || saved.ID != task.ID || saved.Duplicate {
		t.Fatal(err, saved)
	}
	if r, e := db.StartWork(t.Context(), op, task); e != nil || !r.Duplicate {
		t.Fatal("replay", r, e)
	}
	if _, e := db.StartWork(t.Context(), night, task); !errors.Is(e, ErrConflict) {
		t.Fatal("misattribution")
	}
	current, err := db.Logbook(t.Context(), "annan", "2028-03")
	if err != nil || len(current.Items) != 1 || current.Items[0].Steps[0].Actor != op.Name {
		t.Fatal("not carried over", current, err)
	}
	if east, err := db.Logbook(t.Context(), "hualien", "2028-03"); err != nil || len(east.Items) > 0 {
		t.Fatal(east, err)
	}
	done := reply("close", 1)
	if _, err := db.UpdateWork(t.Context(), Actor{Name: "東場", Role: "admin", Site: "hualien"}, task.ID, done); !errors.Is(err, ErrForbidden) {
		t.Fatal(err)
	}
	if _, err := db.UpdateWork(t.Context(), night, task.ID, done); err != nil {
		t.Fatal(err)
	}
	if r, err := db.UpdateWork(t.Context(), night, task.ID, done); err != nil || !r.Duplicate {
		t.Fatal(err, r)
	}
	if _, err := db.UpdateWork(t.Context(), op, task.ID, reply("reopen", 1)); !errors.Is(err, ErrConflict) {
		t.Fatal("stale version", err)
	}
	for _, m := range []string{"2028-02", "2028-03"} {
		book, err := db.Logbook(t.Context(), "annan", m)
		if err != nil || len(book.Items) != 1 {
			t.Fatal(m, err)
		}
		item := book.Items[0]
		if item.Status != "done" || item.Version != 2 || len(item.Steps) != 2 || item.Steps[1].Actor != "夜班" {
			t.Fatalf("lost reply %#v", item)
		}
	}
	if _, err := db.UpdateWork(t.Context(), op, task.ID, reply("reopen", 2)); err != nil {
		t.Fatal(err)
	}
	if _, err := db.UpdateWork(t.Context(), op, task.ID, reply("void", 3)); err != nil {
		t.Fatal(err)
	}
	if _, err := db.UpdateWork(t.Context(), op, task.ID, reply("reopen", 4)); err == nil {
		t.Fatal("void must be terminal")
	}
	if b, e := db.Board(t.Context()); e != nil || b.Revision != 0 || b.Ponds[0].Version != 0 {
		t.Fatal("must not change pond stock")
	}
}

func TestWorkStockBatchOnDisk(t *testing.T) {
	db := startOperations(t, filepath.Join(t.TempDir(), "test.sqlite")).db
	op := Actor{Name: "倉管", Role: "operator"}
	task := firstTask()
	task.Kind = "preparation"
	task.Lot = "Lot-A"
	task.Unit = "塊"
	if _, err := db.StartWork(t.Context(), op, task); err != nil {
		t.Fatal(err)
	}
	dup := task
	dup.ID = uuid.NewString()
	dup.Lot = "lot-a"
	if _, err := db.StartWork(t.Context(), op, dup); !errors.Is(err, ErrConflict) {
		t.Fatal("duplicate lot", err)
	}
	n := 10
	put := reply("store", 1)
	put.Quantity = &n
	if _, err := db.UpdateWork(t.Context(), op, task.ID, put); err != nil {
		t.Fatal(err)
	}
	if _, err := db.UpdateWork(t.Context(), op, task.ID, reply("close", 2)); err == nil {
		t.Fatal("unallocated stock")
	}
	n = 11
	debit := reply("issue", 2)
	debit.Quantity = &n
	debit.Pond = "NR2-3"
	if _, err := db.UpdateWork(t.Context(), op, task.ID, debit); err == nil {
		t.Fatal("negative stock")
	}
	n = 6
	var wg sync.WaitGroup
	errs := make(chan error, 2)
	for range 2 {
		change := debit
		change.ID = uuid.NewString()
		wg.Go(func() { _, err := db.UpdateWork(t.Context(), op, task.ID, change); errs <- err })
	}
	wg.Wait()
	close(errs)
	okay, conflicts := 0, 0
	for e := range errs {
		if e == nil {
			okay++
		} else if errors.Is(e, ErrConflict) {
			conflicts++
		} else {
			t.Fatal(e)
		}
	}
	if okay != 1 || conflicts != 1 {
		t.Fatal("simultaneous stock check")
	}
	book, err := db.Logbook(t.Context(), "annan", "2028-03")
	if err != nil || len(book.Items) != 1 || book.Items[0].Stock != 4 || book.Items[0].Steps[2].Pond != "NR2-3" {
		t.Fatal(err, book)
	}
	n = 4
	debit.Version = 3
	if _, err := db.UpdateWork(t.Context(), op, task.ID, debit); err != nil {
		t.Fatal(err)
	}
	if _, err := db.UpdateWork(t.Context(), op, task.ID, reply("void", 4)); err == nil {
		t.Fatal("void erased stock history")
	}
	if _, err := db.UpdateWork(t.Context(), op, task.ID, reply("close", 4)); err != nil {
		t.Fatal(err)
	}
	day, err := db.Events(t.Context(), Filter{Limit: 10})
	if err != nil || len(day.Items) != 0 {
		t.Fatal("stock movements must not create feed events", day, err)
	}
}

func TestWorkNumericZeroAndDates(t *testing.T) {
	db := startOperations(t, ":memory:").db
	task := firstTask()
	task.Kind = "algae"
	task.Done = true
	task.Output = &AlgaeOutput{}
	op := Actor{Name: "測", Role: "operator"}
	if _, err := db.StartWork(t.Context(), op, task); err == nil {
		t.Fatal("empty observation")
	}
	n := 0
	task.Output.Tube = &n
	if _, err := db.StartWork(t.Context(), op, task); err != nil {
		t.Fatal(err)
	}
	log, err := db.Logbook(t.Context(), "annan", "2028-02")
	if err != nil || len(log.Items) != 1 {
		t.Fatal(err)
	}
	result := log.Items[0].Start.Output
	if result.Tube == nil || *result.Tube != 0 || result.Cab != nil {
		t.Fatal("zero replaced by missing")
	}
	if march, _ := db.Logbook(t.Context(), "annan", "2028-03"); len(march.Items) != 0 {
		t.Fatal("closed start should not be pending")
	}
	for _, m := range []string{"2028-04", "2028-13", "2028-3"} {
		if _, err := db.Logbook(t.Context(), "annan", m); err == nil {
			t.Fatal(m)
		}
	}
	task.ID = uuid.NewString()
	task.At = timestamp(db.now().Add(time.Hour))
	if _, err := db.StartWork(t.Context(), op, task); err == nil {
		t.Fatal("future record")
	}
}

func TestWorkUpgradeFromPondAndPhotoDB(t *testing.T) {
	path := filepath.Join(t.TempDir(), "field.sqlite")
	o := startOperations(t, path)
	event := o.save(o.command("annan", "LR1", "", "03-01T08:00", stockBody("原有池期", 7))).ID
	image, err := o.db.AddPhoto(t.Context(), operator("annan"), event, syntheticPhoto(t, "image/png"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = o.db.db.Exec("DROP TABLE work_steps; DROP TABLE work_items; PRAGMA user_version=2"); err != nil {
		t.Fatal(err)
	}
	if err = o.db.Close(); err != nil {
		t.Fatal(err)
	}
	db := startOperations(t, path).db
	task := firstTask()
	if _, err = db.StartWork(t.Context(), operator("annan"), task); err != nil {
		t.Fatal(err)
	}
	if err = db.Close(); err != nil {
		t.Fatal(err)
	}
	check := startOperations(t, path).db
	var version int
	if err = check.db.QueryRow("PRAGMA user_version").Scan(&version); err != nil || version != 11 {
		t.Fatal(err, version)
	}
	if photos, err := check.Photos(t.Context(), event); err != nil || len(photos) != 1 || photos[0] != image {
		t.Fatal(err, photos)
	}
	if b, err := check.Logbook(t.Context(), "annan", "2028-02"); err != nil || len(b.Items) != 1 || b.Items[0].Start.ID != task.ID {
		t.Fatal(err, b)
	}
	if err = check.Prepare(true); err == nil {
		t.Fatal("must never enable demo on an existing field database")
	}
}

func TestWorkOnlyStoreCannotBecomeDemo(t *testing.T) {
	db, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	task := firstTask()
	task.At = timestamp(time.Now().Add(-time.Hour))
	task.Due = ""
	if _, err = db.StartWork(t.Context(), operator("annan"), task); err != nil {
		t.Fatal(err)
	}
	if err = db.Prepare(true); err == nil {
		t.Fatal("unmarked work items cannot mix with demo")
	}
}
