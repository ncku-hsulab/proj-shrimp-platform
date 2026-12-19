import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { Button, type ButtonProps } from "@ui";

type InstallOffer = { request: () => void } | "menu" | null;
const InstallContext = createContext<InstallOffer>(null);

function supported() {
  return (
    import.meta.env.PROD &&
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "serviceWorker" in navigator
  );
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const [offer, setOffer] = useState<InstallOffer>(null);
  useEffect(() => {
    if (!supported()) return;
    function available(event: Event) {
      if (!("prompt" in event) || typeof event.prompt !== "function") return;
      event.preventDefault();
      const prompt = event as Event & { prompt: () => Promise<unknown> };
      // Browsers allow one invocation, directly from a user gesture.
      setOffer({
        request() {
          setOffer(null);
          void prompt.prompt().catch(() => setOffer("menu"));
        },
      });
    }
    const installed = () => setOffer(null);
    window.addEventListener("beforeinstallprompt", available);
    window.addEventListener("appinstalled", installed);
    void navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => console.warn("無法啟用離線提示，連線中仍可使用場務系統。"));
    return () => {
      window.removeEventListener("beforeinstallprompt", available);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  return <InstallContext.Provider value={offer}>{children}</InstallContext.Provider>;
}

type InstallProps = Pick<ButtonProps, "variant" | "size" | "className">;
export function InstallApp(props: InstallProps) {
  const offer = useContext(InstallContext);
  if (!supported() || window.matchMedia("(display-mode: standalone)").matches) return null;
  if (offer === "menu") return <p className="fine">請從瀏覽器選單安裝草蝦場務。</p>;
  if (offer) {
    return (
      <Button {...props} onClick={offer.request}>
        <Download size={16} aria-hidden="true" />
        安裝草蝦場務
      </Button>
    );
  }
  if ("standalone" in navigator && navigator.standalone === false)
    return <p className="fine">在 Safari 點「分享」，再選「加入主畫面」。</p>;
  return null;
}
