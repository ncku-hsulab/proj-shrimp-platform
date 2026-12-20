import { WallButton } from "./WallButton";
import { useRef, useState } from "react";
import { Copy, Download } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useRouter } from "@tanstack/react-router";
import { Button, Dialog, Field } from "@ui";
import { useApp } from "@/app/context";
import { sites } from "@/lib/farm";
import { download } from "@/lib/download";

export default function PondLabel({ close }: { close: () => void }) {
  const {
    selected: { site, code },
    user,
  } = useApp();
  const path = useRouter().buildLocation({
    to: "/p/$site/$pond",
    params: { site, pond: code },
  }).href;
  const href = new URL(path, window.location.origin).href;
  const label = sites[site] + " · " + code;
  const [open, setOpen] = useState(true);
  const [message, update] = useState("");
  const svg = useRef<SVGSVGElement>(null);
  const input = useRef<HTMLInputElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(href);
      update("已複製池位連結");
    } catch {
      input.current?.select();
      update("已選取連結，請使用裝置的複製功能。");
    }
  }
  function save() {
    if (!svg.current) return;
    const image = svg.current.cloneNode(true) as SVGSVGElement;
    image.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    image.setAttribute("width", "320");
    image.setAttribute("height", "320");
    const wrapper = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    wrapper.setAttribute("width", "320");
    wrapper.setAttribute("height", "372");
    wrapper.setAttribute("viewBox", "0 0 320 372");
    const background = document.createElementNS(wrapper.namespaceURI, "rect");
    background.setAttribute("width", "100%");
    background.setAttribute("height", "100%");
    background.setAttribute("fill", "white");
    const caption = document.createElementNS(wrapper.namespaceURI, "text");
    caption.setAttribute("x", "160");
    caption.setAttribute("y", "345");
    caption.setAttribute("text-anchor", "middle");
    caption.setAttribute("font-size", "21");
    caption.textContent = (user.demo ? "示範 · " : "") + label;
    wrapper.append(background, image, caption);
    download(
      (user.demo ? "示範_" : "") + site + "_" + code + ".svg",
      new XMLSerializer().serializeToString(wrapper),
      "image/svg+xml",
    );
  }
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      onExited={close}
      title={label + " 池位標籤"}
      description="連到此池目前的養殖期。換批後沿用同一張標籤，連結不含金鑰。"
      footer={
        <>
          <Button onClick={save}>
            <Download size={16} />
            下載標籤
          </Button>
          <Button variant="primary" onClick={copy}>
            <Copy size={16} />
            複製連結
          </Button>
        </>
      }
    >
      <div className="stack">
        <WallButton />
        <div className="pond-qr">
          <QRCodeSVG
            ref={svg}
            value={href}
            size={200}
            marginSize={4}
            level="M"
            title={label + " 的 QR Code"}
          />
        </div>
        <Field label="池位連結">
          <input ref={input} value={href} readOnly onFocus={(e) => e.target.select()} />
        </Field>
        {user.demo ? (
          <p className="hint">此連結開啟示範資料。場內張貼前，請在正式網址重新下載標籤。</p>
        ) : (
          <p className="fine">掃描後仍須登入。請先確認場區網路能連到此網址。</p>
        )}
        {message && <output>{message}</output>}
      </div>
    </Dialog>
  );
}
