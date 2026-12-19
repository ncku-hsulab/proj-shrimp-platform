package httpapi

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"hash/crc32"
	"image"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

type photoActors map[string]farm.Actor

func (a photoActors) Authenticate(r *http.Request) (farm.Actor, bool) {
	who, ok := a[r.Header.Get("Authorization")]
	return who, ok
}

type photoHTTP struct {
	t       *testing.T
	handler http.Handler
	path    string
}

func newPhotoHTTP(t *testing.T) photoHTTP {
	t.Helper()
	db, err := farm.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	if err := db.Prepare(false); err != nil {
		t.Fatal(err)
	}
	auth := photoActors{
		"operator": {Name: "值班人員", Role: "operator", Site: "hualien"},
		"other":    {Name: "安南場人員", Role: "operator", Site: "annan"},
		"admin":    {Name: "管理人員", Role: "admin"},
		"sensor":   {Name: "感測器", Role: "sensor", Site: "hualien"},
		"viewer":   {Name: "檢視者", Role: "viewer"},
	}
	op, err := db.Apply(t.Context(), auth["admin"], farm.Command{
		Entry:   farm.Entry{ID: uuid.NewString(), Site: "hualien", Pond: "6-1", At: time.Now().Add(-time.Hour).Format(time.RFC3339)},
		Payload: farm.Payload{Stock: &farm.Stocking{Batch: farm.Batch{Name: "現場作業"}, Count: 20, Basis: "counted"}},
	})
	if err != nil {
		t.Fatal(err)
	}
	return photoHTTP{t, Handler(db, auth, false, ""), "/api/v1/events/" + op.ID + "/photos"}
}

func (h photoHTTP) request(actor, method, path, mime string, body []byte, status int) *httptest.ResponseRecorder {
	h.t.Helper()
	req := httptest.NewRequest(method, path, bytes.NewReader(body))
	req.Header.Set("Authorization", actor)
	if mime != "" {
		req.Header.Set("Content-Type", mime)
	}
	resp := httptest.NewRecorder()
	h.handler.ServeHTTP(resp, req)
	if resp.Code != status {
		h.t.Fatalf("%s %s: got %d, expected %d: %.250s", method, path, resp.Code, status, resp.Body.Bytes())
	}
	return resp
}

func testPhotoBytes(t *testing.T, mime string) []byte {
	t.Helper()
	var b bytes.Buffer
	img := image.NewGray(image.Rect(0, 0, 11, 9))
	if mime == "image/jpeg" {
		if err := jpeg.Encode(&b, img, nil); err != nil {
			t.Fatal(err)
		}
	} else if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestPhotoHTTPBinaryRoundTrip(t *testing.T) {
	h := newPhotoHTTP(t)
	empty := h.request("viewer", "GET", h.path, "", nil, 200)
	if strings.TrimSpace(empty.Body.String()) != "[]" {
		t.Fatalf("expected [], got %q", empty.Body.String())
	}
	var want []farm.Photo
	for _, kind := range []string{"image/jpeg", "image/png"} {
		data := testPhotoBytes(t, kind)
		const caption = "底部 A + B & 觀察"
		path := h.path + "?view=bottom&caption=" + url.QueryEscape(caption)
		resp := h.request("operator", "POST", path, kind, data, 200)
		var p farm.Photo
		if err := json.Unmarshal(resp.Body.Bytes(), &p); err != nil {
			t.Fatal(err)
		}
		if p.UploadedBy != "值班人員" || p.ContentType != kind || p.View != "bottom" || p.Caption != caption || p.Width != 11 || p.Height != 9 || p.SizeBytes != len(data) {
			t.Fatalf("invalid metadata %+v", p)
		}
		want = append(want, p)
		retry := h.request("operator", "POST", path, kind, data, 200)
		if !bytes.Equal(resp.Body.Bytes(), retry.Body.Bytes()) {
			t.Fatal("retry replaced metadata")
		}
		item := "/api/v1/photos/" + p.ID
		h.request("", "GET", item, "", nil, 401)
		h.request("sensor", "GET", item, "", nil, 403)
		got := h.request("viewer", "GET", item, "", nil, 200)
		if !bytes.Equal(got.Body.Bytes(), data) || got.Header().Get("Content-Type") != kind ||
			got.Header().Get("X-Content-Type-Options") != "nosniff" || got.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("unexpected binary response %v (%d bytes)", got.Header(), got.Body.Len())
		}
	}
	var list []farm.Photo
	response := h.request("other", "GET", h.path, "", nil, 200)
	if err := json.Unmarshal(response.Body.Bytes(), &list); err != nil || len(list) != 2 || list[0] != want[0] || list[1] != want[1] {
		t.Fatalf("metadata list %+v %v", list, err)
	}
}

func TestPhotoHTTPAuthAndInput(t *testing.T) {
	h := newPhotoHTTP(t)
	const kind = "image/png"
	data := testPhotoBytes(t, kind)
	path := h.path + "?view=top"
	h.request("", "GET", h.path, "", nil, 401)
	h.request("sensor", "GET", h.path, "", nil, 403)
	h.request("", "POST", path, kind, data, 401)
	for _, role := range []string{"other", "sensor", "viewer"} {
		h.request(role, "POST", path, kind, data, 403)
	}
	unknown := "/api/v1/events/" + uuid.NewString() + "/photos"
	h.request("operator", "GET", unknown, "", nil, 404)
	h.request("operator", "POST", unknown+"?view=side", kind, data, 404)
	h.request("operator", "GET", "/api/v1/photos/"+uuid.NewString(), "", nil, 404)
	for _, query := range []string{"", "?view=front", "?view=top&url=x", "?view=top&filename=x", "?view=top&uploadedBy=x", "?view=top&caption=" + strings.Repeat("a", 241)} {
		h.request("operator", "POST", h.path+query, kind, data, 422)
	}
	for _, mime := range []string{"", "application/json", "image/gif", "application/octet-stream", "image/svg+xml", "multipart/form-data"} {
		h.request("operator", "POST", path, mime, data, 415)
	}
	h.request("operator", "POST", path, "image/jpeg", data, 422)
	h.request("operator", "POST", path, kind, []byte("not an image"), 422)
	h.request("operator", "POST", path, kind, nil, 400)
	if got := h.request("viewer", "GET", h.path, "", nil, 200); strings.TrimSpace(got.Body.String()) != "[]" {
		t.Fatal("rejected upload left a photo")
	}
}

// Use a valid PNG ancillary text chunk so the exact byte boundary is tested
// with a complete image, not a truncated payload or trailing garbage.
func TestPhotoHTTPInclusiveLimit(t *testing.T) {
	h := newPhotoHTTP(t)
	const kind = "image/png"
	src := testPhotoBytes(t, kind)
	chunk := bytes.Repeat([]byte{'x'}, farm.MaxPhotoBytes-len(src))
	binary.BigEndian.PutUint32(chunk, uint32(len(chunk)-12))
	copy(chunk[4:], "tEXtTest\x00")
	binary.BigEndian.PutUint32(chunk[len(chunk)-4:], crc32.ChecksumIEEE(chunk[4:len(chunk)-4]))
	data := make([]byte, 0, farm.MaxPhotoBytes+1)
	data = append(data, src[:len(src)-12]...)
	data = append(data, chunk...)
	data = append(data, src[len(src)-12:]...)
	path := h.path + "?view=other&caption=" + url.QueryEscape(strings.Repeat("照", 240))
	h.request("admin", "POST", path, kind, append(data, 0), 413)
	resp := h.request("admin", "POST", path, kind, data, 200)
	var p farm.Photo
	if err := json.Unmarshal(resp.Body.Bytes(), &p); err != nil || p.SizeBytes != 6<<20 || p.ContentType != kind || p.UploadedBy != "管理人員" {
		t.Fatalf("exact size metadata %+v %v", p, err)
	}
	got := h.request("viewer", "GET", "/api/v1/photos/"+p.ID, "", nil, 200)
	if !bytes.Equal(got.Body.Bytes(), data) {
		t.Fatal("image bytes changed")
	}
}

func TestPhotoOpenAPIFormats(t *testing.T) {
	api := Register(http.NewServeMux(), nil, false).OpenAPI()
	path := api.Paths["/api/v1/events/{id}/photos"]
	binary := api.Paths["/api/v1/photos/{id}"].Get.Responses["200"]
	request := path.Post.RequestBody
	if !request.Required || len(request.Content) != 2 || len(binary.Content) != 2 {
		t.Fatal("unexpected binary contract")
	}
	for _, kind := range []string{"image/jpeg", "image/png"} {
		if request.Content[kind].Schema.Format != "binary" || binary.Content[kind].Schema.Format != "binary" {
			t.Errorf("missing binary format %s", kind)
		}
	}
	list := path.Get.Responses["200"].Content["application/json"].Schema
	if list.Type != "array" || list.Nullable || list.Items.Ref != "#/components/schemas/Photo" {
		t.Fatal("expected a non-null photo array")
	}
}
