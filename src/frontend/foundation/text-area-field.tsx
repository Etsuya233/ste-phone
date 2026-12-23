import { useId, type ComponentPropsWithRef } from "react";

type TextAreaProps = ComponentPropsWithRef<"textarea"> &
  ({ label: string } | { label?: never; "aria-label": string }) &
  ({ showCount: true; maxLength: number; value: string } | { showCount?: false }) & {
    error?: string;
  };

export function TextAreaField({
  label,
  id,
  showCount,
  error,
  value,
  maxLength,
  ...props
}: TextAreaProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  // Native maxlength counts UTF-16 code units. Preserve app-provided descriptions as well.
  const description = [
    props["aria-describedby"],
    error && fieldId + "-error",
    showCount && fieldId + "-count",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="ios-text-field">
      {label && (
        <label className="ios-text-field-label" htmlFor={fieldId}>
          {label}
        </label>
      )}
      <textarea
        id={fieldId}
        {...props}
        value={value}
        maxLength={maxLength}
        aria-invalid={error ? true : props["aria-invalid"]}
        aria-describedby={description || undefined}
      />
      {showCount && (
        <span id={fieldId + "-count"} className="ios-field-count">
          {value.length} / {maxLength}
        </span>
      )}
      {error && (
        <p className="ios-field-error" id={fieldId + "-error"} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
