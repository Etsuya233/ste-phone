import { useId, type ComponentPropsWithRef } from "react";

type TextAreaProps = ComponentPropsWithRef<"textarea"> &
  ({ label: string } | { label?: never; "aria-label": string });

export function TextAreaField({ label, id, ...props }: TextAreaProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  return (
    <div className="ios-text-field">
      {label && (
        <label className="ios-text-field-label" htmlFor={fieldId}>
          {label}
        </label>
      )}
      <textarea id={fieldId} {...props} />
    </div>
  );
}
