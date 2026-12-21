import { pondOnlyEntry } from "@/lib/workflow";
import { AlertTriangle, Info } from "lucide-react";
import { Field, Disclosure } from "@ui";
import { useApp } from "@/app/context";
import { ActivityTime } from "./ActivityTime";
import { FeedTime } from "./FeedTime";
import { OperationFields } from "./OperationFields";
import { useRecordForm, type RecordFormProps } from "./useRecordForm";

export function RecordForm({ id, ...props }: RecordFormProps & { id: string }) {
  const { inspect } = useApp();
  const { kind, request, close } = props;
  const {
    draft,
    change,
    submit,
    busy,
    savedLab,
    restored,
    reset,
    ref,
    revision,
    review,
    banner,
    conflict,
    problem,
  } = useRecordForm(props);
  if (savedLab)
    return (
      <form
        id={id}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p role="alert">{problem}</p>
        <p>再次儲存只會重試上傳。也可稍後從「作業紀錄」補附報告。</p>
      </form>
    );
  const { current, outdated, periodChanged, updatedDestinations } = revision;
  const isolated = !!request.event || (kind === "move" && draft.values.reason === "loss");

  const note = (
    <Field
      label={
        request.event
          ? "更正原因"
          : kind === "move" && draft.values.reason === "loss"
            ? "減損原因"
            : "備註"
      }
      required={isolated}
      className={isolated ? "span" : "span optional-note"}
    >
      <input
        type="text"
        maxLength={1000}
        placeholder={isolated ? undefined : "新增備註"}
        value={draft.values.note ?? ""}
        required={isolated}
        onChange={(e) => change("values", { ...draft.values, note: e.target.value })}
      />
    </Field>
  );
  return (
    <form
      id={id}
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <fieldset disabled={busy} className="form-grid editor-fields" data-kind={kind}>
        {pondOnlyEntry(request.pond, kind) && (
          <div className="span entry-scope">
            <Info size={15} aria-hidden />
            只記在 {request.pond.code}，不計入池期或庫存
          </div>
        )}
        {restored && (
          <div className="hint split span">
            {kind === "receive" ? "已恢復這張交接單的草稿" : "已恢復此池草稿"}
            <button className="inline-link" type="button" onClick={reset}>
              清空重填
            </button>
          </div>
        )}
        {kind === "feed" ? (
          <FeedTime
            day={request.feedDay}
            workDay={draft.values.day}
            setDay={(v) => change("values", { ...draft.values, day: v })}
            value={draft.when}
            allowOvernight={request.pond.site === "annan"}
            change={(v) => change("when", v)}
          />
        ) : (
          <ActivityTime
            value={draft.when}
            latestAt={
              ["stock", "harvest", "move", "lifecycle"].includes(kind) &&
              draft.values.action !== "enable"
                ? current?.latestAt
                : undefined
            }
            change={(value) => change("when", value)}
          />
        )}
        {ref.existing && (
          <div className="span hint split">
            <span>本日已登記投料量</span>
            <button
              type="button"
              className="inline-link"
              onClick={() => {
                if (ref.existing) {
                  inspect(ref.existing);
                  close();
                }
              }}
            >
              核對原單
            </button>
          </div>
        )}
        {ref.mixed && <p className="span hint">本月有多個料號，請核對各品項用量。</p>}
        <OperationFields
          draft={draft}
          kind={kind}
          request={{ ...request, pond: current ?? request.pond }}
          change={change}
        />
        {kind === "additive" && !isolated ? (
          <Disclosure className="span" label="備註" initial={!!draft.values.note}>
            {note}
          </Disclosure>
        ) : (
          note
        )}
      </fieldset>
      {(problem || outdated) && (
        <div className="alert" ref={banner} role="alert">
          <AlertTriangle size={15} /> {problem || "此池已有更新，請核對內容。"}
          {updatedDestinations.length > 0 && (
            <p>
              目的池已更新，請重新確認 {updatedDestinations.map((row) => row.pond).join("、")}{" "}
              的池況。
            </p>
          )}
          {outdated && !periodChanged && (
            <div>
              <button type="button" className="inline-link" onClick={review}>
                已核對，使用最新版本
              </button>
            </div>
          )}
          {conflict && !outdated && <p>請至作業紀錄確認最新內容，這份草稿已保留。</p>}
          {periodChanged && <p>此池已換期，請返回總覽重新選擇。</p>}
        </div>
      )}
    </form>
  );
}
