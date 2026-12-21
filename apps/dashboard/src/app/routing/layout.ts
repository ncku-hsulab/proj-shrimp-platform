// Map views reserve the rail inside the scene. Documents and lists dock it
// to the window. Opening labels is a single workspace preference.
type Layout = "canvas" | "list" | "page";
const layouts: Readonly<Record<string, Layout>> = {
  "/dashboard": "canvas",
  "/history": "canvas",
  "/records": "list",
  "/activity": "list",
  "/logbook": "list",
  "/transfers": "list",
  "/materials": "list",
  "/month": "list",
};

export function layoutFor(path: string, fieldList = false): Layout {
  if (fieldList && (path === "/dashboard" || path === "/history")) return "list";
  return layouts[path] ?? "page";
}
