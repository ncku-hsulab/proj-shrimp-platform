package farm

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"image/jpeg"
	"image/png"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
)

const MaxPhotoBytes = 6 << 20

var (
	ErrPhotoSize = errors.New("照片須在 6 MiB 以內，長寬各不超過 8192，總像素不超過 25,165,824")
	ErrPhotoType = errors.New("只接受 JPEG 或 PNG 照片")
	errPhotoData = errors.New("照片資料不完整或與宣告的格式不符")
	// A single 16-bit RGBA image can take 192 MiB to decode. Limit concurrent
	// decompression without holding the farm's database connection.
	photoDecoder = make(chan struct{}, 1)
)

type Photo struct {
	ID          string `json:"id" format:"uuid"`
	EventID     string `json:"eventId" format:"uuid"`
	View        string `json:"view" enum:"top,side,bottom,other"`
	Caption     string `json:"caption" maxLength:"240"`
	ContentType string `json:"contentType" enum:"image/jpeg,image/png"`
	Width       int    `json:"width"`
	Height      int    `json:"height"`
	SizeBytes   int    `json:"sizeBytes"`
	UploadedBy  string `json:"uploadedBy"`
	UploadedAt  string `json:"uploadedAt" format:"date-time"`
}

// PhotoUpload contains only user-supplied attributes. Identity, site and
// dimensions always come from the authenticated operation and the image.
type PhotoUpload struct {
	View, Caption, ContentType string
	Data                       []byte
}

func (u PhotoUpload) dimensions(ctx context.Context) (int, int, error) {
	if len(u.Data) > MaxPhotoBytes {
		return 0, 0, ErrPhotoSize
	}
	config, decode := png.DecodeConfig, png.Decode
	switch u.ContentType {
	case "image/jpeg":
		config, decode = jpeg.DecodeConfig, jpeg.Decode
	case "image/png":
	default:
		return 0, 0, ErrPhotoType
	}
	c, err := config(bytes.NewReader(u.Data))
	if err != nil || c.Width < 1 || c.Height < 1 {
		return 0, 0, errPhotoData
	}
	if c.Width > 8192 || c.Height > 8192 || c.Width*c.Height > 24<<20 {
		return 0, 0, ErrPhotoSize
	}
	select {
	case photoDecoder <- struct{}{}:
		defer func() { <-photoDecoder }()
	case <-ctx.Done():
		return 0, 0, ctx.Err()
	}
	// A valid header alone is not a photo. Decode all scanlines and require
	// the end marker before accepting the original, unmodified bytes.
	r := bytes.NewReader(u.Data)
	img, err := decode(r)
	if err != nil || r.Len() != 0 || img.Bounds().Dx() != c.Width || img.Bounds().Dy() != c.Height ||
		(u.ContentType == "image/jpeg" && !bytes.HasSuffix(u.Data, []byte{0xff, 0xd9})) {
		return 0, 0, errPhotoData
	}
	return c.Width, c.Height, nil
}

const photoColumns = `id,event_id,view,caption,content_type,width,height,length(image_data),uploaded_by,uploaded_at`

func scanPhoto(row interface{ Scan(...any) error }) (Photo, error) {
	var p Photo
	err := row.Scan(&p.ID, &p.EventID, &p.View, &p.Caption, &p.ContentType, &p.Width, &p.Height,
		&p.SizeBytes, &p.UploadedBy, &p.UploadedAt)
	return p, err
}

func (s *Store) AddPhoto(ctx context.Context, actor Actor, eventID string, in PhotoUpload) (Photo, error) {
	if actor.Role != "operator" && actor.Role != "admin" {
		return Photo{}, ErrForbidden
	}
	var site string
	if err := s.db.QueryRowContext(ctx, "SELECT site FROM events WHERE id=?", eventID).Scan(&site); err != nil {
		return Photo{}, err
	}
	if !actor.Allowed(site) {
		return Photo{}, ErrForbidden
	}
	switch in.View {
	case "top", "side", "bottom", "other":
	default:
		return Photo{}, errors.New("請選擇照片視角")
	}
	if !utf8.ValidString(in.Caption) || strings.ContainsRune(in.Caption, 0) || utf8.RuneCountInString(in.Caption) > 240 {
		return Photo{}, errors.New("請填寫 240 字以內的照片註解")
	}
	in.ContentType = strings.ToLower(strings.TrimSpace(in.ContentType))
	w, h, err := in.dimensions(ctx)
	if err != nil {
		return Photo{}, err
	}
	// The site is immutable, but a correction can arrive during decoding.
	// Check it in the INSERT itself. Existing uploads remain available on the
	// original operation, including retries that raced with the correction.
	digest := sha256.Sum256(in.Data)
	_, err = s.db.ExecContext(ctx, `INSERT INTO event_photos
		(id,event_id,view,caption,content_type,width,height,uploaded_by,uploaded_at,digest,image_data)
		SELECT ?,id,?,?,?,?,?,?,?,?,? FROM events WHERE id=? AND replaced_by=''
		ON CONFLICT(event_id,view,digest) DO NOTHING`,
		uuid.NewString(), in.View, strings.TrimSpace(in.Caption), in.ContentType,
		w, h, actor.Name, timestamp(s.now()), digest[:], in.Data, eventID)
	if err != nil {
		return Photo{}, err
	}
	p, err := scanPhoto(s.db.QueryRowContext(ctx, "SELECT "+photoColumns+
		" FROM event_photos WHERE event_id=? AND view=? AND digest=?", eventID, in.View, digest[:]))
	if errors.Is(err, sql.ErrNoRows) {
		return Photo{}, conflict("原作業已更正，請在最新紀錄附加照片")
	}
	return p, err
}

func (s *Store) Photos(ctx context.Context, eventID string) ([]Photo, error) {
	return read(ctx, s, func(tx *sql.Tx) ([]Photo, error) {
		if err := tx.QueryRow("SELECT 1 FROM events WHERE id=?", eventID).Scan(new(int)); err != nil {
			return nil, err
		}
		photos := []Photo{}
		err := each(tx, "SELECT "+photoColumns+" FROM event_photos WHERE event_id=? ORDER BY rowid", func(r *sql.Rows) error {
			p, err := scanPhoto(r)
			if err != nil {
				return err
			}
			photos = append(photos, p)
			return nil
		}, eventID)
		return photos, err
	})
}

func (s *Store) PhotoContent(ctx context.Context, id string) (string, []byte, error) {
	var contentType string
	var data []byte
	err := s.reads.QueryRowContext(ctx, "SELECT content_type,image_data FROM event_photos WHERE id=?", id).Scan(&contentType, &data)
	return contentType, data, err
}
