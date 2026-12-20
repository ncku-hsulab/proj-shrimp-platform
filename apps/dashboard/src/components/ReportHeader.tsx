import type { ReactNode } from "react";
import "./report-header.css";

type Props = {
  title: string;
  children: ReactNode;
  tabs: ReactNode;
  actions: ReactNode;
};

export function ReportHeader({ title, children, tabs, actions }: Props) {
  return (
    <header className="report-header">
      <div className="report-heading">
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      <div className="report-tabs no-print">{tabs}</div>
      <div className="report-tools no-print">{actions}</div>
    </header>
  );
}
