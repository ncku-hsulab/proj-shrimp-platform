// Rules the farm has not confirmed yet, next to what the software does today.
// This is the one list. Keep an entry here instead of a loose code comment, and
// remove it together with the assumption once the farm has answered.
export type OpenQuestion = {
  id: string;
  // Names used by <Annotate at="…"> around the element concerned.
  at: readonly string[];
  ask: string;
  now: string;
  from?: string;
};

export const openQuestions: readonly OpenQuestion[] = [
  {
    id: "additive-unit",
    at: ["additive"],
    ask: "VitC、D5、ET-600、BZT-D、BZT-D+B、Bio-tonic 現場用秤的（g），還是用量筒（mL）？",
    now: "原表只記 ppm。這幾項尚未建檔，登記時自行選單位。",
    from: "安南育苗原表",
  },
  {
    id: "tank-volume",
    at: ["additive", "check"],
    ask: "育苗缸最多裝多少水？水量是每天量，還是看刻度估？",
    now: "原表多半記 500–1000 L。系統還沒有水量欄位，所以不能由 ppm 換算用量。",
    from: "安南育苗原表 LR1–LR9",
  },
  {
    id: "live-feed-unit",
    at: ["feed"],
    ask: "豐年蝦的「W」是不是萬隻？藻水的數字是不是 L？",
    now: "兩項都還沒建檔，沒有套用任何單位。",
    from: "安南育苗原表",
  },
  {
    id: "daily-round",
    at: ["workflow"],
    ask: "水質和投餵是不是每池每天至少一次？有沒有哪些池不用？",
    now: "列表上的今日池數把當天登記過一次就算完成，待盤點的池也算在內。",
  },
  {
    id: "lab-owner",
    at: ["lab"],
    ask: "送檢、收件和補報告各由誰負責？哪些結果要先暫緩移出？",
    now: "有登記權限的人都能補結果。系統不會依結果鎖住移池。",
    from: "作業驗收表 162、163",
  },
  {
    id: "growth-stall",
    at: ["sample"],
    ask: "均重停滯或變輕時要不要提醒？由誰覆核？",
    now: "照樣儲存負增重，不攔截。",
    from: "作業驗收表 214",
  },
  {
    id: "inspection-marks",
    at: ["inspection"],
    ask: "肥育巡檢舊表的「V」「X」各代表什麼？",
    now: "不自動換成有無殘餌，可在備註保留原記號。",
    from: "紙單說明",
  },
  {
    id: "cleaning",
    at: ["lifecycle"],
    ask: "清池後的清潔要不要單獨登記？哪些做完才能重新開池？",
    now: "清潔不是開池的前提。",
    from: "作業驗收表 179",
  },
];

export const questionsAt = (place: string) => openQuestions.filter((q) => q.at.includes(place));
