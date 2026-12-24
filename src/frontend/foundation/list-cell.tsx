import type { CSSProperties, ReactNode } from "react";

export function ListIcon({ path, tint }: { path: string; tint: string }) {
  return (
    <svg
      aria-hidden="true"
      className="ios-list-icon"
      style={{ "--icon-tint": tint } as CSSProperties}
      viewBox="0 0 24 24"
    >
      <path d={path} />
    </svg>
  );
}

export function ListCell({
  title,
  label,
  leading,
  subtitle,
  value,
  accessory,
  onClick,
  disabled = false,
}: {
  title: ReactNode;
  leading?: ReactNode;
  subtitle?: string;
  value?: string;
} & (
  | { onClick: () => void; label?: string; disabled?: boolean; accessory?: never }
  | { onClick?: never; label?: never; disabled?: never; accessory?: ReactNode }
)) {
  const content = (
    <>
      {leading}
      <span className="ios-cell-copy">
        <span className="ios-cell-title">{title}</span>
        {subtitle ? <span className="ios-cell-subtitle">{subtitle}</span> : null}
      </span>
      {value ? <span className="ios-cell-value">{value}</span> : null}
      {accessory ? <span className="ios-cell-accessory">{accessory}</span> : null}
      {onClick ? (
        <span className="ios-cell-chevron" aria-hidden="true">
          ›
        </span>
      ) : null}
    </>
  );
  return onClick ? (
    <button
      type="button"
      className="ios-cell ios-cell--action"
      aria-label={label}
      aria-description={label ? subtitle : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {content}
    </button>
  ) : (
    <div className="ios-cell">{content}</div>
  );
}
