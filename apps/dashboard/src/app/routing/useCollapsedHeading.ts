import { useCompact } from "@/hooks/useCompact";
import { useLayoutEffect, useState } from "react";

// Read the page's real heading, including lazy routes. A sticky heading never
// crosses this boundary, so it won't also appear in the workspace bar.
export function useCollapsedHeading(
  path: string,
  site: string,
  target: "header" | "toolbar" = "header",
) {
  const compact = useCompact();
  const key = [path, site, target, compact].join("/");
  const [past, setPast] = useState({ key: "", title: "", collapsed: false });
  useLayoutEffect(() => {
    const main = document.getElementById("content");
    const header = document.querySelector<HTMLElement>(".masthead");
    if (compact !== (target === "header") || !main || !header || header.dataset.field) return;
    let observer: IntersectionObserver | undefined;
    const resize = new ResizeObserver(track);
    const ready = new MutationObserver(track);
    function track() {
      observer?.disconnect();
      const heading = main?.querySelector("h1");
      if (!heading || !header) return;
      ready.disconnect();
      const title = heading.textContent?.trim() ?? "";
      const edge = compact ? header.offsetHeight + 1 : 1;
      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry && heading.isConnected)
            setPast({ key, title, collapsed: entry.boundingClientRect.bottom <= edge });
        },
        { rootMargin: "-" + edge + "px 0px 0px" },
      );
      observer.observe(heading);
    }
    ready.observe(main, { childList: true, subtree: true });
    resize.observe(header);
    track();
    return () => {
      ready.disconnect();
      resize.disconnect();
      observer?.disconnect();
    };
  }, [key, compact, target]);
  return past.key === key ? past : { title: "", collapsed: false };
}
