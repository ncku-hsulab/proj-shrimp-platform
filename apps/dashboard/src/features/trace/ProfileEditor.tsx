import { PondCode } from "@/components/PondCode";
import { useId, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import { Button, Dialog, Field } from "@ui";
import { useApp } from "@/app/context";
import { ApiError } from "@/api/client";
import type { Batch, FamilyInfo, ProfileChange } from "@/api/types";
import { Loading, Problem } from "@/components/States";
import { useJump } from "@/hooks/useJump";
import { useSheetStep } from "@/hooks/useSheetStep";
import { fmt, sites, writable } from "@/lib/farm";
import { localInput } from "@/lib/time";
import { fields, ProfileHistory } from "./ProfileHistory";
import "./family.css";

function identity(batch: Batch): FamilyInfo {
  const { family, generation, genes, mother, father, method } = batch;
  return { family, generation, genes, mother, father, method };
}
type Props = { batch: Batch; close: () => void; fromRoster?: boolean };
export function ProfileEditor({ batch, close, fromRoster }: Props) {
  const { sheet, advance } = useSheetStep(close);
  const { user, board, api, queries, client, notice, site } = useApp();
  const jump = useJump();
  const form = useId();
  const id = batch.id!;
  const trace = useQuery(queries.trace(id));
  const versions = trace.data?.profiles ?? [];
  const [draft, set] = useState<ProfileChange>(() => ({
    requestId: crypto.randomUUID(),
    site,
    info: identity(batch),
    reason: "",
    version: board.profileVersions?.[id] ?? 0,
  }));
  const latest = versions[0];
  const restricted = !!trace.data?.fromSpawn;
  const resident = trace.data?.legs.some((l) => l.site === site && l.delta > 0);
  const write = !!latest && !!resident && writable(user, site);
  const mutation = useMutation({
    mutationFn: (body: ProfileChange) => api.saveProfile(id, body),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["board"] });
      notice("已更新 " + batch.name + " 家系資料");
      sheet.onOpenChange(false);
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) {
        void client.invalidateQueries({ queryKey: ["board"] });
        void client.invalidateQueries({ queryKey: queries.trace(id).queryKey });
      }
    },
  });
  const stale =
    !!latest && latest.version !== draft.version && !mutation.isPending && !mutation.isSuccess;
  const changed = fields.some(
    ({ name }) => (draft.info[name]?.trim() ?? "") !== (latest?.info[name]?.trim() ?? ""),
  );
  const active = trace.data?.stays.filter((s) => s.count > 0 && s.site === site) ?? [];
  function update(patch: Partial<ProfileChange>) {
    set({ ...draft, ...patch, requestId: crypto.randomUUID() });
    mutation.reset();
  }
  return (
    <Dialog
      textSizeControl
      {...sheet}
      busy={mutation.isPending}
      title={batch.name}
      description={sites[site] + " · 家系與批次"}
      footer={
        <>
          {fromRoster && (
            <Button
              className="footer-back"
              variant="ghost"
              disabled={mutation.isPending}
              onClick={() => advance(() => jump.batch(id))}
            >
              追溯批次
              <ArrowUpRight size={15} />
            </Button>
          )}
          <Button
            variant="ghost"
            disabled={mutation.isPending}
            onClick={() => sheet.onOpenChange(false)}
          >
            {write ? "取消" : "完成"}
          </Button>
          {write && (
            <Button
              variant="primary"
              type="submit"
              form={form}
              loading={mutation.isPending}
              disabled={stale || !changed}
            >
              儲存異動
            </Button>
          )}
        </>
      }
    >
      {!trace.data ? (
        trace.error ? (
          <Problem error={trace.error} retry={() => void trace.refetch()} />
        ) : (
          <Loading />
        )
      ) : (
        <form
          id={form}
          className="family-form stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!stale && changed && write && !mutation.isPending) mutation.mutate(draft);
          }}
        >
          {active.length > 0 && (
            <section className="current-batch-ponds">
              <h3>在池群體</h3>
              {active.map((s) => (
                <button
                  key={s.cycleId}
                  type="button"
                  className="split"
                  onClick={() =>
                    advance(() =>
                      jump.report(
                        board.ponds.find((p) => p.site === s.site && p.code === s.pond)!,
                        s.cycleId,
                      ),
                    )
                  }
                >
                  <strong>
                    <PondCode code={s.pond} />
                  </strong>
                  <time dateTime={s.first}>{localInput(new Date(s.first)).slice(0, 10)} 入池</time>
                  <span>
                    {fmt(s.count)} 尾 <ArrowUpRight size={15} />
                  </span>
                </button>
              ))}
            </section>
          )}
          {!resident && <p className="hint">本場還沒有這批的入池紀錄。</p>}
          <fieldset disabled={!write || mutation.isPending} className="form-grid editor-fields">
            {fields.map(({ name, label, length, origin }) => (
              <Field
                key={name}
                label={label}
                className={name === "genes" || name === "method" ? "span" : undefined}
              >
                <input
                  type="text"
                  name={name}
                  readOnly={restricted && origin}
                  required={restricted && (name === "family" || name === "generation")}
                  maxLength={length}
                  value={draft.info[name] ?? ""}
                  onChange={(e) => update({ info: { ...draft.info, [name]: e.target.value } })}
                  placeholder={write && !(restricted && origin) ? undefined : "未填"}
                />
              </Field>
            ))}
            {restricted && <p className="fine span">親本及授精方式來自產卵紀錄。</p>}
            {write && (
              <Field label="異動原因" className="span" required>
                <input
                  type="text"
                  maxLength={500}
                  name="reason"
                  required
                  value={draft.reason}
                  onChange={(e) => update({ reason: e.target.value })}
                />
              </Field>
            )}
          </fieldset>
          {stale && (
            <div className="warning" role="alert">
              這批家系資料已更新。{" "}
              <button
                type="button"
                className="inline-link"
                onClick={() => update({ info: latest.info, version: latest.version, reason: "" })}
              >
                載入最新資料
              </button>
            </div>
          )}
          {!stale && mutation.error && (
            <p className="warning" role="alert">
              {mutation.error.message}
            </p>
          )}
          <ProfileHistory versions={versions} />
        </form>
      )}
    </Dialog>
  );
}
