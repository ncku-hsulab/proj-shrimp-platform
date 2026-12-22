# 草蝦場務的畫面與互動

場內要能迅速找到池、記下一次作業。回到辦公室，要看得出資料從哪裡來、什麼時候發生、還差哪一列。兩者共用同一份場別、池位、時間和使用者權限。畫面以手機可單手完成、桌機能並排核對為設計基準。

## 操作規則

- 從首頁選場，再選[作業流程](field-flow.md)或分析瀏覽。兩個入口各自導覽。使用場域徽章或場名原地切場，房子圖示回首頁。
- 桌機主導覽在左側，預設精簡。場域總覽和回看用浮動膠囊，其他頁面貼左滿高。展開偏好只由使用者切換。圖示提供鍵盤和滑鼠提示，頁面內的檢視切換放在標題旁。新增指令跟著目前的工作與篩選條件。手機作業與分析皆保留底部導覽。作業區固定流程、依池、紀錄、月記，交班與基本資料收進「更多」。從催熟進入眼標作業時保留階段路徑。
- 手機（960px 以下）只有一條頂列，放返回、頁名、頁面動作與場域徽章。頁名用 [PageTitle](../apps/dashboard/src/app/HeaderActions.tsx)，動作用 `BarSlot`。回首頁與設定收在場域選單，頁面不另加標題列。
- 各階段共用的作業固定排在最前面且順序相同，換階段時沿用原列。滑過階段只點亮該階段，點選後才更新中央與列表。月記放在階段標題右側，進入時帶入該階段。
- 對話框從載入到內容用同一底板，以 `phase` 標示狀態。動作列由內容透過 `DialogFooter` 提供。
- 比例與有上下限的量可以直接拖曳，並保留輸入欄。水平比例用 [RatioBar](../packages/ui/src/RatioBar.tsx)，水位用 [LiquidGauge](../packages/ui/src/LiquidGauge.tsx)。秤重與尾數以輸入為主。
- 尚未確認的場務規則寫在 [openQuestions](../apps/dashboard/src/lib/openQuestions.ts)，每項列出要問的事與目前做法。「設定 → 待確認註解」開啟後，[Annotate](../apps/dashboard/src/components/Annotate.tsx) 會在包住的元件上疊一層虛線框，滑過才出現說明，觸控裝置點框角的問號。疊層不佔版面，也不攔截原本的操作，平時不輸出任何元素。得到答案後連同假設一起移除。
- 數字欄由 [numberEntry](../packages/ui/src/numberEntry.ts) 統一處理注音、全形與雜字，未填讀值不顯示拖曳游標。
- 流程節點與任務標題經由共用路由轉場銜接。返回時沿原路退回，同層切頁保留工具列。鍵盤焦點與手指都只能進入當前步驟。切換方向或調整視窗不換步驟。
- 任務列顯示今日水質和投料的已登記池數，流程圖中央只顯示待盤點或在養池數。其他作業沒有約定每日次數，不顯示分母，也不以紅字表示漏登。水質、投料、秤重、鏡檢、肥育巡檢與添加劑可儲存後接下一池，底板維持原位。移池、收成與清池逐池決定，不提供此操作。
- 投餵可帶入同池期前一個作業日的同餐實投量，花蓮批次表可整場帶入單一料號。帶入值是可修改的草稿，不含原訂量與殘餌，已填或已登記的池不覆蓋。
- 地圖保留全畫面背景，操作與定位範圍避開導覽及池況面板。手機直向從下方展開池況，橫向將池況移到場圖旁。切頁與旋轉依場內座標還原位置。列印和掃描留在支援紙本的任務。
- 單池作業與個體登記共用 [草稿選單](../apps/dashboard/src/components/DraftMenu.tsx)。搜尋只篩池位，不隱藏同任務的草稿。續填沿用原池、作業、版本和已填資料，花蓮日料另依作業日區分。按叉號後再確認才放棄，Esc 收起選單。未送出的草稿存在這台裝置，同一帳號重新整理或頁面被系統收回後仍可續填，24 小時後失效，登出立即清除。附件不保存。斷線不會自動補送，恢復連線時提示未送出的筆數，由登記者確認後送出。流程頁的草稿選單列出本場全部未完成作業。
- 清單與核對畫面用 [PondCode](../apps/dashboard/src/components/PondCode.tsx) 顯示池號。跨場時傳入該筆來源池或目的池所屬的場別。滑鼠停留或觸控長按可預覽位置，放開長按不啟動原列。Esc 先收起預覽。場圖已有位置的標籤和紙本列印保留原樣。
- 點放大鏡能直接看到最近查過與待追蹤的池位。輸入後精確池號優先，方向鍵和 Enter 直接選擇。手機清單可在場內篩選與更換讀數，使用整列觸控。滑鼠則有多欄排序。
- 以發生時間為主線。場圖下方直接滑動，放開才讀取快照。切到回看的同時開始查詢。按住 Shift 拖曳、觸控拖動刻度下半部、滾輪和 PageUp／PageDown 只平移，折返原點也不查快照。等待指定時點時保留地圖、縮放與選池，隱去即時或前一次回看的尾數與水質。回看按 7、30 或 180 天選擇尺度，需精確比對可直接選日期與秒。歷史畫面不開放登記。池期、作業、眼標和批次各保留原始時間與來源。池況優先顯示有量測的均重、水溫或溶氧，手動挑選後，在該池期繼續採用指定的項目。
- 桌機與手機按「選取」才顯示作業紀錄的勾選欄，整列都能選。桌機有側邊預覽，可以釘選。切頁保留選取，改查詢就清除。回掃保留原紙對照，手機只固定當前列。
- 大量清單不逐項等待動畫。動效用於切換位置、揭示關係和確認操作。減少動態時保留選取、鍵盤焦點與進度回饋。

鏡檢的死亡與畸形尾數各自除以本次樣本尾數。分母未填或為零時不顯示比例。已知階段可只登部分比例，不推估其餘分布。畫面和送出前都用[同一組核對規則](../apps/dashboard/src/features/editor/specimen.ts)，後端仍獨立驗證。操作驗收見[草稿與鏡檢測試](../tests/task-drafts.spec.ts)。

### 新增頁面

- 在 [destinations](../apps/dashboard/src/app/routing/destinations.ts) 登記入口，沿用 [RouteFrame](../apps/dashboard/src/app/routing/RouteFrame.tsx) 的路由切換。檢視模式、子頁籤和側欄收折各自管理狀態。桌機與手機的主操作共用同一個資料來源。
- 整頁報表使用 [ReportHeader](../apps/dashboard/src/components/ReportHeader.tsx)，把次要下載格式收進 [ExportTools](../apps/dashboard/src/components/ExportTools.tsx)。長頁標題可用 [DockTitle](../apps/dashboard/src/app/routing/DockTitle.tsx) 接到浮動工具列，保留唯一的 h1。
- 文件與同一份資料的清單只設一個垂直捲動區。需要同時查閱兩份資料時，兩欄各自捲動，外層保持固定。用 [ScrollStart 和 ScrollEdge](../packages/ui/src/ScrollEdge.tsx) 標示還有資料的邊界。驗收時檢查捲動到底、鍵盤聚焦、縮窄視窗和減少動態。

## 共用輸入與回饋

新作業優先使用 [UI 目錄](../packages/ui/src)的語意元件。數字、單位與是否必填由業務模組決定。拖曳可以中斷，提交必須由使用者明確完成。以下是互動設計參考與在場務中的取捨。

| 設計參考                                                                                                                                                                                                                                   | 在場務中的做法                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Meta Astryx Selector](https://github.com/meta/astryx/blob/main/packages/core/src/Selector/hooks.ts#L92-L170)                                                                                                                              | [Selector](../packages/ui/src/picker/Selector.tsx) 用宣告的選項建立清單。[PickerLayer](../packages/ui/src/picker/PickerLayer.tsx) 先捲到目前選項，再限制清單高度和邊界。窄螢幕和軟鍵盤以可見範圍為準，Esc 只收目前的選擇器。 |
| [Date Reel](https://liquidglass.onemorethink.dev/docs/date-reel)、[Time Wheel](https://reactbits.dev/micro/time-wheel)                                                                                                                     | [日期](../packages/ui/src/picker/DatePicker.tsx)提供月曆、年與月的切換和手打輸入。[時間](../packages/ui/src/ClockReel.tsx)保留滾輪與數字鍵。跨夜歸屬由操作人員明選。                                                         |
| [Scrub Field](https://reactbits.dev/micro/scrub-field)、[Comet Dial](https://reactbits.dev/micro/comet-dial)                                                                                                                               | [ScrubField](../packages/ui/src/ScrubField.tsx) 把刻度縮進用量、秤重、庫存與分配欄。短距離精調，長距離可加速。量測欄明確指定 `requireReading`，避免把空白滑成一筆量測。                                                      |
| [Slosh Gauge](https://reactbits.dev/micro/slosh-gauge)、[Wake Slider](https://reactbits.dev/micro/wake-slider)                                                                                                                             | [LiquidGauge](../packages/ui/src/LiquidGauge.tsx) 用水面表示換水百分比，鬆手才確定。保留精確輸入與清除。無輸入時水面停止。                                                                                                   |
| [Branched Menu](https://reactbits.dev/micro/branched-menu)                                                                                                                                                                                 | [Branches](../packages/ui/src/DraftRows.tsx) 將分支用在分池與育苗分缸。單一目的地不畫分支。移除草稿可復原，修改清單後不能用舊資料蓋掉新值。                                                                                  |
| [Rubber Segment](https://reactbits.dev/micro/rubber-segment)、[Spring Check](https://reactbits.dev/micro/spring-check)、[Jelly Radio](https://reactbits.dev/micro/jelly-radio)、[Squish Switch](https://reactbits.dev/micro/squish-switch) | [Segments](../packages/ui/src/Segments.tsx) 負責少量互斥選項。[選取元件](../packages/ui/src/SpringCheck.tsx) 保留原生表單語意和焦點，套用於停餌、跨夜、選紙單與多選作業。                                                    |
| [Swipe Row](https://reactbits.dev/micro/swipe-row)、[Swipe Toast](https://reactbits.dev/micro/swipe-toast)                                                                                                                                 | [SwipeRow](../packages/ui/src/SwipeRow.tsx) 右滑回到原池修改，排除文字選取、原單和勾選框。[通知](../packages/ui/src/Notice.tsx) 可下滑收起。每種動作都有按鈕。                                                               |
| [Slide Commit](https://reactbits.dev/micro/slide-commit)、[Fuse Button](https://reactbits.dev/micro/fuse-button)                                                                                                                           | [SlideCommit](../packages/ui/src/SlideCommit.tsx) 只用於完成核對的多筆送出。滑到底或分兩次按下，游標離開焦點、Esc 或手勢中斷時解除待確認狀態。單筆儲存保持一次點按。                                                         |
| [Call Chip](https://reactbits.dev/micro/call-chip)、[Status Mark](https://reactbits.dev/micro/status-mark)                                                                                                                                 | [StatusMark](../packages/ui/src/StatusMark.tsx) 與操作文字共用固定位置，區分處理中、完成與錯誤。回掃進度依實際步驟更新。                                                                                                     |

[作業步驟](../packages/ui/src/useDialogStep.ts)保留同一個底板與焦點範圍，回上一步時找回原作業。[展開定位](../packages/ui/src/revealSection.ts)跟著實際高度顯示新列，使用者自己捲動時立即交還控制權。請用[選擇器](../tests/pickers.spec.ts)、[登記](../tests/entry.spec.ts)和[觸控測試](../tests/gestures.spec.ts)覆蓋新增操作。

現場計數使用 [Tally](../apps/dashboard/src/features/editor/Tally.tsx)，左右各有 44 px 以上的按鍵。空白代表未計數，「記 0」才寫入零。公母合計與在池數不符、均重比上次輕或超過兩倍時只提醒，由登記者決定。

選單的列高和字級跟隨觸發按鈕，觸控裝置維持 44 px。懸浮和鍵盤位置共用一塊滑動底色，已選值用字重與勾號表示，兩者不混用。

尺寸由 `node scripts/check-css.mjs` 檢查。斷點限 374、540、640、760、960、1180 px，圓角用 `--round-s` 到 `--round-xl`，畫面字級最小 12 px。紙本列印不受此限。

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
- [鏡頭移動](../apps/dashboard/src/features/map/useProjection.ts)以同一個角度推進 Three.js 正交相機、SVG 圖面及點擊位置。反向操作從當前角度接續。場圖和清單切換時，只讓視圖轉場。左右欄各自滑動，避免整頁快照重疊。[投影測試](../apps/dashboard/src/features/map/projection.test.ts)核對兩場的幾何位置，[場域互動測試](../tests/field-motion.spec.ts)檢查中途折返、鍵盤和面板的穩定性。
- [模型](../apps/dashboard/src/features/map/scene/model.ts)重用相同幾何。水體以[水面材質](../apps/dashboard/src/features/map/scene/water.ts)取不同方向的波面斜率與反射，空池保留乾燥內襯。使用低反差明暗和實線標記。閒置時不跑每幀重繪。
- 兩指在地圖內以觸點中間縮放，單指使用原生捲動。放開才調整繪圖緩衝區。每次登入保留至多一個[立體場景](../apps/dashboard/src/features/map/SceneSession.tsx)，回到同場時更新狀態，換場、登出或移離場圖 60 秒會釋放。紙單與報表單獨進站不必載入 Three.js。[建置設定](../apps/dashboard/vite.config.ts)將 Three.js 核心與 WebGL 模組各自分檔，調整模型與水面材質後仍可沿用引擎的快取。
- [場景測試](../tests/scene.spec.ts)使用實際 WebGL 畫布檢查切頁和繪圖復原。模擬繪圖中斷期間，仍能在向量圖選池，恢復後須保留相同畫布和池位。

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

## 分析頁的資訊層級

批次標題旁只放追溯與說明。家系、世代、母蝦、池位各自標示，池號沿用 PondCode。日期保留一行與中性刻度，狹窄時保留日期按鈕及快捷區間。資料涵蓋期間和計算口徑可用 InfoPopover 說明。開發模式的蟲形按鈕供查核匯入來源，正式建置隱藏此入口。顯示條件只控制介面，來源資料的讀取權限由 API 決定。
