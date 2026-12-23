import type { ReactNode } from "react";
import { ListCell } from "./list-cell.tsx";

// Keep the accessory outside the label so opening details cannot change the selection.
export function RadioCell({
  title,
  subtitle,
  label = title,
  name,
  checked,
  disabled,
  onSelect,
  accessory,
}: {
  title: string;
  subtitle?: string;
  label?: string;
  name: string;
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  accessory?: ReactNode;
}) {
  return (
    <ListCell
      title={
        <label className="ios-radio-choice">
          <input
            type="radio"
            name={name}
            aria-label={label}
            checked={checked}
            disabled={disabled}
            onChange={onSelect}
          />
          <span className="ios-cell-copy">
            <span>{title}</span>
            {subtitle && <span className="ios-cell-subtitle">{subtitle}</span>}
          </span>
          <span className="ios-radio-check" aria-hidden="true">
            ✓
          </span>
        </label>
      }
      accessory={accessory}
    />
  );
}
