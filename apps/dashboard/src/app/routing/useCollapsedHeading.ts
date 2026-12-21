import { useCompact } from "@/hooks/useCompact";
import { useLayoutEffect, useState } from "react";

// Read the page's real heading, including lazy routes, and tell the sticky
// toolbar once it has scrolled away. Phones keep the heading in the top bar.
export function useCollapsedHeading(path: string, site: string) {
  const compact = useCompact();
  const key = [path, site, compact].join("/");
  const [past, setPast] = useState({ key: "", title: "", collapsed: false });
  useLayoutEffect(() => {
    const main = document.getElementById("content");
    const header = document.querySelector<HTMLElement>(".masthead");
    if (compact || !main || !header || header.dataset.field) return;
    let observer: IntersectionObserver | undefined;
    const ready = new MutationObserver(track);
    function track() {
      const heading = main?.querySelector("h1");
      if (!heading) return;
      ready.disconnect();
      observer?.disconnect();
      const title = heading.textContent?.trim() ?? "";
      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry && heading.isConnected)
            setPast({ key, title, collapsed: entry.boundingClientRect.bottom <= 1 });
        },
        { rootMargin: "-1px 0px 0px" },
      );
      observer.observe(heading);
    }
    ready.observe(main, { childList: true, subtree: true });
    track();
    return () => {
      ready.disconnect();
      observer?.disconnect();
    };
  }, [key, compact]);
  return past.key === key ? past : { title: "", collapsed: false };
}
