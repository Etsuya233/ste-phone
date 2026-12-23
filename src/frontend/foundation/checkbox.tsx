import type { ReactNode } from "react";

export function Checkbox({
  checked,
  disabled,
  children,
  onCheckedChange,
}: {
  checked: boolean;
  disabled?: boolean;
  children: ReactNode;
  onCheckedChange(checked: boolean): void;
}) {
  return (
    <label className="ios-checkbox">
      {children}
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onCheckedChange(event.currentTarget.checked)}
      />
    </label>
  );
}
