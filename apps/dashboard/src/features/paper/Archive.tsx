import { belongsToTask, paperKey, type PaperContext } from "./context";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, FileCheck2, FileText, PenLine, Printer } from "lucide-react";
import { Button } from "@ui";
import { useApp } from "@/app/context";
import { useJump } from "@/hooks/useJump";
import { useWorkspaceState } from "@/app/state";
import type { PaperForm } from "@/api/types";
import { Loading, Problem } from "@/components/States";
import { SearchBox } from "@/components/FarmControls";
import { completed, titles, serial, isIdentifier, contextLine, describe } from "./common";
import { formatTime } from "@/lib/time";

type Action = "manual" | "print";
export function Archive({
  print,
  manual,
  scope,
}: {
  scope?: PaperContext;
  print: (forms: PaperForm[]) => void;
  manual: (form: PaperForm) => void;
}) {
  const { site, board, client, queries, api } = useApp();
  const jump = useJump();
  const [search, change] = useWorkspaceState("paperSearch" + paperKey(site, scope), "");
  const [task, wait] = useState("");
  const [failure, fail] = useState("");
  const history = useQuery(queries.papers(site));
  const needle = search.trim().toLowerCase();
  const direct = useQuery({
    ...queries.paper(needle),
    enabled: isIdentifier(needle),
    retry: false,
  });
  const matches = isIdentifier(needle)
    ? direct.data?.site === site
      ? [direct.data]
      : []
    : history.data?.items.filter((form) =>
        [
          form.id,
          titles[form.kind],
          form.date,
          form.issuedBy,
          form.feedCode,
          ...form.rows.flatMap((r) => [r.pond, r.tag]),
        ]
          .join(" ")
          .toLowerCase()
          .includes(needle),
      );
  const rows = matches?.filter((f) => belongsToTask(f, board, scope));
  async function open(id: string, mode: Action) {
    if (task) return;
    fail("");
    wait(id + mode);
    try {
      const form = await api.paper(id);
      if (form.site !== site) throw new Error("紙單場別不符，請切換到原場別");
      if (!belongsToTask(form, board, scope)) throw new Error("請回到原作業開啟這張紙單。");
      client.setQueryData(queries.paper(id).queryKey, form);
      if (mode === "manual") manual(form);
      else print([form]);
    } catch (e) {
      fail(describe(e));
    } finally {
      wait("");
    }
  }
  return (
    <div className="paper-archive">
      <div className="archive-search">
        <SearchBox value={search} onChange={change} placeholder="單號、眼標、池號或日期" />
        <span className="fine">最近 30 張，較早的紙單請輸入完整單號。</span>
      </div>
      {failure && (
        <p role="alert" className="alert">
          {failure}
        </p>
      )}
      {history.isError ? (
        <Problem error={history.error} retry={() => void history.refetch()} />
      ) : !rows || (isIdentifier(needle) && direct.isLoading) ? (
        <Loading />
      ) : !rows.length ? (
        <div className="empty-state">
          <FileText size={25} />
          <h3>{!needle ? "尚未開單" : "找不到符合的紙單"}</h3>
          <p>
            {direct.error
              ? describe(direct.error)
              : needle
                ? "請確認場別和單號。"
                : "建立後可在這裡補印或手動登記。"}
          </p>
        </div>
      ) : (
        <ul className="paper-files">
          {rows.map((form) => {
            const recorded = completed(form);
            const done = recorded === form.rows.length;
            return (
              <li key={form.id}>
                <div className="file-title">
                  {done ? <FileCheck2 size={20} /> : <FileText size={20} />}
                  <div>
                    <h3>
                      {titles[form.kind]} <span title={form.id}>{serial(form.id)}</span>
                    </h3>
                    <p>{contextLine(form)}</p>
                  </div>
                </div>
                <div className="file-targets">
                  <b>
                    {form.rows
                      .slice(0, 3)
                      .map((r) => r.tag || r.pond)
                      .join("、")}
                    {form.rows.length > 3 ? "…" : ""}
                  </b>
                  <p>
                    {formatTime(form.issuedAt)}　{form.issuedBy} 開立
                  </p>
                </div>
                <span className={"paper-status" + (done ? " done" : "")}>
                  {done ? "已完成" : recorded ? "部分登記" : "未入帳"}　{recorded} /{" "}
                  {form.rows.length}
                </span>
                <div className="actions">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!!task}
                    loading={task === form.id + "print"}
                    onClick={() => open(form.id, "print")}
                  >
                    <Printer size={15} />
                    補印
                  </Button>
                  {!!recorded && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => jump.records({ site, search: form.id })}
                    >
                      查紀錄
                      <ArrowUpRight size={15} />
                    </Button>
                  )}
                  {!done && (
                    <Button
                      size="sm"
                      loading={task === form.id + "manual"}
                      disabled={!!task}
                      onClick={() => open(form.id, "manual")}
                    >
                      <PenLine size={14} />
                      手動回填
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
