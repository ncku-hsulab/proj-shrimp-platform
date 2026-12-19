import type { ReactNode } from "react";
interface FieldProps {
  label: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  error?: string;
  className?: string;
}
export function Field({ label, hint, required, children, error, className = "" }: FieldProps) {
  return (
    <label className={`field ${className}`}>
      <span>
        {label}
        {required && (
          <b className="required" aria-hidden="true">
            {" "}
            *
          </b>
        )}
      </span>
      {children}
      {error ? (
        <small className="error" role="alert">
          {error}
        </small>
      ) : (
        hint && <small>{hint}</small>
      )}
    </label>
  );
}
