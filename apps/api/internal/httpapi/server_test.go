package httpapi

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/access"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

type apiFixture struct {
	t       *testing.T
	handler http.Handler
	tokens  map[string]string
}

func newAPI(t *testing.T, demo bool, web string) apiFixture {
	t.Helper()
	store, err := farm.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.Close() })
	if err = store.Prepare(demo); err != nil {
		t.Fatal(err)
	}
	keys := access.Keys{
		{Name: "南場", Role: "operator", Site: "annan"},
		{Name: "東場", Role: "operator", Site: "hualien"},
		{Name: "訪客", Role: "viewer"},
		{Name: "測站", Role: "sensor", Site: "annan"},
	}
	tokens := make(map[string]string)
	for i, k := range keys {
		var token [32]byte
		rand.Read(token[:])
		tokens[k.Name] = hex.EncodeToString(token[:])
		keys[i].SHA256 = fmt.Sprintf("%x", sha256.Sum256([]byte(tokens[k.Name])))
	}
	var provider access.Provider = keys
	if demo {
		provider = access.Demo{}
	}
	return apiFixture{t, Handler(store, provider, demo, web), tokens}
}
func (s apiFixture) request(user, method, path string, payload any, status int, headers ...string) *httptest.ResponseRecorder {
	s.t.Helper()
	var body []byte
	if payload != nil {
		var err error
		body, err = json.Marshal(payload)
		if err != nil {
			s.t.Fatal(err)
		}
	}
	req := httptest.NewRequest(method, "http://127.0.0.1:8740"+path, bytes.NewReader(body))
	if s.tokens[user] != "" {
		req.Header.Set("Authorization", "Bearer "+s.tokens[user])
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	for i := 0; i < len(headers); i += 2 {
		if headers[i] == "Host" {
			req.Host = headers[i+1]
		} else {
			req.Header.Set(headers[i], headers[i+1])
		}
	}
	resp := httptest.NewRecorder()
	s.handler.ServeHTTP(resp, req)
	if resp.Code != status {
		s.t.Fatalf("%s %s as %q got %d, expected %d: %.300s", method, path, user, resp.Code, status, resp.Body.Bytes())
	}
	if strings.HasPrefix(path, "/api/") && resp.Header().Get("Cache-Control") != "no-store" && resp.Code != 403 {
		s.t.Fatal("API credential/data must not be stored by shared clients")
	}
	return resp
}
func parsedResponse[T any](t *testing.T, resp *httptest.ResponseRecorder) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(resp.Body.Bytes(), &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func TestFieldAccessAndReplay(t *testing.T) {
	s := newAPI(t, false, "")
	if r := s.request("", "GET", "/api/v1/session", nil, 401); r.Header().Get("WWW-Authenticate") != "Bearer" {
		t.Fatal("no bearer challenge")
	}
	s.request("", "GET", "/api/openapi.json", nil, 401)
	s.request("", "GET", "/api/v1/board", nil, 401, "Authorization", "Bearer invalid")
	profile := parsedResponse[Session](t, s.request("南場", "GET", "/api/v1/session", nil, 200))
	if profile.Demo || profile.Name != "南場" || profile.Site != "annan" {
		t.Fatalf("bad actor %#v", profile)
	}
	s.request("訪客", "GET", "/api/v1/events?unknown=1", nil, 422)
	s.request("訪客", "GET", "/api/v1/events?limit=0", nil, 422)
	s.request("測站", "GET", "/api/v1/session", nil, 403)
	s.request("測站", "GET", "/api/v1/board", nil, 403)
	s.request("訪客", "GET", "/api/openapi.json", nil, 200)
	s.request("南場", "POST", "/api/v1/stock", map[string]any{"data": map[string]any{}}, 422)
	entry := farm.Entry{ID: uuid.NewString(), Site: "annan", Pond: "NR1-1", At: time.Now().Add(-time.Hour).Format(time.RFC3339)}
	stock := Write[farm.Stocking]{Entry: entry, Data: farm.Stocking{Batch: farm.Batch{Name: "合成甲"}, Basis: "counted", Count: 120}}
	for _, who := range []string{"訪客", "東場", "測站"} {
		s.request(who, "POST", "/api/v1/stock", stock, 403)
	}
	s.request("南場", "POST", "/api/v1/stock", stock, 403, "Sec-Fetch-Site", "cross-site")
	s.request("南場", "POST", "/api/v1/stock", map[string]any{"entry": entry, "data": stock.Data, "actor": "其他人"}, 422)
	saved := parsedResponse[farm.Saved](t, s.request("南場", "POST", "/api/v1/stock", stock, 200))
	if saved.Duplicate || saved.ID != entry.ID {
		t.Fatal("first save must be unique")
	}
	saved = parsedResponse[farm.Saved](t, s.request("南場", "POST", "/api/v1/stock", stock, 200))
	if !saved.Duplicate {
		t.Fatal("retry should report a duplicate")
	}
	stock.Data.Count++
	s.request("南場", "POST", "/api/v1/stock", stock, 409)

	b := parsedResponse[farm.Board](t, s.request("訪客", "GET", "/api/v1/board", nil, 200))
	if len(b.Ponds) != 92 || b.Revision != 1 || len(b.Ponds[0].Holdings) != 1 || b.Ponds[0].Holdings[0].Count != 120 {
		t.Fatalf("wrong revision or stock: %#v", b.Ponds[0])
	}
	entry.ID = uuid.NewString()
	entry.Version = b.Ponds[0].Version
	entry.CycleID = b.Ponds[0].CycleID
	temp := 25.7
	water := Write[farm.Water]{Entry: entry, Data: farm.Water{Kind: "routine", Temperature: &temp}}
	s.request("東場", "POST", "/api/v1/water", water, 403)
	s.request("測站", "POST", "/api/v1/water", water, 200)
	s.request("南場", "POST", "/api/v1/water", water, 409)
	water.Entry.ID = uuid.NewString()
	s.request("南場", "POST", "/api/v1/water", water, 409)
	water.Entry.Site = "hualien"
	s.request("測站", "POST", "/api/v1/water", water, 403)
	water.Entry.Site = "annan"
	water.Entry.Supersedes = entry.ID
	water.Entry.Note = "測試"
	s.request("測站", "POST", "/api/v1/water", water, 403)
	water.Entry.Supersedes = ""
	water.Entry.Version++
	round := farm.Round{Items: []farm.RoundItem{{Entry: water.Entry, Water: &water.Data}}}
	s.request("測站", "POST", "/api/v1/rounds", round, 403)
	s.request("訪客", "POST", "/api/v1/rounds", round, 403)
	s.request("南場", "POST", "/api/v1/rounds", round, 200)
	result := parsedResponse[farm.RoundResult](t, s.request("南場", "POST", "/api/v1/rounds", round, 200))
	if len(result.Items) != 1 || !result.Items[0].Duplicate {
		t.Fatal("round replay")
	}
	events := parsedResponse[farm.Page](t, s.request("東場", "GET", "/api/v1/events?site=annan", nil, 200))
	if len(events.Items) != 3 || events.Items[1].Source != "sensor" || events.Items[1].Actor != "測站" || events.Items[0].Source != "manual" {
		t.Fatalf("bad provenance %#v", events.Items)
	}
}

func TestDemoLoopbackAndSPARouting(t *testing.T) {
	web := t.TempDir()
	if err := os.Mkdir(filepath.Join(web, "assets"), 0700); err != nil {
		t.Fatal(err)
	}
	for name, contents := range map[string]string{"_shell.html": "<html>app</html>", "manifest.webmanifest": "{}", "assets/app-123.js": "export default true"} {
		if err := os.WriteFile(filepath.Join(web, name), []byte(contents), 0600); err != nil {
			t.Fatal(err)
		}
	}
	s := newAPI(t, true, web)
	s.request("", "GET", "/healthz", nil, 200)
	s.request("", "GET", "/api/v1/board", nil, 403, "Host", "unrelated.test:8740")
	s.request("", "GET", "/api/v1/session", nil, 200, "Host", "localhost:8740")
	s.request("", "GET", "/api/v1/session", nil, 200, "Host", "[::1]:8740")
	for _, path := range []string{"/", "/history", "/reports?pond=NR2-3"} {
		r := s.request("", "GET", path, nil, 200)
		if !strings.Contains(r.Body.String(), "<html>") || r.Header().Get("Cache-Control") != "no-cache" {
			t.Fatalf("shell path %s", path)
		}
	}
	manifest := s.request("", "GET", "/manifest.webmanifest", nil, 200)
	if manifest.Header().Get("Content-Type") != "application/manifest+json" || manifest.Header().Get("Cache-Control") != "no-cache" {
		t.Fatal("the install manifest must be served as a revalidated application manifest")
	}
	js := s.request("", "GET", "/assets/app-123.js", nil, 200)
	if !strings.Contains(js.Header().Get("Cache-Control"), "immutable") {
		t.Fatal("asset should be immutable")
	}
	s.request("", "GET", "/assets/missing.js", nil, 404)
	s.request("", "GET", "/api/v1/not-defined", nil, 404)
	s.request("", "POST", "/records", nil, 405)
}

func TestLogbookAuthenticatedReadAndWrite(t *testing.T) {
	s := newAPI(t, false, "")
	at := time.Now().Add(-2 * time.Hour).In(time.FixedZone("Taipei", 28800))
	path := "/api/v1/logbook/annan?month=" + at.Format("2006-01")
	s.request("", "GET", path, nil, 401)
	s.request("測站", "GET", path, nil, 403)
	s.request("訪客", "GET", "/api/v1/logbook/annan?month=2028-13", nil, 422)
	s.request("訪客", "GET", "/api/v1/logbook/annan", nil, 422)
	start := farm.WorkStart{ID: uuid.NewString(), Kind: "maintenance", Site: "annan", At: at.Format(time.RFC3339), Title: "工作單", Detail: "待查"}
	for _, actor := range []string{"測站", "東場", "訪客"} {
		s.request(actor, "POST", "/api/v1/work", start, 403)
	}
	s.request("南場", "POST", "/api/v1/work", start, 200)
	saved := parsedResponse[farm.WorkReceipt](t, s.request("南場", "POST", "/api/v1/work", start, 200))
	if !saved.Duplicate || saved.ID != start.ID {
		t.Fatalf("no idempotent key %#v", saved)
	}
	step := farm.WorkUpdate{ID: uuid.NewString(), At: at.Format(time.RFC3339), Action: "close", Detail: "已核對", Version: 1}
	reply := "/api/v1/work/" + start.ID
	for _, actor := range []string{"測站", "東場", "訪客"} {
		s.request(actor, "POST", reply, step, 403)
	}
	s.request("南場", "POST", reply, step, 200)
	step.ID = uuid.NewString()
	s.request("南場", "POST", reply, step, 409)
	for _, actor := range []string{"南場", "訪客", "東場"} {
		b := parsedResponse[farm.Logbook](t, s.request(actor, "GET", path, nil, 200))
		if len(b.Items) != 1 || b.Items[0].Status != "done" || len(b.Items[0].Steps) != 2 || b.Items[0].Steps[1].Actor != "南場" {
			t.Fatalf("bad logbook %#v", b)
		}
	}
}
