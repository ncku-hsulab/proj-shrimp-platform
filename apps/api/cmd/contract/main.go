package main

import (
	"encoding/json"
	"github.com/ncku-hsulab/proj-shrimp-platform/apps/api/internal/httpapi"
	"net/http"
	"os"
)

func main() {
	spec := httpapi.Register(http.NewServeMux(), nil, false).OpenAPI()
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	if err := enc.Encode(spec); err != nil {
		panic(err)
	}
}
