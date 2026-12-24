import { useContext, useLayoutEffect, useState } from "react";
import { ThemePreview } from "../../../frontend/device/app-lifecycle.ts";
import { isSystemStyle, systemChoices, type SystemStyle } from "../../settings/public.ts";

export function ThemeSwitcher({ active }: { active: boolean }) {
  const { system, select } = useContext(ThemePreview)!;
  const [choice, setChoice] = useState<SystemStyle | null>(null);
  const current = choice ?? system;
  useLayoutEffect(() => {
    if (!active || choice === null) {
      return;
    }
    select(choice);
    return () => select(null);
  }, [active, choice, select]);
  function step(delta: number) {
    const index = systemChoices.findIndex((item) => item.value === current);
    const next =
      systemChoices[(index + delta + systemChoices.length) % systemChoices.length]!.value;
    setChoice(next === system ? null : next);
  }
  return (
    <div role="group" aria-label="临时主题预览" className="foundation-themes">
      <button type="button" aria-label="上一个主题" onClick={() => step(-1)}>
        ‹
      </button>
      <select
        aria-label="预览主题"
        value={current}
        onChange={(e) => {
          if (isSystemStyle(e.target.value)) {
            setChoice(e.target.value === system ? null : e.target.value);
          }
        }}
      >
        {systemChoices.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
            {item.value === system ? " · 系统" : ""}
          </option>
        ))}
      </select>
      <button type="button" aria-label="下一个主题" onClick={() => step(1)}>
        ›
      </button>
      <button
        type="button"
        aria-label="恢复系统主题"
        disabled={choice === null || choice === system}
        onClick={() => setChoice(null)}
      >
        还原
      </button>
    </div>
  );
}
