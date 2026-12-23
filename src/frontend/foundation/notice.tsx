import type { ComponentPropsWithRef } from "react";

// Feedback stays beside its source. Only failures interrupt screen reader output.
export function Notice({
  tone = "info",
  className = "",
  ...props
}: ComponentPropsWithRef<"p"> & {
  tone?: "info" | "success" | "warning" | "error";
}) {
  return (
    <p
      {...props}
      role={tone === "error" ? "alert" : "status"}
      className={`ios-notice ios-notice--${tone} ${className}`}
    />
  );
}
