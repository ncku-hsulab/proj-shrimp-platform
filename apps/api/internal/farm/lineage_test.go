package farm

import "testing"

func TestOffspringScopesAndMixedPond(t *testing.T) {
	o := startOperations(t, ":memory:")
	const site, pond = "hualien", "6-1"
	save := func(id, at string, p Payload) Saved { return o.save(o.command(site, pond, id, at, p)) }
	parent := stockBody("A", 100)
	parent.Stock.Batch.Mother = "F001"
	a := save("", "01-01T08:00", parent).BatchID
	save("", "01-02T08:00", weighed(25, 5, 100))
	save("", "01-03T08:00", stockBody("B", 100))
	save("", "01-04T08:00", weighed(500, 5, 200))
	save(a, "01-05T08:00", weighed(30, 5, 100))
	x, err := o.db.Analysis(t.Context(), site)
	if err != nil || len(x.Lineages) != 2 {
		t.Fatalf("%v %+v", err, x.Lineages)
	}
	r := x.Lineages[0]
	if r.BatchID != a || r.Mother != "F001" || len(r.Points) != 2 || r.Points[0].Grams != 5 || r.Points[1].Grams != 6 || len(x.Lineages[1].Points) != 0 {
		t.Fatalf("%+v", x.Lineages)
	}
	if point := r.Points[0]; point.SampleCount != 5 || point.TotalWeightG == nil || *point.TotalWeightG != 25 {
		t.Fatalf("missing sampling basis: %+v", point)
	}
}

func TestSexSpecificLineages(t *testing.T) {
	o := startOperations(t, ":memory:")
	stock := o.save(o.command("hualien", "6-1", "", "01-01T08:00", stockBody("A", 100)))
	sample := weighed(24, 3, 100)
	sample.Observation.Sample.Sex = "female"
	sample.Observation.Sample.EstimatedCount = nil
	o.save(o.command("hualien", "6-1", stock.BatchID, "01-02T08:00", sample))
	data, err := o.db.Analysis(t.Context(), "hualien")
	if err != nil || len(data.Lineages) != 1 || len(data.Lineages[0].Points) != 1 || data.Lineages[0].Points[0].Sex != "female" {
		t.Fatalf("%v %+v", err, data.Lineages)
	}
}
func TestArchiveLabelScope(t *testing.T) {
	row := Lineage{Name: "B(公)", Points: []LineagePoint{{}, {Sex: "female"}}}
	normalizeImportedLineage("annan", &row)
	if row.Name != "B" || row.SourceName != "B(公)" || row.Points[0].Sex != "male" || row.Points[1].Sex != "female" {
		t.Fatal(row)
	}
	live := Lineage{Name: "B(公)", BatchID: "live"}
	normalizeImportedLineage("annan", &live)
	if live.Name != "B(公)" {
		t.Fatal(live)
	}
	archived := Lineage{Name: "P1 · 2025-01-01 起測", Pond: "P1"}
	normalizeImportedLineage("hualien", &archived)
	if archived.Name != "2025-01-01 起測" || archived.SourceName == "" {
		t.Fatal(archived)
	}
}
