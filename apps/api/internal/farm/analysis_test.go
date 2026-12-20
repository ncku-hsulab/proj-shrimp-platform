package farm

import (
	"errors"
	"testing"

	"github.com/google/uuid"
)

func TestAnalysisLimitsWindowsAndResetsOnStockChange(t *testing.T) {
	o := startOperations(t, ":memory:")
	const site, pond = "hualien", "6-1"
	write := func(at string, v Payload) Saved { return o.save(o.command(site, pond, "", at, v)) }
	lot := write("01-01T09:00", stockBody("育成", 100)).BatchID
	write("01-02T09:00", weighed(40, 5, 101))
	write("02-14T10:00", dailyGrams(125))
	write("02-15T10:00", dailyGrams(175))
	write("02-17T12:00", waterReading(7))
	write("02-18T10:00", weighed(50, 5, 101))
	write("02-20T08:00", recorded(Observation{Water: &Water{Kind: "retest", TAN: number(0.)}}))
	write("02-27T08:00", recorded(Observation{Water: &Water{Kind: "monthly", TBC: number(0.), Vibrio: number(2.)}}))
	write("02-28T08:00", recorded(Observation{Water: &Water{Kind: "routine", Temperature: number(25.)}}))
	write("03-08T12:00", dailyGrams(400))
	write("03-09T12:00", dailyGrams(100))
	write("03-10T12:00", recorded(Observation{Feed: &Feed{Mode: "daily", Stopped: true}}))
	write("03-11T12:00", recorded(Observation{Feed: &Feed{Mode: "daily", Lines: []FeedLine{{Code: "0", Unit: "g", Planned: number(250.)}}}}))
	m := o.material(product(site, "carbon", "ADD", "mL"))
	write("03-12T12:00", recorded(Observation{Additive: &Additive{Material: MaterialRef{ID: m.ID, Version: m.Version}, Code: m.Code, Unit: m.Unit, Amount: 0.6}}))
	write("03-13T12:00", weighed(75, 5, 100))
	o.save(o.command("annan", "LR1", "", "03-01T15:00", stockBody("育苗", 50)))
	read := func() PondAnalysis {
		a, err := o.db.Analysis(t.Context(), site)
		if err != nil || len(a.Ponds) != 1 || a.Ponds[0].Pond != pond {
			t.Fatalf("analysis %+v err %v", a, err)
		}
		return a.Ponds[0]
	}
	p := read()
	if len(p.Weights) != 2 || *p.Weights[1].WeightG != 15 || p.RoutineAt[:10] != "2028-02-17" || p.RetestAt[:10] != "2028-02-20" || p.VibrioAt != p.TBCAt || p.TBCAt[:10] != "2028-02-27" {
		t.Fatal(p)
	}
	if len(p.Feeding) != 5 || p.Feeding[0].Date != "2028-02-15" || !p.Feeding[3].Stopped || p.Feeding[4].MissingOffers != 1 || p.Feeding[4].OfferedG != nil {
		t.Fatal(p.Feeding)
	}
	if len(p.Usage) != 2 || p.Usage[0].Amount != 100 || p.Usage[0].Additive || p.Usage[1].Amount != 0.6 || !p.Usage[1].Additive {
		t.Fatal(p.Usage)
	}
	o.save(o.command(site, pond, lot, "03-14T09:00", harvested(20)))
	if p = read(); len(p.Weights) != 0 || len(p.Feeding) != 5 {
		t.Fatal(p)
	}
	write("03-14T11:00", weighed(91, 5, 78))
	partial := weighed(112, 5, 80)
	partial.Observation.Sample.Sex = "female"
	write("03-15T11:00", partial)
	if p = read(); len(p.Weights) != 1 || p.Weights[0].Date != "2028-03-14" {
		t.Fatal(p.Weights)
	}
	if _, err := o.db.Analysis(t.Context(), ""); err == nil {
		t.Fatal("empty site accepted")
	}
}

func TestForecastWeightBoundariesAreSiteScopedAndUniqueWhileActive(t *testing.T) {
	o := startOperations(t, ":memory:")
	grade := func(site, code string) Material {
		item := product(site, "feed", code, "g")
		item.FromWeightG = number(0.)
		return item
	}
	save := func(m Material) error {
		_, err := o.db.SaveMaterial(t.Context(), operator(m.Site), MaterialChange{RequestID: uuid.NewString(), Item: m})
		return err
	}
	a := o.material(grade("hualien", "A"))
	o.material(grade("annan", "A"))
	b := grade("hualien", "B")
	if err := save(b); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	a.Active = false
	a = o.material(a)
	b = o.material(b)
	a.Active = true
	if err := save(a); !errors.Is(err, ErrConflict) {
		t.Fatal(err)
	}
	a.FromWeightG = number(20.)
	o.material(a)
	b.FromWeightG = number(-1.)
	if err := save(b); err == nil {
		t.Fatal("negative threshold accepted")
	}
	for _, m := range []Material{product("hualien", "additive", "C", "g"), product("annan", "feed", "C", "尾")} {
		m.FromWeightG = number(10.)
		if err := save(m); err == nil {
			t.Fatal("invalid forecast grade", m)
		}
	}
}
