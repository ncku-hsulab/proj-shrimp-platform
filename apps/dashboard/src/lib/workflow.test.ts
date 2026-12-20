import { describe, expect, it } from "vitest";
import type { Pond } from "@/api/types";
import {
  actionsFor,
  available,
  eligiblePond,
  inStage,
  phaseFor,
  pondStage,
  stages,
  supports,
  validAction,
} from "./workflow";

const pond: Pond = {
  site: "annan",
  code: "LR3",
  zone: "預苗區",
  status: "active",
  cycleId: "A",
  version: 1,
  tagged: 0,
  holdings: [{ batchId: "B", count: 100, sex: "mixed" }],
  attention: false,
  hasWeight: false,
  todayFeeds: 0,
  todayGrams: 0,
  otherUnits: false,
};
const east: Pond = { ...pond, site: "hualien", code: "6-1", zone: "六池區" };
describe("全場共用流程", () => {
  it("花蓮只啟用育成，共用育成任務和登記類型", () => {
    expect(stages.filter((s) => supports("hualien", s))).toEqual(["grow"]);
    expect(stages.filter((s) => supports("annan", s))).toEqual(stages);
    for (const site of ["annan", "hualien"] as const) {
      for (const phase of ["start", "daily", "end"] as const) {
        for (const task of actionsFor("grow", phase)) {
          expect(phaseFor(task)).toBe(phase);
          if (task !== "notes" && task !== "receive")
            expect(validAction(site, "grow", task)).toBe(true);
        }
      }
    }
    expect(inStage(east, "hualien", "grow")).toBe(true);
    expect(inStage(east, "annan", "grow")).toBe(false);
    expect(inStage(pond, "hualien", "field")).toBe(false);
    expect(available(east)).not.toContain("check");
    expect(available(pond)).toContain("check");
  });
  it("移出從育苗池選來源，保留全場支援池位", () => {
    expect(inStage(pond, "annan", "dispatch")).toBe(true);
    for (const zone of ["育成前期區", "育成後期區"])
      expect(pondStage({ site: "annan", zone })).toBe("grow");
    expect(pondStage({ site: "annan", zone: "檢疫室" })).toBe("field");
    expect(pondStage({ site: "annan", zone: "半肥育區" })).toBe("finish");
    expect(inStage({ ...pond, zone: "檢疫室" }, "annan", "field")).toBe(true);
  });
  it("無效深層連結不能開啟專屬任務或同名紙單", () => {
    for (const [scope, task] of [
      ["field", "weigh"],
      ["mature", "weigh"],
      ["finish", "checklist"],
      ["nursery", "check"],
      ["dispatch", "retain"],
    ]) {
      expect(validAction("hualien", scope, task)).toBe(false);
      expect(validAction("annan", scope, task)).toBe(true);
    }
    for (const [scope, task] of [
      ["field", "history"],
      ["constructor", "water"],
      ["grow", "check"],
      ["grow", "__proto__"],
      ["field", "weighing"],
    ]) {
      expect(validAction("annan", scope, task)).toBe(false);
    }
  });
  it("空池、追加放養、蓄養和停用分流", () => {
    const empty: Pond = { ...east, status: "empty", holdings: [] };
    expect(eligiblePond(empty, "stock")).toBe(true);
    expect(eligiblePond(empty, "restock")).toBe(false);
    expect(eligiblePond(east, "stock")).toBe(false);
    expect(eligiblePond(east, "restock")).toBe(true);
    expect(available({ ...east, status: "holding" })).toEqual(["water", "lifecycle"]);
    expect(available({ ...east, status: "disabled" })).toEqual(["lifecycle"]);
    expect(eligiblePond({ ...east, holdings: [] }, "harvest")).toBe(false);
  });
});
