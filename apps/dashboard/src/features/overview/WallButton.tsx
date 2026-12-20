import { pendingInventory } from "./inventory";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "@tanstack/react-router";
import { useQueries } from "@tanstack/react-query";
import { Download, Printer, PanelTop } from "lucide-react";
import { Button, Dialog, Segments, Selector } from "@ui";
import { requestPrint } from "@/lib/print";
import { useApp } from "@/app/context";
import { download } from "@/lib/download";
import { PondPlacard, pondLots } from "./PondPlacard";
import "./wall.css";

export function WallButton() {
  const [open, setOpen] = useState(false);
  const { user, selected } = useApp();
  if (pendingInventory(user.archive, selected)) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PanelTop size={16} />
        池位牆板
      </Button>
      {open && <WallEditor close={() => setOpen(false)} />}
    </>
  );
}
const formats = [
  { value: "pair", label: "A4 雙拼" },
  { value: "half", label: "A5 單張" },
  { value: "full", label: "A4 單張" },
] as const;
function WallEditor({ close }: { close: () => void }) {
  const { board, selected, user, queries } = useApp();
  const router = useRouter();
  const { site, code } = selected;
  const options = board.ponds.filter(
    (p) =>
      p.site === site &&
      p.code !== code &&
      p.status !== "disabled" &&
      !pendingInventory(user.archive, p),
  );
  const [open, setOpen] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const [other, setOther] = useState(
    () =>
      options.find((p) => p.zone === selected.zone && p.status === "active")?.code ??
      options[0]?.code,
  );
  const [format, setFormat] = useState<(typeof formats)[number]["value"]>(other ? "pair" : "half");
  const second = format === "pair" && options.find((p) => p.code === other);
  const ponds = second ? [selected, second] : [selected];
  const dimensions =
    format === "pair"
      ? ["210mm", "297mm"]
      : format === "half"
        ? ["210mm", "148mm"]
        : ["297mm", "210mm"];
  const pageSize =
    format === "pair" ? "A4 portrait" : format === "half" ? "A5 landscape" : "A4 landscape";
  const sheet = useRef<SVGSVGElement>(null);
  const ids = [
    ...new Set(
      ponds.flatMap((p) => {
        const lots = pondLots(p);
        return lots.length === 1 ? lots : [];
      }),
    ),
  ];
  const traces = useQueries({ queries: ids.map((id) => queries.trace(id)) });
  const loading = traces.some((t) => t.isLoading);
  const codes = ponds.map((p) => p.code).join("、");
  const content = (
    <>
      <rect width="100%" height="100%" fill="white" />
      {ponds.map((pond, i) => {
        const path = router.buildLocation({
          to: "/p/$site/$pond",
          params: { site, pond: pond.code },
        }).href;
        const lots = pondLots(pond);
        return (
          <g key={pond.code} transform={"translate(0 " + 594 * i + ")"}>
            {i === 1 && <path d="M26 0H814" stroke="#888" strokeDasharray="6 6" />}
            <PondPlacard
              pond={pond}
              board={board}
              demo={user.demo}
              href={new URL(path, location.origin).href}
              trace={lots.length === 1 ? traces[ids.indexOf(lots[0])]?.data : undefined}
            />
          </g>
        );
      })}
    </>
  );
  const attrs = {
    xmlns: "http://www.w3.org/2000/svg",
    viewBox: "0 0 840 " + 594 * ponds.length,
    width: dimensions[0],
    height: dimensions[1],
  };
  function save() {
    if (sheet.current)
      download(
        (user.demo ? "示範_" : "") + site + "_" + codes + "_" + board.now.slice(0, 10) + ".svg",
        new XMLSerializer().serializeToString(sheet.current),
        "image/svg+xml",
      );
  }
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      onExited={close}
      wide
      title="池位牆板"
      description={codes + " · 目前池況"}
      footer={
        <>
          <Button disabled={loading} onClick={save}>
            <Download size={16} />
            下載 SVG
          </Button>
          <Button
            disabled={loading}
            variant="primary"
            onClick={() => requestPrint(() => setBlocked(true))}
          >
            <Printer size={16} />
            列印牆板
          </Button>
        </>
      }
    >
      <div className="wall-options">
        <Segments
          name="紙張配置"
          value={format}
          items={options.length ? formats : formats.slice(1)}
          choose={setFormat}
        />
        {second && (
          <Selector aria-label="第二張池牌" value={second.code} onValueChange={setOther}>
            {options.map((p) => (
              <option key={p.code} value={p.code}>
                第二張 · {p.code}
              </option>
            ))}
          </Selector>
        )}
      </div>
      {loading && <output>正在核對首次入池紀錄…</output>}
      {traces.some((t) => t.isError) && <p role="alert">無法核對首次入池紀錄，該欄留白。</p>}
      {blocked && <p role="alert">若未出現列印視窗，請下載 SVG 後以瀏覽器開啟列印。</p>}
      <div className="pond-wall-preview">
        <svg {...attrs} ref={sheet} role="img" aria-label={codes + " 池位牆板"}>
          {content}
        </svg>
      </div>
      {createPortal(
        <div className="pond-wall-print" aria-hidden="true">
          <style media="print">
            {"@page {size:" +
              pageSize +
              ";margin:0} body > :not(.pond-wall-print){display:none!important} html,body{background:white!important;margin:0!important;padding:0!important;height:auto!important;width:auto!important}"}
          </style>
          <svg {...attrs}>{content}</svg>
        </div>,
        document.body,
      )}
    </Dialog>
  );
}
