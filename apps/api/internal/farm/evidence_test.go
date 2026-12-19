package farm

import (
	"bytes"
	"database/sql"
	"encoding/binary"
	"errors"
	"hash/crc32"
	"image"
	"image/jpeg"
	"image/png"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
)

func syntheticPhoto(t *testing.T, contentType string) PhotoUpload {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 8, 6))
	var buf bytes.Buffer
	var err error
	if contentType == "image/png" {
		err = png.Encode(&buf, img)
	} else {
		err = jpeg.Encode(&buf, img, nil)
	}
	if err != nil {
		t.Fatal(err)
	}
	return PhotoUpload{"top", "俯視比例尺", contentType, buf.Bytes()}
}

func TestPhotoIdentityAndCorrection(t *testing.T) {
	o := startOperations(t, ":memory:")
	ctx := t.Context()
	cmd := func(hour string, p Payload) Command {
		return o.command("annan", "LR1", "", "03-04T"+hour+":00", p)
	}
	o.save(cmd("08", stockBody("影像紀錄", 10)))
	event := o.save(cmd("09", waterReading(8))).ID
	if list, err := o.db.Photos(ctx, event); err != nil || list == nil || len(list) != 0 {
		t.Fatalf("empty photo list: %v %v", list, err)
	}
	before := o.ledger()
	in := syntheticPhoto(t, "image/jpeg")
	who := Actor{"另位值班人員", "operator", "annan"}
	first, err := o.db.AddPhoto(ctx, who, event, in)
	if err != nil || uuid.Validate(first.ID) != nil || first.EventID != event || first.View != in.View ||
		first.Caption != in.Caption || first.ContentType != in.ContentType || first.SizeBytes != len(in.Data) ||
		first.Width != 8 || first.Height != 6 || first.UploadedBy != who.Name || first.UploadedAt != timestamp(o.db.now()) {
		t.Fatalf("unexpected metadata %+v: %v", first, err)
	}
	later := o.db.now().Add(time.Minute)
	o.db.now = func() time.Time { return later }
	in.Caption = "不同註解"
	retry, err := o.db.AddPhoto(ctx, Actor{"另一人", "admin", ""}, event, in)
	if err != nil || retry != first {
		t.Fatalf("retry changed metadata: %+v %v", retry, err)
	}
	in.View = "side"
	second, err := o.db.AddPhoto(ctx, who, event, in)
	if err != nil || second.ID == first.ID || second.View != in.View || second.Caption != in.Caption {
		t.Fatalf("distinct angle: %+v %v", second, err)
	}
	third, err := o.db.AddPhoto(ctx, who, event, syntheticPhoto(t, "image/png"))
	if err != nil || third.ID == first.ID {
		t.Fatalf("distinct photo: %+v %v", third, err)
	}
	if before != o.ledger() {
		t.Fatal("attachments changed the operations ledger")
	}
	correction := cmd("09", waterReading(8.2))
	correction.Supersedes, correction.Note = event, "數值修正"
	revised := o.save(correction).ID
	if retried, err := o.db.AddPhoto(ctx, who, event, in); err != nil || retried != second {
		t.Fatalf("retry after correction: %+v %v", retried, err)
	}
	otherAngle := in
	otherAngle.View = "bottom"
	if _, err := o.db.AddPhoto(ctx, who, event, otherAngle); !errors.Is(err, ErrConflict) {
		t.Fatalf("attachment to superseded event: %v", err)
	}
	if list, err := o.db.Photos(ctx, revised); err != nil || len(list) != 0 {
		t.Fatalf("correction inherited attachments: %+v %v", list, err)
	}
	other, err := o.db.AddPhoto(ctx, who, revised, in)
	if err != nil || other.ID == second.ID || other.EventID != revised {
		t.Fatalf("distinct event: %+v %v", other, err)
	}
	list, err := o.db.Photos(ctx, event)
	if err != nil || !reflect.DeepEqual(list, []Photo{first, second, third}) {
		t.Fatalf("original photo order: %+v %v", list, err)
	}
	kind, data, err := o.db.PhotoContent(ctx, first.ID)
	if err != nil || kind != in.ContentType || !bytes.Equal(in.Data, data) {
		t.Fatalf("original bytes: %s %v", kind, err)
	}
}

func TestPhotoRejectsInvalidUpload(t *testing.T) {
	o := startOperations(t, ":memory:")
	ctx := t.Context()
	event := o.save(o.command("hualien", "6-1", "", "03-14T08:00", stockBody("照片檢查", 20))).ID
	in := syntheticPhoto(t, "image/png")
	who := operator("hualien")
	for _, a := range []Actor{{}, {"", "operator", ""}, operator("annan"), {"甲", "admin", "annan"},
		{"乙", "viewer", "hualien"}, {"丙", "sensor", "hualien"}} {
		if _, err := o.db.AddPhoto(ctx, a, event, in); !errors.Is(err, ErrForbidden) {
			t.Errorf("unauthorized actor %+v: %v", a, err)
		}
	}
	if _, err := o.db.AddPhoto(ctx, who, uuid.NewString(), in); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("orphan event: %v", err)
	}
	for _, bad := range []PhotoUpload{
		{"", "", in.ContentType, in.Data}, {"front", "", in.ContentType, in.Data},
		{"top", strings.Repeat("照", 241), in.ContentType, in.Data},
		{"top", "照\x00片", in.ContentType, in.Data},
		{"top", "\xff", in.ContentType, in.Data},
	} {
		if _, err := o.db.AddPhoto(ctx, who, event, bad); err == nil {
			t.Errorf("invalid metadata accepted: %q %q", bad.View, bad.Caption)
		}
	}

	// Feed the decoder valid dimension headers without allocating giant images.
	header := func(w, h uint32) []byte {
		data := bytes.Clone(in.Data)
		binary.BigEndian.PutUint32(data[16:], w)
		binary.BigEndian.PutUint32(data[20:], h)
		binary.BigEndian.PutUint32(data[29:], crc32.ChecksumIEEE(data[12:29]))
		return data
	}
	jpg := syntheticPhoto(t, "image/jpeg")
	for _, bad := range []struct {
		kind string
		data []byte
		want error
	}{
		{"", in.Data, ErrPhotoType},
		{"image/gif", in.Data, ErrPhotoType},
		{"image/jpeg", in.Data, errPhotoData},
		{"image/png", jpg.Data, errPhotoData},
		{"image/png", []byte("https://example.invalid/image.png"), errPhotoData},
		{"image/jpeg", []byte("photo.jpg"), errPhotoData},
		{"image/png", in.Data[:len(in.Data)-12], errPhotoData},
		{"image/jpeg", jpg.Data[:len(jpg.Data)-1], errPhotoData},
		{"image/jpeg", append(bytes.Clone(jpg.Data), 0), errPhotoData},
		{"image/png", append(bytes.Clone(in.Data), 0), errPhotoData},
		{"image/png", header(8193, 1), ErrPhotoSize},
		{"image/png", header(1, 8193), ErrPhotoSize},
		{"image/png", header(5120, 5120), ErrPhotoSize},
		{"image/png", make([]byte, MaxPhotoBytes+1), ErrPhotoSize},
	} {
		_, err := o.db.AddPhoto(ctx, who, event, PhotoUpload{"other", "", bad.kind, bad.data})
		if !errors.Is(err, bad.want) {
			t.Errorf("%s (%d bytes): want %v, got %v", bad.kind, len(bad.data), bad.want, err)
		}
	}
	if list, err := o.db.Photos(ctx, event); err != nil || len(list) > 0 {
		t.Fatalf("failed requests left attachments %+v %v", list, err)
	}
}

func TestPhotoConcurrentRetry(t *testing.T) {
	o := startOperations(t, ":memory:")
	ctx := t.Context()
	event := o.save(o.command("annan", "LR1", "", "03-01T08:00", stockBody("重試", 2))).ID
	in := syntheticPhoto(t, "image/png")
	var wg sync.WaitGroup
	var got [8]Photo
	for i := range got {
		wg.Go(func() {
			p, err := o.db.AddPhoto(ctx, operator("annan"), event, in)
			if err != nil {
				t.Error(err)
			}
			got[i] = p
		})
	}
	wg.Wait()
	list, err := o.db.Photos(ctx, event)
	if err != nil || len(list) != 1 {
		t.Fatalf("unexpected rows %+v %v", list, err)
	}
	for _, p := range got {
		if p != list[0] {
			t.Fatalf("concurrent retry returned a different attachment: %+v", p)
		}
	}
}

func TestPhotoSurvivesMigrationAndReopen(t *testing.T) {
	path := filepath.Join(t.TempDir(), "field.sqlite")
	o := startOperations(t, path)
	event := o.save(o.command("annan", "LR1", "", "03-01T08:00", stockBody("既有作業", 5))).ID
	// Recreate the pre-photo state of this disposable field database.
	if _, err := o.db.db.Exec("DROP TABLE event_photos; PRAGMA user_version=1"); err != nil {
		t.Fatal(err)
	}
	if err := o.db.Close(); err != nil {
		t.Fatal(err)
	}
	upgraded := startOperations(t, path)
	in := syntheticPhoto(t, "image/jpeg")
	saved, err := upgraded.db.AddPhoto(t.Context(), operator("annan"), event, in)
	if err != nil {
		t.Fatal(err)
	}
	if err := upgraded.db.Close(); err != nil {
		t.Fatal(err)
	}
	reopened := startOperations(t, path)
	list, err := reopened.db.Photos(t.Context(), event)
	if err != nil || len(list) != 1 || list[0] != saved {
		t.Fatalf("metadata lost on reopen: %+v %v", list, err)
	}
	_, data, err := reopened.db.PhotoContent(t.Context(), saved.ID)
	if err != nil || !bytes.Equal(data, in.Data) {
		t.Fatalf("photo lost on reopen: %v", err)
	}
}
