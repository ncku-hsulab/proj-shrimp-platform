import type { HistoricalStep, Pond, Stocking, Board, SourceRecord } from "@/api/types";

export function references(rows: HistoricalStep[], code: string) {
  return rows.filter((r) => r.pond === code || r.origin === code);
}

export function recentGroups(rows: HistoricalStep[], code: string) {
  return rows.filter(
    (r) =>
      r.day === rows[0]?.day &&
      r.pond === code &&
      r.origin !== code &&
      ["移入", "放苗", "移池", "分池", "部分移池", "全池移出", "育苗首見", "育苗末見"].includes(
        r.kind,
      ),
  );
}

export function labelBatch(name: string, family: string, first?: HistoricalStep) {
  if (first && /^monthly-|:/.test(name))
    return [family || "舊批次", first.pond, first.day].join(" · ");
  const parts = /^([A-Z]\d{4})_(\d{4})(\d{2})(\d{2})$/.exec(name);
  return [family, parts ? parts[1] + " · " + parts[2] + "/" + parts[3] + "/" + parts[4] : name]
    .filter(Boolean)
    .join(" · ");
}

export function batchOptions(rows: HistoricalStep[], board: Board, p: Pond) {
  const first = new Map(
    rows
      .slice()
      .reverse()
      .map((r) => [r.batch, r]),
  );
  const choices = new Map<
    string,
    { name: string; family: string; label: string; id?: string; raw?: string }
  >();
  for (const r of [...references(rows, p.code), ...rows]) {
    if (choices.has(r.batch)) continue;
    const label = labelBatch(r.batch, r.family, first.get(r.batch));
    choices.set(r.batch, {
      label,
      name: /^monthly-|:/.test(r.batch) ? label : r.batch,
      raw: r.batch,
      family: r.family,
    });
  }
  for (const b of board.batches) {
    if (!b.id) continue;
    const key = b.raw && choices.has(b.raw) ? b.raw : b.name;
    if (!board.batchSites?.[b.id]?.includes(p.site) && !choices.has(key)) continue;
    const family = [b.family, b.generation && "F" + b.generation].filter(Boolean).join(" ");
    choices.set(key, { id: b.id, name: b.name, family, label: labelBatch(b.name, family) });
  }
  return choices;
}
export type Choices = ReturnType<typeof batchOptions>;
export function initialGroup(r?: HistoricalStep) {
  const sex = r?.amount.startsWith("母 ")
    ? "female"
    : r?.amount.startsWith("公 ")
      ? "male"
      : "unknown";
  return {
    id: crypto.randomUUID(),
    key: r?.batch ?? "",
    count: r?.amount.replaceAll(",", "").match(/^(?:公 |母 )?(\d+) 尾$/)?.[1] ?? "",
    sex: sex as NonNullable<Stocking["batch"]["sex"]>,
    basis: "estimated" as Stocking["basis"],
  };
}
export type ReviewGroup = ReturnType<typeof initialGroup>;

export function inventoryGroup(g: ReviewGroup, choices: Choices): Stocking {
  const choice = choices.get(g.key);
  if (!choice) throw new Error("請重新選擇批次");
  const family = choice.family.match(/^(.+) F(\d+)$/);
  const batch = choice.id
    ? { id: choice.id, name: choice.name, sex: g.sex }
    : {
        name: choice.name,
        raw: choice.raw,
        family: family?.[1] ?? choice.family,
        generation: family?.[2],
        sex: g.sex,
      };
  return { batch, count: Number(g.count), basis: g.basis };
}

export function sourceHints(archive: SourceRecord[], latest: string) {
  const relevant = archive.filter((r) => r.day && r.day >= latest.slice(0, r.day.length));
  const vacant = relevant.find(
    (r) => r.fields["月報池況（原文）"] === "月報列為空池" || r.kind === "收成標記",
  );
  const estimate = relevant.find((r) => Object.keys(r.fields).some((k) => /推估.*數/.test(k)));
  const amounts = Object.entries(estimate?.fields ?? {}).filter(([k]) => /推估.*數/.test(k));
  return { vacant, estimate, amounts };
}
