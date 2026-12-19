import { useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight, Printer, ScanLine } from "lucide-react";
import { Button } from "@ui";
import { useApp } from "@/app/context";
import type { PaperForm } from "@/api/types";
import { Loading, Problem } from "@/components/States";
import { Sheet } from "./form/Sheet";
import { serial, titles, contextLine, completed } from "./common";

const printStyles = `
@page{size:A4 portrait;margin:0}
html,body{width:210mm!important;max-width:none!important;margin:0!important;padding:0!important;height:auto!important;background:#fff!important;color:#111!important}
body>:not(.print-sheets){display:none!important}
.print-sheets{display:block!important;margin:0!important;padding:0!important;width:210mm!important}
.print-sheets .paper-sheet{display:block!important;margin:0!important;width:210mm;height:297mm;break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.print-sheets .paper-sheet+.paper-sheet{break-before:page}
`;

export function PrintView({
  pages,
  back,
  scan,
}: {
  pages: PaperForm[];
  back: () => void;
  scan: () => void;
}) {
  const { user } = useApp();
  const [index, show] = useState(0);
  const [printing, busy] = useState(false);
  const codes = useQuery({
    queryKey: ["paperCodes", pages.map((p) => p.id)],
    queryFn: async () => {
      const { matrix } = await import("./matrix");
      return Promise.all(pages.map(matrix));
    },
    staleTime: Infinity,
    gcTime: 5 * 60_000,
    retry: false,
  });
  const sheet = pages[index] ?? pages[0];
  const images = codes.data;
  async function print() {
    busy(true);
    try {
      await document.fonts.ready;
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      window.print();
    } finally {
      busy(false);
    }
  }
  return (
    <div className="printing">
      <div className="paper-toolbar">
        <Button size="sm" variant="ghost" onClick={back}>
          <ArrowLeft size={15} />
          返回
        </Button>
        <h2>列印預覽</h2>
        <Button size="sm" onClick={scan}>
          <ScanLine size={15} />
          掃描回填
        </Button>
        <Button variant="primary" disabled={!images} loading={printing} onClick={print}>
          <Printer size={16} />
          列印 {pages.length} 張
        </Button>
      </div>
      <div className="print-grid">
        <div className="sheet-canvas">
          {images ? (
            <Sheet form={sheet} barcode={images[index]} demo={user.demo} />
          ) : codes.isError ? (
            <Problem error={codes.error} retry={() => void codes.refetch()} />
          ) : (
            <Loading />
          )}
        </div>
        <div className="sheet-notes">
          <div className="split">
            <div>
              <h3>{titles[sheet.kind]}</h3>
              <p>{contextLine(sheet)}</p>
            </div>
            {pages.length > 1 && (
              <div className="row pager">
                <Button
                  variant="ghost"
                  size="sm"
                  className="icon-btn"
                  aria-label="上一張"
                  disabled={index === 0}
                  onClick={() => show(index - 1)}
                >
                  <ChevronLeft size={15} />
                </Button>
                {index + 1} / {pages.length}
                <Button
                  variant="ghost"
                  size="sm"
                  className="icon-btn"
                  aria-label="下一張"
                  disabled={index + 1 >= pages.length}
                  onClick={() => show(index + 1)}
                >
                  <ChevronRight size={15} />
                </Button>
              </div>
            )}
          </div>
          <dl className="sheet-info">
            <dt>單號</dt>
            <dd>{sheet.id}</dd>
            <dt>開單人</dt>
            <dd>{sheet.issuedBy}</dd>
            <dt>登記進度</dt>
            <dd>
              {completed(sheet)} / {sheet.rows.length} 列
            </dd>
          </dl>
          <div className="sheet-how">
            <h3>印製與填寫</h3>
            <p>選 A4 直式、原始尺寸，關閉頁首頁尾。四角黑方塊與右上的 Data Matrix 都要完整。</p>
            <p>同一張用同一個現場時間。請用深色筆，每格一位，整數靠右對齊小數點。空白代表未測。</p>
            <p>回辦公室後用掃描器或手機拍下整張，從「掃描回填」匯入，再核對數字。</p>
          </div>
          {pages.length > 1 && (
            <div className="print-index">
              {pages.map((page, i) => (
                <button
                  type="button"
                  key={page.id}
                  onClick={() => show(i)}
                  aria-pressed={index === i}
                >
                  <span>
                    第 {i + 1} 張　{serial(page.id)}
                  </span>
                  <span>{page.rows.length} 列</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {images &&
        createPortal(
          <div className="print-sheets" aria-hidden="true">
            <style media="print">{printStyles}</style>
            {pages.map((form, i) => (
              <Sheet key={form.id} form={form} demo={user.demo} barcode={images[i]} />
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
