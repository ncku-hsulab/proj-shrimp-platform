package httpapi

import (
	"compress/gzip"
	"io"
	"mime"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
)

// An explicit gzip preference beats "*" (including gzip;q=0). Keep byte
// ranges in the original representation for clients resuming a download.
func acceptsGzip(r *http.Request) bool {
	if r.Header.Get("Range") != "" || strings.Contains(strings.ToLower(r.Header.Get("Cache-Control")), "no-transform") {
		return false
	}
	gz, wildcard, identity := -1.0, 0.0, 0.0
	for _, line := range r.Header.Values("Accept-Encoding") {
		for part := range strings.SplitSeq(line, ",") {
			name, param, weighted := strings.Cut(part, ";")
			q := 1.0
			if weighted {
				key, value, _ := strings.Cut(param, "=")
				number, err := strconv.ParseFloat(strings.TrimSpace(value), 64)
				q = 0
				if strings.EqualFold(strings.TrimSpace(key), "q") && err == nil && number >= 0 && number <= 1 {
					q = number
				}
			}
			switch strings.ToLower(strings.TrimSpace(name)) {
			case "gzip":
				gz = q
			case "*":
				wildcard = q
			case "identity":
				identity = q
			}
		}
	}
	if gz < 0 {
		gz = wildcard
	}
	return gz > 0 && gz >= identity
}

// Hashed assets keep their original URLs and MIME types. ServeContent
// handles HEAD and conditional requests against the source's modification time.
func servePrecompressed(w http.ResponseWriter, r *http.Request, root http.Dir, name string) bool {
	ext := path.Ext(name)
	if ext != ".css" && ext != ".js" && ext != ".html" && ext != ".wasm" && ext != ".mjs" {
		return false
	}
	w.Header().Add("Vary", "Accept-Encoding")
	if !acceptsGzip(r) || r.Header.Get("If-Match") != "" || r.Header.Get("If-Unmodified-Since") != "" ||
		strings.HasSuffix(r.URL.Path, "/index.html") || strings.HasSuffix(r.URL.Path, ext+"/") {
		return false
	}
	encoded, err := root.Open(name + ".gz")
	if err != nil {
		return false
	}
	defer encoded.Close()
	gz, err := encoded.Stat()
	if err != nil || !gz.Mode().IsRegular() || gz.Size() == 0 {
		return false
	}
	source, err := os.Stat(filepath.Join(string(root), name))
	if err != nil || !source.Mode().IsRegular() || source.ModTime().After(gz.ModTime()) {
		return false
	}
	w.Header().Set("Content-Type", mime.TypeByExtension(ext))
	w.Header().Set("Content-Encoding", "gzip")
	w.Header().Set("Content-Length", strconv.FormatInt(gz.Size(), 10))
	http.ServeContent(w, r, name, source.ModTime(), encoded)
	return true
}

const minJSONSize = 1024

var gzipWriters = sync.Pool{New: func() any {
	w, _ := gzip.NewWriterLevel(io.Discard, gzip.BestSpeed)
	return w
}}

// Run after authentication. Delay only successful JSON responses, and only
// until the first KiB. Binary images and errors stream directly to the client.
func compressJSON(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			next.ServeHTTP(w, r)
			return
		}
		out := &jsonWriter{ResponseWriter: w, accept: acceptsGzip(r)}
		next.ServeHTTP(out, r)
		if gz, ok := out.writer.(*gzip.Writer); ok {
			gz.Close()
			gz.Reset(io.Discard)
			gzipWriters.Put(gz)
		} else if len(out.pending) > 0 {
			w.Write(out.pending)
		}
	})
}

type jsonWriter struct {
	http.ResponseWriter
	accept, started bool
	writer          io.Writer
	pending         []byte
}

func (w *jsonWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func (w *jsonWriter) WriteHeader(status int) {
	if w.started {
		return
	}
	w.started = true
	h := w.Header()
	kind, _, _ := strings.Cut(h.Get("Content-Type"), ";")
	kind = strings.ToLower(strings.TrimSpace(kind))
	json := kind == "application/json" || (strings.HasPrefix(kind, "application/") && strings.HasSuffix(kind, "+json"))
	if status == http.StatusOK && json &&
		h.Get("Content-Encoding") == "" && h.Get("Content-Range") == "" &&
		!strings.Contains(strings.ToLower(h.Get("Cache-Control")), "no-transform") {
		h.Add("Vary", "Accept-Encoding")
		if w.accept {
			return
		}
	}
	w.writer = w.ResponseWriter
	w.ResponseWriter.WriteHeader(status)
}

func (w *jsonWriter) Write(p []byte) (int, error) {
	if !w.started {
		w.WriteHeader(http.StatusOK)
	}
	if w.writer != nil {
		return w.writer.Write(p)
	}
	if len(w.pending)+len(p) < minJSONSize {
		w.pending = append(w.pending, p...)
		return len(p), nil
	}
	w.Header().Del("Content-Length")
	w.Header().Set("Content-Encoding", "gzip")
	gz := gzipWriters.Get().(*gzip.Writer)
	gz.Reset(w.ResponseWriter)
	w.writer = gz
	if len(w.pending) > 0 {
		if _, err := gz.Write(w.pending); err != nil {
			return 0, err
		}
		w.pending = nil
	}
	return gz.Write(p)
}
