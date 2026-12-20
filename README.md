# 草蝦場務

安南試驗場與花蓮場的養殖管理工作區。現場從池號、批次或種蝦眼標開始，能一路查到移缸、送出、實收、投餵、秤重及清池。交接時保留送方與收方各自的尾數，收方分池後仍沿用原批次。

本版供兩場以**合成資料**核對操作和數字。尚未匯入場方資料、接管既有系統或對外部署。正式啟用前請看[共同驗收表](docs/workflows.md)與[部署說明](docs/release.md)。

這是公開專案。回報問題或提交變更時請使用合成範例，避免上傳現場紙單、照片、會議原文、資料庫或金鑰。詳見[公開範圍](docs/release.md#公開範圍)。

在[場務工作區](docs/design.md)用時間軸回看兩場。手機可[加入主畫面](docs/pwa.md)。有海水的區域可先[印紙單再回掃](docs/paper.md)，回到乾區才需使用裝置。

![安南試驗場與 NR2-3 即時池況，合成資料示意](docs/field.png)

## 在本機開啟

使用 [.node-version](.node-version) 的 Node.js、[package.json](package.json) 指定的 pnpm 和 [go.mod](apps/api/go.mod) 的 Go 版本。

```bash
pnpm install --frozen-lockfile
pnpm dev
```

開啟[開發工作區](http://127.0.0.1:5273)。Go 服務只在本機 8740 連接埠接收請求。開發模式和下方單機模式擇一執行。

開發伺服器會壓縮 JavaScript 和 CSS，保留專案程式碼的來源對應表。需要在瀏覽器逐行偵錯第三方套件時，可改用 `SHRIMP_DEV_VENDOR_MAPS=1 pnpm dev`。

```bash
pnpm build
pnpm serve
```

[單機版](http://127.0.0.1:8740)由同一個 Go 服務提供網頁和 API。預設將模擬操作保留在 `apps/api/data/demo.sqlite`。若只想試一次，先編譯前端，再執行以下指令，結束後該次資料隨即釋放。

```bash
cd apps/api
go run ./cmd/api -demo -db :memory: -web ../dashboard/dist/client
```

## 建議先走這條路

1. 從首頁選「安南試驗場 → 作業流程 → 移出」，查看場內留種和跨場送出。可對照[流程圖與 13 項作業](docs/field-flow.md)。
2. 按房子圖示回首頁，選「花蓮場 → 作業流程」。確認只有育成可選。從「接苗開池 → 接苗簽收」登記實收與差額原因。分入兩池，先試一筆加總不符，再按「末池填入餘數」核對。
3. 從「日常育成」登記水質、投料及添加劑。在月記寫下當日處置，切換到整月彙整。回首頁選「花蓮場 → 分析瀏覽 → 育成分析」，核對七日巡池、池況趨勢與進貨試算。
4. 回首頁選「安南試驗場 → 分析瀏覽」。在場圖選 **NR2-3**，展開「在池批次」確認最初入池的日期和尾數。從「場域回看」查當時在池和在途的數量。
5. 回到安南的作業流程。在「基本資料 → 家系與批次」查閱異動。到「場務交班」打開一張待處理的工作單，搜尋設備、補進度。試著在備餌單入庫和領用，再檢查實際投餵量仍然獨立。
6. 到「全場巡水」按右上角列印。用筆填一列，再回到同一任務掃描核對。完成後重掃同張，檢查原單入帳紀錄與重複防護。

| 需要做的事                           | 入口                                                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| 現場操作、交接、訂正、匯出           | [操作手冊](docs/guide.md)                                                                                                |
| 找出花蓮與安南的差別、對照舊表和會議 | [設計依據](docs/comparison.md) · [花蓮系統核對](docs/hualien-reference.md) · [33 項作業與 154 種情境](docs/workflows.md) |
| 離線盤點舊資料                       | [花蓮資料檢視工具](docs/inspect-hualien.md)                                                                              |
| 加功能、改介面、檢查快取與權限       | [工程說明](docs/architecture.md)                                                                                         |
| 建置、檢查、交付映像、備份和復原     | [部署說明](docs/release.md)                                                                                              |

## 開發與驗證

```bash
pnpm generate
pnpm build
pnpm check
pnpm exec playwright install --only-shell chromium
pnpm test:e2e
cd apps/api
go vet ./...
go test -race ./...
```

Go 的 HTTP 型別產生 OpenAPI 和前端呼叫型別。前端採 TanStack Start、React、Query、Router、Table、Virtual 和 Form，共用元件與動效在 [packages/ui](packages/ui/src)。系統採單機 SQLite，正式服務需要獨立資料庫與授權名單。場方工作簿、資料庫、備份、照片、錄音和憑證留在核准的儲存位置，請勿提交。
