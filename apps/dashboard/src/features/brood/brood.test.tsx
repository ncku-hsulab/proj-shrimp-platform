import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Board, BroodAnimal, BroodView, BroodSpawn, Pond } from "@/api/types";
import { WorkspaceState } from "@/app/state";
import { BroodPanel } from "./BroodPanel";
import {
  buildRequest,
  changedPonds,
  destinations,
  offspringName,
  snapshotVersions,
  startDraft,
  tagSources,
} from "./draft";
import {
  history,
  indexProfiles,
  individualActions,
  latestEggs,
  matches,
  pendingLabel,
} from "./records";

const at = "2001-02-03T01:30:00+08:00";

function pond(code: string, extras: Partial<Pond> = {}): Pond {
  return {
    site: "annan",
    code,
    zone: "測試區",
    attention: false,
    status: "active",
    version: 7,
    tagged: 0,
    holdings: [],
    todayFeeds: 0,
    todayGrams: 0,
    hasWeight: false,
    otherUnits: false,
    ...extras,
  };
}

function board(): Board {
  return {
    now: at,
    revision: 10,
    shipments: [],
    batches: [
      { id: "lot", family: "示例系", name: "測試甲", generation: "F3" },
      { id: "other", name: "測試乙" },
    ],
    ponds: [
      pond("MT1-2", { holdings: [{ batchId: "lot", sex: "female", count: 7 }] }),
      pond("M1", { tagged: 1 }),
      pond("M2", { status: "holding" }),
      pond("SP1", { status: "empty" }),
      pond("SP2", { tagged: 1 }),
      pond("SP9", { status: "disabled" }),
      pond("LR1"),
      pond("LR2"),
      pond("LR3", { status: "holding" }),
      pond("12A-1", { site: "hualien", holdings: [{ batchId: "lot", sex: "mixed", count: 6 }] }),
    ],
  };
}

const animal: BroodAnimal = {
  id: "current",
  tag: "EYE5",
  sex: "F",
  pond: "M1",
  batchId: "lot",
  taggedAt: at,
  updatedAt: at,
};
const spawn: BroodSpawn = {
  id: "spawn",
  visitId: "visit",
  tag: "EYE5",
  pond: "SP1",
  status: "hatched",
  spawnedAt: at,
  hatchedAt: at,
  n2: 300,
  allocations: [],
};
function view(): BroodView {
  return {
    animals: [animal],
    retired: [{ ...animal, id: "old", batchId: "other", retiredAt: at, reason: "離場" }],
    movements: [{ id: "current", animalId: "current", at, pond: "M1", actor: "測試" }],
    observations: [
      {
        id: "current",
        animalId: "current",
        at,
        pond: "M1",
        actor: "測試",
        tag: "EYE5",
        weightG: 44,
      },
    ],
    visits: [
      {
        id: "visit",
        animalId: "old",
        tag: "EYE5",
        from: "M1",
        pond: "SP1",
        departedAt: at,
        returnedAt: at,
        spawnId: "spawn",
      },
    ],
    spawns: [spawn],
  };
}

describe("brood roster", () => {
  it("joins by immutable identity when an eye tag was reused", () => {
    const profiles = indexProfiles(board(), view());
    const current = profiles.get("current")!;
    const old = profiles.get("old")!;
    expect(current.spawns).toHaveLength(0);
    expect(history(current)).toHaveLength(1);
    expect(history(current)[0].detail).toContain("44 g");
    expect(old.pending).toEqual([spawn]);
    expect(pendingLabel(old)).toBe("待分苗");
    expect(individualActions(old)).toEqual([]);
    expect(individualActions(current)).toContain("visit");
    expect(matches(current, "示例系")).toBe(true);
    expect(matches(current, " eye5 ")).toBe(true);
    expect(matches(current, "測試乙")).toBe(false);
  });

  it("respects ledger order for two separate visits in the same minute", () => {
    const brood = view();
    brood.visits.push({
      id: "early",
      animalId: "old",
      tag: "EYE5",
      from: "M1",
      pond: "SP1",
      departedAt: at,
      returnedAt: at,
    });
    brood.sameTimeOrder = {
      "visit-early": 2,
      "return-early": 3,
      "visit-visit": 4,
      "spawn-spawn": 5,
      "return-visit": 6,
      "hatch-spawn": 7,
      "retire-old": 8,
    };
    const events = history(indexProfiles(board(), brood).get("old")!);
    expect(events.map((e) => e.id)).toEqual([
      "retire-old",
      "hatch-spawn",
      "return-visit",
      "spawn-spawn",
      "visit-visit",
      "return-early",
      "visit-early",
    ]);
  });

  it("keeps group stock, single animals, and occupied buckets distinct", () => {
    const b = board();
    expect(tagSources(b).map((p) => p.code)).toEqual(["MT1-2"]);
    expect(destinations(b, "visit", "M1").map((p) => p.code)).toEqual(["SP1"]);
    expect(destinations(b, "move", "MT1-2").map((p) => p.code)).toEqual(["M1"]);
    expect(destinations(b, "distribute", "SP1").map((p) => p.code)).toEqual(["LR1", "LR2"]);
  });

  it("requires a group selection in a tank with more than one group", () => {
    const b = board();
    b.ponds[0].holdings.push({ batchId: "other", count: 3, sex: "male" });
    const d = startDraft(b, "tag");
    expect(d.pond).toBe("MT1-2");
    expect(d.group).toBe("");
    expect(() => buildRequest({ ...d, tag: "A01", sex: "F" }, b)).toThrow("批次");
    expect(() => buildRequest({ ...d, group: "lot:female", tag: "A01", sex: "M" }, b)).toThrow(
      "性別",
    );
    const req = buildRequest(
      { ...d, group: "lot:female", tag: " a01 ", sex: "F", weightG: "60.5" },
      b,
    );
    expect(req.entry).toMatchObject({ sex: "female", pond: "MT1-2", batchId: "lot", version: 7 });
    expect(req.data).toMatchObject({ sex: "F", tag: "A01", weightG: 60.5 });
  });
});

describe("brood form data", () => {
  it.each(["disabled", "holding"] as const)(
    "links all four post-spawn actions to an archived cycle while SP1 is %s",
    (status) => {
      const b = board();
      const bucket = b.ponds.find((p) => p.code === "SP1")!;
      bucket.status = status;
      bucket.cycleId = status === "holding" ? "new-cycle" : undefined;
      const v = view();
      const original = { ...spawn, cycleId: "original-cycle" };
      v.spawns = [original];
      const p = indexProfiles(b, v).get("old")!;
      const count = { ...startDraft(b, "recordEggs", p, original), eggs: "410" };
      const req = buildRequest(count, b, p);
      expect(req.entry).toMatchObject({ pond: "SP1", version: 7, batchId: "other" });
      expect(req.entry.cycleId).toBe(bucket.cycleId);
      expect(req.data).toMatchObject({ spawnId: original.id, eggs: 410 });
      const end = { ...startDraft(b, "end", p, original), reason: "結束測試" };
      expect(buildRequest(end, b, p).data.spawnId).toBe(original.id);
      const distribution = {
        ...startDraft(b, "distribute", p, original),
        n5: "100",
        family: "F",
        generation: "F1",
        allocations: [{ id: "a", pond: "LR1", count: "100" }],
      };
      expect(buildRequest(distribution, b, p).data.allocations).toEqual([
        { pond: "LR1", version: 7, count: 100 },
      ]);
      expect(() =>
        buildRequest(
          { ...distribution, allocations: [{ id: "a", pond: "LR3", count: "100" }] },
          b,
          p,
        ),
      ).toThrow("池缸");
      v.spawns = [{ ...original, status: "spawned", n2: undefined, hatchedAt: undefined }];
      const early = indexProfiles(b, v).get("old")!;
      const hatch = { ...startDraft(b, "hatch", early, original), n2: "200" };
      expect(buildRequest(hatch, b, early).data.n2).toBe(200);
      expect(() => buildRequest({ ...count, action: "observe", weightG: "25" }, b, p)).toThrow();
      bucket.version++;
      expect(() => buildRequest(count, b, p)).toThrow("重新核對");
    },
  );

  it("does not accept a pending spawn on the held current cycle or with a missing cycle id", () => {
    const b = board(),
      v = view();
    const bucket = b.ponds.find((p) => p.code === "SP1")!;
    bucket.status = "holding";
    bucket.cycleId = "held";
    for (const cycleId of ["held", undefined]) {
      v.spawns = [{ ...spawn, cycleId }];
      const p = indexProfiles(b, v).get("old")!;
      const count = { ...startDraft(b, "recordEggs", p, v.spawns[0]), eggs: "410" };
      expect(() => buildRequest(count, b, p)).toThrow("來源缸");
    }
  });

  it("keeps missing-stage and shell-label records independent of measurements and identity", () => {
    const b = board(),
      v = view();
    const p = indexProfiles(b, v).get("current")!;
    const d = startDraft(b, "observe", p);
    const missing = { ...d, stageNotMeasured: " 本次未測 " };
    const result = buildRequest(missing, b, p);
    expect(result.data).toEqual({ action: "observe", tag: "EYE5", stageNotMeasured: "本次未測" });
    expect(() => buildRequest({ ...missing, ovaryStage: "0" }, b, p)).toThrow("擇一");
    const pending = buildRequest({ ...d, shellNote: "等候核對" }, b, p);
    expect(pending.data).toEqual({ action: "observe", tag: "EYE5", shellNote: "等候核對" });
    const shell = buildRequest(
      { ...d, shellStatus: "changed", shellPrevious: "OLD", shellCurrent: "NEW" },
      b,
      p,
    );
    expect(shell.data).toEqual({
      action: "observe",
      tag: "EYE5",
      shellPrevious: "OLD",
      shellCurrent: "NEW",
      shellStatus: "changed",
    });
    v.observations.push({
      id: "note",
      animalId: "current",
      tag: "EYE5",
      pond: "M1",
      at,
      actor: "測試",
      stageNotMeasured: "本次未測",
      shellStatus: "pending",
      shellPrevious: "OLD",
      shellNote: "等候核對",
    });
    const log = history(indexProfiles(b, v).get("current")!);
    const item = log.find((r) => r.id === "observe-note");
    expect(item?.title).toBe("卵巢階段未測 · 殼標待核對");
    expect(item?.detail).toContain("未測原因 本次未測 · 原殼標 OLD · 等候核對");
  });

  it("saves optional temporary location and handover without creating an allocation", () => {
    const b = board(),
      v = view();
    const s: BroodSpawn = { ...spawn, status: "spawned", hatchedAt: undefined, n2: undefined };
    v.spawns = [s];
    const p = indexProfiles(b, v).get("old")!;
    const d = { ...startDraft(b, "hatch", p, s), n2: "21" };
    expect(buildRequest(d, b, p).data).toEqual({
      tag: "EYE5",
      action: "hatch",
      spawnId: s.id,
      n2: 21,
    });
    const notes = { temporaryLocation: "暫放區", nurseryPrep: "擬用 LR1", handover: "早班核對" };
    const result = buildRequest({ ...d, ...notes }, b, p);
    expect(result.data).toEqual({ tag: "EYE5", action: "hatch", spawnId: s.id, n2: 21, ...notes });
    expect(result.data.allocations).toBeUndefined();
    v.spawns = [{ ...spawn, ...notes, n2: 21 }];
    expect(
      history(indexProfiles(b, v).get("old")!).find((x) => x.action === "hatch")?.detail,
    ).toContain("暫置 暫放區 · 備缸 擬用 LR1 · 交班 早班核對");
  });

  it("preserves separate egg readings when a mother has already returned", () => {
    const b = board(),
      v = view();
    const measured = {
      ...spawn,
      eggs: 410,
      fertilityPct: 90,
      readings: [
        { id: "repeat", actor: "測試", at, fertilityPct: 0 },
        { id: "count", actor: "測試", at, eggs: 418, note: "複點" },
      ],
    };
    v.spawns = [measured];
    const p = indexProfiles(b, v).get("old")!;
    expect(latestEggs(measured)).toEqual({ eggs: 418, fertilityPct: 0 });
    const log = history(p);
    expect(log.find((r) => r.action === "spawn")?.detail).toContain("410 顆 · 受精率 90%");
    expect(log.find((r) => r.id === "recordEggs-count")?.detail).toContain("418 顆 · 複點");
    expect(log.find((r) => r.id === "recordEggs-repeat")?.detail).toContain("受精率 0%");
    const d = startDraft(b, "recordEggs", p, measured);
    expect(() => buildRequest(d, b, p)).toThrow("卵數或受精率");
    expect(() => buildRequest({ ...d, eggs: "2.5" }, b, p)).toThrow("卵數");
    const result = buildRequest({ ...d, eggs: "0", note: "重新計數" }, b, p);
    expect(result.entry).toMatchObject({ pond: "SP1", batchId: "other", note: "重新計數" });
    expect(result.data).toEqual({ action: "recordEggs", spawnId: "spawn", tag: "EYE5", eggs: 0 });
  });

  it("preserves zero stages and blank weights, local time and retry identity", () => {
    const b = board(),
      p = indexProfiles(b, view()).get("current")!;
    const draft = startDraft(b, "observe", p);
    expect(() => buildRequest(draft, b, p)).toThrow("觀測值");
    const changed = { ...draft, at: "2001-02-03T01:30", ovaryStage: "0" };
    const req = buildRequest(changed, b, p);
    expect(req.data.ovaryStage).toBe(0);
    expect(req.data.weightG).toBeUndefined();
    expect(req.entry.at).toBe(at);
    expect(buildRequest(changed, b, p)).toEqual(req);
    expect(() => buildRequest({ ...changed, weightG: "-1" }, b, p)).toThrow("個體體重");
  });

  it("does not silently substitute current versions into a draft", () => {
    const b = board(),
      p = indexProfiles(b, view()).get("current")!;
    const draft = { ...startDraft(b, "visit", p), to: "SP1" };
    b.ponds[3].version++;
    expect(changedPonds(draft, b)).toEqual(["SP1"]);
    expect(() => buildRequest(draft, b, p)).toThrow("重新核對");
    const checked = { ...draft, versions: snapshotVersions(b) };
    expect(buildRequest(checked, b, p).data.toVersion).toBe(8);
    b.ponds[3].tagged = 1;
    expect(() => buildRequest(checked, b, p)).toThrow("池缸");
  });

  it("binds a return to its own visit and rejects invalid fertility", () => {
    const b = board(),
      v = view();
    v.animals = [{ ...animal, pond: "SP2", visitId: "live" }];
    v.visits.push({
      id: "live",
      animalId: animal.id,
      tag: animal.tag,
      from: "M1",
      pond: "SP2",
      departedAt: at,
    });
    const p = indexProfiles(b, v).get("current")!;
    expect(individualActions(p)).toContain("spawn");
    expect(individualActions(p)).not.toContain("visit");
    const ret = startDraft(b, "return", p);
    expect(buildRequest(ret, b, p).data).toMatchObject({
      action: "return",
      to: "M1",
      toVersion: 7,
    });
    expect(() => buildRequest({ ...ret, to: "M2" }, b, p)).toThrow("原催熟缸");
    const fresh = startDraft(b, "spawn", p);
    expect(buildRequest({ ...fresh, fertilityPct: "0" }, b, p).data.fertilityPct).toBe(0);
    expect(() => buildRequest({ ...fresh, fertilityPct: "101" }, b, p)).toThrow("受精率");
  });

  it("keeps the original spawn after the mother leaves, and balances N5 separately from N2", () => {
    const b = board(),
      p = indexProfiles(b, view()).get("old")!;
    const d = {
      ...startDraft(b, "distribute", p, spawn),
      n5: "190",
      family: "測試新系",
      generation: "F1",
      allocations: [
        { id: "a", pond: "LR1", count: "100" },
        { id: "b", pond: "LR2", count: "90" },
      ],
    };
    const result = buildRequest(d, b, p);
    expect(result.entry).toMatchObject({ pond: "SP1", batchId: "other" });
    expect(result.data).toMatchObject({
      n5: 190,
      spawnId: "spawn",
      family: "測試新系",
      generation: "F1",
    });
    expect(result.data.allocations).toEqual([
      { pond: "LR1", count: 100, version: 7 },
      { pond: "LR2", count: 90, version: 7 },
    ]);
    expect(offspringName(spawn)).toBe("EYE5_20010203");
    expect(() => buildRequest({ ...d, n5: "180" }, b, p)).toThrow("合計");
    expect(() =>
      buildRequest({ ...d, n5: "200", allocations: [d.allocations[0], d.allocations[0]] }, b, p),
    ).toThrow("同一育苗缸");
    expect(() => buildRequest({ ...d, generation: "" }, b, p)).toThrow("代數");
  });
});

describe("brood permissions", () => {
  function render(canWrite: boolean, empty: boolean, initialTag?: string) {
    const brood = empty
      ? { animals: [], retired: [], observations: [], spawns: [], visits: [], movements: [] }
      : view();
    if (!empty)
      brood.animals.push({ ...animal, id: "other-animal", tag: "M1-OTHER", pond: "MT1-2" });
    return renderToStaticMarkup(
      <WorkspaceState>
        <BroodPanel
          board={board()}
          brood={brood}
          initialTag={initialTag}
          canWrite={canWrite}
          save={async () => {
            throw new Error("unexpected save");
          }}
        />
      </WorkspaceState>,
    );
  }
  it("supports exact pond jumps without matching unrelated tags containing the pond code", () => {
    const first = render(false, false, "M1");
    expect(first).toContain("EYE5");
    expect(first).not.toContain("M1-OTHER");
    expect(render(false, false, "MT1-2")).toContain("M1-OTHER");
    expect(render(false, false, "SP1")).toContain("沒有符合條件的眼標");
  });
  it("allows a first registration while keeping readers out of the forms", () => {
    expect(render(true, true)).toContain("登記第一尾");
    const readonly = render(false, false);
    expect(readonly).toContain("EYE5");
    expect(readonly).not.toContain("登記觀測");
    expect(readonly).not.toContain("移出待產");
    expect(render(false, true)).not.toContain("登記第一尾");
  });
});
