import { BarSlot, PageTitle } from "@/app/HeaderActions";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Plus, X, Check } from "lucide-react";
import { Button, AutoHeight } from "@ui";
import { useApp } from "@/app/context";
import { Loading, Problem } from "@/components/States";
import { sites, writable } from "@/lib/farm";
import type { Phrases } from "@/api/types";
import { ApiError } from "@/api/client";
import { usePhrases } from "./phrases";
import "./journal-fields.css";

export function PhraseSettings() {
  const { site } = useApp();
  const query = usePhrases();
  if (query.error && !query.data)
    return <Problem error={query.error} retry={() => void query.refetch()} />;
  if (!query.data) return <Loading />;
  return <PhraseEditor key={site} current={query.data} reload={() => query.refetch()} />;
}
const headings = { causes: "可能原因", responses: "採取處置" };
function PhraseEditor({ current, reload }: { current: Phrases; reload: () => Promise<unknown> }) {
  const { api, user, client } = useApp();
  const [draft, edit] = useState<Phrases>();
  const source = draft ?? current;
  const allow = writable(user, current.site);
  const save = useMutation({
    mutationFn: api.savePhrases,
    onSuccess: (updated) => {
      client.setQueryData(["phrases", updated.site], updated);
      edit(undefined);
    },
  });
  const conflict = save.error instanceof ApiError && save.error.status === 409;
  function change(k: keyof typeof headings, next: string[]) {
    edit({ ...source, [k]: next });
    if (!conflict) save.reset();
  }
  return (
    <section>
      <div className="page-head compact-heading">
        <div>
          <PageTitle>處置快捷語</PageTitle>
          <p>{sites[current.site]}</p>
        </div>
        {allow && (
          <BarSlot id="header-actions">
            <Button
              variant="primary"
              loading={save.isPending}
              disabled={!draft || conflict}
              onClick={() => draft && save.mutate(draft)}
            >
              {save.isSuccess ? (
                <>
                  <Check size={16} />
                  已儲存
                </>
              ) : (
                "儲存"
              )}
            </Button>
          </BarSlot>
        )}
      </div>
      {save.error && (
        <div role="alert" className="error">
          {save.error.message}
          {conflict && (
            <Button
              onClick={async () => {
                await reload();
                edit(undefined);
                save.reset();
              }}
            >
              捨棄修改並載入最新版
            </Button>
          )}
        </div>
      )}
      <div className="phrase-groups">
        {(["causes", "responses"] as const).map((key) => {
          const items = source[key],
            label = headings[key];
          return (
            <section key={key}>
              <h2>{label}</h2>
              <AutoHeight>
                <div className="stack">
                  {items.map((v, i) => (
                    <div className="phrase-edit" key={i}>
                      <input
                        value={v}
                        maxLength={60}
                        aria-label={label + " " + (i + 1)}
                        disabled={!allow || save.isPending}
                        onChange={(e) =>
                          change(
                            key,
                            items.map((s, j) => (i === j ? e.target.value : s)),
                          )
                        }
                      />
                      {allow && (
                        <Button
                          aria-label={"移除" + label + " " + (i + 1)}
                          variant="ghost"
                          disabled={save.isPending}
                          onClick={() =>
                            change(
                              key,
                              items.filter((_, j) => j !== i),
                            )
                          }
                        >
                          <X size={16} />
                        </Button>
                      )}
                    </div>
                  ))}
                  {allow && items.length < 12 && (
                    <Button
                      variant="ghost"
                      disabled={save.isPending}
                      onClick={() => change(key, [...items, ""])}
                    >
                      <Plus size={16} />
                      新增{label}
                    </Button>
                  )}
                </div>
              </AutoHeight>
            </section>
          );
        })}
      </div>
    </section>
  );
}
