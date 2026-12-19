package httpapi

import (
	"context"

	"github.com/danielgtaylor/huma/v2"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/access"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

func registerLogbook(api huma.API, db *farm.Store) {
	huma.Get(api, "/api/v1/logbook/{site}", func(ctx context.Context, q *struct {
		Site  string `path:"site" enum:"annan,hualien"`
		Month string `query:"month" required:"true" pattern:"^[0-9]{4}-(0[1-9]|1[0-2])$"`
	}) (*Result[farm.Logbook], error) {
		return response(db.Logbook(ctx, q.Site, q.Month))
	})
	huma.Register(api, huma.Operation{OperationID: "start-work", Method: "POST", Path: "/api/v1/work", MaxBodyBytes: 65536, Errors: []int{401, 403, 409, 422}}, func(ctx context.Context, q *struct{ Body farm.WorkStart }) (*Result[farm.WorkReceipt], error) {
		return response(db.StartWork(ctx, access.Current(ctx), q.Body))
	})
	huma.Register(api, huma.Operation{OperationID: "update-work", Method: "POST", Path: "/api/v1/work/{id}", MaxBodyBytes: 65536, Errors: []int{401, 403, 409, 422}}, func(ctx context.Context, q *struct {
		ID   string `path:"id" format:"uuid"`
		Body farm.WorkUpdate
	}) (*Result[farm.WorkReceipt], error) {
		return response(db.UpdateWork(ctx, access.Current(ctx), q.ID, q.Body))
	})
}
