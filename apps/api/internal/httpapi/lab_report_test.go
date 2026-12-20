package httpapi

import (
	"bytes"
	"encoding/json"
	"github.com/google/uuid"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
	"net/http/httptest"
	"net/url"
	"testing"
	"time"
)

func TestLabReportsWithCorrections(t *testing.T) {
	db, err := farm.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if err = db.Prepare(false); err != nil {
		t.Fatal(err)
	}
	actors := photoActors{"op": {Name: "記錄員", Role: "operator", Site: "hualien"}, "view": {Name: "查閱", Role: "viewer"}, "wrong": {Name: "查閱乙", Role: "viewer", Site: "annan"}}
	entry := farm.Entry{ID: uuid.NewString(), Site: "hualien", Pond: "6-1", At: time.Now().Add(-time.Hour).Format(time.RFC3339)}
	if _, err = db.Apply(t.Context(), actors["op"], farm.Command{Entry: entry, Payload: farm.Payload{Stock: &farm.Stocking{Batch: farm.Batch{Name: "demo"}, Count: 20, Basis: "counted"}}}); err != nil {
		t.Fatal(err)
	}
	stockID := entry.ID
	entry.Version = 1
	entry.ID = uuid.NewString()
	entry.At = time.Now().Add(-time.Minute).Format(time.RFC3339)
	lab := farm.Payload{Lab: &farm.LabRecord{Reference: "CASE1", Item: "TEST", Result: "pending"}}
	if _, err = db.Apply(t.Context(), actors["op"], farm.Command{Entry: entry, Payload: lab}); err != nil {
		t.Fatal(err)
	}
	path := "/api/v1/events/" + entry.ID + "/reports"
	h := photoHTTP{t, Handler(db, actors, false, ""), path}
	data := []byte("%PDF-1.4\n%Test\n%%EOF\n")
	upload := func(actor, path string, data []byte, status int) farm.LabReport {
		req := httptest.NewRequest("POST", path, bytes.NewReader(data))
		req.Header.Set("Content-Type", "application/pdf")
		req.Header.Set("Authorization", actor)
		req.Header.Set("X-Report-Name", url.PathEscape("送檢報告.pdf"))
		rec := httptest.NewRecorder()
		h.handler.ServeHTTP(rec, req)
		if rec.Code != status {
			t.Fatalf("got %d, expected %d: %s", rec.Code, status, rec.Body.String())
		}
		var report farm.LabReport
		if status == 200 {
			if err = json.Unmarshal(rec.Body.Bytes(), &report); err != nil {
				t.Fatal(err)
			}
		}
		return report
	}
	upload("view", path, data, 403)
	upload("op", path, []byte("incorrect"), 422)
	upload("op", "/api/v1/events/"+stockID+"/reports", data, 404)
	upload("op", path, make([]byte, farm.MaxLabBytes+1), 413)
	r := upload("op", path, data, 200)
	if r.Filename != "送檢報告.pdf" || r.ID == "" || upload("op", path, data, 200).ID != r.ID {
		t.Fatalf("wrong metadata: %+v", r)
	}
	download := "/api/v1/lab-reports/" + r.ID
	h.request("wrong", "GET", download, "", nil, 403)
	h.request("wrong", "GET", path, "", nil, 403)
	res := h.request("view", "GET", download, "", nil, 200)
	if !bytes.Equal(res.Body.Bytes(), data) || res.Header().Get("Content-Type") != "application/pdf" || res.Header().Get("Content-Disposition") == "" {
		t.Fatalf("unexpected response %v", res.Header())
	}
	entry.Supersedes = entry.ID
	entry.ID = uuid.NewString()
	entry.Note = "補登"
	entry.Version++
	lab.Lab.Result = "negative"
	if _, err = db.Apply(t.Context(), actors["op"], farm.Command{Entry: entry, Payload: lab}); err != nil {
		t.Fatal(err)
	}
	upload("op", path, []byte("%PDF-1.4\n%Test2\n%%EOF"), 409)
	list := h.request("view", "GET", "/api/v1/events/"+entry.ID+"/reports", "", nil, 200)
	if !bytes.Contains(list.Body.Bytes(), []byte(r.ID)) {
		t.Fatal("original report missing")
	}
}
