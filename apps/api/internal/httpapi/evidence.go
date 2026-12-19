package httpapi

import (
	"context"
	"database/sql"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/access"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

type photoID struct {
	ID string `path:"id" format:"uuid"`
}

type uploadPhoto struct {
	ID          string `path:"id" format:"uuid"`
	View        string `query:"view" required:"true" enum:"top,side,bottom,other"`
	Caption     string `query:"caption" maxLength:"240"`
	ContentType string `header:"Content-Type" hidden:"true"`
	RawBody     []byte `contentType:"image/jpeg"`
}

type photoList struct {
	Body []farm.Photo `nullable:"false"`
}

type photoImage struct {
	ContentType string `header:"Content-Type"`
	NoSniff     string `header:"X-Content-Type-Options"`
	Cache       string `header:"Cache-Control"`
	Body        []byte
}

func photoFormats() map[string]*huma.MediaType {
	return map[string]*huma.MediaType{
		"image/jpeg": {Schema: &huma.Schema{Type: "string", Format: "binary"}},
		"image/png":  {Schema: &huma.Schema{Type: "string", Format: "binary"}},
	}
}

func registerEvidence(api huma.API, db *farm.Store) {
	const path = "/api/v1/events/{id}/photos"
	huma.Register(api, huma.Operation{
		OperationID: "list-event-photos", Method: http.MethodGet, Path: path,
		Errors: []int{401, 403, 404, 422},
	}, func(ctx context.Context, q *photoID) (*photoList, error) {
		photos, err := db.Photos(ctx, q.ID)
		if err != nil {
			return nil, photoError(err)
		}
		return &photoList{Body: photos}, nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "add-event-photo", Method: http.MethodPost, Path: path,
		RequestBody: &huma.RequestBody{Content: photoFormats(), Required: true,
			Description: "JPEG 或 PNG 原檔，最多 6 MiB，長寬各至多 8192，總像素至多 25,165,824。"},
		MaxBodyBytes: farm.MaxPhotoBytes,
		Errors:       []int{400, 401, 403, 404, 409, 413, 415, 422},
	}, func(ctx context.Context, q *uploadPhoto) (*Result[farm.Photo], error) {
		p, err := db.AddPhoto(ctx, access.Current(ctx), q.ID, farm.PhotoUpload{
			View: q.View, Caption: q.Caption, ContentType: q.ContentType, Data: q.RawBody,
		})
		if err != nil {
			return nil, photoError(err)
		}
		return &Result[farm.Photo]{Body: p}, nil
	})
	huma.Register(api, huma.Operation{
		OperationID: "get-photo", Method: http.MethodGet, Path: "/api/v1/photos/{id}",
		Responses: map[string]*huma.Response{"200": {Description: "原始照片", Content: photoFormats()}},
		Errors:    []int{401, 403, 404, 422},
	}, func(ctx context.Context, q *photoID) (*photoImage, error) {
		contentType, data, err := db.PhotoContent(ctx, q.ID)
		if err != nil {
			return nil, photoError(err)
		}
		return &photoImage{ContentType: contentType, NoSniff: "nosniff", Cache: "no-store", Body: data}, nil
	})
}

func photoError(err error) error {
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return huma.Error404NotFound("找不到指定作業或照片")
	case errors.Is(err, farm.ErrPhotoSize):
		return huma.Error413RequestEntityTooLarge(err.Error())
	case errors.Is(err, farm.ErrPhotoType):
		return huma.Error415UnsupportedMediaType(err.Error())
	default:
		_, e := response(struct{}{}, err)
		return e
	}
}
