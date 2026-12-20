import { forwardRef } from "react";
import { motion, type HTMLMotionProps } from "motion/react";
import { clsx } from "clsx";
import { StatusMark } from "./StatusMark";

export type ButtonProps = Omit<HTMLMotionProps<"button">, "children"> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  loading?: boolean;
  children: React.ReactNode;
};
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "secondary",
    size = "md",
    type = "button",
    disabled,
    loading,
    children,
    className,
    ...props
  },
  ref,
) {
  return (
    <motion.button
      ref={ref}
      type={type}
      className={clsx("btn", variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      whileTap={disabled || loading ? undefined : { scale: 0.977 }}
      transition={{ duration: 0.12 }}
      {...props}
    >
      {loading && <StatusMark className="spin" status="running" size={18} />}
      {children}
    </motion.button>
  );
});
