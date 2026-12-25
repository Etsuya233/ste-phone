import { backAction, outsideBackLayer } from "./back-action.ts";
import { SystemPresentation } from "../system/presentation.ts";
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icon.tsx";
import { Button } from "./button.tsx";
import { NavBarActionGroup } from "./nav-bar.tsx";

const symbols = {
  image: "M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15 8a1 1 0 1 0 2 0 1 1 0 1 0-2 0",
  chat: "M3 4h18v13H10l-6 4v-4H3zM7 9h10M7 12h7",
  code: "M7 6l-6 6 6 6M17 6l6 6-6 6M14 3l-4 18",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v6l4 2",
  play: "M6 4l13 8-13 8z",
  stop: "M5 5h14v14H5z",
  send: "M2 3l20 9-20 9 3-9zM5 12h17",
  copy: "M9 9h11v12H9zM15 6V3H4v12h2",
  clear: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  sparkle: "M10 3l2.5 6.5L19 12l-6.5 2.5L10 21l-2.5-6.5L1 12l6.5-2.5zM19 2v6m-3-3h6",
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

export type PageAction = {
  label: string;
  icon: keyof typeof symbols;
  disabled?: boolean;
  busy?: boolean;
  expanded?: boolean;
  // Compact navigation bars can use the app's own glyph or short label.
  navContent?: ReactNode;
  leading?: ReactNode;
  navIcon?: boolean;
  variant?: "filled" | "plain" | "danger";
  className?: string;
} & ({ onClick(): void; form?: never } | { form: string; onClick?: never });

export interface PageActions {
  label: string;
  items: readonly PageAction[];
  // Metro merges toolbar commands with navigation actions in a single bottom bar.
  toolbar?: { items: readonly PageAction[]; render(buttons: ReactNode): ReactNode };
  more?: readonly { label: string; disabled?: boolean; onClick(): void }[];
}

export function ActionToolbar({
  label,
  items,
  children,
}: {
  label: string;
  items: readonly PageAction[];
  children: (buttons: ReactNode[]) => ReactNode;
}) {
  const style = useContext(SystemPresentation);
  return style.actions === "application" ? (
    <ApplicationBar label={label} items={items} />
  ) : (
    children(actionButtons(items))
  );
}

export function actionButtons(items: readonly PageAction[], tabBar = false) {
  return items.map((action) => (
    <Button
      key={action.label}
      aria-label={action.label}
      title={action.navIcon ? action.label : undefined}
      className={action.className}
      variant={action.variant}
      aria-busy={action.busy}
      aria-expanded={action.expanded}
      disabled={action.disabled}
      type={action.form ? "submit" : "button"}
      form={action.form}
      onClick={action.onClick}
    >
      {tabBar ? (
        <>
          <Icon className="ios-tab-icon">
            <svg viewBox="0 0 24 24">
              <path fill="none" stroke="currentColor" strokeWidth="2" d={symbols[action.icon]} />
            </svg>
          </Icon>
          <span>{action.label}</span>
        </>
      ) : action.navIcon ? (
        <Icon>
          <svg viewBox="0 0 24 24">
            <path d={symbols[action.icon]} />
          </svg>
        </Icon>
      ) : (
        <>
          {action.leading}
          {action.navContent ?? action.label}
        </>
      )}
    </Button>
  ));
}

export function NavigationActions({ label, items }: PageActions) {
  const buttons = actionButtons(items);
  return items.length > 1 ? (
    <NavBarActionGroup label={label}>{buttons}</NavBarActionGroup>
  ) : (
    buttons
  );
}

export function ApplicationBar({ label, items, toolbar, more }: PageActions) {
  const commands = toolbar ? [...toolbar.items, ...items] : items;
  const [expanded, setExpanded] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  function collapse() {
    setExpanded(false);
    toggle.current!.focus();
  }
  useEffect(() => {
    if (!expanded) {
      return;
    }
    const element = bar.current!;
    const closeOutside = (event: Event) => {
      if (outsideBackLayer(event, element)) {
        setExpanded(false);
      }
    };
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    const root = element.closest<HTMLElement>(".phone-panel")!;
    root.addEventListener("pointerdown", closeOutside, options);
    root.addEventListener("focusin", closeOutside, options);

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
      <div
        ref={backAction(expanded ? { onClick: collapse } : undefined, "menu")}
        className="application-commands"
      >
        {commands.map((action) => (
          <Button
            key={action.label}
            aria-label={action.label}
            title={action.label}
            aria-busy={action.busy}
            aria-expanded={action.expanded}
            disabled={action.disabled}
            type={action.form ? "submit" : "button"}
            form={action.form}
            onClick={() => {
              setExpanded(false);
              action.onClick?.();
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
