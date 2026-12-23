import type { ReactNode } from "react";
import { Button } from "./button.tsx";

export function EmptyState({
  title,
  children,
  icon,
  retry,
  error = false,
}: {
  title: string;
  children?: ReactNode;
  icon?: ReactNode;
  retry?: () => void;
  error?: boolean;
}) {
  return (
    <div className="ios-empty-state">
      {icon && (
        <span aria-hidden="true" className="ios-empty-mark">
          {icon}
        </span>
      )}
      <div role={error ? "alert" : "status"}>
        <h2>{title}</h2>
        {children && <p>{children}</p>}
      </div>
      {retry && <Button onClick={retry}>重试</Button>}
    </div>
  );
}
