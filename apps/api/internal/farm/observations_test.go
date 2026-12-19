package farm

import (
	"encoding/json"
	"math"
	"strings"
	"testing"
	"time"
)

func observationPtr[T any](x T) *T { return &x }

func TestObservationKindAndLifecycle(t *testing.T) {
	examples := []struct {
		kind  string
		value Observation
	}{
		{"water", Observation{Water: &Water{Kind: "routine", Color: "淺綠"}}},
		{"feed", Observation{Feed: &Feed{Mode: "daily", Stopped: true}}},
		{"sample", Observation{Sample: &Sample{EstimatedCount: observationPtr(0)}}},
		{"check", Observation{Check: &Check{Findings: "追蹤"}}},
		{"journal", Observation{Journal: &Journal{Kind: "monthly", Text: "月底結算"}}},
	}
	for _, example := range examples {
		for _, status := range []string{"active", "holding", "empty", "disabled", "unknown"} {
			kind, err := example.value.Validate("hualien", status)
			accepted := status == "active" || status == "holding" && example.kind == "water"
			if accepted && (err != nil || kind != example.kind) || !accepted && (err == nil || kind != "") {
				t.Errorf("kind %q status %q returned %q, %v", example.kind, status, kind, err)
			}
		}
	}
	if _, err := examples[0].value.Validate("other", "active"); err == nil {
		t.Fatal("unknown site accepted")
	}
	if _, err := (Observation{}).Validate("annan", "active"); err == nil {
		t.Fatal("missing payload accepted")
	}
	combined := examples[0].value
	combined.Feed = examples[1].value.Feed
	if _, err := combined.Validate("hualien", "holding"); err == nil {
		t.Fatal("multiple payloads accepted")
	}
}

func TestObservationJSONPreservesZeros(t *testing.T) {
	for _, raw := range []string{
		`{"water":{"kind":"routine","tan":0,"nitrite":0}}`,
		`{"sample":{"estimatedCount":0}}`,
		`{"feed":{"mode":"meal","meal":2,"lines":[{"code":"P","unit":"g","offered":0,"residualSeen":false}]}}`,
		`{"check":{"stages":[{"stage":"Z1","percent":0},{"stage":"Z2"}],"dead":0}}`,
		`{"journal":{"kind":"incident","text":"複查","waterChangePercent":0}}`,
	} {
		var o Observation
		if err := json.Unmarshal([]byte(raw), &o); err != nil {
			t.Fatal(err)
		}
		if _, err := o.Validate("annan", "active"); err != nil {
			t.Fatal(err)
		}
		back, err := json.Marshal(o)
		if err != nil || string(back) != raw {
			t.Errorf("changed %s -> %s, %v", raw, back, err)
		}
	}
}

func TestWaterValidation(t *testing.T) {
	for _, w := range []Water{
		{Kind: "retest", PHMin: observationPtr(0.0), PHMax: observationPtr(14.0)},
		{Kind: "monthly", Vibrio: observationPtr(0.0), TBC: observationPtr(0.0)},
		{Kind: "routine", Temperature: observationPtr(60.0), PH: observationPtr(8.2), TAN: observationPtr(0.0)},
		{Kind: "routine", Oxygen: observationPtr(4.7), KH: observationPtr(32.4), Calcium: observationPtr(0.0)},
		{Kind: "routine", Color: "褐綠"},
	} {
		if _, err := (Observation{Water: &w}).Validate("hualien", "holding"); err != nil {
			t.Error(err)
		}
	}
	for _, w := range []Water{
		{Kind: "invalid", Color: "藍"},
		{Kind: "routine", Color: " \t"},
		{Kind: "retest", Color: strings.Repeat("色", 81)},
		{Kind: "routine", Temperature: observationPtr(60.1)},
		{Kind: "routine", Nitrite: observationPtr(-0.1)},
		{Kind: "routine", TAN: observationPtr(math.Inf(1))},
		{Kind: "monthly", Salinity: observationPtr(math.NaN())},
		{Kind: "routine", PH: observationPtr(14.1)},
		{Kind: "routine", PH: observationPtr(8.0), PHMin: observationPtr(7.3), PHMax: observationPtr(8.1)},
		{Kind: "retest", PHMin: observationPtr(7.0)},
		{Kind: "retest", PHMax: observationPtr(8.0)},
		{Kind: "retest", PHMin: observationPtr(9.0), PHMax: observationPtr(8.0)},
	} {
		if _, err := (Observation{Water: &w}).Validate("annan", "active"); err == nil {
			t.Errorf("invalid water accepted %+v", w)
		}
	}
}

func TestFeedWorkingDay(t *testing.T) {
	// 01:00 Taipei on the first day of a month, after leap day.
	at := time.Date(2028, 2, 29, 17, 0, 0, 0, time.UTC)
	for _, c := range []struct{ site, day, want string }{
		{"annan", "", "2028-03-01"},
		{"annan", "2028-03-01", "2028-03-01"},
		{"annan", "2028-02-29", "2028-02-29"},
		{"annan", "2028-02-28", ""},
		{"annan", "2028-03-02", ""},
		{"hualien", "", "2028-03-01"},
		{"hualien", "2028-02-29", ""},
		{"other", "", ""},
	} {
		day, err := (Feed{Day: c.day}).WorkingDay(c.site, at)
		if day != c.want || (err == nil) != (c.want != "") {
			t.Errorf("%+v got %s, %v", c, day, err)
		}
	}
	if _, err := (Feed{}).WorkingDay("annan", time.Time{}); err == nil {
		t.Fatal("missing time accepted")
	}
}

func TestFeedValidation(t *testing.T) {
	mix := []FeedLine{
		{Code: "P", Unit: "g", Planned: observationPtr(20.0), Offered: observationPtr(18.0), Residual: observationPtr(1.5)},
		{Code: "0", Unit: "g", Offered: observationPtr(3.0), ResidualSeen: observationPtr(false)},
		{Code: "藻", Unit: "L", Offered: observationPtr(0.8)},
	}
	for _, f := range []Feed{
		{Day: "2028-02-29", Mode: "meal", Meal: 3, Lines: mix},
		{Mode: "meal", Meal: 4, Stopped: true},
		{Mode: "meal", Meal: 5, Lines: []FeedLine{{Code: "P", Unit: "kg", Planned: observationPtr(0.1)}}},
		{Mode: "daily", Lines: mix[:2]},
		{Mode: "daily", Stopped: true, Lines: []FeedLine{{Code: "P", Unit: "g", Offered: observationPtr(0.0)}}},
	} {
		site := "annan"
		if f.Mode == "daily" {
			site = "hualien"
		}
		if _, err := (Observation{Feed: &f}).Validate(site, "active"); err != nil {
			t.Error(err)
		}
	}
	for _, f := range []Feed{
		{Mode: "daily", Stopped: true},
		{Mode: "meal", Stopped: true},
		{Mode: "meal", Day: "2026-02-29", Meal: 1, Stopped: true},
		{Mode: "meal", Meal: 1},
		{Mode: "meal", Meal: 1, Lines: make([]FeedLine, 101)},
		{Mode: "meal", Meal: 1, Lines: []FeedLine{mix[0], {Code: " p ", Unit: "kg", Offered: observationPtr(1.0)}}},
		{Mode: "meal", Meal: 1, Lines: mix, Stopped: true},
	} {
		if _, err := (Observation{Feed: &f}).Validate("annan", "active"); err == nil {
			t.Errorf("invalid meal accepted %+v", f)
		}
	}
	for _, line := range []FeedLine{
		{Code: " ", Unit: "g", Offered: observationPtr(2.0)},
		{Code: "0", Unit: "?", Offered: observationPtr(2.0)},
		{Code: "0", Unit: "kg"},
		{Code: "0", Unit: "g", Offered: observationPtr(-1.0)},
		{Code: "0", Unit: "g", Residual: observationPtr(math.Inf(-1))},
		{Code: "0", Unit: "g", Planned: observationPtr(math.NaN())},
		{Code: "0", Unit: "g", Offered: observationPtr(1.0), Residual: observationPtr(1.1)},
		{Code: "0", Unit: "g", Offered: observationPtr(0.0), ResidualSeen: observationPtr(true)},
		{Code: "0", Unit: "g", Offered: observationPtr(1.0), Residual: observationPtr(1.0), ResidualSeen: observationPtr(false)},
	} {
		o := Observation{Feed: &Feed{Mode: "daily", Lines: []FeedLine{line}}}
		if _, err := o.Validate("hualien", "active"); err == nil {
			t.Errorf("invalid line accepted %+v", line)
		}
	}
	o := Observation{Feed: &Feed{Mode: "daily", Meal: 4, Lines: mix}}
	if _, err := o.Validate("hualien", "active"); err == nil {
		t.Fatal("Hualien accepted meal")
	}
}

func TestSampleValidation(t *testing.T) {
	for _, s := range []Sample{
		{},
		{TotalWeightG: observationPtr(10.0)},
		{SampleCount: observationPtr(5)},
		{SampleCount: observationPtr(0), TotalWeightG: observationPtr(8.5)},
		{SampleCount: observationPtr(4), TotalWeightG: observationPtr(-2.1)},
		{SampleCount: observationPtr(4), TotalWeightG: observationPtr(math.NaN())},
		{EstimatedCount: observationPtr(-1)},
		{EstimatedCount: observationPtr(1), Sex: "invalid"},
		{EstimatedCount: observationPtr(1), FeedCode: strings.Repeat("號", 81)},
	} {
		if _, err := (Observation{Sample: &s}).Validate("hualien", "active"); err == nil {
			t.Errorf("bad sample accepted %+v", s)
		}
	}
}

func TestMicroscopyValidation(t *testing.T) {
	emptySample := Observation{Check: &Check{SampleCount: observationPtr(0), SampleVolumeMl: observationPtr(500.0)}}
	if _, err := emptySample.Validate("annan", "active"); err != nil {
		t.Fatal(err)
	}
	check := Check{
		Stages:      []StageShare{{Stage: "Z1", Percent: observationPtr(85.0)}, {Stage: "Z2", Percent: observationPtr(15.0)}},
		SampleCount: observationPtr(30), SampleVolumeMl: observationPtr(500.0),
		Dead: observationPtr(1), Deformed: observationPtr(2), Activity: "活躍", Feeding: "可見攝食",
	}
	if _, err := (Observation{Check: &check}).Validate("annan", "active"); err != nil {
		t.Fatal(err)
	}
	for _, c := range []Check{
		{},
		{SampleCount: observationPtr(-1)},
		{Dead: observationPtr(0), SampleVolumeMl: observationPtr(0.0)},
		{Dead: observationPtr(5), SampleCount: observationPtr(4)},
		{Dead: observationPtr(-1)},
		{Deformed: observationPtr(10), SampleCount: observationPtr(9)},
		{EstimatedCount: observationPtr(-1)},
		{Findings: strings.Repeat("字", 2001)},
		{Stages: make([]StageShare, 33)},
		{Stages: []StageShare{{Stage: "X1"}}},
		{Stages: []StageShare{{Stage: "M1"}, {Stage: "M1"}}},
		{Stages: []StageShare{{Stage: "PL12", Percent: observationPtr(101.0)}}},
		{Stages: []StageShare{{Stage: "Z1", Percent: observationPtr(85.1)}, {Stage: "Z2", Percent: observationPtr(15.0)}}},
	} {
		if _, err := (Observation{Check: &c}).Validate("annan", "active"); err == nil {
			t.Errorf("bad check accepted %+v", c)
		}
	}
}

func TestJournalValidation(t *testing.T) {
	for _, j := range []Journal{
		{Kind: "unknown", Text: "測試"},
		{Kind: "operation", Text: " "},
		{Kind: "monthly", Text: strings.Repeat("字", 20001)},
		{Kind: "incident", Text: "追蹤", Cause: strings.Repeat("字", 2001)},
		{Kind: "operation", Text: "換水", WaterChangePercent: observationPtr(100.1)},
	} {
		if _, err := (Observation{Journal: &j}).Validate("annan", "active"); err == nil {
			t.Error("bad journal accepted")
		}
	}
	j := Journal{Kind: "incident", Text: "色澤改變", Cause: "尚待確認", Action: "已複測", Result: "持續觀察"}
	if _, err := (Observation{Journal: &j}).Validate("annan", "active"); err != nil {
		t.Fatal(err)
	}
}
