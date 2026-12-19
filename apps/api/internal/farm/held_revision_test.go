package farm

import (
	"testing"
	"time"
)

func TestHoldingManualRevisionOrder(t *testing.T) {
	const site, pond, at = "hualien", "12D-2", "02-27T08:00"
	o := startOperations(t, ":memory:")
	o.save(o.command(site, pond, "", "02-26T08:00", stockBody("同時刻測試", 50)))
	meal := o.save(o.command(site, pond, "", at, dailyGrams(10)))
	o.save(o.command(site, pond, "", at, changeStatus("hold")))

	// A correction keeps the order of the first observation, even on a
	// second revision. A fresh entry before the hold cannot use this path.
	revision := func(id, local string, grams float64) Command {
		cmd := o.command(site, pond, "", local, dailyGrams(grams))
		cmd.Supersedes, cmd.Note = id, "訂正誤植"
		return cmd
	}
	first := o.save(revision(meal.ID, at, 15))
	o.reject(revision(meal.ID, at, 17), ErrConflict)
	o.reject(revision("", "02-26T10:00", 5), nil)
	o.reject(revision(first.ID, "02-27T08:01", 20), nil)
	o.save(revision(first.ID, at, 19))
	assertAmount(t, o.detail(PondQuery{Site: site, Pond: pond}).Metrics.OfferedG, 19)
	if p := o.pond(site, pond); p.Status != "holding" {
		t.Fatalf("correction changed pond status to %s", p.Status)
	}
}

func TestHoldingRevisionWindow(t *testing.T) {
	const site, pond = "annan", "LR1"
	o := startOperations(t, ":memory:")
	batch := o.save(o.command(site, pond, "", "03-01T08:00", stockBody("池況時段", 50))).BatchID
	o.save(o.command(site, pond, "", "03-01T09:00", changeStatus("hold")))
	o.save(o.command(site, pond, "", "03-01T10:00", changeStatus("resume")))
	sample := o.save(o.command(site, pond, batch, "03-01T10:00", weighed(20, 2, 49)))
	o.save(o.command(site, pond, "", "03-01T11:00", changeStatus("hold")))
	for _, at := range []string{"03-01T09:30", "03-01T11:00", "03-01T11:01"} {
		edit := o.command(site, pond, batch, at, weighed(22, 2, 48))
		edit.Supersedes, edit.Note = sample.ID, "核對時間"
		o.reject(edit, nil)
	}
	edit := o.command(site, pond, batch, "03-01T10:08", weighed(22, 2, 48))
	edit.Supersedes, edit.Note = sample.ID, "核對時間"
	o.save(edit)

	// Water measurements remain valid while the pond is holding.
	water := o.save(o.command(site, pond, "", "03-01T11:01", waterReading(7)))
	correction := o.command(site, pond, "", "03-01T11:01", waterReading(7.5))
	correction.Supersedes, correction.Note = water.ID, "訂正讀值"
	o.save(correction)
}

func TestLabReportTaipeiDate(t *testing.T) {
	const site, pond = "annan", "LR1"
	o := startOperations(t, ":memory:")
	// 00:10 on March 16 in Taipei, still March 15 in UTC.
	o.db.now = func() time.Time { return time.Date(2028, 3, 15, 16, 10, 0, 0, time.UTC) }
	batch := o.save(o.command(site, pond, "", "03-14T08:00", stockBody("日期測試", 50))).BatchID
	report := func(id, day string) Command {
		lab := LabRecord{Reference: "test", Item: "測試項目", Result: "pending", ReportDate: day}
		if day != "" {
			lab.Result = "negative"
		}
		cmd := o.command(site, pond, batch, "03-15T00:01", Payload{Lab: &lab})
		cmd.At = "2028-03-14T16:01:00Z"
		cmd.Supersedes, cmd.Note = id, "登錄報告"
		return cmd
	}
	o.reject(report("", "2028-03-17"), nil)
	pending := o.save(report("", ""))
	sameDay := o.save(report(pending.ID, "2028-03-15"))
	o.save(o.command(site, pond, "", "03-15T08:00", changeStatus("hold")))
	for _, day := range []string{"2028-03-14", "2028-03-17", "2028-03-15x"} {
		o.reject(report(sameDay.ID, day), nil)
	}
	today := o.save(report(sameDay.ID, "2028-03-16"))
	items := o.events(Filter{Kind: "lab", Batch: batch}).Items
	if len(items) != 1 || items[0].ID != today.ID || items[0].Data.Lab.ReportDate != "2028-03-16" {
		t.Fatalf("unexpected effective report %+v", items)
	}
}
