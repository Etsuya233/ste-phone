import { useId } from "react";
import type { ComponentPropsWithRef, ReactNode } from "react";

export function TextField({
  label,
  leading,
  accessory,
  error,
  id,
  ...props
}: ComponentPropsWithRef<"input"> & {
  label: string;
  leading?: ReactNode;
  accessory?: ReactNode;
  error?: string;
}) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <div className="ios-text-field">
      <label className="ios-text-field-label" htmlFor={inputId}>
        {label}
      </label>
      <div className="ios-text-field-controls">
        {leading}
        <input
          id={inputId}
          {...props}
          aria-invalid={error ? true : props["aria-invalid"]}
          aria-describedby={
            [props["aria-describedby"], error && inputId + "-error"].filter(Boolean).join(" ") ||
            undefined
          }
        />
        {accessory}
      </div>
      {error && (
        <p className="ios-field-error" id={inputId + "-error"} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
