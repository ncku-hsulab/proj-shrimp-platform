import { Disclosure } from "@ui";
import { FileSpreadsheet } from "lucide-react";
import type { SourceRecord, Pond } from "@/api/types";
import { PondCode } from "@/components/PondCode";
import { summaryFields } from "@/features/overview/inventory";
import { Hit, EntryIcon } from "./EntryText";

function category(kind: string) {
  if (/水質/.test(kind)) return "water";
  if (/餌|投料|餵食/.test(kind)) return "feed";
  if (/秤重|體重|成長量測/.test(kind)) return "sample";
  if (/種蝦|產卵|配對|卵巢/.test(kind)) return "brood";
  if (/鏡檢/.test(kind)) return "check";
  if (/檢測|送檢/.test(kind)) return "lab";
  if (/放苗|放養/.test(kind)) return "stock";
  return "journal";
}

export function ArchiveRow({
  row,
  site,
  search,
}: {
  row: SourceRecord;
  site: Pond["site"];
  search: string;
}) {
  const summary = summaryFields(row);
  return (
    <Disclosure
      label={
        <span className="archive-title">
          <span>
            <EntryIcon kind={category(row.kind)} size={17} />
            <strong>
              <Hit search={search} text={row.kind} />
            </strong>
          </span>
          <span>{row.pond ? <PondCode site={site} code={row.pond} /> : "未標池位"}</span>
          <time>{row.fields["日期待核"] ? "日期待核" : row.day || "未註日期"}</time>
        </span>
      }
      summary={
        summary.length ? (
          <span className="archive-summary">
            {summary.map(([k, v]) => (
              <span key={k}>
                {k}{" "}
                <b>
                  <Hit text={v} search={search} />
                </b>
              </span>
            ))}
          </span>
        ) : (
          "查看原表欄位"
        )
      }
    >
      <dl>
        {Object.entries(row.fields).map(([k, v]) => (
          <div key={k}>
            <dt>
              <Hit text={k} search={search} />
            </dt>
            <dd>
              <Hit text={v || "—"} search={search} />
            </dd>
          </div>
        ))}
      </dl>
      <p>
        <FileSpreadsheet aria-hidden size={15} />
        <span>
          來源　
          <Hit text={row.source} search={search} />
        </span>
      </p>
    </Disclosure>
  );
}
