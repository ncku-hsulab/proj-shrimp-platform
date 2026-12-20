package httpapi

import (
	"context"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/access"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

type Routes struct {
	http.Handler
	stopStreams context.CancelFunc
}

// StopStreams lets http.Server.Shutdown drain persistent connections without
// cancelling field operations that are still committing.
func (r *Routes) StopStreams() { r.stopStreams() }

func Handler(db *farm.Store, auth access.Provider, demo bool, web string) *Routes {
	router := http.NewServeMux()
	api := http.NewServeMux()
	Register(api, db, demo)
	lifetime, stop := context.WithCancel(context.Background())
	changes := newFeed(lifetime, db)
	router.Handle("/api/v1/changes", access.Require(auth, changes))
	router.Handle("/api/", access.Require(auth, changes.onWrite(compressJSON(api))))
	router.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Write([]byte("ok\n"))
	})
	if web != "" {
		root := http.Dir(web)
		files := http.FileServer(root)
		router.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodGet && r.Method != http.MethodHead {
				w.Header().Set("Allow", "GET, HEAD")
				http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
				return
			}
			name := path.Clean("/" + r.URL.Path)
			if strings.HasSuffix(name, ".gz") {
				http.NotFound(w, r)
				return
			}
			// Minimal images may lack the host MIME database.
			switch path.Ext(name) {
			case ".webmanifest":
				w.Header().Set("Content-Type", "application/manifest+json")
			case ".woff2":
				w.Header().Set("Content-Type", "font/woff2")
			case ".bin":
				w.Header().Set("Content-Type", "application/octet-stream")
			}
			asset := strings.HasPrefix(name, "/assets/")
			if asset {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			} else {
				w.Header().Set("Cache-Control", "no-cache")
			}
			shell := !asset && (name == "/" || path.Ext(name) == "")
			if shell {
				w.Header().Set("Permissions-Policy", "geolocation=(), camera=(self), microphone=()")
				name = "/_shell.html"
				if _, err := os.Stat(filepath.Join(web, name)); err != nil {
					name = "/index.html"
				}
			}
			if servePrecompressed(w, r, root, name) {
				return
			}
			if shell {
				http.ServeFile(w, r, filepath.Join(web, name))
			} else {
				files.ServeHTTP(w, r)
			}
		})
	}
	safe := http.NewCrossOriginProtection().Handler(router)
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Permissions-Policy", "geolocation=(), camera=(), microphone=()")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
		if demo {
			host, _, err := net.SplitHostPort(r.Host)
			if err != nil {
				host = r.Host
			}
			if !Loopback(host) {
				http.Error(w, "示範服務限本機使用", http.StatusForbidden)
				return
			}
		}
		safe.ServeHTTP(w, r)
	})
	return &Routes{Handler: handler, stopStreams: stop}
}
func Loopback(host string) bool { return host == "localhost" || net.ParseIP(host).IsLoopback() }
