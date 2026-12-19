package httpapi

import (
	"context"

	"github.com/danielgtaylor/huma/v2"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/access"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

func registerPaper(api huma.API, db *farm.Store) {
	huma.Register(api, huma.Operation{OperationID: "issue-paper", Method: "POST", Path: "/api/v1/paper", MaxBodyBytes: 65536, Errors: []int{401, 403, 409, 422}}, func(ctx context.Context, q *struct{ Body farm.PaperIssue }) (*Result[farm.PaperForm], error) {
		return response(db.IssuePaper(ctx, access.Current(ctx), q.Body))
	})
	huma.Get(api, "/api/v1/paper", func(ctx context.Context, q *struct {
		Site string `query:"site" required:"true" enum:"annan,hualien"`
	}) (*Result[farm.PaperList], error) {
		return response(db.Papers(ctx, access.Current(ctx), q.Site))
	})
	huma.Get(api, "/api/v1/paper/{id}", func(ctx context.Context, q *struct {
		ID string `path:"id" format:"uuid"`
	}) (*Result[farm.PaperForm], error) {
		return response(db.Paper(ctx, access.Current(ctx), q.ID))
	})
	huma.Register(api, huma.Operation{OperationID: "submit-paper", Method: "POST", Path: "/api/v1/paper/{id}/submit", MaxBodyBytes: 128 * 1024, Errors: []int{401, 403, 409, 422}}, func(ctx context.Context, q *struct {
		ID   string `path:"id" format:"uuid"`
		Body farm.PaperSubmit
	}) (*Result[farm.PaperForm], error) {
		return response(db.SubmitPaper(ctx, access.Current(ctx), q.ID, q.Body))
	})
}
