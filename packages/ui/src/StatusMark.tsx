import "./feedback.css";

export type Status = "running" | "success" | "info" | "error";

// The neighbouring button or message owns the accessible name and status.
// A spinning arc shows ongoing work without implying a known percentage.
export function StatusMark({
  status,
  size = 20,
  className = "",
}: {
  status: Status;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={"status-mark " + className}
      data-status={status}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="9.5" className="status-ring" />
      {status === "running" ? (
        <circle cx="12" cy="12" r="9.5" className="status-arc" pathLength={100} />
      ) : (
        <path
          key={status}
          className="status-result"
          pathLength={1}
          d={
            status === "success"
              ? "M7.4 12.5l3.1 3.1 6.3-7"
              : status === "error"
                ? "M12 7.7v5.2m0 3.4v.1"
                : "M12 7.7v.1m0 3.6v5"
          }
        />
      )}
    </svg>
  );
}
