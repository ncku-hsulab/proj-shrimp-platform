package farm

import (
	"errors"
	"math"
	"path/filepath"
	"testing"

	"github.com/google/uuid"
)

func product(site, cat, code, unit string) Material {
	return Material{ID: uuid.NewString(), Site: site, Category: cat, Code: code, Name: "測試品項", Unit: unit, Active: true}
}

func (o *operationTest) material(item Material) Material {
	o.t.Helper()
	v, err := o.db.SaveMaterial(o.t.Context(), operator(item.Site), MaterialChange{RequestID: uuid.NewString(), Item: item})
	if err != nil {
		o.t.Fatal(err)
	}
	return v.Item
}

func TestMaterialHistoryAccessAndMigration(t *testing.T) {
	path := filepath.Join(t.TempDir(), "up.db")
	o := startOperations(t, path)
	const site = "hualien"
	o.save(o.command(site, "6-1", "", "03-01T10:00", stockBody("history", 100)))
	o.save(o.command(site, "6-1", "", "03-02T10:00", dailyGrams(240)))
	if _, err := o.db.db.Exec("DROP VIEW current_materials;DROP TABLE material_versions;DROP TABLE materials;PRAGMA user_version=5"); err != nil {
		t.Fatal(err)
	}
	if err := o.db.Close(); err != nil {
		t.Fatal(err)
	}
	o = startOperations(t, path)
	if c, err := o.db.Catalog(t.Context(), site, ""); err != nil || len(c.Items) != 0 {
		t.Fatal(c, err)
	}
	entry := MaterialChange{RequestID: uuid.NewString(), Item: product(site, "feed", "0", "g")}
	for _, actor := range []Actor{operator("annan"), {Name: "reader", Role: "viewer"}, {Name: "robot", Role: "sensor"}} {
		if _, err := o.db.SaveMaterial(t.Context(), actor, entry); !errors.Is(err, ErrForbidden) {
			t.Fatal(err)
		}
	}
	create, err := o.db.SaveMaterial(t.Context(), operator(site), entry)
	if err != nil || create.Item.Version != 1 {
		t.Fatal(create, err)
	}
	edited := create.Item
	edited.Name = "新版"
	edited.PackKg = number(10.)
	edited = o.material(edited)
	if edited.Version != 2 {
		t.Fatal(edited)
	}
	for _, ch := range []MaterialChange{
		{RequestID: uuid.NewString(), Item: create.Item},
		{RequestID: entry.RequestID, Item: edited},
		{RequestID: uuid.NewString(), Item: product(site, "feed", "0", "kg")},
	} {
		if _, err = o.db.SaveMaterial(t.Context(), operator(site), ch); !errors.Is(err, ErrConflict) {
			t.Fatal(err)
		}
	}
	replay, err := o.db.SaveMaterial(t.Context(), operator(site), entry)
	if err != nil || replay != create {
		t.Fatal(replay, err)
	}
	o.material(product("annan", "feed", "0", "g"))
	c, err := o.db.Catalog(t.Context(), site, "")
	if err != nil || len(c.Items) != 1 || c.Items[0].Item.Name != "新版" {
		t.Fatal(c, err)
	}
	h, err := o.db.Catalog(t.Context(), site, edited.ID)
	if err != nil || len(h.Items) != 2 || h.Items[1] != create {
		t.Fatal(h, err)
	}
	if other, err := o.db.Catalog(t.Context(), "annan", edited.ID); err != nil || len(other.Items) != 0 {
		t.Fatal(other, err)
	}
	if events := o.events(Filter{Site: site, Kind: "feed"}); len(events.Items) != 1 || events.Items[0].Data.Observation.Feed.Lines[0].Material != nil {
		t.Fatal("upgrade rewrote history")
	}
	before, err := o.db.RevisionSnapshot(t.Context())
	if err != nil || before.shared.Materials != 3 {
		t.Fatal(before, err)
	}
	for _, bad := range []Material{
		product(site, "feed", " ", "g"), product(site, "other", "xx", "g"), product(site, "feed", "xx", "tons"),
		func() Material { v := edited; v.PackKg = number(math.NaN()); return v }(),
		func() Material { v := edited; v.Category = "additive"; return v }(),
		func() Material { v := edited; v.Code = "renamed"; return v }(),
	} {
		if _, err = o.db.SaveMaterial(t.Context(), operator(site), MaterialChange{RequestID: uuid.NewString(), Item: bad}); err == nil {
			t.Fatal("accepted invalid item", bad)
		}
	}
	after, err := o.db.RevisionSnapshot(t.Context())
	if err != nil || before != after {
		t.Fatal(before, after, err)
	}
}

func TestAdditiveIsSeparateFromRationAndSample(t *testing.T) {
	o := startOperations(t, ":memory:")
	const site, pond = "hualien", "6-1"
	feed := o.material(product(site, "feed", "0", "g"))
	add := o.material(product(site, "additive", "A-1", "mL"))
	o.save(o.command(site, pond, "", "03-01T10:00", stockBody("test", 50)))
	o.reject(o.command(site, pond, "", "03-15T08:00", recorded(Observation{Check: &Check{Findings: "test"}})), nil)
	o.save(o.command(site, pond, "", "03-15T10:00", dailyGrams(75)))
	f := o.events(Filter{Kind: "feed"}).Items[0].Data.Observation.Feed.Lines[0]
	if f.Material == nil || f.Material.ID != feed.ID || f.Material.Version != 1 {
		t.Fatal(f)
	}
	before := o.pond(site, pond)
	x := Additive{Material: MaterialRef{ID: add.ID, Version: add.Version}, Code: add.Code, Amount: 1.5, Unit: add.Unit, Lot: "測試批次"}
	input := func(x Additive) Command {
		return o.command(site, pond, "", "03-15T10:30", recorded(Observation{Additive: &x}))
	}
	original := input(x)
	o.save(original)
	if !o.save(original).Duplicate {
		t.Fatal("missing replay")
	}
	o.save(input(x))
	after := o.pond(site, pond)
	if after.TodayFeeds != before.TodayFeeds || after.TodayGrams != 75 || after.Version != before.Version+2 {
		t.Fatal(after)
	}
	if got := o.events(Filter{Kind: "additive", Search: "測試批次"}); len(got.Items) != 2 {
		t.Fatal(got)
	}
	for _, update := range []func(*Additive){
		func(v *Additive) { v.Material.ID = feed.ID }, func(v *Additive) { v.Code = feed.Code }, func(v *Additive) { v.Material.Version++ },
		func(v *Additive) { v.Unit = "kg" }, func(v *Additive) { v.Amount = 0 }, func(v *Additive) { v.Amount = -1 }, func(v *Additive) { v.Amount = math.Inf(1) },
	} {
		bad := x
		update(&bad)
		o.reject(input(bad), nil)
	}
	mix := dailyGrams(44)
	mix.Observation.Feed.Lines[0].Code = " a-1 "
	o.reject(o.command(site, pond, "", "03-14T10:00", mix), nil)
	sample := weighed(10, 3, 60)
	sample.Observation.Sample.FeedCode = add.Code
	o.reject(o.command(site, pond, "", "03-15T11:00", sample), nil)
	sample.Observation.Sample.FeedCode = feed.Code
	o.save(o.command(site, pond, "", "03-15T11:00", sample))
	if o.pond(site, pond).Sample.Material.ID != feed.ID {
		t.Fatal("unlinked sample")
	}
	add.Active = false
	add = o.material(add)
	o.reject(input(x), ErrConflict)
	bad := x
	bad.Material.Version = add.Version
	o.reject(input(bad), ErrConflict)
	adjust := input(x)
	adjust.Supersedes, adjust.Note = original.ID, "核對原始用量"
	adjust.Observation.Additive.Amount = 0.8
	o.save(adjust)
	if rows := o.events(Filter{Kind: "additive", Audit: true}); len(rows.Items) != 3 {
		t.Fatal(rows)
	}
	if o.pond(site, pond).TodayGrams != 75 {
		t.Fatal("additives changed ration")
	}
}
