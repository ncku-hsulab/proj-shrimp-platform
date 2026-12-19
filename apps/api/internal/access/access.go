// Package access supplies trusted identity to HTTP handlers. A future gateway
// adapter can implement Provider without changing farm operations.
package access

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"

	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

type Provider interface {
	Authenticate(*http.Request) (farm.Actor, bool)
}
type Demo struct{}

func (Demo) Authenticate(*http.Request) (farm.Actor, bool) {
	return farm.Actor{Name: "示範操作員", Role: "operator"}, true
}

type Credential struct {
	Name   string `json:"name"`
	Role   string `json:"role"`
	Site   string `json:"site"`
	SHA256 string `json:"sha256"`
}
type Keys []Credential

func Load(path string) (Keys, error) {
	var keys Keys
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	decoder := json.NewDecoder(bytes.NewReader(b))
	decoder.DisallowUnknownFields()
	if err = decoder.Decode(&keys); err != nil {
		return nil, err
	}
	if decoder.Decode(new(any)) != io.EOF {
		return nil, errors.New("授權名單必須是單一 JSON 陣列")
	}
	if len(keys) == 0 {
		return nil, errors.New("授權名單不可為空")
	}
	names, fingerprints := map[string]bool{}, map[string]bool{}
	for _, k := range keys {
		digest, err := hex.DecodeString(k.SHA256)
		if err != nil || len(digest) != 32 || k.Name == "" || strings.TrimSpace(k.Name) != k.Name || strings.ContainsAny(k.Name, "\r\n\t") || fingerprints[k.SHA256] || names[k.Name] || k.SHA256 != strings.ToLower(k.SHA256) {
			return nil, errors.New("請核對金鑰指紋和唯一帳號")
		}
		fingerprints[k.SHA256] = true
		names[k.Name] = true
		if k.Role != "viewer" && k.Role != "operator" && k.Role != "admin" && k.Role != "sensor" {
			return nil, errors.New("角色錯誤")
		}
		if (k.Site != "" && k.Site != "annan" && k.Site != "hualien") || (k.Role == "sensor" && k.Site == "") {
			return nil, errors.New("請核對授權場別")
		}
	}
	return keys, nil
}
func (keys Keys) Authenticate(r *http.Request) (farm.Actor, bool) {
	v, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || len(v) < 32 || len(v) > 512 {
		return farm.Actor{}, false
	}
	sum := sha256.Sum256([]byte(v))
	hash := hex.EncodeToString(sum[:])
	var a farm.Actor
	for _, k := range keys {
		if subtle.ConstantTimeCompare([]byte(k.SHA256), []byte(hash)) == 1 {
			a = farm.Actor{Name: k.Name, Role: k.Role, Site: k.Site}
		}
	}
	return a, a.Name != ""
}

type key struct{}

func Current(ctx context.Context) farm.Actor { a, _ := ctx.Value(key{}).(farm.Actor); return a }

func Require(p Provider, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		a, ok := p.Authenticate(r)
		if !ok {
			w.Header().Set("WWW-Authenticate", "Bearer")
			http.Error(w, "請先登入", http.StatusUnauthorized)
			return
		}
		if a.Role == "sensor" && (r.Method != "POST" || r.URL.Path != "/api/v1/water") {
			http.Error(w, "此接點只可傳入水質量測", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), key{}, a)))
	})
}
