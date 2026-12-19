# 把草蝦場務加入主畫面

用手機開啟實驗室提供的 HTTPS 網址。首次開啟和登記工作時需要連上場務服務。安裝不會把帳號、金鑰或場方資料存進安裝包。

- 在 **Android 或電腦**上，請用支援安裝的瀏覽器開啟。若帳號選單出現「安裝草蝦場務」，點擊後依系統指示確認。也可看瀏覽器網址列或選單。按鈕由瀏覽器的[安裝事件](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Trigger_install_prompt)決定，系統不會自行跳出安裝要求。
- 在 **iPhone** 上用 Safari 開啟，點「分享」後選「加入主畫面」。如有「打開為網頁 App」，開啟再加入。[Apple 操作圖解](https://support.apple.com/zh-tw/guide/iphone/iphea86e5236/ios)。
- 在**執行服務的主機**上試用時，建置後開啟[單機版](http://127.0.0.1:8740)驗證。手機上的 `127.0.0.1` 指向手機自己。透過區域網路開啟主機的普通 HTTP 網址不符合[瀏覽器安裝條件](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable)。示範服務仍僅供本機操作。

## 依裝置操作

手機從下方切頁，池況可上拉展開。大螢幕會在場圖旁保留池況。帳號內的雙色、亮色與深色會記住裝置偏好。支援捷徑的系統可以從圖示直接開「作業紀錄」與「場務交班」，仍需先通過登入。這是可安裝的網頁應用，未打包成原生安裝程式。

場內不方便帶裝置時，先在乾區[印出當班紙單](paper.md)。回來連線再拍照或匯檔，核對原紙後送出。未送出的辨識草稿只在當前工作階段，請保留紙本。關閉或重載後須重新回掃。

## 斷線與重新連線

| 情況                         | 操作                                                                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 正在使用的畫面斷線           | 頁面可能仍顯示先前查到的數字。保留正在填寫的視窗，連線恢復後同步最新狀態。送出後若無法確認是否成功，先核對作業紀錄，再決定是否重送。 |
| 首次成功載入過，離線重新開啟 | 裝置若仍有離線提示頁，會顯示「暫時無法連線」。這頁無法查詢、寫入或補送。可按「重新連線」，瀏覽器通知網路恢復時也會試一次。           |
| 連線恢復                     | 提示頁檢查 `/healthz` 後回到原網址。正式環境依畫面重新登入。重新載入後不會帶回先前記憶體裡的草稿。                                   |
| 共用設備交班                 | 先確認登記結果，登出後再交接。安裝圖示可留在裝置上。                                                                                 |

## 部署與更新

- 依[部署說明](release.md)從獨立、安全的網站根目錄提供前端及 API。正式建置才會註冊 [Service Worker](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerContainer/register)，開發伺服器不註冊。安裝清單、圖示和根目錄的 `/sw.js`、`/offline.html` 需可直接載入。反向代理請保留回應的 MIME 和快取設定，以上檔案不得導向登入頁。
- [安裝清單](../apps/dashboard/public/manifest.webmanifest)以 `/` 為固定起點。192 和 512 像素圖示及 Apple 180 像素圖示取自[場務標誌](../apps/dashboard/public/brand.svg)，保留原曲線並採白色反白版。遮罩圖示的白色部分留在 [W3C 安全區](https://www.w3.org/TR/appmanifest/#icon-masks)內，半徑不超過圖邊的 40%。
- [服務工作程式](../apps/dashboard/public/sw.js)只在瀏覽器的 Cache Storage 存一份[公開離線提示](../apps/dashboard/public/offline.html)。它只替已知頁面的同源 GET 導覽處理斷線，收到 HTTP 錯誤時照原樣交給瀏覽器。API、照片、登入、帶授權標頭的請求、健康檢查和寫入都直接走網路。其餘靜態資源仍由一般 HTTP 快取管理。離線頁不含場方資訊，不建立後台同步或定期查詢。
- 改離線頁時同步遞增 `sw.js` 的快取版本。每次安裝只抓一次公開提示頁，驗證內容後才存入。開啟中的視窗不會被強制重載，關閉舊分頁及應用再開即可切換。啟用時只清除此應用舊版的離線頁。詳見 [Service Worker 更新流程](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers)。
- 本機執行 `pnpm build` 再跑 `pnpm test:e2e tests/pwa.spec.ts`，核對安裝條件、圖示、斷線行為、快取內容與重新連線。發布前用實際場站的 HTTPS 網址及手機試裝一次，核對圖示、入口與登入。
