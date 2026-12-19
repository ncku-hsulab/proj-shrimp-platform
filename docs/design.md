# 草蝦場務的畫面與互動

場內要能迅速找到池、記下一次作業。回到辦公室，要看得出資料從哪裡來、什麼時候發生、還差哪一列。兩者共用同一份場別、池位、時間和使用者權限。畫面以手機可單手完成、桌機能並排核對為設計基準。

## 操作規則

- 場圖保持可見。桌機左邊是可收合的池況，右邊是場圖。手機先看到所選池、尾數與水質，點池切換，再點一次或拉起池況看詳細資料。登記跟著所選池，紙單則保留獨立入口。橫拿手機時將池況移到場圖旁，回到即時和場別選擇放在頂部。切頁與旋轉依場圖相對座標還原位置。
- 手機固定四個常用入口與「更多」。唯讀帳號把沒有權限的紙單入口換成報表。桌機的窄導覽可展開，鍵盤焦點和滑鼠停留都能看見名稱。操作離開現場頁後，記錄和交班使用自己的篩選條件與選取。
- 點「搜尋」能直接看到最近查過與待追蹤的池位。輸入後精確池號優先，方向鍵和 Enter 直接選擇。手機清單可在場內篩選與更換讀數，使用整列觸控。滑鼠則有多欄排序。
- 以發生時間為主線。場圖下方直接滑動，放開才讀取快照。回看按 7、30 或 180 天選擇尺度，需精確比對可直接選日期與秒。歷史畫面不開放登記。池期、作業、眼標和批次各保留原始時間與來源。池況優先顯示有量測的均重、水溫或溶氧，手動挑選後，在該池期繼續採用指定的項目。
- 選取操作才顯示所需工具。作業紀錄能跨虛擬清單頁勾選並匯出，電腦可在旁邊直接讀原始值。回掃則保留原紙對照，手機只固定當前列。
- 大量清單不逐項等待動畫。動效用於切換位置、揭示關係和確認操作。減少動態時保留選取、鍵盤焦點與進度回饋。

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
- 兩指在地圖內以觸點中間縮放，單指使用原生捲動。放開才調整繪圖緩衝區。每次登入保留至多一個[立體場景](../apps/dashboard/src/features/map/SceneSession.tsx)，回到同場時更新狀態，換場、登出或移離場圖 60 秒會釋放。紙單與報表單獨進站不必載入 Three.js。

## 哪些動效值得留

五段操作參考中，值得延用的是選取後才浮現操作、清單和詳細資料相互對應、選中節點後突出路徑，以及時間滑動與地圖同步。分色參考則用來決定哪一塊持續顯示環境、哪一塊讓人讀寫和核對。介面沒有引用參考影片或截圖作為圖層。

| 參考                                                                                                   | 採用位置和取捨                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Animate UI 的 Auto Height](https://animate-ui.com/r/v1/primitives-effects-auto-height.json)           | 實際改寫成共用 [AutoHeight](../packages/ui/src/AutoHeight.tsx)。以內層真實高度和像素密度驅動報表篩選、搜尋等展開動畫。保留[原作者聲明](../packages/ui/src/Animate-UI-LICENSE.md)。 |
| [Motion Primitives 的 Morphing Dialog](https://motion-primitives.com/docs/morphing-dialog)             | 參考同一物件延伸成對話框的連續感。搜尋、登記和選取底板使用 Motion 共用位置轉場，焦點、Escape、忙碌時的關閉限制留給共用對話框。                                                     |
| [React Bits 的 Animated List](https://reactbits.dev/components/animated-list)                          | 參考清單進場、鍵盤定位和追隨選取。搜尋只讓前幾筆依序進場，長紀錄使用 TanStack Virtual。                                                                                            |
| [Cult UI 的 Toolbar Expandable](https://www.cult-ui.com/docs/components/toolbar-expandable)            | 篩選只在需要時展開。已選取的作業才出現批次處理工具，離開可恢復。                                                                                                                   |
| [Aceternity 的 Stateful Button](https://ui.aceternity.com/components/stateful-button)                  | 參考非同步回饋。按鈕保留原寬，送出中鎖定，伺服器確認後才顯示結果。                                                                                                                 |
| [Animate UI 的 Bottom Navigation](https://animate-ui.com/docs/primitives/animate-ui/bottom-navigation) | 使用一個移動的選取底板，保留真實連結、手勢與焦點。                                                                                                                                 |
| [Libraries.dev](https://libraries.dev/)                                                                | 作為互動元件索引。場圖和數字需要穩定輪廓，省略游標光暈、模糊變形與全頁特效。                                                                                                       |

實作由 React、Radix 與 [Motion](https://motion.dev/docs/react-accessibility) 統一負責。共用元件在 [packages/ui](../packages/ui/src)，其餘參考採互動原則。正式建置的 `/third-party-notices.txt` 收錄套件、字型與改寫元件聲明。
