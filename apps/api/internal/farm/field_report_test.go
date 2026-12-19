package farm

import (
	"reflect"
	"testing"
)

func TestIndividualWeightsSeparatePondMonthAndRepeatedAnimals(t *testing.T) {
	o := startOperations(t, ":memory:")
	const pond = "MT2-1"
	const site = "annan"
	batch := o.save(o.command(site, pond, "", "02-01T08:00", stockBody("眼標測試", 8))).BatchID
	save := func(at, tag, action string, weight *float64) {
		cmd := BroodCommand{Action: action, Tag: tag, WeightG: weight}
		if action == "tag" {
			cmd.Sex = "F"
		}
		if action == "retire" {
			cmd.Reason = "退場"
		}
		o.save(o.command(site, pond, batch, at, Payload{Brood: &cmd}))
	}
	save("02-02T08:00", "F-01", "tag", number(80.0))
	save("02-02T08:00", "F-02", "tag", nil)
	save("02-29T23:59", "F-01", "observe", number(12.0))
	save("03-01T00:00", "F-01", "observe", number(20.0))
	save("03-01T00:00", "F-01", "observe", number(22.0))
	save("03-02T12:15", "F-01", "retire", nil)
	save("03-03T15:00", "F-01", "tag", nil)
	sheet := testSheet(site, "weigh", pond, pond)
	sheet.Rows[0].Tag = "F-01"
	sheet.Rows[1].Tag = "F-02"
	f := o.issue(sheet)
	v := o.pond(site, pond).Version
	o.submit(f, PaperSubmit{Confirmed: true, At: sheetTime, Rows: []PaperReading{
		{Index: 0, Version: v, WeightG: number(32.0)},
		{Index: 1, Version: v, WeightG: number(30.0)},
	}})
	d := o.detail(PondQuery{Site: site, Pond: pond})
	wanted := []IndividualMonth{
		{Month: "2028-03", Readings: 4, Individuals: 3, FirstDate: "2028-03-01", LastDate: "2028-03-12", MeanWeightG: 28, MinWeightG: 22, MaxWeightG: 32},
		{Month: "2028-02", Readings: 1, Individuals: 1, FirstDate: "2028-02-29", LastDate: "2028-02-29", MeanWeightG: 12, MinWeightG: 12, MaxWeightG: 12},
	}
	if !reflect.DeepEqual(d.IndividualMonths, wanted) || d.Metrics.LatestWeightG != nil || len(d.Metrics.Growth) > 0 || d.Metrics.FCR != nil {
		t.Fatalf("unexpected individual or full-pond weights: %+v %+v", d.IndividualMonths, d.Metrics)
	}
	march := o.detail(PondQuery{Site: site, Pond: pond, Month: "2028-03"})
	if !reflect.DeepEqual(march.IndividualMonths, wanted[:1]) {
		t.Fatal(march.IndividualMonths)
	}
}

func TestChecklistReportKeepsSeparateChecksAndUnknownValues(t *testing.T) {
	o := startOperations(t, ":memory:")
	const pond = "MT1-2"
	o.save(o.command("annan", pond, "", "03-01T08:00", stockBody("紙本巡檢", 20)))
	var ids []string
	for _, at := range []string{sheetTime, "2028-03-12T14:00:00+08:00"} {
		f := o.issue(testSheet("annan", "checklist", pond))
		r := PaperReading{Version: o.pond("annan", pond).Version, Count: number(19), Molts: number(0), Deaths: number(1), ResidualK: "no", Note: "M 待查"}
		o.submit(f, PaperSubmit{At: at, Confirmed: true, Rows: []PaperReading{r}})
		ids = append(ids, f.ID)
	}
	d := o.detail(PondQuery{Site: "annan", Pond: pond, Month: "2028-03"})
	if len(d.Checklists) != 2 || d.Checklists[0].PaperID != ids[1] || d.Checklists[1].PaperID != ids[0] {
		t.Fatal(d.Checklists)
	}
	for _, x := range d.Checklists {
		r := x.Reading
		if r.Molts == nil || *r.Molts != 0 || r.Deaths == nil || *r.Deaths != 1 || r.ResidualK != "no" || r.ResidualM != "" || r.MaleCount != nil || r.Note != "M 待查" {
			t.Fatal(x)
		}
	}
	if len(o.detail(PondQuery{Site: "annan", Pond: pond, Month: "2028-02"}).Checklists) != 0 {
		t.Fatal("wrong month")
	}
}
