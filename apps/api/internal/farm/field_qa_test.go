package farm

import (
	"math"
	"reflect"
	"slices"
	"strings"
	"testing"
)

// A partially completed mixed feed row still contributes all measured grams.
// Incomplete days must remain visible in the coverage warning.
func TestFieldQAPartiallyRecordedFeedForMonthlyFCR(t *testing.T) {
	const site, pond = "hualien", "12A-1"
	o := startOperations(t, ":memory:")
	save := func(at string, p Payload) { t.Helper(); o.save(o.command(site, pond, "", at, p)) }
	save("01-30T08:00", stockBody("混料紀錄", 100))
	save("01-31T08:00", weighed(10, 1, 100))
	save("02-01T08:00", dailyGrams(300))
	save("02-02T08:00", recorded(Observation{Feed: &Feed{Mode: "daily", Lines: []FeedLine{
		{Code: "甲", Unit: "g", Offered: observationPtr(50.0)},
		{Code: "乙", Unit: "g", Planned: observationPtr(10.0)},
	}}}))
	save("02-02T12:00", weighed(12, 1, 100))
	row := monthRow(t, o.month(site, "2028-02"), pond)
	if row.MissingOffers != 1 || row.FCRMissingDays != 1 || row.FeedDays != 2 {
		t.Fatalf("partial day missing or treated as complete: %+v", row)
	}
	assertAmount(t, row.OfferedG, 350)
	assertAmount(t, row.FCR, 1.75)
	b := row.FCRBasis
	if b == nil || b.CompleteDays != 1 || b.IncompleteDays != 1 {
		t.Fatalf("wrong coverage %+v", b)
	}
	assertAmount(t, b.OfferedG, 350)
	assertAmount(t, b.GainG, 200)
	if details := o.detail(PondQuery{Site: site, Pond: pond, Month: "2028-02"}); !reflect.DeepEqual(details.Metrics.FCRBasis, b) {
		t.Fatal("inconsistent FCR basis for site and pond reports")
	}
}

// This spans the Taipei month boundary. The dispatcher's source is archived
// before arrival and the independently counted receipt exceeds the estimate.
// A simultaneous eye-tag retirement and reuse must not lose or add an animal.
func TestFieldQAInterSiteCutoffAndTagReuse(t *testing.T) {
	const south, east = "annan", "hualien"
	o := startOperations(t, ":memory:")
	lot := o.save(o.command(south, "LR1", "", "02-25T08:00", stockBody("兩地同批", 100))).BatchID
	o.save(o.command(south, "LR1", lot, "02-27T09:00", moved("retain", 20, Allocation{Pond: "M1", Count: 20})))
	tag := func(pond, at string, b BroodCommand) string {
		t.Helper()
		b.Tag = "QA-001"
		return o.save(o.command(south, pond, lot, at, Payload{Brood: &b})).ID
	}
	first := tag("M1", "02-28T10:00", BroodCommand{Action: "tag", Sex: "F"})
	tag("M1", "02-29T19:30", BroodCommand{Action: "visit", To: "SP1"})
	send := o.command(south, "LR1", lot, "02-29T23:58", moved("send", 80))
	send.Move.Basis = "estimated"
	outgoing := o.save(send)
	o.save(o.command(south, "LR1", "", "02-29T23:59", changeStatus("close")))
	receipt := o.command(east, "12A-1", "", "03-01T00:00", Payload{Receive: &Receipt{
		ShipmentID: outgoing.ID, Received: 82, Basis: "counted", Explanation: "實收大於估計，待核",
		Destinations: []Allocation{{Pond: "12A-1", Count: 38}, {Pond: "12A-2", Count: 44}},
	}})
	receipt.At = "2028-02-29T16:00:00Z"
	o.save(receipt)
	tag("SP1", "03-01T00:00", BroodCommand{Action: "retire", Reason: "移除"})
	second := tag("M1", "03-01T00:00", BroodCommand{Action: "tag", Sex: "F"})
	tag("M1", "03-01T00:00", BroodCommand{Action: "visit", To: "SP1"})
	tag("SP1", "03-01T00:05", BroodCommand{Action: "return"})
	// Every prior month's closing balance, including tagged animals, must
	// agree with both replay and the following month's opening balance.
	for _, site := range []string{south, east} {
		feb := o.month(site, "2028-02")
		march := o.month(site, "2028-03")
		for _, report := range []MonthReport{feb, march} {
			view, err := o.db.History(t.Context(), site, report.AsOf)
			if err != nil {
				t.Fatal(err)
			}
			if report.Month == "2028-02" {
				if len(view.Pending) != 1 || view.Pending[0].Sent != 80 || view.Pending[0].Received != nil {
					t.Fatalf("future arrival visible: %+v", view.Pending)
				}
			} else if len(view.Pending) != 0 {
				t.Fatal("receipt still in transit")
			}
			byCycle := map[string]int{}
			for _, p := range view.Ponds {
				if p.CycleID == "" {
					continue
				}
				byCycle[p.CycleID] = p.Tagged
				for _, h := range p.Holdings {
					byCycle[p.CycleID] += h.Count
				}
			}
			for _, row := range report.Rows {
				if n := byCycle[row.Cycle.ID]; n != row.ClosingCount {
					t.Errorf("%s %s %s end %d, history %d", site, row.Pond, report.Month, row.ClosingCount, n)
				}
				delete(byCycle, row.Cycle.ID)
			}
			if len(byCycle) > 0 {
				t.Errorf("missing %s %s rows: %+v", site, report.Month, byCycle)
			}
		}
		if site == south {
			if monthRow(t, feb, "LR1").Sent != 80 || monthRow(t, feb, "LR1").Status != "closed" || monthRow(t, march, "M1").OpeningCount != 19 || monthRow(t, march, "SP1").OpeningCount != 1 || monthRow(t, march, "SP1").Retired != 1 {
				t.Fatal("wrong month of dispatch/retirement")
			}
		} else if len(feb.Rows) != 0 || len(march.Rows) != 2 || monthRow(t, march, "12A-1").Received != 38 || monthRow(t, march, "12A-2").Received != 44 {
			t.Fatal("wrong month or duplicated receipt")
		}
	}
	roster, err := o.db.Brood(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	if len(roster.Retired) != 1 || len(roster.Animals) != 1 || roster.Retired[0].ID != first || roster.Animals[0].ID != second || roster.Animals[0].Pond != "M1" {
		t.Fatal("retired tag leaked into new animal")
	}
	live := len(roster.Animals)
	for _, stay := range o.trace(lot).Stays {
		live += stay.Count
	}
	if live != 100+(82-80)-1 {
		t.Fatalf("two-site headcount = %d", live)
	}
}

// An explicit overnight working day assigns the grams to February. The
// physical meal, however, was fed to a different stock from the 29th's
// weighing. Such a feed amount cannot yield a comparable February FCR.
func TestFieldQAOvernightMealAfterInventoryChange(t *testing.T) {
	const site, pond = "annan", "NR2-3"
	o := startOperations(t, ":memory:")
	save := func(at string, p Payload) Saved { t.Helper(); return o.save(o.command(site, pond, "", at, p)) }
	lot := save("01-30T09:00", stockBody("月底跨夜", 100)).BatchID
	save("01-31T08:00", weighed(10, 1, 100))
	save("02-29T19:00", weighed(12, 1, 100))
	o.save(o.command(site, pond, lot, "03-01T00:12", moved("transfer", 90, Allocation{Pond: "NR2-4", Count: 90})))
	save("03-01T00:30", recorded(Observation{Feed: &Feed{Mode: "meal", Meal: 4, Day: "2028-02-29", Lines: []FeedLine{{Code: "甲", Offered: observationPtr(100.0), Unit: "g"}}}}))
	row := monthRow(t, o.month(site, "2028-02"), pond)
	assertAmount(t, row.OfferedG, 100)
	if row.ClosingCount != 100 || row.MovedOut != 0 {
		t.Fatal("physical movement should remain in March")
	}
	if row.FCR != nil || !strings.Contains(row.FCRReason, "跨夜") {
		t.Fatalf("a meal recorded after 90/100 animals left cannot be attributed to the old balance: %+v", row)
	}
}

// The current-month endpoint uses the mean of compatible whole-pond
// weighings. A later sex-specific measurement is still the last measurement
// shown in the report and must not become part of that endpoint.
func TestFieldQAMonthlyBasisCalendarAndLatestScope(t *testing.T) {
	const site, pond = "hualien", "12B-2"
	o := startOperations(t, ":memory:")
	save := func(at string, p Payload) Saved { t.Helper(); return o.save(o.command(site, pond, "", at, p)) }
	lot := save("01-30T07:00", stockBody("混養追蹤", 100)).BatchID
	save("01-30T08:00", weighed(8, 1, 100))
	save("01-31T08:00", recorded(Observation{Sample: &Sample{TotalWeightG: observationPtr(24.0), SampleCount: observationPtr(2)}}))
	save("01-31T08:40", dailyGrams(500))
	save("02-01T08:00", weighed(11, 1, 100))
	save("02-01T09:00", dailyGrams(87))
	save("02-02T08:00", weighed(13, 1, 100))
	save("02-02T10:00", recorded(Observation{Feed: &Feed{Mode: "daily", Stopped: true}}))
	save("02-03T08:00", dailyGrams(11))
	male := weighed(32, 2, 50)
	male.Observation.Sample.Sex = "male"
	o.save(o.command(site, pond, lot, "02-03T09:00", male))
	save("02-04T00:00", changeStatus("hold"))
	save("02-05T09:00", waterReading(7.3))
	save("02-29T10:00", changeStatus("resume"))
	save("02-29T11:00", recorded(Observation{Sample: &Sample{EstimatedCount: observationPtr(95)}}))
	row := monthRow(t, o.month(site, "2028-02"), pond)
	dates := []string{"2028-02-01", "2028-02-02", "2028-02-03", "2028-02-29"}
	if !slices.Equal(row.ActiveDates, dates) || row.ActiveDays != len(dates) || row.MissingFeedDays != 1 || row.StoppedDays != 1 {
		t.Fatalf("wrong calendar %+v", row)
	}
	if row.LatestSample == nil || *row.LatestSample != (SampleScope{Date: "2028-02-03", Sex: "male", BatchID: lot}) {
		t.Fatalf("count-only or pond-wide sample replaced latest sex-specific scope %+v", row.LatestSample)
	}
	assertAmount(t, row.LatestWeightG, 16)
	assertAmount(t, row.OfferedG, 98)
	basis := row.FCRBasis
	if basis == nil || basis.Previous.LastWeightDate != "2028-01-31" || basis.Current.LastWeightDate != "2028-02-02" || basis.Previous.EstimateDate != "2028-01-30" || basis.Current.EstimateDate != "2028-02-29" || basis.CompleteDays != 2 || basis.IncompleteDays != 0 {
		t.Fatalf("wrong FCR endpoints or coverage %+v", basis)
	}
	if basis.Previous.EstimatedCount == nil || *basis.Previous.EstimatedCount != 100 || basis.Current.EstimatedCount == nil || *basis.Current.EstimatedCount != 95 {
		t.Fatal("misattributed estimated counts")
	}
	assertAmount(t, basis.Previous.MeanWeightG, 10)
	assertAmount(t, basis.Current.MeanWeightG, 12)
	assertAmount(t, basis.Previous.BiomassG, 1000)
	assertAmount(t, basis.Current.BiomassG, 1140)
	assertAmount(t, basis.GainG, 140)
	assertAmount(t, basis.OfferedG, 87)
	assertAmount(t, row.FCR, 87.0/140)
}

// No completely registered day is required if actual weights are present.
// In contrast, an unmeasured weight stays absent, even if there is a plan.
func TestFieldQAIncompleteOnlyWindow(t *testing.T) {
	for _, tc := range []struct {
		name   string
		actual *float64
	}{{"unknown", nil}, {"zero", observationPtr(0.0)}, {"positive", observationPtr(20.0)}} {
		t.Run(tc.name, func(t *testing.T) {
			rows := []MetricInput{
				weightRow("2028-02-29T08:00", "", "", 10, 1, observationPtr(100)),
				weightRow("2028-03-01T08:00", "", "", 12, 1, nil),
				feedRow("2028-03-01T08:15", Feed{Mode: "daily", Lines: []FeedLine{
					{Code: "A", Unit: "g", Offered: tc.actual, Planned: observationPtr(25.0)},
					{Code: "B", Unit: "g", Planned: observationPtr(5.0)},
				}}),
			}
			m := mustMeasure(t, "hualien", "2028-03", rows)
			basis := m.FCRBasis
			if basis == nil || basis.CompleteDays != 0 || basis.IncompleteDays != 1 || basis.Current.EstimateDate != "2028-02-29" {
				t.Fatalf("incomplete day or previous-month estimate missing: %+v", basis)
			}
			if tc.actual == nil {
				if m.FCR != nil || basis.OfferedG != nil || m.FCRReason == "" {
					t.Fatalf("plan incorrectly counted as actual %+v", m)
				}
			} else {
				assertAmount(t, basis.OfferedG, *tc.actual)
				assertAmount(t, m.FCR, *tc.actual/200)
			}
		})
	}
}

func TestFieldQABasisFiniteJSON(t *testing.T) {
	previous := weightRow("2028-02-28T10:00", "", "", 1, 1, observationPtr(2))
	current := weightRow("2028-03-01T08:00", "", "", math.MaxFloat64, 1, observationPtr(2))
	// mustMeasure serializes all fields, including a partially available basis.
	result := mustMeasure(t, "hualien", "2028-03", []MetricInput{previous, current, dailyFeedRow("2028-03-01", 2)})
	if result.FCR != nil || result.FCRBasis == nil || result.FCRBasis.Current.BiomassG != nil || result.FCRReason == "" {
		t.Fatalf("overflowed biomass: %+v", result)
	}
	current = weightRow("2028-03-01T08:00", "", "", 2, 1, observationPtr(2))
	meal := Feed{Mode: "daily", Lines: []FeedLine{{Code: "A", Unit: "kg", Offered: observationPtr(math.MaxFloat64 / 1800)}}}
	result = mustMeasure(t, "hualien", "2028-03", []MetricInput{previous, current, feedRow("2028-02-29T12:00", meal), feedRow("2028-03-01T12:00", meal)})
	if result.FCR != nil || result.FCRBasis == nil || result.FCRBasis.OfferedG != nil || result.FCRReason == "" {
		t.Fatalf("overflowed two-month feed amount: %+v", result)
	}
}

func TestFieldQASameInstantOvernightMealBeforeMove(t *testing.T) {
	const site, pond, instant = "annan", "LR7", "03-01T00:15"
	o := startOperations(t, ":memory:")
	lot := o.save(o.command(site, pond, "", "01-31T07:00", stockBody("月底投料後移出", 100))).BatchID
	o.save(o.command(site, pond, "", "01-31T08:00", weighed(10, 1, 100)))
	o.save(o.command(site, pond, "", "02-29T19:00", weighed(12, 1, 100)))
	meal := func(g float64) Command {
		t.Helper()
		return o.command(site, pond, "", instant, recorded(Observation{Feed: &Feed{Mode: "meal", Meal: 3, Day: "2028-02-29", Lines: []FeedLine{{Code: "A", Unit: "g", Offered: &g}}}}))
	}
	original := o.save(meal(110))
	o.save(o.command(site, pond, lot, instant, moved("transfer", 80, Allocation{Pond: "LR8", Count: 80})))
	correction := meal(100)
	correction.Supersedes, correction.Note = original.ID, "同一時刻的投料校正"
	o.save(correction)
	row := monthRow(t, o.month(site, "2028-02"), pond)
	assertAmount(t, row.OfferedG, 100)
	assertAmount(t, row.FCR, 0.5)
	if row.ClosingCount != 100 || row.MovedOut != 0 {
		t.Fatal("March movement leaked into February")
	}
	march := monthRow(t, o.month(site, "2028-03"), pond)
	if march.MovedOut != 80 || march.ClosingCount != 20 || march.OfferedG != nil || march.FeedDays != 0 {
		t.Fatalf("March includes an overnight meal from February: %+v", march)
	}
}
