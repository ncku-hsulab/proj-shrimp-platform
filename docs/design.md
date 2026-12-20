# 草蝦場務的畫面與互動

場內要能迅速找到池、記下一次作業。回到辦公室，要看得出資料從哪裡來、什麼時候發生、還差哪一列。兩者共用同一份場別、池位、時間和使用者權限。畫面以手機可單手完成、桌機能並排核對為設計基準。

## 操作規則

- 從首頁選場後，操作人員進[作業流程](field-flow.md)，查詢人員進分析瀏覽。兩個入口各自導覽。場名只標示當前地點。點房子圖示可以換場或換入口。
- 桌機上方置中切頁。左側工具列與視窗四邊保持間距，滑鼠停留或鍵盤聚焦時顯示用途。加號僅出現在有作業權限的作業區。手機把次要作業收入選單，分析區才顯示底部導覽。
- 流程節點與任務標題經由共用路由轉場銜接。返回時沿原路退回，同層切頁保留工具列。鍵盤焦點與手指都只能進入當前步驟。切換方向或調整視窗不換步驟。
- 場圖在桌機與可收合的池況並排。手機直向從下方展開池況，橫向將池況移到場圖旁。切頁與旋轉依相對座標還原位置。列印和掃描留在支援紙本的任務。
- 點放大鏡能直接看到最近查過與待追蹤的池位。輸入後精確池號優先，方向鍵和 Enter 直接選擇。手機清單可在場內篩選與更換讀數，使用整列觸控。滑鼠則有多欄排序。
- 以發生時間為主線。場圖下方直接滑動，放開才讀取快照。切到回看的同時開始查詢。第一次等待時保留地圖和池位，隱去即時尾數與水質，歷史讀數就緒才顯示。回看按 7、30 或 180 天選擇尺度，需精確比對可直接選日期與秒。歷史畫面不開放登記。池期、作業、眼標和批次各保留原始時間與來源。池況優先顯示有量測的均重、水溫或溶氧，手動挑選後，在該池期繼續採用指定的項目。
- 選取操作才顯示所需工具。作業紀錄在手機按「選取」才出現勾選欄，整列都能選。桌機保留勾選欄和側邊預覽。切頁保留選取，改查詢就清除。回掃則保留原紙對照，手機只固定當前列。
- 大量清單不逐項等待動畫。動效用於切換位置、揭示關係和確認操作。減少動態時保留選取、鍵盤焦點與進度回饋。

## 表面、焦點與讀圖

- 全站使用同一組材質。底層保留畫布。輸入框、次要動作和已選項以實色分層。水質的常用數字共用一個區塊，欄位聚焦時只標示該列。表格、待核欄位和鍵盤焦點保留必要的線條。
- 依照 [Apple 的材質指引](https://developer.apple.com/design/human-interface-guidelines/materials) 分開處理內容和控制項。場圖工具、池位標籤和多選工具列使用 `.floating-tool`，只在外緣以遮罩做方向性反光。底板文字與量測值使用不透明底色，遮罩後方的場圖降亮度、降彩度並模糊。系統要求降低透明度或提高對比時會關閉模糊和反光。瀏覽器不支援背景模糊時使用實色。
- 搜尋結果由搜尋框持有焦點。鍵盤操作會讓選中列捲入可見區。關閉底板後將焦點還給原控制項，觸控關閉時消除瀏覽器從文字欄位帶回的焦點圈。見 [焦點管理](../packages/ui/src/useDialogFocus.ts) 和 [互動測試](../tests/surfaces.spec.ts)。
- 手機池況把批次、水質明細和最近作業收進可展開的列，常用動作固定在底部。橫向畫面把圖和摘要並排。短欄位群組可用 `.field-list`，相鄰列以內縮細線分隔。虛擬鍵盤縮小或平移可見範圍時，只有浮層跟著調整，保持焦點欄和儲存鍵可見。使用系統強制色彩時，焦點提示會包含整列與單位。
- [趨勢圖](../packages/ui/src/Trend.tsx) 的橫軸依台北時間換算實際間距，縱軸刻度依觀測範圍決定。單序列的池況摘要以最近有效值和對應時間起始。缺測處斷線，實測 0 保留。移動手指或按方向鍵逐筆查看，同分鐘內的相鄰讀值會顯示秒數。混養池依批次和性別分線，保留獨立標籤。

## 視覺與字體

預設「純黑」，場圖、池況、導覽和安全區都採用 `#000000`。以細線和間距分組，浮層、輸入框與選取項目才提高明度。文字用柔白 `#e9e9eb`，[成大主紅](https://web.ncku.edu.tw/p/412-1000-28530.php?Lang=zh-tw) `#a31f34` 用於場務標誌和主要動作。狀態另附文字，待追蹤以琥珀色輔助。日照下可從帳號切換整體亮色，底色為暖白 `#faf9f6`。裝置記住外觀偏好，舊雙色偏好會沿用純黑。列印維持白底。

[調色盤](../packages/ui/src/palette.css)提供整個工作區共用的文字、按鈕、底色、邊線與圖表變數。[共用樣式](../packages/ui/src/theme.css)集中控制尺寸與焦點。畫面使用間距、細線和色面分組，避免每段資料各包一層浮卡。紙張列印保持白底。

介面採本地 Manrope 與 [Noto Sans TC](https://fonts.google.com/noto/specimen/Noto+Sans+TC) 子集。兩者的 [字面基線設定](../packages/ui/src/type/type.css)相同。其他漢字與使用者輸入走系統字型。圖示和標籤採同一個 flex 或 grid 的置中軸，避免單一文字的定位補丁。共用工具需要觸控面積、鍵盤焦點、可理解的名稱與清楚的進行中狀態。

新增文案後可以用[指定原始字型](https://raw.githubusercontent.com/google/fonts/main/ofl/notosanstc/NotoSansTC%5Bwght%5D.ttf)重建字集，腳本會比對 SHA-256。字型版本有變動時須重新測量和核對來源。

```bash
uv run --script tools/subset-ui.py .local/fonts/NotoSansTC.ttf
pnpm build
pnpm test:e2e tests/alignment.spec.ts tests/native.spec.ts
```

[對齊檢查](../tests/alignment.spec.ts)在桌機及手機以兩倍像素密度分別擷取有墨跡與隱去內容的畫面。比較實際字面和圖示中心與按鈕中心，偏差超過 1.35 CSS 像素就列出元件。新控制項可把穩定的選擇器加入測試，尤其要涵蓋中英混排、中文字、數字和小圖示。裝置系統字型、不同瀏覽器及放大顯示仍須實機核對。

小螢幕與觸控設備的可編輯欄位至少 16 px。搜尋、交班和交接等頁面同時驗證直向與橫向。純黑外觀下的開單預覽保留黑碼白底，核對時以暗底顯示校正後的掃描影像。按「檢視原色」會開啟原色整張預覽。瀏覽器測試讀取實際像素，避免設定有套用但畫面仍然全白。

## 立體場域

安南以現場配置圖、池號和照片相對位置建模。花蓮沿用該場既有池位識別。兩場都保留 SVG 互動層，WebGL2 無法使用時仍可查池與操作鍵盤。幾何為資訊定位用，牆距、池深、水面與光線均為示意，沒有即時攝影內容，也不能作為尺寸或水質測量。

- [池位座標](../apps/dashboard/src/features/map/geometry.ts)、[場內結構](../apps/dashboard/src/features/map/survey.ts)和[投影](../apps/dashboard/src/features/map/projection.ts)共用基準。編號與區域標示都跟隨現場位置。
- [模型](../apps/dashboard/src/features/map/scene/model.ts)重用相同幾何。水體以[水面材質](../apps/dashboard/src/features/map/scene/water.ts)取不同方向的波面斜率與反射，空池保留乾燥內襯。使用低反差明暗和實線標記。閒置時不跑每幀重繪。
- 兩指在地圖內以觸點中間縮放，單指使用原生捲動。放開才調整繪圖緩衝區。每次登入保留至多一個[立體場景](../apps/dashboard/src/features/map/SceneSession.tsx)，回到同場時更新狀態，換場、登出或移離場圖 60 秒會釋放。紙單與報表單獨進站不必載入 Three.js。[建置設定](../apps/dashboard/vite.config.ts)將 Three.js 核心與 WebGL 模組各自分檔，調整模型與水面材質後仍可沿用引擎的快取。

## 哪些動效值得留

五段操作參考中，值得沿用的是選取後才浮現操作、清單和詳細資料相互對應、選中節點後突出路徑，以及時間滑動與地圖同步。介面沒有引用參考影片或截圖作為圖層。

| 參考                                                                                                   | 採用位置和取捨                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Animate UI 的 Auto Height](https://animate-ui.com/r/v1/primitives-effects-auto-height.json)           | 實際改寫成共用 [AutoHeight](../packages/ui/src/AutoHeight.tsx)。以內層真實高度和像素密度驅動報表篩選、搜尋等展開動畫。保留[原作者聲明](../packages/ui/src/Animate-UI-LICENSE.md)。 |
| [Animate UI 的 Highlight](https://animate-ui.com/docs/primitives/animate-ui/highlight)                 | [ChoiceList](../packages/ui/src/ChoiceList.tsx) 直接使用 Highlight 與 HighlightItem，鍵盤和滑鼠共用同一個選取背景。                                                                |
| [Animate UI 的 Scroll Fade](https://animate-ui.com/docs/primitives/animate-ui/scroll-fade)             | 搜尋清單與[對話框](../packages/ui/src/Dialog.tsx)直接使用 ScrollFade。捲動邊緣只淡出短距離，數值維持原尺寸與清晰度。                                                               |
| [Motion Primitives 的 Morphing Dialog](https://motion-primitives.com/docs/morphing-dialog)             | 只在頁籤和選取項目共用位置動畫。搜尋按鈕保持原位，搜尋面板輕移淡入，登記底板從底部進場。                                                                                           |
| [React Bits 的 Animated List](https://reactbits.dev/components/animated-list)                          | 參考鍵盤定位和追隨選取。每次輸入都即時顯示可選結果，長紀錄使用 TanStack Virtual。                                                                                                  |
| [Cult UI 的 Toolbar Expandable](https://www.cult-ui.com/docs/components/toolbar-expandable)            | 篩選只在需要時展開。已選取的作業才出現批次處理工具，離開可恢復。                                                                                                                   |
| [Aceternity 的 Stateful Button](https://ui.aceternity.com/components/stateful-button)                  | 參考非同步回饋。按鈕保留原寬，送出中鎖定，伺服器確認後才顯示結果。                                                                                                                 |
| [Animate UI 的 Bottom Navigation](https://animate-ui.com/docs/primitives/animate-ui/bottom-navigation) | 使用一個移動的選取底板，保留真實連結、手勢與焦點。                                                                                                                                 |
| [Libraries.dev](https://libraries.dev/)                                                                | 作為互動元件索引。場圖和數字需要穩定輪廓，省略游標光暈、模糊變形與全頁特效。                                                                                                       |

[共用元件](../packages/ui/src)由 React、Radix、Animate UI 與 [Motion](https://motion.dev/docs/react-accessibility) 組成。正式建置的 `/third-party-notices.txt` 收錄套件、字型與改寫元件聲明。
