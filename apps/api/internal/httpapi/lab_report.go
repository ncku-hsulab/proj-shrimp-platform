package httpapi

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/url"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/access"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

type labUpload struct {
	ID          string `path:"id" format:"uuid"`
	Filename    string `header:"X-Report-Name" required:"true"`
	ContentType string `header:"Content-Type" hidden:"true"`
	RawBody     []byte `contentType:"application/pdf"`
}
type labDownload struct {
	ContentType string `header:"Content-Type"`
	Disposition string `header:"Content-Disposition"`
	NoSniff     string `header:"X-Content-Type-Options"`
	Cache       string `header:"Cache-Control"`
	Body        []byte
}

func labError(err error) error {
	if errors.Is(err, sql.ErrNoRows) {
		return huma.Error404NotFound("找不到送檢紀錄或報告")
	}
	_, e := response(struct{}{}, err)
	return e
}

func registerReports(api huma.API, db *farm.Store) {
	const path = "/api/v1/events/{id}/reports"
	pdf := map[string]*huma.MediaType{"application/pdf": {Schema: &huma.Schema{Type: "string", Format: "binary"}}}
	huma.Get(api, path, func(ctx context.Context, q *photoID) (*Result[[]farm.LabReport], error) {
		rows, err := db.LabReports(ctx, access.Current(ctx), q.ID)
		if err != nil {
			return nil, labError(err)
		}
		return &Result[[]farm.LabReport]{Body: rows}, nil
	})
	huma.Register(api, huma.Operation{OperationID: "add-lab-report", Method: http.MethodPost, Path: path, RequestBody: &huma.RequestBody{Content: pdf, Required: true}, MaxBodyBytes: farm.MaxLabBytes}, func(ctx context.Context, q *labUpload) (*Result[farm.LabReport], error) {
		if !strings.EqualFold(q.ContentType, "application/pdf") {
			return nil, huma.Error415UnsupportedMediaType("請選擇 PDF")
		}
		name, err := url.PathUnescape(q.Filename)
		if err != nil {
			return nil, huma.Error400BadRequest("檔名格式有誤")
		}
		r, err := db.AttachReport(ctx, access.Current(ctx), q.ID, name, q.RawBody)
		if err != nil {
			return nil, labError(err)
		}
		return &Result[farm.LabReport]{Body: r}, nil
	})
	huma.Register(api, huma.Operation{OperationID: "download-lab-report", Method: http.MethodGet, Path: "/api/v1/lab-reports/{id}", Responses: map[string]*huma.Response{"200": {Description: "PDF", Content: pdf}}}, func(ctx context.Context, q *photoID) (*labDownload, error) {
		data, err := db.ReportContent(ctx, access.Current(ctx), q.ID)
		if err != nil {
			return nil, labError(err)
		}
		return &labDownload{ContentType: "application/pdf", Disposition: "attachment; filename=report.pdf", NoSniff: "nosniff", Cache: "no-store", Body: data}, nil
	})
}
