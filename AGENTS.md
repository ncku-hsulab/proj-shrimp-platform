# 草蝦場務開發指引

- 從根目錄操作 pnpm，前端在 `apps/dashboard`，共用元件在 `packages/ui/src`，Go 模組在 `apps/api`。先讀 [工程說明](docs/architecture.md) 及對應的 [業務情境](docs/workflows.md)。
- 請使用合成資料。不要提交現場錄音、照片、資料庫、原始手冊、私有交接包、認證檔或存取金鑰。測試使用獨立資料庫。
- 請勿直接編輯 `routeTree.gen.ts`、`api/generated.ts`、`api/types.ts` 或 `api/commands.generated.ts`。路由異動後執行 `pnpm build`，合約異動後先執行 `pnpm generate`。生成檔隨來源一起提交。
- 需新增欄位時，先確定單位、原始時間與時區、零值與未測的差別、權限及原始識別碼。變更異動時測試多批、多池、版本衝突、同秒先後、重送及回滾。已有資料庫用遞增遷移，保留舊期與歷史版本。
- 共用視覺和動效優先調整 UI 目錄，HTTP 傳輸和快取放在 `src/api`。分頁條件、切頁、行動版、鍵盤操作與登出隔離要有回歸測試。
- 完成前執行 `pnpm format`、`pnpm build`、`pnpm check`、`pnpm test:e2e`，以及在 `apps/api` 下執行 `go test -race ./...`。詳見 [CI 與部署](docs/release.md)。
- 接手前讀 [接手指南](docs/handoff.md) 和 [互動規範](docs/design.md)。會議轉錄與流程圖可用來提問，涉及尾數、階段、簽收或自動入帳時，先區分已確認規則、現行程式行為與待核假設。
