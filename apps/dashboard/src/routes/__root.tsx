import {
  HeadContent,
  Link,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from "@tanstack/react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import { barColor, beforePaint } from "@/app/Appearance";
import { Gate } from "@/app/Gate";
import { PwaProvider } from "@/app/pwa";
import type { Services } from "@/api/queries";
import "../../../../packages/ui/src/theme.css";
import "@/styles/app.css";

export const Route = createRootRouteWithContext<Services>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: barColor() },
      { name: "application-name", content: "草蝦場務" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "草蝦場務" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { title: "草蝦場務 · 成大跨場養殖管理" },
    ],
    links: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/brand.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png", sizes: "180x180" },
    ],
  }),
  shellComponent: Document,
  component: Root,
  notFoundComponent: () => (
    <main className="center-state">
      <h1>找不到這個頁面</h1>
      <Link to="/dashboard">回場域總覽</Link>
    </main>
  ),
  errorComponent: ({ reset }) => (
    <main className="center-state">
      <h1>無法顯示這一頁</h1>
      <button onClick={reset} type="button">
        重新載入
      </button>
    </main>
  ),
});
function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-Hant-TW" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script>{beforePaint}</script>
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
function Root() {
  const services = Route.useRouteContext();
  return (
    <QueryClientProvider client={services.client}>
      <MotionConfig reducedMotion="user">
        <PwaProvider>
          <Gate services={services}>
            <Outlet />
          </Gate>
        </PwaProvider>
      </MotionConfig>
    </QueryClientProvider>
  );
}
