import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BroodSpawn } from "@/api/types";
import { WorkspaceState } from "@/app/state";
import { Family } from "./Family";
import { byTagOrPond, matches, profileText, type Profile } from "./records";

const at = "2027-01-03T02:15:00+08:00";
const spawn: BroodSpawn = {
  id: "s1",
  visitId: "v1",
  pond: "SP2",
  tag: "T-020",
  status: "distributed",
  spawnedAt: at,
  method: "原單交配方式",
  father: "M-048",
  name: "子代乙",
  batchId: "child",
  family: "示例家系",
  generation: "F3",
  allocations: [{ pond: "LR1", count: 26 }],
};
const mother: Profile = {
  animal: {
    id: "female",
    sex: "F",
    tag: "T-020",
    pond: "M1",
    taggedAt: at,
    updatedAt: at,
    batchId: "old",
  },
  batch: { id: "old", name: "來源乙" },
  observations: [
    {
      animalId: "female",
      id: "v0",
      at,
      tag: "T-020",
      pond: "M1",
      actor: "示範",
      shellCurrent: "S-008",
    },
  ],
  visits: [
    {
      id: "v1",
      tag: "T-020",
      animalId: "female",
      pond: "SP2",
      from: "M1",
      departedAt: at,
      returnedAt: at,
      spawnId: "s1",
    },
  ],
  spawns: [spawn],
  pending: [],
  movements: [],
};
const male: Profile = {
  ...mother,
  animal: { ...mother.animal, id: "male", sex: "M", tag: "M-048", pond: "M10" },
  observations: [],
  visits: [],
  spawns: [],
};
const all = [mother, male];
const index = new Map(all.map((row) => [row.animal.id, profileText(row)]));
const render = (row: Profile) =>
  renderToStaticMarkup(
    <WorkspaceState>
      <Family profile={row} />
    </WorkspaceState>,
  );

describe("眼標查找與配對來源", () => {
  it("支援全形、略去連字號及跨欄查找，缸號篩選須完全相同", () => {
    expect(byTagOrPond(all, "Ｔ０２０ 來源乙", undefined, undefined, index)).toEqual([mother]);
    expect(byTagOrPond(all, "", "M1")).toEqual([mother]);
    expect(byTagOrPond(all, "", "M1", "M")).toHaveLength(0);
    expect(matches(mother, "S008")).toBe(true);
    expect(matches(mother, "示例家系 F3 子代乙")).toBe(true);
    expect(matches(male, "S-008")).toBe(false);
  });
  it("同名父系文字可供查找，優先選取精確眼標，公蝦頁不推定配對", () => {
    expect(byTagOrPond(all, "Ｍ-０４８")).toEqual([male, mother]);
    const text = render(male);
    expect(text).toContain("無法由同名眼標確認");
    expect(text).not.toContain("子代乙");
  });
  it("按產次展示配對方法與父系原文，不由名稱產生未建檔的子代連結", () => {
    const html = render(mother);
    expect(html).toContain("原單交配方式");
    expect(html).toContain("父系 M-048");
    expect(html).toContain("已分苗");
    expect(html).toContain("子代乙");
    expect(html).toContain('aria-expanded="false"');
    const ended = render({
      ...mother,
      spawns: [{ ...spawn, id: "s2", status: "ended", father: undefined }],
    });
    expect(ended).toContain("已結束");
    expect(ended).toContain("父系 未記錄");
    expect(ended).not.toContain("子代乙");
  });
});
