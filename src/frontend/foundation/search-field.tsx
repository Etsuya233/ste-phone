import { useRef } from "react";

export function SearchField({
  label,
  placeholder = label,
  value,
  onChange,
  className = "",
  disabled,
}: {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={`ios-search ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24">
        <circle cx="10" cy="10" r="7" />
        <path d="m15 15 6 6" />
      </svg>
      <input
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
