import type { ComponentPropsWithRef, ReactNode } from "react";
import { Button } from "./button.tsx";
import { Icon } from "./icon.tsx";

const toolbarClasses = {
  tools: "ios-toolbar ios-toolbar--tools",
  panel: "ios-toolbar ios-toolbar--panel",
  action: "ios-action-bar",
  grouped: "ios-toolbar-groups",
};

type ToolbarProps =
  | ({ variant?: keyof typeof toolbarClasses } & ComponentPropsWithRef<"div">)
  | ({ variant: "composer" } & ComponentPropsWithRef<"form">);

/** 默认按按钮和 role="group" 分组悬浮，panel 让播放器等连续控件共用一块背景。 */
export function Toolbar(props: ToolbarProps) {
  if (props.variant === "composer") {
    const { variant, className = "", ...form } = props;
    return <form className={`ios-${variant} ${className}`} {...form} />;
  }
  const { variant = "tools", className = "", ...bar } = props;
  return <div className={`${toolbarClasses[variant]} ${className}`} {...bar} />;
}

export interface Tabs<T extends string> {
  label: string;
  items: readonly { name: T; icon: ReactNode; pivotLabel?: string }[];
  value: T;
  onSelect(value: T): void;
  className?: string;
}

export function TabBar<T extends string>({
  label,
  items,
  value,
  onSelect,
  className = "",
  children,
}: Tabs<T> & { children?: ReactNode }) {
  return (
    <nav className={`ios-tab-bar ${className}`} aria-label={label}>
      {items.map(({ name, icon }) => (
        <Button
          key={name}
          aria-current={value === name ? "page" : undefined}
          onClick={() => onSelect(name)}
        >
          <Icon className="ios-tab-icon">{icon}</Icon>
          <span>{name}</span>
        </Button>
      ))}
      {children}
    </nav>
  );
}
