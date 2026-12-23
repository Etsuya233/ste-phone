import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icon.tsx";
import { Button } from "./button.tsx";
import { NavBarActionGroup } from "./nav-bar.tsx";

const symbols = {
  done: "M4 12l5 5L20 6",
  save: "M4 4h13l3 3v13H4zM8 4v6h8V4M8 20v-6h8v6",
  add: "M12 4v16M4 12h16",
  refresh: "M20 10a8 8 0 1 0-1.3 6M20 4v6h-6",
  write: "M4 16 16 4l4 4-12 12H4zM13 7l4 4",
  activity: "M2 12h5l3-8 4 16 3-8h5",
  settings:
    "M3 7h4m6 0h8M3 17h8m6 0h4M7 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0M11 17a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  list: "M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13",
};

export interface PageAction {
  label: string;
  icon: keyof typeof symbols;
  onClick(): void;
  disabled?: boolean;
  busy?: boolean;
  // Compact navigation bars can use the app's own glyph or short label.
  navContent?: ReactNode;
  navIcon?: boolean;
  variant?: "filled" | "plain";
  className?: string;
}

export interface PageActions {
  label: string;
  items: readonly PageAction[];
  more?: readonly Pick<PageAction, "label" | "disabled" | "onClick">[];
}

export function NavigationActions({ label, items }: PageActions) {
  const buttons = items.map((action) => (
    <Button
      key={action.label}
      aria-label={action.label}
      title={action.navIcon ? action.label : undefined}
      className={action.className}
      variant={action.variant}
      aria-busy={action.busy}
      disabled={action.disabled}
      onClick={action.onClick}
    >
      {action.navIcon ? (
        <Icon>
          <svg viewBox="0 0 24 24">
            <path d={symbols[action.icon]} />
          </svg>
        </Icon>
      ) : (
        (action.navContent ?? action.label)
      )}
    </Button>
  ));
  return items.length > 1 ? (
    <NavBarActionGroup label={label}>{buttons}</NavBarActionGroup>
  ) : (
    buttons
  );
}

export function ApplicationBar({ label, items, more }: PageActions) {
  const [expanded, setExpanded] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!expanded) {
      return;
    }
    const element = bar.current!;
    const closeOutside = (event: Event) => {
      if (!event.composedPath().includes(element)) {
        setExpanded(false);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setExpanded(false);
      toggle.current!.focus();
    };
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    const root = element.closest<HTMLElement>(".phone-panel")!;
    root.addEventListener("pointerdown", closeOutside, options);
    root.addEventListener("focusin", closeOutside, options);
    root.addEventListener("keydown", escape, options);
    return () => controller.abort();
  }, [expanded]);

  return (
    <div
      className="application-bar"
      role="group"
      aria-label={label}
      ref={bar}
      data-expanded={expanded}
    >
      <div className="application-commands">
        {items.map((action) => (
          <Button
            key={action.label}
            aria-label={action.label}
            title={action.label}
            aria-busy={action.busy}
            disabled={action.disabled}
            onClick={() => {
              setExpanded(false);
              action.onClick();
            }}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d={symbols[action.icon]} />
            </svg>
            {expanded && <span>{action.label}</span>}
          </Button>
        ))}
        <Button
          className="application-more"
          ref={toggle}
          aria-label="更多操作"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          ···
        </Button>
      </div>
      {expanded &&
        more?.map((action) => (
          <Button
            key={action.label}
            disabled={action.disabled}
            onClick={() => {
              toggle.current!.focus();
              setExpanded(false);
              action.onClick();
            }}
          >
            {action.label}
          </Button>
        ))}
    </div>
  );
}
