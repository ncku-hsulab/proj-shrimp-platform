import type { Batch, Board, Pond, Event, Entry, Holding, Session } from "@/api/types";
import type { Site } from "@/api/client";
export const sites = { annan: "安南試驗場", hualien: "花蓮場" };
export const statusNames = { active: "養殖中", holding: "蓄養中", empty: "空池", disabled: "停用" };
export const sexNames = { mixed: "混養", female: "母", male: "公", unknown: "未判" };
export const kinds: Record<Event["kind"], string> = {
  water: "水質",
  feed: "投餵",
  additive: "添加劑",
  sample: "秤重",
  check: "鏡檢",
  stock: "放養",
  journal: "池誌",
  move: "移出",
  receive: "簽收",
  brood: "種蝦",
  lifecycle: "池期",
  lab: "送檢",
  harvest: "收成",
};
export const bases = { counted: "實點", estimated: "估算", weighed: "秤重換算" };
export const reasons = {
  transfer: "移缸或併缸",
  retain: "安南留種",
  send: "跨場送出",
  separate: "分公母",
  loss: "減損",
};
export const labNames = {
  pending: "待回報",
  positive: "陽性",
  negative: "陰性",
  untested: "未測",
  inconclusive: "無法判定",
};
export const journals = {
  operation: "作業",
  handover: "交班",
  incident: "異常追蹤",
  monthly: "池月記",
};
export const statusAction = {
  inventory: "在養盤點",
  vacant: "空池確認",
  hold: "轉為蓄養",
  resume: "恢復養殖",
  close: "清池封存",
  disable: "停用池位",
  enable: "啟用池位",
};
export const waterKinds = { routine: "例行", retest: "複測", monthly: "月檢" };

export function fmt(value?: number, decimals = 2) {
  return value === undefined
    ? "—"
    : value.toLocaleString("zh-TW", { maximumFractionDigits: decimals });
}
export function getBatch(board: Board, id?: string) {
  return board.batches.find((b) => b.id === id);
}
export const balance = (p: Pond) => p.holdings.reduce((sum, x) => sum + x.count, p.tagged);
export const writable = (user: Session, site: Site) =>
  user.role !== "viewer" && (!user.site || user.site === site);
export function holdingKey(h: Holding) {
  return h.batchId + ":" + h.sex;
}
export function makeEntry(p: Pond, at: string): Entry {
  return {
    site: p.site,
    pond: p.code,
    cycleId: p.cycleId,
    version: p.version,
    id: crypto.randomUUID(),
    at,
  };
}
export function pondName(site: Site, code: string) {
  return `${site === "annan" ? "安南" : "花蓮"} · ${code}`;
}
export function norm(raw: string, site?: Site) {
  const s = raw
    .normalize("NFKC")
    .toUpperCase()
    .replace(/[\s池缸]/g, "")
    .replace(/[–—−‐]/g, "-");
  const alias = site === "hualien" && /^(?:12)?([A-F])-?([12])$/.exec(s);
  return alias ? `12${alias[1]}-${alias[2]}` : s.replace(/^(SP|LR|M|D|RW)0+(\d+)$/, "$1$2");
}
export function matchesPond(p: Pond, filter: string, batches: Batch[]) {
  const q = norm(filter);
  return (
    norm(p.code, p.site).includes(norm(filter, p.site)) ||
    p.zone.includes(filter.trim()) ||
    p.holdings.some((h) => {
      const b = batches.find((x) => x.id === h.batchId);
      return (
        b &&
        [b.name, b.family, b.genes, b.generation, b.mother, b.father, b.raw].some(
          (s) => s && norm(s).includes(q),
        )
      );
    })
  );
}
