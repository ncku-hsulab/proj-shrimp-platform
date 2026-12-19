package access

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestLoadRejectsAmbiguousAccess(t *testing.T) {
	const format = `{"name":"%s","role":"%s","site":"%s","sha256":"%s"}`
	a, b := strings.Repeat("a", 64), strings.Repeat("b", 64)
	good := fmt.Sprintf(format, "A", "operator", "annan", a)
	for _, s := range []string{
		"[]", "null", "[", "[" + good + "][]",
		"[" + strings.Replace(good, "site", "station", 1) + "]",
		"[" + good + "," + fmt.Sprintf(format, "B", "viewer", "", a) + "]",
		"[" + good + "," + fmt.Sprintf(format, "A", "viewer", "", b) + "]",
		"[" + fmt.Sprintf(format, "", "admin", "", a) + "]",
		"[" + fmt.Sprintf(format, " A", "admin", "", a) + "]",
		"[" + fmt.Sprintf(format, "A", "unknown", "", a) + "]",
		"[" + fmt.Sprintf(format, "A", "sensor", "", a) + "]",
		"[" + fmt.Sprintf(format, "A", "sensor", "other", a) + "]",
		"[" + fmt.Sprintf(format, "A", "viewer", "", strings.ToUpper(a)) + "]",
		"[" + fmt.Sprintf(format, "A", "viewer", "", "short") + "]",
	} {
		fname := filepath.Join(t.TempDir(), "keys.json")
		if err := os.WriteFile(fname, []byte(s), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := Load(fname); err == nil {
			t.Fatalf("invalid settings accepted %s", s)
		}
	}
}
func TestLocalKeyProvider(t *testing.T) {
	var b [32]byte
	rand.Read(b[:])
	value := hex.EncodeToString(b[:])
	config := fmt.Sprintf(`[{"name":"x","role":"operator","site":"annan","sha256":"%x"}]`, sha256.Sum256([]byte(value)))
	name := filepath.Join(t.TempDir(), "access.json")
	if err := os.WriteFile(name, []byte(config), 0600); err != nil {
		t.Fatal(err)
	}
	keys, err := Load(name)
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest("GET", "/api/v1/session", nil)
	for _, invalid := range []string{"", "Bearer ", "Bearer " + strings.Repeat("x", 513), value, "Bearer " + value + "x"} {
		req.Header.Set("Authorization", invalid)
		if _, ok := keys.Authenticate(req); ok {
			t.Fatal("invalid session")
		}
	}
	req.Header.Set("Authorization", "Bearer "+value)
	a, ok := keys.Authenticate(req)
	if !ok || a.Name != "x" || !a.Allowed("annan") || a.Allowed("hualien") {
		t.Fatal("unexpected permissions")
	}
}
