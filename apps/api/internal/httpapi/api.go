// Package httpapi couples each typed command to one route. Huma generates the
// schema from these same types, including required fields, enums and constraints.
package httpapi

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humago"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/access"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/farm"
)

type Session struct {
	Archive bool   `json:"archive,omitempty"`
	Name    string `json:"name"`
	Role    string `json:"role" enum:"operator,admin,viewer"`
	Site    string `json:"site,omitempty" enum:"annan,hualien" doc:"限制可寫入的場別，仍可跨場追溯"`
	Demo    bool   `json:"demo"`
}
type Result[T any] struct{ Body T }
type Write[T any] struct {
	Entry farm.Entry `json:"entry"`
	Data  T          `json:"data"`
}
type Input[T any] struct{ Body Write[T] }

func Register(mux *http.ServeMux, db *farm.Store, demo bool) huma.API {
	config := huma.DefaultConfig("草蝦養殖管理平台", "1.0.0")
	config.OpenAPIPath = "/api/openapi"
	config.SchemasPath = ""
	config.DocsPath = ""
	config.CreateHooks = nil
	config.RejectUnknownQueryParameters = true
	config.Components.SecuritySchemes = map[string]*huma.SecurityScheme{"bearerAuth": {Type: "http", Scheme: "bearer"}}
	config.Security = []map[string][]string{{"bearerAuth": {}}}
	api := humago.New(mux, config)
	huma.Get(api, "/api/v1/session", func(ctx context.Context, _ *struct{}) (*Result[Session], error) {
		a := access.Current(ctx)
		archive, err := db.HasArchive(ctx)
		return response(Session{Name: a.Name, Role: a.Role, Site: a.Site, Demo: demo, Archive: archive}, err)
	})
	huma.Get(api, "/api/v1/timeline/{site}", func(ctx context.Context, q *struct {
		Site string `path:"site" enum:"annan,hualien"`
	}) (*Result[farm.Timeline], error) {
		return response(db.Timeline(ctx, access.Current(ctx), q.Site))
	})
	huma.Get(api, "/api/v1/reconstructed/{site}", func(ctx context.Context, q *struct {
		Site string `path:"site" enum:"annan,hualien"`
	}) (*Result[[]farm.HistoricalStep], error) {
		return response(db.HistoricalSteps(ctx, access.Current(ctx), q.Site))
	})
	huma.Get(api, "/api/v1/archive/{site}", func(ctx context.Context, q *farm.ArchiveQuery) (*Result[farm.ArchivePage], error) {
		return response(db.Archive(ctx, access.Current(ctx), *q))
	})
	huma.Get(api, "/api/v1/history/{site}", func(ctx context.Context, q *struct {
		Site string `path:"site" enum:"annan,hualien"`
		At   string `query:"at" format:"date-time" required:"true"`
	}) (*Result[farm.Snapshot], error) {
		return response(db.HistoryFor(ctx, access.Current(ctx), q.Site, q.At))
	})
	huma.Get(api, "/api/v1/analysis/{site}", func(ctx context.Context, q *struct {
		Site string `path:"site" enum:"annan,hualien"`
	}) (*Result[farm.SiteAnalysis], error) {
		return response(db.Analysis(ctx, q.Site))
	})
	huma.Get(api, "/api/v1/diary/{site}", func(ctx context.Context, q *farm.DiaryQuery) (*Result[farm.Diary], error) {
		return response(db.Diary(ctx, *q))
	})
	huma.Get(api, "/api/v1/month/{site}", func(ctx context.Context, q *struct {
		Site  string `path:"site" enum:"annan,hualien"`
		Month string `query:"month" required:"true" pattern:"^[0-9]{4}-(0[1-9]|1[0-2])$"`
	}) (*Result[farm.MonthReport], error) {
		return response(db.Month(ctx, q.Site, q.Month))
	})
	huma.Get(api, "/api/v1/board", func(ctx context.Context, _ *struct{}) (*Result[farm.Board], error) {
		return response(db.Board(ctx))
	})
	huma.Get(api, "/api/v1/ponds/{site}/{pond}", func(ctx context.Context, q *farm.PondQuery) (*Result[farm.Detail], error) {
		return response(db.Detail(ctx, *q))
	})
	huma.Get(api, "/api/v1/batches/{id}", func(ctx context.Context, q *struct {
		ID string `path:"id" format:"uuid"`
	}) (*Result[farm.Trace], error) {
		return response(db.Trace(ctx, q.ID))
	})
	huma.Get(api, "/api/v1/events", func(ctx context.Context, q *farm.Filter) (*Result[farm.Page], error) {
		return response(db.Events(ctx, *q))
	})
	huma.Get(api, "/api/v1/brood", func(ctx context.Context, _ *struct{}) (*Result[farm.BroodView], error) {
		return response(db.Brood(ctx))
	})
	huma.Get(api, "/api/v1/rounds/{site}", func(ctx context.Context, q *struct {
		Site string `path:"site" enum:"annan,hualien"`
		Date string `query:"date" required:"true" format:"date"`
	}) (*Result[farm.RoundReferences], error) {
		return response(db.RoundReferences(ctx, q.Site, q.Date))
	})
	huma.Register(api, huma.Operation{OperationID: "save-round", Method: "POST", Path: "/api/v1/rounds", MaxBodyBytes: 524288, Errors: []int{401, 403, 409, 422}}, func(ctx context.Context, q *struct{ Body farm.Round }) (*Result[farm.RoundResult], error) {
		return response(db.SaveRound(ctx, access.Current(ctx), q.Body))
	})
	write(api, db, "water", func(x *farm.Water) farm.Payload { return observation(farm.Observation{Water: x}) })
	huma.Get(api, "/api/v1/materials/{site}", func(ctx context.Context, q *struct {
		Site string `path:"site" enum:"annan,hualien"`
		ID   string `query:"id" format:"uuid"`
	}) (*Result[farm.Catalog], error) {
		return response(db.Catalog(ctx, q.Site, q.ID))
	})
	huma.Register(api, huma.Operation{OperationID: "save-material", Method: "POST", Path: "/api/v1/materials", MaxBodyBytes: 49152, Errors: []int{401, 403, 409, 422}}, func(ctx context.Context, q *struct{ Body farm.MaterialChange }) (*Result[farm.MaterialRecord], error) {
		return response(db.SaveMaterial(ctx, access.Current(ctx), q.Body))
	})
	huma.Register(api, huma.Operation{OperationID: "save-batch-profile", Method: "POST", Path: "/api/v1/batches/{id}/profile", MaxBodyBytes: 16384, Errors: []int{401, 403, 409, 422}}, func(ctx context.Context, q *struct {
		ID   string `path:"id" format:"uuid"`
		Body farm.ProfileChange
	}) (*Result[farm.ProfileVersion], error) {
		return response(db.SaveProfile(ctx, access.Current(ctx), q.ID, q.Body))
	})
	write(api, db, "additive", func(x *farm.Additive) farm.Payload { return observation(farm.Observation{Additive: x}) })
	write(api, db, "feed", func(x *farm.Feed) farm.Payload { return observation(farm.Observation{Feed: x}) })
	write(api, db, "sample", func(x *farm.Sample) farm.Payload { return observation(farm.Observation{Sample: x}) })
	write(api, db, "check", func(x *farm.Check) farm.Payload { return observation(farm.Observation{Check: x}) })
	write(api, db, "journal", func(x *farm.Journal) farm.Payload { return observation(farm.Observation{Journal: x}) })
	write(api, db, "stock", func(x *farm.Stocking) farm.Payload { return farm.Payload{Stock: x} })
	write(api, db, "move", func(x *farm.Movement) farm.Payload { return farm.Payload{Move: x} })
	write(api, db, "receive", func(x *farm.Receipt) farm.Payload { return farm.Payload{Receive: x} })
	write(api, db, "harvest", func(x *farm.Harvest) farm.Payload { return farm.Payload{Harvest: x} })
	write(api, db, "lifecycle", func(x *farm.Lifecycle) farm.Payload { return farm.Payload{Lifecycle: x} })
	write(api, db, "brood", func(x *farm.BroodCommand) farm.Payload { return farm.Payload{Brood: x} })
	write(api, db, "lab", func(x *farm.LabRecord) farm.Payload { return farm.Payload{Lab: x} })
	registerEvidence(api, db)
	registerReports(api, db)
	huma.Get(api, "/api/v1/phrases/{site}", func(ctx context.Context, q *struct {
		Site string `path:"site" enum:"annan,hualien"`
	}) (*Result[farm.Phrases], error) {
		return response(db.Phrases(ctx, q.Site))
	})
	huma.Post(api, "/api/v1/phrases", func(ctx context.Context, q *struct{ Body farm.Phrases }) (*Result[farm.Phrases], error) {
		return response(db.SavePhrases(ctx, access.Current(ctx), q.Body))
	})
	registerLogbook(api, db)
	registerPaper(api, db)
	return api
}
func observation(o farm.Observation) farm.Payload { return farm.Payload{Observation: &o} }
func write[T any](api huma.API, db *farm.Store, kind string, pack func(*T) farm.Payload) {
	huma.Register(api, huma.Operation{OperationID: "record-" + kind, Method: "POST", Path: "/api/v1/" + kind, MaxBodyBytes: 256 * 1024, Errors: []int{401, 403, 409, 422}}, func(ctx context.Context, q *Input[T]) (*Result[farm.Saved], error) {
		return response(db.Apply(ctx, access.Current(ctx), farm.Command{Entry: q.Body.Entry, Payload: pack(&q.Body.Data)}))
	})
}
func response[T any](v T, err error) (*Result[T], error) {
	if err == nil {
		return &Result[T]{v}, nil
	}
	switch {
	case errors.Is(err, farm.ErrConflict):
		return nil, huma.Error409Conflict(err.Error())
	case errors.Is(err, farm.ErrForbidden):
		return nil, huma.Error403Forbidden(err.Error())
	case strings.Contains(err.Error(), "SQL") || strings.Contains(err.Error(), "constraint failed") || strings.Contains(err.Error(), "sql:") || strings.Contains(err.Error(), "database "):
		slog.Error("store error", "error", err)
		return nil, huma.Error500InternalServerError("無法完成資料作業，請稍後重試")
	default:
		return nil, huma.Error422UnprocessableEntity(err.Error())
	}
}
