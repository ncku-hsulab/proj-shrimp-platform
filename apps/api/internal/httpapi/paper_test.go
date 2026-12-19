package httpapi

import (
	"reflect"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

func TestPaperRoutesRequireOperatorAtThisSite(t *testing.T) {
	s := newAPI(t, false, "")
	now := time.Now().In(time.FixedZone("Asia/Taipei", 8*60*60)).Add(-time.Minute)
	entry := farm.Entry{ID: uuid.NewString(), Site: "annan", Pond: "LR1", At: now.Format(time.RFC3339)}
	s.request("南場", "POST", "/api/v1/stock", Write[farm.Stocking]{Entry: entry, Data: farm.Stocking{Batch: farm.Batch{Name: "合成紙單"}, Basis: "counted", Count: 14}}, 200)
	const base = "/api/v1/paper"
	issue := farm.PaperIssue{ID: uuid.NewString(), Site: "annan", Kind: "checklist", Date: now.Format(time.DateOnly), Rows: []farm.PaperTarget{{Pond: "LR1"}}}
	path := base + "/" + issue.ID
	zero, female := 0, 4
	submit := farm.PaperSubmit{At: entry.At, Confirmed: true, Rows: []farm.PaperReading{{Index: 0, Version: 1, Molts: &zero, FemaleCount: &female, ResidualK: "no"}}}
	issued := parsedResponse[farm.PaperForm](t, s.request("南場", "POST", base, issue, 200))
	if issued.IssuedBy != "南場" || len(issued.Rows) != 1 || issued.Rows[0].EntryID != "" {
		t.Fatal(issued)
	}
	for _, user := range []string{"", "訪客", "東場", "測站"} {
		status := 403
		if user == "" {
			status = 401
		}
		s.request(user, "POST", base, issue, status)
		s.request(user, "GET", base+"?site=annan", nil, status)
		s.request(user, "GET", path, nil, status)
		s.request(user, "POST", path+"/submit", submit, status)
	}
	s.request("南場", "GET", base, nil, 422)
	s.request("南場", "GET", base+"?site=hualien", nil, 403)
	s.request("南場", "GET", base+"/not-a-uuid", nil, 422)
	for _, row := range []map[string]any{
		{"index": 0, "version": 1, "count": 7, "pond": "LR2"},
		{"index": 0, "version": 1, "count": 7, "animalId": uuid.NewString()},
		{"index": 0, "version": 1, "residualM": "X"},
		{"index": 0, "count": 0}, {"version": 1, "count": 0},
	} {
		body := map[string]any{"at": submit.At, "confirmed": true, "rows": []map[string]any{row}}
		s.request("南場", "POST", path+"/submit", body, 422)
	}
	done := parsedResponse[farm.PaperForm](t, s.request("南場", "POST", path+"/submit", submit, 200))
	if done.Rows[0].EntryID == "" || !reflect.DeepEqual(done.Rows[0].Reading, &submit.Rows[0]) {
		t.Fatal(done)
	}
	list := parsedResponse[farm.PaperList](t, s.request("南場", "GET", base+"?site=annan", nil, 200))
	reprint := parsedResponse[farm.PaperForm](t, s.request("南場", "GET", path, nil, 200))
	if len(list.Items) != 1 || !reflect.DeepEqual(done, list.Items[0]) || !reflect.DeepEqual(reprint, done) {
		t.Fatalf("lost receipt: %+v %+v %+v", done, list, reprint)
	}
	submit.Rows[0].ResidualK = "yes"
	s.request("南場", "POST", path+"/submit", submit, 409)
	page := parsedResponse[farm.Page](t, s.request("南場", "GET", "/api/v1/events?search="+issue.ID, nil, 200))
	if len(page.Items) != 1 || page.Items[0].PaperID != issue.ID || page.Items[0].PaperIndex == nil || *page.Items[0].PaperIndex != 0 {
		t.Fatal(page)
	}
}
