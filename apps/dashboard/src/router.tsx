import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { createServices } from "@/api/queries";

export function getRouter() {
  const context = createServices();
  return createRouter({
    routeTree,
    context,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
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
