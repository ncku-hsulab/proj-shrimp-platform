import { PondCode } from "@/components/PondCode";
import { Selector, SpringCheck } from "@ui";
import { useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ListChecks, Search, X } from "lucide-react";
import type { Site } from "@/api/client";
import { matches, moveRow, pageSize, toggleSelection, type Target } from "./plan";

interface Props {
  site: Site;
  eyes: boolean;
  rows: Target[];
  selected: Target[];
  select: (rows: Target[]) => void;
  status?: ReactNode;
}

const label = (row: Target) => (row.tag ? row.pond + " 眼標 " + row.tag : row.pond);

function TargetName({ row, site }: { row: Target; site: Site }) {
  const pond = <PondCode site={site} code={row.pond} />;
  return (
    <span className="issue-target-name">
      <strong>{row.tag ?? pond}</strong>
      <span>
        {row.tag ? (
          <>
            {pond} · {row.sex === "F" ? "母" : "公"}
          </>
        ) : (
          row.zone
        )}
        {row.holding && " · 蓄養中"}
      </span>
    </span>
  );
}

export function Picker({ site, eyes, rows, selected, select, status }: Props) {
  const [zone, setZone] = useState("");
  const [search, setSearch] = useState("");
  const [ordering, setOrdering] = useState(false);
  const [announcement, announce] = useState("");
  const order = new Map(selected.map((row, i) => [row.key, i + 1]));
  const zones = Array.from(new Set(rows.map((row) => row.zone)));
  const current = zones.includes(zone) ? zone : "";
  const visible = rows.filter(
    (row) => (!current || row.zone === current) && matches(row, site, search),
  );
  const count = visible.filter((row) => order.has(row.key)).length;
  const adjust = ordering && selected.length > 0;
  const noun = eyes ? "眼標" : "池缸";
  const shift = (i: number, direction: -1 | 1) => {
    select(moveRow(selected, i, direction));
    announce(label(selected[i]) + " 已移至第 " + (i + direction + 1) + " 列");
  };

  return (
    <div className="issue-picker">
      <div className="issue-line">
        <h3>{adjust ? "巡場順序" : "選擇" + noun}</h3>
        <button
          type="button"
          className="issue-link"
          disabled={!selected.length || !!status}
          onClick={() => setOrdering(!adjust)}
        >
          {adjust ? <ListChecks size={16} aria-hidden /> : <ArrowUpDown size={15} aria-hidden />}
          {adjust ? "繼續勾選" : "調整順序"}
        </button>
      </div>
      {status ??
        (adjust ? (
          <>
            <div className="issue-line issue-controls">
              <span>每 {pageSize} 列分成一張，依下方順序列印。</span>
              <button
                type="button"
                className="issue-link"
                onClick={() => {
                  select(rows.filter((row) => order.has(row.key)));
                  announce("已依場區排列");
                }}
              >
                依場區排列
              </button>
            </div>
            <ol className="issue-list" aria-label="列印順序">
              {selected.map((row, i) => (
                <li key={row.key}>
                  {i % pageSize === 0 && (
                    <div className="issue-page-number">第 {i / pageSize + 1} 張</div>
                  )}
                  <div className="issue-arrange">
                    <span>{i + 1}</span>
                    <TargetName row={row} site={site} />
                    <button
                      type="button"
                      className="issue-arrow"
                      disabled={i === 0}
                      aria-label={label(row) + " 上移"}
                      onClick={() => shift(i, -1)}
                    >
                      <ArrowUp size={16} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="issue-arrow"
                      disabled={i === selected.length - 1}
                      aria-label={label(row) + " 下移"}
                      onClick={() => shift(i, 1)}
                    >
                      <ArrowDown size={16} aria-hidden />
                    </button>
                    <button
                      type="button"
                      className="issue-arrow"
                      aria-label={"移除 " + label(row)}
                      onClick={() => {
                        select(toggleSelection(selected, [row], false));
                        if (selected.length === 1) setOrdering(false);
                      }}
                    >
                      <X size={16} aria-hidden />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
            <output className="sr-only">{announcement}</output>
          </>
        ) : (
          <>
            <div className="issue-filters">
              <Selector
                aria-label="篩選場區"
                value={current}
                onValueChange={(nextChoice) => setZone(nextChoice)}
              >
                <option value="">全部場區</option>
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </Selector>
              <label className="issue-search">
                <Search size={16} aria-hidden />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label={eyes ? "搜尋池號或眼標" : "搜尋池號"}
                  placeholder={eyes ? "搜尋池號或眼標" : "搜尋池號"}
                />
              </label>
            </div>
            <div className="issue-line issue-controls">
              <label>
                <SpringCheck
                  checked={!!count && count === visible.length}
                  ref={(el) => {
                    if (el) el.indeterminate = count > 0 && count < visible.length;
                  }}
                  disabled={!visible.length}
                  onChange={(e) => select(toggleSelection(selected, visible, e.target.checked))}
                />
                全選篩選結果（{visible.length}）
              </label>
              <button
                type="button"
                className="issue-link"
                disabled={!selected.length}
                onClick={() => select([])}
              >
                清空選取
              </button>
            </div>
            {visible.length ? (
              <ul className="issue-list" aria-label={"可選" + noun}>
                {visible.map((row) => (
                  <li key={row.key}>
                    <label className="issue-choice">
                      <SpringCheck
                        aria-label={label(row)}
                        checked={order.has(row.key)}
                        onChange={(e) => select(toggleSelection(selected, [row], e.target.checked))}
                      />
                      <TargetName row={row} site={site} />
                      <span className="issue-position">
                        {order.has(row.key) ? "第 " + order.get(row.key) + " 列" : ""}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="issue-empty">
                {rows.length ? (
                  <>
                    沒有符合條件的{noun}。
                    <button
                      type="button"
                      className="issue-link"
                      onClick={() => {
                        setSearch("");
                        setZone("");
                      }}
                    >
                      清除篩選
                    </button>
                  </>
                ) : (
                  "這個作業日沒有可開單的" + noun + "，請核對日期與池況。"
                )}
              </div>
            )}
          </>
        ))}
    </div>
  );
}
