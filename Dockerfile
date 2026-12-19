FROM node:22.23.3-bookworm-slim@sha256:3ed98443660ff48413b5af19ecefce3b9d50845a901a43420d47cc63a9fddbe9 AS dashboard
WORKDIR /src
COPY package.json .node-version ./
RUN test "$(node -p 'process.versions.node')" = "$(cat .node-version)" \
    && npm install --global --no-fund --no-audit "$(node -p 'require("./package.json").packageManager')"
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,target=/pnpm/store pnpm install --frozen-lockfile --store-dir=/pnpm/store
COPY tsconfig.json ./
COPY scripts/compress.mjs ./scripts/
COPY packages/ui ./packages/ui
COPY apps/dashboard ./apps/dashboard
RUN pnpm build && (test -s apps/dashboard/dist/client/_shell.html || test -s apps/dashboard/dist/client/index.html)

FROM golang:1.27.5-bookworm@sha256:d545147393d9f53226bb60624f0f53a6173493c9d3eb456ec800e15b9152036e AS api
WORKDIR /src
ENV CGO_ENABLED=0 GOTOOLCHAIN=local
COPY apps/api/go.mod apps/api/go.sum ./
RUN go mod download && go mod verify
COPY apps/api/cmd/api ./cmd/api
COPY apps/api/internal ./internal
RUN --mount=type=cache,target=/root/.cache/go-build \
    go build -mod=readonly -trimpath -tags timetzdata -ldflags="-s -w" -o /out/pond ./cmd/api \
    && mkdir -p -m 0700 /out/runtime/data

FROM scratch
COPY --from=api /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=api /out/pond /app/pond
COPY --from=api --chown=65532:65532 /out/runtime /
COPY --from=dashboard /src/apps/dashboard/dist/client /app/client
USER 65532:65532
WORKDIR /app
EXPOSE 8740
ENTRYPOINT ["/app/pond"]
CMD ["-web", "/app/client", "-addr", ":8740", "-keys", "/run/secrets/shrimp-keys.json", "-db", "/data/farm.sqlite"]
