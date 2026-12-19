package main

import (
	"bytes"
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// All entries, dates and identifiers below are synthetic. The field names
// match the browser's restore download, not the service's HTTP envelope.
const sampleState = `{
  "version":3,"timezone":"Asia/Taipei",
  "thresholds":{
    "adg":{"enabled":false},"kh":{"enabled":false},"ph":{"enabled":false},
    "salinity":{"enabled":false},"tan":{"enabled":false},"nitrite":{"enabled":false},
    "vibrio":{"enabled":false},"temperature":{"enabled":false},"tbc":{"enabled":false}
  },
  "ponds":[{
    "id":"private-example-pond","name":"Ｅ－１池","mapSlot":"12e-1","stage":"育成",
    "lifecycle":"holding","cycleStartedOn":"2028-02-28","cycleId":"private-example-cycle",
    "generation":"","stockingCount":200,
    "familyProfile":{"family":"private-example-family","eyeTag":"private-example-tag","stockingDate":"2028-02-28","stockingStage":"PL9","insemination":"人工授精"}
  }],
  "records":[
    {"id":"private-example-a","pondId":"private-example-pond","stage":"育成","time":"2028-02-29T00:00","dateOnly":true,"kind":"routine","values":{"tan":0,"nitrite":null},"phRange":{"min":7.9,"max":8.2},"notes":"private-example-note","manualFlag":false,"updatedAt":"2028-02-29T08:00:00Z"},
    {"id":"private-example-b","pondId":"private-example-pond","stage":"育成","time":"2028-02-29T11:20","kind":"retest","values":{"ph":8,"tan":0},"sampling":{"totalWeight":10,"sampleCount":2,"weight":5},"growth":{"weight":5,"count":151},"notes":"","manualFlag":false,"updatedAt":"2028-02-29T09:00:00Z"}
  ],
  "feedEntries":[{"pondId":"private-example-pond","date":"2028-02-29","grams":0,"event":"stopped","updatedAt":"2028-02-29T08:00:00Z"}],
  "feedMonths":[{"pondId":"private-example-pond","year":2028,"month":2,"code":"private-example-feed"}],
  "pondJournals":[{"pondId":"private-example-pond","month":"2028-02","text":"private-example-text"}],
  "farmJournals":[{"id":"private-example-event","date":"2028-02-29","text":"private-example-event"}]
}`

func checked(t *testing.T, data string) report {
	t.Helper()
	r, err := inspect([]byte(data))
	if err != nil {
		t.Fatal(err)
	}
	encoded, err := json.Marshal(r)
	if err != nil || bytes.Contains(encoded, []byte("private-example")) {
		t.Fatalf("unsafe report, err=%v", err)
	}
	return r
}
func expectFindings(t *testing.T, r report, wanted ...string) {
	t.Helper()
	for _, code := range wanted {
		found := false
		for _, f := range r.Findings {
			if f.Code == code && f.Count > 0 {
				found = true
			}
		}
		if !found {
			t.Errorf("missing %s among %v", code, r.Findings)
		}
	}
}

func TestStateExport(t *testing.T) {
	r := checked(t, sampleState)
	if r.Status != "no-findings" || r.Format != "state" || r.Version != 3 || len(r.Findings) != 0 {
		t.Fatalf("unexpected report %+v", r)
	}
	want := counts{Ponds: 1, Records: 2, FeedEntries: 1, FeedMonths: 1, PondJournals: 1, FarmJournals: 1, WaterZeros: 2, FeedZeros: 1}
	if r.Counts != want {
		t.Fatalf("got %+v, wanted %+v", r.Counts, want)
	}
	for _, v := range r.Coverage {
		switch v.Field {
		case "growth", "sampling", "dateOnly":
			if v.Present != 1 || v.Total != 2 {
				t.Errorf("unexpected coverage %+v", v)
			}
		default:
			if v.Present != v.Total || v.Total == 0 {
				t.Errorf("missing data %+v", v)
			}
		}
	}
}

func TestNamesAndAliases(t *testing.T) {
	for raw, want := range map[string]string{
		"E1": "12E-1", "E-1": "12E-1", "１２ Ｅ－１池": "12E-1", "12f2": "12F-2",
		"6–6": "6-6", "2-2": "2-2", "2-3": "", "6-7": "", "12G-1": "", "１２Ｅ": "", "unnamed-nw": "", "NR4-1": "",
	} {
		if got := pondCode(raw); got != want {
			t.Errorf("%q gave %q, wanted %q", raw, got, want)
		}
	}
}

func TestOlderStateAndRedaction(t *testing.T) {
	old := `{"version":1,"ponds":[{"id":"private-example-id","name":"private-example-location","stage":"育成","generation":"","mapSlot":"unnamed-nw","familyProfile":{"images":[{"name":"private-example-photo"}]}}],"records":[],"thresholds":{},"timezone":"private-example-zone"}`
	r := checked(t, old)
	if r.Status != "review" || r.Counts.ImageReferences != 1 {
		t.Fatalf("wrong legacy status %+v", r)
	}
	expectFindings(t, r, "legacy", "images", "timezone", "missingBatch", "missingCycle", "missingStart", "unknownPond", "unknownSlot")
	v2 := strings.ReplaceAll(strings.ReplaceAll(sampleState, `"version":3`, `"version":2`), `"count":151`, `"count":151,"feed":0`)
	r = checked(t, v2)
	if r.Counts.LegacyFeed != 1 || r.Status != "review" {
		t.Fatalf("unexpected legacy overlap %+v", r)
	}
	expectFindings(t, r, "legacy", "feedOverlap")
}

func TestArchiveFile(t *testing.T) {
	prefix := `{"id":"private-example-archive","pondId":"private-example-pond","closedOn":"2028-02-29","createdAt":"2028-02-28T16:00:00Z","createdBy":"private-example-author","summary":{"records":2,"feedEntries":1,"feedMonths":1,"pondJournals":1},"snapshot":`
	valid := checked(t, prefix+sampleState+"}")
	if valid.Format != "archive" || valid.Status != "no-findings" {
		t.Fatalf("valid archive %+v", valid)
	}
	changed := strings.NewReplacer(`"records":2`, `"records":9`, `"closedOn":"2028-02-29"`, `"closedOn":"2028-02-28"`, `"pondId":"private-example-pond"`, `"pondId":"private-example-other"`).Replace(prefix)
	bad := checked(t, changed+sampleState+"}")
	expectFindings(t, bad, "archiveSummary", "outsideCycle", "archivePond")
	expectFindings(t, checked(t, strings.Replace(prefix, "T16:00", "T15:59", 1)+sampleState+"}"), "archiveOrder")
	expectFindings(t, checked(t, strings.Replace(prefix, "2028-02-29", "2028-02-30", 1)+sampleState+"}"), "archiveDates")
}

func TestConflictsAreCounted(t *testing.T) {
	data := `{"version":3,"thresholds":{},"ponds":[
      {"id":"A","name":"B1","cycleStartedOn":"2028-03-01","familyProfile":{"stockingDate":"2028-03-02"},"cycleId":"Q"},
      {"id":"A","name":"12B-1","cycleId":"Q","mapSlot":"12a-1","stockingCount":-1,"cycleStartedOn":"2028-03-02"},
      {"id":"B","name":"private-example-name","lifecycle":"harvested","closedOn":"2028-03-01","cycleStartedOn":"2028-03-02"},
      {"id":"","name":"","lifecycle":"other","cycleStartedOn":"2028-02-31"}
    ],"records":[
      {"id":"R","pondId":"A","time":"2028-02-29T09:00","values":{"tan":-1,"ph":9},"phRange":{"min":7,"max":8},"growth":{"weight":1,"count":-1,"feed":0.05},"sampling":{"totalWeight":2,"sampleCount":3},"growthMeasuredAt":"bad","kind":"other"},
      {"id":"R","pondId":"A","time":"2028-02-29T09:30","growth":{"weight":2},"growthMeasuredAt":"2028-02-28T23:00","waterSource":{"qualifiers":{"tan":"private-example-formula"}}},
      {"id":"S","pondId":"missing","time":"2028-02-30T09:00","growth":{"feed":-1}},
      {"id":"T","pondId":"B","time":"2028-03-01T09:00"}
    ],"feedEntries":[
      {"pondId":"A","date":"2028-02-29","event":"stopped","grams":2},
      {"pondId":"A","date":"2028-02-29","event":"harvest"},
      {"pondId":"A","event":"unknown"}
    ],"feedMonths":[
      {"pondId":"A","year":2028,"month":3,"code":"0+1"},
      {"pondId":"A","year":2028,"month":3},
      {"pondId":"A","year":2028,"month":13}
    ],"farmJournals":[{"id":"F","month":"2028-02"},{"id":"F","date":"2028-02-30"}]}`
	r := checked(t, data)
	if r.Status != "conflict" {
		t.Fatalf("expected conflict, got %s", r.Status)
	}
	expectFindings(t, r, "thresholdEntry", "pondId", "pondName", "pondStage", "slotCollision", "slotMismatch", "cycleId", "stockingCount", "missingArchive", "dateOrder", "startDate", "differentStart", "lifecycle", "outsideCycle", "closedRecords", "unknownReference", "recordMetadata", "recordDate", "recordId", "recordKind", "waterValue", "phRange", "growthValue", "weightMismatch", "missingSample", "repeatGrowth", "samplingDate", "measurementDate", "qualifiers", "legacyFeedValue", "feedValue", "feedEvent", "feedMismatch", "duplicateFeed", "feedDate", "harvest", "duplicateMonth", "month", "blend", "farmJournalId", "monthOnly", "farmDate")
	for _, f := range r.Findings {
		if f.Code == "outsideCycle" && f.Count < 3 {
			t.Error("conflicts not aggregated")
		}
	}
}

func TestRejectUnknownOrMalformedInput(t *testing.T) {
	for _, bad := range []string{
		"", "private-example-broken", "{}", "null", "[]", "{}{}",
		`{"version":4,"ponds":[],"records":[],"thresholds":{}}`,
		`{"state":{"version":3,"ponds":[],"records":[]}}`,
		`{"snapshot":{},"records":[]}`,
		`{"snapshot":{"snapshot":{}}}`,
		`{"version":3,"ponds":null,"records":[]}`,
		`{"version":3,"ponds":[null],"records":[]}`,
		`{"version":1,"ponds":[{"name":123}],"records":[]}`,
		`{"version":3,"ponds":[` + strings.Repeat("{},", 1000) + "{}],\"records\":[]}",
	} {
		if _, err := inspect([]byte(bad)); err == nil || strings.Contains(err.Error(), "private-example") {
			t.Fatalf("unsafe error or failure to reject malformed input, err=%v", err)
		}
	}
	r := checked(t, `{"version":3,"ponds":[],"records":[]}`)
	expectFindings(t, r, "empty", "thresholds", "feedTables")
}

func TestReadOnlyCLI(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "private-example-input.json")
	if err := os.WriteFile(path, []byte(sampleState), 0600); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		args     []string
		data     string
		code     int
		contains string
	}{
		{nil, sampleState, 0, "水質零值 2 格"},
		{[]string{"-json", "-"}, "\ufeff" + sampleState, 0, `"format": "state"`},
		{[]string{"-json", path}, "", 0, `"status": "no-findings"`},
		{[]string{"-h"}, "", 0, "用法"},
		{nil, `{"version":3,"ponds":[],"records":[]}`, 1, "衝突"},
		{[]string{"-json"}, `{"version":3,"ponds":[],"records":[]}`, 1, `"level": "warning"`},
		{[]string{"-private-example-flag"}, "", 2, "用法"},
		{[]string{path, path}, "", 2, "用法"},
		{[]string{path + ".missing"}, "", 2, "本機"},
		{[]string{dir}, "", 2, "本機"},
		{nil, "{private-example", 2, "UTF-8"},
	} {
		var stdout, stderr bytes.Buffer
		code := run(tc.args, strings.NewReader(tc.data), &stdout, &stderr)
		message := stdout.String() + stderr.String()
		if code != tc.code || !strings.Contains(message, tc.contains) || strings.Contains(message, "private-example") {
			t.Errorf("exit=%d want=%d, expected a redacted message containing %q", code, tc.code, tc.contains)
		}
	}
	after, err := os.ReadFile(path)
	if err != nil || string(after) != sampleState {
		t.Fatal("input changed")
	}
	files, err := os.ReadDir(dir)
	if err != nil || len(files) != 1 {
		t.Fatal("unexpected files created")
	}
}

type brokenInput struct{}

func (brokenInput) Read([]byte) (int, error) { return 0, io.ErrUnexpectedEOF }
func TestReadErrors(t *testing.T) {
	if run(nil, brokenInput{}, io.Discard, io.Discard) != 2 {
		t.Fatal("read error ignored")
	}
	if run(nil, bytes.NewReader(make([]byte, maxBytes+1)), io.Discard, io.Discard) != 2 {
		t.Fatal("oversized file accepted")
	}
}
