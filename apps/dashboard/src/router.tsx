import { createRouter } from "@tanstack/react-router";
import { routeMotion } from "@/app/routing/transition";
import { routeTree } from "./routeTree.gen";
import { createApi } from "./api/client";
import { createServices } from "@/api/queries";

export function getRouter() {
  // The optional review server has independent authentication. A fresh
  // document creates a new cache and cannot reuse the demo session.
  const review =
    import.meta.env.DEV &&
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("review") === "1";
  const context = createServices(review ? createApi({ baseUrl: "/review" }) : undefined);
  return createRouter({
    routeTree,
    context,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
    defaultViewTransition: routeMotion,
    getScrollRestorationKey: ({ pathname }) => pathname,
    defaultPendingMs: 220,
    defaultPendingMinMs: 120,
  });
}
declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
