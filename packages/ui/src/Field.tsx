import { createContext, type ReactNode } from "react";
export const FieldLabel = createContext("");
interface FieldProps {
  label: string;
  icon?: ReactNode;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  error?: string;
  className?: string;
}
export function Field({
  label,
  icon,
  hint,
  required,
  children,
  error,
  className = "",
}: FieldProps) {
  return (
    <label className={`field ${className}`}>
      <span className={icon ? "field-caption" : undefined}>
        {icon}
        {label}
        {required && (
          <b className="required" aria-hidden="true">
            {" "}
            *
          </b>
        )}
      </span>
      <FieldLabel.Provider value={label}>{children}</FieldLabel.Provider>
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
