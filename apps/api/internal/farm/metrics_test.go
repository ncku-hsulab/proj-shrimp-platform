package farm

import (
	"encoding/json"
	"math"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"
)

func metricAt(day string) time.Time {
	v, err := time.ParseInLocation("2006-01-02T15:04", day, observationZone)
	if err != nil {
		panic(err)
	}
	return v
}

func weightRow(at, batch, sex string, total float64, n int, estimate *int) MetricInput {
	return MetricInput{ID: at + batch + sex, At: metricAt(at), BatchID: batch, Observation: Observation{Sample: &Sample{
		SampleCount: &n, TotalWeightG: &total, EstimatedCount: estimate, Sex: sex,
	}}}
}

func feedRow(at string, f Feed) MetricInput {
	return MetricInput{ID: at, At: metricAt(at), Observation: Observation{Feed: &f}}
}

func dailyFeedRow(day string, grams float64) MetricInput {
	return feedRow(day+"T10:00", Feed{Mode: "daily", Lines: []FeedLine{{Code: "1", Unit: "g", Offered: &grams}}})
}

func mustMeasure(t *testing.T, site, month string, rows []MetricInput) Metrics {
	t.Helper()
	metrics, err := Measure(site, month, rows)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := json.Marshal(metrics); err != nil {
		t.Fatalf("unencodable metrics %v", err)
	}
	return metrics
}

func assertAmount(t *testing.T, got *float64, want float64) {
	t.Helper()
	if got == nil {
		t.Fatalf("missing number, expected %v", want)
	}
	if math.IsNaN(*got) || math.Abs(*got-want) > 1e-10 {
		t.Errorf("got %g, expected %g", *got, want)
	}
}

func TestGrowthChronology(t *testing.T) {
	rows := []MetricInput{
		weightRow("2028-03-02T08:00", "A", "mixed", 30, 2, nil),
		weightRow("2028-02-28T08:00", "A", "", 20, 2, observationPtr(700)),
		weightRow("2028-03-04T12:00", "A", "", 20, 2, nil),
		{At: metricAt("2028-03-03T11:00"), StockChange: true},
		weightRow("2028-03-02T11:00", "A", "", 32, 2, nil),
		{At: metricAt("2028-03-04T10:00"), BatchID: "A", Observation: Observation{Sample: &Sample{EstimatedCount: observationPtr(599)}}},
		{At: metricAt("2028-03-04T13:00"), Observation: Observation{Check: &Check{EstimatedCount: observationPtr(600)}}},
		{At: metricAt("2028-03-04T14:00"), Observation: Observation{Water: &Water{Kind: "routine", PH: observationPtr(8.1)}}},
		{At: metricAt("2028-03-04T14:30"), Observation: Observation{Journal: &Journal{Kind: "handover", Text: "複測正常"}}},
	}
	before := slices.Clone(rows)
	metrics := mustMeasure(t, "annan", "2028-03", rows)
	if !reflect.DeepEqual(before, rows) {
		t.Fatal("input order was mutated")
	}
	if len(metrics.Growth) != 4 || metrics.SampleDays != 2 || metrics.EstimatedCount == nil || *metrics.EstimatedCount != 600 || metrics.EstimateDate != "2028-03-04" {
		t.Fatalf("bad summary %+v", metrics)
	}
	first, second, count, latest := metrics.Growth[0], metrics.Growth[1], metrics.Growth[2], metrics.Growth[3]
	if first.PreviousDate != "2028-02-28" || second.PreviousDate != first.PreviousDate || count.WeightG != nil || count.ADG != nil {
		t.Fatal("mixed sampling dates or confused count-only with weight")
	}
	assertAmount(t, first.ADG, 5.0/3)
	assertAmount(t, second.ADG, 2)
	assertAmount(t, latest.ADG, -3)
	assertAmount(t, metrics.LatestWeightG, 10)
	assertAmount(t, metrics.LatestADG, -3)
	if !latest.StockChanged || first.StockChanged {
		t.Error("stock change not scoped to interval")
	}
	// Insert an earlier observation and recompute downstream values.
	rows = append(rows, weightRow("2028-03-01T07:00", "A", "", 12, 1, nil))
	revised := mustMeasure(t, "annan", "2028-03", rows)
	assertAmount(t, revised.Growth[1].ADG, 3)
	assertAmount(t, revised.Growth[2].ADG, 4)
	assertAmount(t, revised.LatestADG, -3)
}

func TestGrowthSeparatesBatchAndSex(t *testing.T) {
	rows := []MetricInput{
		weightRow("2028-01-01T07:00", "A", "female", 30, 2, nil),
		weightRow("2028-01-02T07:00", "A", "male", 20, 2, nil),
		weightRow("2028-01-02T08:00", "B", "female", 42, 2, nil),
		weightRow("2028-01-03T07:00", "A", "female", 32, 2, observationPtr(125)),
		weightRow("2028-01-04T08:00", "A", "male", 24, 2, observationPtr(143)),
	}
	m := mustMeasure(t, "annan", "", rows)
	if len(m.Growth) != 5 || m.SampleDays != 4 || m.EstimatedCount != nil {
		t.Fatalf("wrong sex or batch grouping %+v", m)
	}
	for _, point := range m.Growth[:3] {
		if point.ADG != nil {
			t.Error("first weight should not have ADG")
		}
	}
	assertAmount(t, m.Growth[3].ADG, 0.5)
	assertAmount(t, m.Growth[4].ADG, 1)
}

func TestWorkingDayMealMassAndVisual(t *testing.T) {
	rows := []MetricInput{
		feedRow("2028-01-01T01:00", Feed{Day: "2027-12-31", Mode: "meal", Meal: 2, Lines: []FeedLine{
			{Code: "1", Unit: "kg", Planned: observationPtr(0.05), Offered: observationPtr(0.04), Residual: observationPtr(0.01)},
			{Code: "P", Unit: "g", Offered: observationPtr(1.5), Residual: observationPtr(0.25)},
			{Code: "藻", Unit: "mL", Offered: observationPtr(7.0)},
		}}),
		feedRow("2027-12-31T08:00", Feed{Mode: "meal", Meal: 1, Stopped: true}),
		feedRow("2027-12-29T08:00", Feed{Mode: "meal", Meal: 1, Stopped: true}),
		feedRow("2028-01-01T01:10", Feed{Mode: "meal", Meal: 1, Lines: []FeedLine{
			{Code: "1", Unit: "g", Offered: observationPtr(0.0)},
			{Code: "2", Unit: "g", Offered: observationPtr(4.0), ResidualSeen: observationPtr(false)},
		}}),
	}
	dec := mustMeasure(t, "annan", "2027-12", rows)
	if len(dec.Feeding) != 2 || dec.RecordedDays != 2 || !dec.OtherUnits || dec.MissingOffers != 0 {
		t.Fatalf("bad meal summary %+v", dec)
	}
	if !dec.Feeding[0].Stopped || dec.Feeding[1].Stopped || dec.Feeding[1].Meals != 2 {
		t.Fatalf("stopped status on mixed day %+v", dec.Feeding)
	}
	assertAmount(t, dec.Feeding[0].OfferedG, 0)
	assertAmount(t, dec.PlannedG, 50)
	assertAmount(t, dec.OfferedG, 41.5)
	assertAmount(t, dec.ResidualG, 10.25)
	assertAmount(t, dec.ConsumedG, 31.25)
	jan := mustMeasure(t, "annan", "2028-01", rows)
	if len(jan.Feeding) != 1 || jan.ResidualG != nil || jan.ConsumedG != nil {
		t.Fatalf("visual observation turned into a weight %+v", jan)
	}
	assertAmount(t, jan.OfferedG, 4)
	all := mustMeasure(t, "annan", "", rows)
	if all.ConsumedG != nil || all.ResidualG != nil || all.RecordedDays != 3 {
		t.Fatal("incomplete residual must not produce consumption")
	}
	assertAmount(t, all.OfferedG, 45.5)
}

func TestMissingVersusZero(t *testing.T) {
	rows := []MetricInput{
		feedRow("2028-06-01T12:00", Feed{Mode: "daily", Lines: []FeedLine{{Code: "P", Unit: "g", Planned: observationPtr(2.0)}}}),
		dailyFeedRow("2028-06-02", 0),
		feedRow("2028-06-03T12:00", Feed{Mode: "daily", Stopped: true}),
	}
	m := mustMeasure(t, "hualien", "", rows)
	if len(m.Feeding) != 3 || m.Feeding[0].OfferedG != nil || m.RecordedDays != 2 || m.MissingOffers != 1 {
		t.Fatalf("unrecorded mass counted as zero %+v", m)
	}
	if m.Feeding[1].Stopped || !m.Feeding[2].Stopped {
		t.Fatal("zero and explicit stop must be distinguishable")
	}
	assertAmount(t, m.Feeding[1].OfferedG, 0)
	assertAmount(t, m.Feeding[2].OfferedG, 0)
	if m.ConsumedG != nil {
		t.Fatal("partial entries cannot give total consumption")
	}
	empty := mustMeasure(t, "hualien", "2028-07", rows)
	if empty.Growth == nil || empty.Feeding == nil || empty.OfferedG != nil || empty.LatestWeightG != nil || empty.LatestADG != nil || empty.EstimatedCount != nil {
		t.Fatalf("empty data should return arrays and unknown quantities %+v", empty)
	}
}

func TestMonthlyFCR(t *testing.T) {
	rows := []MetricInput{
		weightRow("2027-12-29T08:00", "A", "", 8, 1, observationPtr(100)),
		weightRow("2027-12-30T08:00", "A", "", 12, 1, nil),
		weightRow("2028-01-01T08:00", "A", "", 11, 1, nil),
		weightRow("2028-01-02T08:00", "A", "", 13, 1, nil),
		dailyFeedRow("2027-12-30", 600), // window starts after this date
		dailyFeedRow("2027-12-31", 120),
		dailyFeedRow("2028-01-02", 180),
		dailyFeedRow("2028-01-03", 900), // after the month’s last weighing
	}
	m := mustMeasure(t, "hualien", "2028-01", rows)
	if m.FCRReason != "" || m.FCRMissingDays != 1 || m.FCRStart != "2027-12-30" || m.FCREnd != "2028-01-02" {
		t.Fatalf("unexpected interval %+v", m)
	}
	// (120+180) / ((11+13)/2*100 - (8+12)/2*100).
	assertAmount(t, m.FCR, 1.5)
	assertAmount(t, m.OfferedG, 1080)
	rows = append(rows, feedRow("2028-01-01T08:00", Feed{Mode: "daily", Stopped: true}))
	m = mustMeasure(t, "hualien", "2028-01", rows)
	if m.FCRMissingDays != 0 {
		t.Fatal("explicit stop counted as missing day")
	}
	assertAmount(t, m.FCR, 1.5)
}

func TestMonthlyFCRGuards(t *testing.T) {
	base := weightRow("2028-02-29T08:00", "A", "", 10, 1, observationPtr(100))
	end := weightRow("2028-03-02T08:00", "A", "", 12, 1, observationPtr(90))
	feed := dailyFeedRow("2028-03-01", 50)
	extraBatch := weightRow("2028-03-01T10:00", "B", "", 11, 1, observationPtr(80))
	unknown := feedRow("2028-03-01T10:00", Feed{Mode: "daily", Lines: []FeedLine{{Code: "藻", Unit: "mL", Offered: observationPtr(1.0)}}})
	planned := feedRow("2028-03-01T10:00", Feed{Mode: "daily", Lines: []FeedLine{{Code: "P", Unit: "g", Planned: observationPtr(2.0)}}})
	for _, c := range []struct {
		reason string
		rows   []MetricInput
	}{
		{"有效秤重", []MetricInput{base, feed}},
		{"沒有實投量", []MetricInput{base, end, planned}},
		{"非重量餌料", []MetricInput{base, end, unknown}},
		{"存量異動", []MetricInput{base, end, feed, {At: metricAt("2028-03-01T12:00"), StockChange: true}}},
		{"多個批次", []MetricInput{base, end, feed, extraBatch}},
		{"批次不同", []MetricInput{base, feed, extraBatch}},
		{"推估尾數", []MetricInput{weightRow("2028-02-29T08:00", "A", "", 10, 1, nil), end, feed}},
		{"未增加", []MetricInput{base, weightRow("2028-03-01T08:00", "A", "", 8, 1, nil), feed}},
		{"超出", []MetricInput{weightRow("2028-02-29T08:00", "A", "", math.SmallestNonzeroFloat64, 1, observationPtr(1)), weightRow("2028-03-02T08:00", "A", "", math.SmallestNonzeroFloat64*2, 1, nil), feed}},
	} {
		got := mustMeasure(t, "hualien", "2028-03", c.rows)
		if got.FCR != nil || !strings.Contains(got.FCRReason, c.reason) {
			t.Errorf("wanted %q, got %+v", c.reason, got)
		}
	}
}

func TestMeasureInvalidInputs(t *testing.T) {
	first := dailyFeedRow("2028-01-01", 10)
	huge := feedRow("2028-01-02T08:00", Feed{Mode: "daily", Lines: []FeedLine{{Code: "0", Unit: "kg", Offered: observationPtr(math.MaxFloat64 / 1800)}}})
	alsoHuge := feedRow("2028-01-03T08:00", *huge.Observation.Feed)
	overflow := feedRow("2028-01-02T09:00", Feed{Mode: "daily", Lines: []FeedLine{
		{Code: "0", Unit: "kg", Offered: observationPtr(math.MaxFloat64 / 1800)},
		{Code: "1", Unit: "kg", Offered: observationPtr(math.MaxFloat64 / 1800)},
	}})
	for _, c := range []struct {
		site, month string
		rows        []MetricInput
	}{
		{"missing", "", nil},
		{"annan", "2028-13", nil},
		{"annan", "", []MetricInput{{}}},
		{"annan", "", []MetricInput{first}},
		{"hualien", "", []MetricInput{feedRow("2028-01-01T07:00", Feed{Day: "2027-12-31", Mode: "daily", Stopped: true})}},
		{"hualien", "", []MetricInput{first, first}},
		{"hualien", "", []MetricInput{huge, alsoHuge}},
		{"hualien", "", []MetricInput{overflow}},
	} {
		if _, err := Measure(c.site, c.month, c.rows); err == nil {
			t.Errorf("accepted invalid inputs %+v", c)
		}
	}
}

func TestNurserySurvival(t *testing.T) {
	n := observationPtr(10000)
	retained, sent := observationPtr(2000), observationPtr(6000)
	got, reason := NurserySurvival(retained, sent, n)
	if reason != "" {
		t.Fatal(reason)
	}
	assertAmount(t, got, 80)
	got, reason = NurserySurvival(observationPtr(0), observationPtr(0), n)
	if reason != "" {
		t.Fatal(reason)
	}
	assertAmount(t, got, 0)
	for _, c := range [][3]*int{
		{nil, sent, n}, {retained, nil, n}, {retained, sent, nil},
		{retained, sent, observationPtr(0)}, {retained, sent, observationPtr(7999)},
		{observationPtr(-1), sent, n}, {observationPtr(math.MaxInt), observationPtr(1), observationPtr(math.MaxInt)},
	} {
		if rate, msg := NurserySurvival(c[0], c[1], c[2]); rate != nil || msg == "" {
			t.Fatalf("expected missing rate, got %v %q", rate, msg)
		}
	}
}

func TestFCREstimateCannotCrossMovement(t *testing.T) {
	pre := weightRow("2028-06-30T07:00", "A", "", 8, 1, observationPtr(100))
	post := weightRow("2028-07-01T08:00", "A", "", 10, 1, nil)
	count := MetricInput{At: metricAt("2028-07-04T08:00"), BatchID: "A", Observation: Observation{Sample: &Sample{EstimatedCount: observationPtr(10)}}}
	move := MetricInput{At: metricAt("2028-07-02T09:00"), StockChange: true}
	r := []MetricInput{pre, post, dailyFeedRow("2028-07-01", 180), move, count}
	// Count after the partial harvest must not replace the previous estimate.
	assertAmount(t, mustMeasure(t, "hualien", "2028-07", r).FCR, 0.9)
	r[0].Observation.Sample.EstimatedCount = nil
	otherBatch := MetricInput{At: metricAt("2028-05-25T08:00"), BatchID: "B", Observation: Observation{Sample: &Sample{EstimatedCount: observationPtr(120)}}}
	outOfRange := weightRow("2028-04-22T08:00", "A", "", 8, 1, observationPtr(99))
	r = append(r, otherBatch, outOfRange)
	m := mustMeasure(t, "hualien", "2028-07", r)
	if m.FCR != nil || !strings.Contains(m.FCRReason, "推估尾數") {
		t.Fatalf("crossed batch %+v", m)
	}
	r[0].Observation.Sample.EstimatedCount = observationPtr(100)
	r = append(r, feedRow("2028-07-09T07:00", Feed{Mode: "daily", Stopped: true, Lines: []FeedLine{{Code: "0", Unit: "g", Planned: observationPtr(1.0)}}}))
	assertAmount(t, mustMeasure(t, "hualien", "2028-07", r).FCR, 0.9)
}

func TestFCRIgnoresCountBeforeStocking(t *testing.T) {
	rows := []MetricInput{
		{At: metricAt("2028-05-31T08:00"), Observation: Observation{Sample: &Sample{EstimatedCount: observationPtr(100)}}},
		{At: metricAt("2028-06-01T08:00"), StockChange: true},
		weightRow("2028-06-30T07:00", "A", "", 8, 1, nil),
		weightRow("2028-07-01T08:00", "A", "", 10, 1, observationPtr(90)),
		dailyFeedRow("2028-07-01", 100),
	}
	got := mustMeasure(t, "hualien", "2028-07", rows)
	if got.FCR != nil || !strings.Contains(got.FCRReason, "推估尾數") {
		t.Fatalf("unexpected result %+v", got)
	}
}
