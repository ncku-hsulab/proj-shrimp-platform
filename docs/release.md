# 驗證與交付

`main` 接收變更時會自動驗證。要取得可攜的 Linux amd64 映像，在 [Verify and package](https://github.com/ncku-hsulab/proj-shrimp-platform/actions/workflows/ci.yml) 按 **Run workflow**，選 `main`。驗證全過後才執行打包。流程不建立公開 Release、不推送映像，也不會連線至場站。

## 公開範圍

本專案公開原始碼、合成範例、操作說明和自動驗證結果。正式服務仍需獨立部署並設定授權。提交程式、回報問題或附上截圖時，請使用合成資料。錄音、逐字稿、現場照片、掃描原件、備份和金鑰應留在受控環境。工作紀錄、失敗截圖和交付映像都可能被外部讀者查看或下載。

流程在 GitHub 提供的標準 `ubuntu-24.04` 環境執行。[GitHub 的計費說明](https://docs.github.com/en/billing/concepts/product-billing/github-actions)指出，公開專案使用標準執行環境不會扣抵組織內含的運算用量。流程只要求讀取原始碼，使用合成資料與臨時授權名單。PR 不會觸發交付映像的建置。

## 每次改版如何檢查

送到 `main` 的 PR 與直接推送都會啟動以下三項工作。同一個 PR 有新提交時取消前一輪。只有 Markdown 或 `docs/` 異動時略過自動執行，仍可手動驗證。

| 並行工作 | 檢查內容                                                                           | 重用項目                                                                                      |
| -------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Go       | gofmt、模組一致性、vet、Staticcheck、測試和競態檢查                                | Go 依賴與編譯快取。競態檢查使用 `go.mod` 加 `go.sum` 的快取鍵，與一般建置分開                 |
| React    | oxfmt、oxlint、TypeScript 和 Vitest                                                | 依 `pnpm-lock.yaml` 快取 pnpm store，每次安裝都核對鎖檔                                       |
| 整合     | 由 Go 重新產生 API 型別與命令，檢查差異，編譯前端，啟動隔離的 Go 服務跑 Playwright | 三組並行，各自用獨立記憶體資料庫和一個瀏覽器工作程序。安裝 Chromium headless shell 與編譯並行 |

CI 將瀏覽器情境依測試數分三組，由不同的 runner 同時執行。這會多花兩次環境準備與建置時間，換取較短的等待。每組都檢查完整合約與產物，使用同一個安裝鎖檔。沒有共用測試資料庫，也不把舊版前端當作快取重用。保留失敗的畫面三天。若需查看操作軌跡，在本機重跑對應組別，例如 `pnpm test:e2e --fully-parallel --workers=1 --shard=2/3`，保留預設的失敗追蹤檔。

[Playwright 的 CI 指引](https://playwright.dev/docs/ci#caching-browsers)提到，還原整套瀏覽器的時間可能接近重新下載。這裡只裝 [headless shell](https://playwright.dev/docs/browsers#chromium-headless-shell)。手動打包另用 [BuildKit 的 GitHub Actions 快取](https://docs.docker.com/build/cache/backends/gha/)，把套件安裝和實際原始碼分層。

若生成檔檢查失敗，在專案根目錄執行 `pnpm generate` 和 `pnpm build`。核對 `apps/dashboard/src/api/` 內三個產物及 `apps/dashboard/src/routeTree.gen.ts`，把變更和來源一起提交。工具版本來自 `.node-version`、`package.json`、`apps/api/go.mod`。升級 Node、Go 或 Actions 時也要核對 Dockerfile 映像摘要和 workflow 的完整 commit SHA。

## 取得映像

手動流程會以一次性驗證資料檢查首頁、`/healthz`、未登入拒絕存取及唯讀查詢。成功後在該次執行頁面[下載成品](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts)，名稱含來源 commit 與執行次數，保留七天。解開 ZIP 後在該目錄執行以下命令。將載入訊息中的完整映像名稱設為 `IMAGE`。

```bash
sha256sum -c SHA256SUMS
docker image load --input shrimp-platform.tar.gz
```

也可以在已通過驗證的原始碼根目錄自行建置。

```bash
IMAGE="shrimp-platform:$(git rev-parse HEAD)"
docker buildx build --load --tag "$IMAGE" .
```

## 正式模式的啟動條件

- **授權**。每人或每台設備一把隨機金鑰，建議由密鑰管理器產生 32 bytes 並轉成 64 位十六進位字串。伺服器名單只放「實際登入字串、不含換行」的 SHA-256 小寫十六進位摘要。原始金鑰經核准的密鑰管道交付，避免出現在命令列、網址、版本庫或日誌。程式啟動時讀取名單，換發或撤銷後重新建立容器。
- **範圍**。名單是非空 JSON 陣列。每筆的 `name` 與 `sha256` 均須唯一。人員角色 `viewer` 可查詢，`operator`、`admin` 可登記。`site` 可指定 `annan` 或 `hualien` 限制寫入，留空可跨場寫入。人員仍可讀取兩場紀錄。設備角色 `sensor` 必填 `site`，僅能向 `POST /api/v1/water` 送出水質紀錄。
- **資料**。初次使用空資料目錄。正式服務使用本機 SQLite，將同一份資料交給一個服務實例管理。請參考 [SQLite 網路檔案系統注意事項](https://www.sqlite.org/useovernet.html)，NAS 可存放已完成的備份，運作中的資料庫留在本機磁碟。
- **入口**。交付版使用授權模式。示範資料另由開發機執行 `pnpm dev`，僅供本機使用。正式入口由受控的 HTTPS 反向代理處理，保留原始 Host、Origin 與 Authorization，並排除 API 快取及憑證記錄。網站和 API 使用同一網域的根路徑。

反向代理需原樣轉送 `/api/v1/changes` 的事件流。保留 `text/event-stream`、授權標頭與停用緩衝設定，關閉這條路由的回應快取與壓縮，讀取閒置逾時建議至少 60 秒。可從另一個工作階段新增示範紀錄，核對前景只更新相關資料。保留 `.wasm`、`.mjs`、字型、安裝清單的正確 MIME，並讓 `/third-party-notices.txt` 隨建置檔提供。用[安裝檢查](pwa.md)和[試印回掃](paper.md)驗證代理後的正式網址。

名單結構範例如下。請先替換摘要占位文字。

```json
[
  {
    "name": "場務帳號代號",
    "role": "operator",
    "site": "annan",
    "sha256": "替換為實際金鑰的64位小寫十六進位摘要"
  }
]
```

以下適用一般 Linux Docker Engine。先將已核准的名單放在版本庫外，將 `SHRIMP_KEYS_FILE` 設為檔案的絕對路徑，並確認 `IMAGE` 指向本次核准的版本。容器內的 Go 程式以 UID 與 GID 65532 執行，資料目錄可寫，名單與根檔案系統唯讀。主機連接埠[只綁定回環位址](https://docs.docker.com/engine/network/port-publishing/)，由同機代理轉送。

```bash
: "${SHRIMP_KEYS_FILE:?請先指定授權名單}" "${IMAGE:?請先指定版本}"
sudo install -d -m 0700 -o 65532 -g 65532 /srv/shrimp/data
sudo install -d -m 0700 /etc/shrimp
sudo install -m 0400 -o 65532 -g 65532 "$SHRIMP_KEYS_FILE" /etc/shrimp/keys.json

docker run --detach --name shrimp-platform --restart unless-stopped \
  --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  --mount type=bind,src=/srv/shrimp/data,dst=/data \
  --mount type=bind,src=/etc/shrimp/keys.json,dst=/run/secrets/shrimp-keys.json,readonly \
  --publish 127.0.0.1:8740:8740 "$IMAGE"

curl -fsS --retry 5 --retry-delay 1 --retry-all-errors http://127.0.0.1:8740/healthz
```

健康檢查應回傳 `ok`。再從正式入口核對登入、可讀場別、寫入限制，以及登出後無法再取得紀錄。若需要限制跨場讀取，應先調整授權實作再開放這類帳號。

## 換版與復原

這版啟動會在交易內遞增 SQLite 的 `PRAGMA user_version`。第 4 版加入紙單，第 5 版加入異動版本與觸發器。第 11 版新增依場別、池位、日期和識別碼查詢原表的索引，不更動歷史紀錄。先在一致的舊資料副本演練，完成後檢查版本與紙單、場務、既有池期，再處理正式服務。資料檔升級後需要降版時應使用升級前備份。

1. 在維護時段記下目前映像名稱，停止寫入，讓 Go 正常結束。使用 `sqlite3` 的 [備份機制](https://www.sqlite.org/backup.html)建立一致的副本。以下指令假設主機已安裝 SQLite 命令列工具。

   ```bash
   docker inspect --format '{{.Config.Image}}' shrimp-platform
   docker stop --time 30 shrimp-platform
   sudo install -d -m 0700 /srv/shrimp/backups
   backup="/srv/shrimp/backups/farm-$(date -u +%Y%m%dT%H%M%SZ).sqlite"
   sudo sqlite3 -readonly /srv/shrimp/data/farm.sqlite ".backup '$backup'"
   sudo sqlite3 -readonly "$backup" 'PRAGMA integrity_check'
   ```

2. 確認結果為 `ok` 並將副本另存至受控位置。保留舊容器，先用 `docker rename` 改名，再用相同掛載路徑和新映像啟動。先驗證登入、代表性池期及批次，再恢復寫入。
3. 若驗收失敗，停止新容器。保留整個失敗資料目錄以供查核。在原路徑建立空目錄，將通過檢查的副本放回 `farm.sqlite`，設定目錄及檔案擁有者為 65532，權限分別為 0700、0600。重新啟動舊容器並複驗。若換版後已發生新寫入，先核對差異，避免直接還原而遺失新紀錄。
