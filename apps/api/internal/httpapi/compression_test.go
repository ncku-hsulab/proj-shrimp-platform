package httpapi

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func ungzipBody(t *testing.T, resp *httptest.ResponseRecorder) []byte {
	t.Helper()
	if resp.Header().Get("Content-Encoding") != "gzip" ||
		!strings.Contains(strings.Join(resp.Header().Values("Vary"), ","), "Accept-Encoding") {
		t.Fatalf("wrong response negotiation %v", resp.Header())
	}
	r, err := gzip.NewReader(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	body, err := io.ReadAll(r)
	if err != nil {
		t.Fatal(err)
	}
	return body
}

func TestGzipNegotiation(t *testing.T) {
	for _, tc := range []struct {
		header   string
		accepted bool
	}{
		{"", false}, {"br, deflate", false}, {"not-gzip", false}, {"gzip", true},
		{"br, GZip; Q=0.8", true}, {"gzip;q=0.000", false},
		{"gzip;q=0,*;q=1", false}, {"*;q=0,gzip;q=0.5", true},
		{"br,*;q=0.9", true}, {"identity;q=1, gzip;q=0.5", false},
		{"gzip;q=bogus", false}, {"gzip;q=1.7", false}, {"gzip;q=-1", false},
	} {
		r := httptest.NewRequest("GET", "/", nil)
		r.Header.Add("Accept-Encoding", "br")
		r.Header.Add("Accept-Encoding", tc.header)
		if got := acceptsGzip(r); got != tc.accepted {
			t.Errorf("Accept-Encoding %q: %t", tc.header, got)
		}
	}
}

func TestPrecompressedStatic(t *testing.T) {
	web := t.TempDir()
	if err := os.Mkdir(filepath.Join(web, "assets"), 0700); err != nil {
		t.Fatal(err)
	}
	source := bytes.Repeat([]byte("abcdef"), 400)
	var gz bytes.Buffer
	enc := gzip.NewWriter(&gz)
	if _, err := enc.Write(source); err != nil {
		t.Fatal(err)
	}
	if err := enc.Close(); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"_shell.html", "assets/app.js", "assets/app.css", "assets/icon.svg"} {
		file := filepath.Join(web, name)
		if err := os.WriteFile(file, source, 0600); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file+".gz", gz.Bytes(), 0600); err != nil {
			t.Fatal(err)
		}
	}
	s := newAPI(t, false, web)
	const ae = "Accept-Encoding"
	for path, mime := range map[string]string{"/": "text/html", "/history": "text/html", "/assets/app.js": "javascript", "/assets/app.css": "text/css"} {
		raw := s.request("", "GET", path, nil, 200)
		if !bytes.Equal(raw.Body.Bytes(), source) || raw.Header().Get("Content-Encoding") != "" || raw.Header().Get("Vary") != ae {
			t.Fatalf("bad identity response %s", path)
		}
		encoded := s.request("", "GET", path, nil, 200, ae, "gzip, br")
		head := s.request("", "HEAD", path, nil, 200, ae, "gzip")
		for _, resp := range []*httptest.ResponseRecorder{encoded, head} {
			h := resp.Header()
			if !strings.Contains(h.Get("Content-Type"), mime) || h.Get("Content-Encoding") != "gzip" ||
				h.Get("Content-Length") != strconv.Itoa(gz.Len()) || h.Get("Cache-Control") != raw.Header().Get("Cache-Control") {
				t.Fatalf("wrong static headers %s %v", path, h)
			}
		}
		if head.Body.Len() != 0 || !bytes.Equal(ungzipBody(t, encoded), source) {
			t.Fatal("static bytes or HEAD body")
		}
		cached := s.request("", "GET", path, nil, 304, ae, "gzip", "If-Modified-Since", encoded.Header().Get("Last-Modified"))
		if cached.Body.Len() != 0 || cached.Header().Get("Content-Encoding") != "" || cached.Header().Get("Vary") != ae {
			t.Fatal("bad conditional response")
		}
		ranged := s.request("", "GET", path, nil, 206, ae, "gzip", "Range", "bytes=1-4")
		if ranged.Body.String() != "bcde" || ranged.Header().Get("Content-Encoding") != "" || ranged.Header().Get("Content-Range") != "bytes 1-4/2400" {
			t.Fatal("range applied to gzip data")
		}
	}
	s.request("", "GET", "/assets/app.js.gz", nil, 404, ae, "gzip")
	s.request("", "GET", "/assets/missing.js", nil, 404, ae, "gzip")
	if err := os.Chtimes(filepath.Join(web, "assets/app.js.gz"), time.Unix(1, 0), time.Unix(1, 0)); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"/assets/icon.svg", "/assets/app.js"} {
		resp := s.request("", "GET", name, nil, 200, ae, "gzip")
		if resp.Header().Get("Content-Encoding") != "" || !bytes.Equal(resp.Body.Bytes(), source) {
			t.Fatalf("stale or non-text sidecar used for %s", name)
		}
	}
}

func TestGzipAuthenticatedJSON(t *testing.T) {
	s := newAPI(t, false, "")
	const ae = "Accept-Encoding"
	const url = "/api/v1/history/annan?at=2026-01-01T00:00:00Z"
	raw := s.request("訪客", "GET", url, nil, 200)
	compressed := s.request("訪客", "GET", url, nil, 200, ae, "gzip")
	if raw.Header().Get("Vary") != ae || compressed.Body.Len() >= raw.Body.Len() || !bytes.Equal(ungzipBody(t, compressed), raw.Body.Bytes()) {
		t.Fatal("authenticated snapshot did not round-trip")
	}
	for _, r := range []*httptest.ResponseRecorder{
		s.request("", "GET", url, nil, 401, ae, "gzip"),
		s.request("測站", "GET", url, nil, 403, ae, "gzip"),
		s.request("訪客", "GET", "/api/v1/history/annan?at=bad", nil, 422, ae, "gzip"),
		s.request("訪客", "GET", "/api/v1/session", nil, 200, ae, "gzip"),
		s.request("訪客", "GET", url, nil, 200, ae, "gzip;q=0"),
		s.request("訪客", "GET", url, nil, 200, ae, "gzip", "Range", "bytes=2-10"),
		s.request("訪客", "GET", url, nil, 200, ae, "gzip", "Cache-Control", "no-transform"),
	} {
		if r.Header().Get("Content-Encoding") != "" || r.Body.Len() == 0 {
			t.Fatalf("changed response %d %v", r.Code, r.Header())
		}
	}
}

func TestGzipJSONChunkedWritesAndPassthrough(t *testing.T) {
	for _, tc := range []struct {
		method, kind, encoding string
		status, size           int
		gzip                   bool
	}{
		{"GET", "application/json; charset=utf-8", "", 200, minJSONSize, true},
		{"GET", "application/openapi+json", "", 200, 4000, true},
		{"GET", "application/problem+json", "", 422, 4000, false},
		{"GET", "application/json", "", 200, minJSONSize - 1, false},
		{"GET", "application/json", "", 500, 4000, false},
		{"GET", "application/json", "br", 200, 4000, false},
		{"GET", "image/jpeg", "", 200, 4000, false},
		{"GET", "image/png", "", 200, 4000, false},
		{"POST", "application/json", "", 200, 4000, false},
	} {
		src := bytes.Repeat([]byte("x"), tc.size)
		h := compressJSON(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", tc.kind)
			w.Header().Set("Content-Length", strconv.Itoa(tc.size))
			w.Header().Set("Vary", "Origin")
			if tc.encoding != "" {
				w.Header().Set("Content-Encoding", tc.encoding)
			}
			w.WriteHeader(tc.status)
			w.Write(src[:7])
			w.Write(src[7 : tc.size-1])
			w.Write(src[tc.size-1:])
		}))
		r := httptest.NewRequest(tc.method, "/", nil)
		r.Header.Set("Accept-Encoding", "gzip")
		out := httptest.NewRecorder()
		h.ServeHTTP(out, r)
		if out.Code != tc.status || out.Header().Get("Vary") != "Origin" {
			t.Fatalf("status or Vary changed: %+v", tc)
		}
		if tc.gzip {
			if out.Header().Get("Content-Length") != "" || !bytes.Equal(ungzipBody(t, out), src) {
				t.Fatal("compressed length or chunk content")
			}
		} else if !bytes.Equal(out.Body.Bytes(), src) || out.Header().Get("Content-Encoding") != tc.encoding || out.Header().Get("Content-Length") != strconv.Itoa(tc.size) {
			t.Fatalf("response changed: %+v", tc)
		}
	}
}
