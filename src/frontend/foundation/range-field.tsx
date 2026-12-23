import { useId, type ComponentPropsWithRef } from "react";
type RangeProps = Omit<
  ComponentPropsWithRef<"input">,
  "value" | "defaultValue" | "type" | "onChange" | "step" | "min" | "max"
> & {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  valueText?: string;
  onValueChange(value: number): void;
};

// The native slider owns keyboard steps, dragging, and the platform's high-contrast controls.
export function RangeField({
  id,
  label,
  value,
  valueText = String(value),
  onValueChange,
  ...props
}: RangeProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return (
    <div className="ios-range-field">
      <div className="ios-text-field-label">
        <label htmlFor={fieldId}>{label}</label>
        <output htmlFor={fieldId}>{valueText}</output>
      </div>
      <input
        {...props}
        id={fieldId}
        type="range"
        value={value}
        aria-valuetext={valueText}
        onChange={(e) => onValueChange(e.currentTarget.valueAsNumber)}
      />
    </div>
  );
}
