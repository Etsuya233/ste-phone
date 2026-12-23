import { useImperativeHandle, useRef, type ComponentPropsWithRef } from "react";

export function SearchField({
  label,
  placeholder = label,
  value,
  onChange,
  className = "",
  disabled,
  ref,
  ...inputProps
}: Omit<
  ComponentPropsWithRef<"input">,
  "type" | "onChange" | "value" | "aria-label" | "defaultValue"
> & {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => input.current!, []);
  return (
    <div
      className={`ios-search ${className}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          input.current!.focus();
        }
      }}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <circle cx="10" cy="10" r="7" />
        <path d="m15 15 6 6" />
      </svg>
      <input
        {...inputProps}
        type="search"
        ref={input}
        disabled={disabled}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          disabled={disabled}
          aria-label="清空搜索"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            onChange("");
            input.current!.focus();
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}
