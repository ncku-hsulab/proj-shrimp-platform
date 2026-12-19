package httpapi

import (
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"

	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/access"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

func Handler(db *farm.Store, auth access.Provider, demo bool, web string) http.Handler {
	router := http.NewServeMux()
	api := http.NewServeMux()
	Register(api, db, demo)
	router.Handle("/api/", access.Require(auth, compressJSON(api)))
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
			// Some local installations lack a .webmanifest MIME association.
			if name == "/manifest.webmanifest" {
				w.Header().Set("Content-Type", "application/manifest+json")
			}
			asset := strings.HasPrefix(name, "/assets/")
			if asset {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			} else {
				w.Header().Set("Cache-Control", "no-cache")
			}
			shell := !asset && (name == "/" || path.Ext(name) == "")
			if shell {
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
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Permissions-Policy", "geolocation=(), camera=(), microphone=()")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'")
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
}
func Loopback(host string) bool { return host == "localhost" || net.ParseIP(host).IsLoopback() }
