import type { ReactNode } from "react";
import { Button } from "@ui";
import { LoaderCircle, RotateCw } from "lucide-react";
export function Loading({ label = "載入場務資料" }: { label?: string }) {
  return (
    <output className="center-state">
      <LoaderCircle className="spin" size={24} />
      {label}…
    </output>
  );
}
// Holds roughly the space of the form to come, so its arrival moves little.
export function FormSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <output className="form-skeleton" aria-label="載入中">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} />
      ))}
    </output>
  );
}
export function Problem({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div className="center-state" role="alert">
      <p>{error.message}</p>
      {retry && (
        <Button onClick={retry}>
          <RotateCw size={16} />
          重試
        </Button>
      )}
    </div>
  );
}
export function Empty({
  title,
  detail,
  children,
}: {
  title: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <h3>{title}</h3>
      {detail && <p>{detail}</p>}
      {children && <div className="empty-actions">{children}</div>}
    </div>
  );
}
