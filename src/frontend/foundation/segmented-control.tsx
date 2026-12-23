import { useId } from "react";
export function SegmentedControl<Value extends string>({
  label,
  hideLabel = false,
  value,
  onValueChange,
  options,
}: {
  label: string;
  hideLabel?: boolean;
  value: Value;
  onValueChange: (value: Value) => void;
  options: readonly { value: Value; label: string; disabled?: boolean }[];
}) {
  const name = useId();
  return (
    <fieldset className="ios-segmented" aria-label={hideLabel ? label : undefined}>
      {!hideLabel && <legend>{label}</legend>}
      <div className="ios-segmented-options">
        {options.map((option) => (
          <label key={option.value} className="ios-segment">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              disabled={option.disabled}
              onChange={() => onValueChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
