import { DatePicker, Field, Selector, SquishSwitch } from "@ui";
import { RotateCcw } from "lucide-react";
import type { EventFilter } from "@/api/client";
import { useApp } from "@/app/context";
import { FilterSheet } from "@/components/FilterSheet";
import { SearchBox } from "@/components/FarmControls";
import { getBatch, kinds, sites } from "@/lib/farm";
import { today } from "@/lib/time";
import { RecordPeriod, matchingPeriod } from "./RecordPeriod";

export function RecordFilters({
  filter,
  update,
}: {
  filter: EventFilter;
  update: (next: EventFilter, clear?: boolean) => void;
}) {
  const { board, site } = useApp();
  const period = matchingPeriod(filter, today());
  const labels = [
    filter.pond,
    filter.kind && kinds[filter.kind as keyof typeof kinds],
    filter.batch && (getBatch(board, filter.batch)?.name || "指定批次"),
    filter.cycle && "指定池期",
    !period && [filter.from || "最早", filter.to || "今天"].join(" – "),
    filter.audit && "含更正前版本",
  ].filter(Boolean);
  const description = [sites[site], ...labels].join(" · ");
  const reset = { site, search: filter.search };
  return (
    <>
      <div className="record-search">
        <SearchBox
          placeholder="池號、家系、批次或內容"
          value={filter.search ?? ""}
          onChange={(v) => update({ search: v })}
        />
        <FilterSheet<EventFilter>
          title="篩選作業紀錄"
          className="filter-toggle"
          count={labels.length + (period && period.days ? 1 : 0)}
          value={filter}
          reset={reset}
          apply={(next) => update(next, true)}
        >
          {(values, change) => <RecordFields filter={values} update={change} />}
        </FilterSheet>
      </div>
      {(labels.length > 0 || (period && period.days > 0)) && (
        <div className="filter-selection" data-period-only={!labels.length || undefined}>
          <span title={description}>
            {description}
            {period && period.days > 0 && <span className="period-hint"> · {period.label}</span>}
          </span>
          <button type="button" onClick={() => update(reset, true)}>
            <RotateCcw size={13} /> 重設
          </button>
        </div>
      )}
    </>
  );
}

function RecordFields({
  filter,
  update,
}: {
  filter: EventFilter;
  update: (v: EventFilter) => void;
}) {
  const { board } = useApp();
  return (
    <>
      <RecordPeriod filter={filter} update={update} />
      <Field label="池缸">
        <Selector
          value={filter.pond ?? ""}
          onValueChange={(nextChoice) => update({ pond: nextChoice, cycle: undefined })}
        >
          <option value="">全部池位</option>
          {board.ponds
            .filter((p) => p.site === filter.site)
            .map((p) => (
              <option key={p.code}>{p.code}</option>
            ))}
        </Selector>
      </Field>
      <Field label="類別">
        <Selector
          value={filter.kind ?? ""}
          onValueChange={(nextChoice) => update({ kind: nextChoice })}
        >
          <option value="">全部作業</option>
          {Object.entries(kinds)
            .filter(([k]) => filter.site !== "hualien" || (k !== "check" && k !== "brood"))
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </Selector>
      </Field>
      <Field label="起日">
        <DatePicker
          max={filter.to || today()}
          value={filter.from ?? ""}
          onValueChange={(nextChoice) => update({ from: nextChoice })}
        />
      </Field>
      <Field label="迄日">
        <DatePicker
          min={filter.from}
          max={today()}
          value={filter.to ?? ""}
          onValueChange={(nextChoice) => update({ to: nextChoice })}
        />
      </Field>
      <SquishSwitch
        className="span log-audit"
        checked={filter.audit ?? false}
        onChange={(e) => update({ audit: e.target.checked })}
      >
        含更正前版本
      </SquishSwitch>
    </>
  );
}
