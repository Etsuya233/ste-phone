import { useState } from "react";
import { SelectField, Notice } from "../foundation/foundation.tsx";
import type { ModelConnectionSummary } from "../../apps/settings/public.ts";

export function ModelRow({
  label,
  connections,
  value,
  inherited,
  disabled,
  onSelect,
}: {
  label: string;
  connections: readonly ModelConnectionSummary[];
  value: string | null;
  inherited?: string | null;
  disabled?: boolean;
  onSelect: (id: string | null) => void;
}) {
  const [error, setError] = useState("");
  const shared = connections.find((item) => item.id === inherited);
  const missing = value && !connections.some((item) => item.id === value);
  const placeholder = !connections.length
    ? "请先在设置中添加连接"
    : inherited
      ? "默认连接已删除"
      : "请选择连接";
  return (
    <>
      <SelectField
        label={label}
        value={value ?? ""}
        disabled={disabled || !connections.length}
        onChange={(event) => {
          try {
            onSelect(event.target.value || null);
            setError("");
          } catch (cause) {
            setError((cause as Error).message);
          }
        }}
      >
        <option value="" disabled={inherited === undefined}>
          {shared ? "默认 · " + shared.name + " · " + shared.model : placeholder}
        </option>
        {missing && (
          <option disabled value={value}>
            原连接已删除
          </option>
        )}
        {connections.map(({ id, name, model }) => (
          <option value={id} key={id}>
            {name} · {model}
          </option>
        ))}
      </SelectField>
      {error && <Notice tone="error">{error}</Notice>}
    </>
  );
}
