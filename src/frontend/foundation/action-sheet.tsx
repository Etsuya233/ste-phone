import { useLayoutEffect, useRef } from "react";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";

const FOCUSABLE =
  "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]";

export interface ActionSheetAnchor {
  readonly element: HTMLElement;
  readonly trigger: HTMLElement;
  readonly clientY?: number;
}

export interface ActionSheetAction {
  readonly label: string;
  readonly onClick: () => void;
  readonly destructive?: boolean;
  readonly disabled?: boolean;
}

export function ActionSheet({
  actions,
  active,
  label = "操作菜单",
  cancelLabel = "取消",
  control,
  onDismiss,
  description,
  anchor,
  disclosureLabel,
  returnFocus = anchor?.trigger,
}: {
  anchor?: ActionSheetAnchor;
  disclosureLabel?: string;
  returnFocus?: HTMLElement;
  actions: readonly ActionSheetAction[];
  active: boolean;
  label?: string;
  cancelLabel?: string;
  control?: ReactNode;
  onDismiss: () => void;
  description?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!active) {
      return;
    }
    const element = panel.current!;
    const root = element.getRootNode() as ShadowRoot;
    const previous = returnFocus ?? (root.activeElement as HTMLElement | null);
    return () => {
      if (!element.contains(root.activeElement)) {
        return;
      }
      // The underlying Page becomes interactive in the same React commit that removes the sheet.
      queueMicrotask(() => {
        if (previous?.isConnected && !previous.closest("[hidden], [inert], :disabled")) {
          previous.focus({ preventScroll: true });
        }
      });
    };
  }, [active, returnFocus]);
  useLayoutEffect(() => {
    if (active && anchor) {
      return positionSheet(panel.current!, anchor);
    }
  }, [active, anchor]);
  useLayoutEffect(() => {
    if (active) {
      panel.current!.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    }
  }, [active]);

  function choose(action: ActionSheetAction) {
    onDismiss();
    action.onClick();
  }
  function handleBackdrop(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) {
      onDismiss();
    }
  }
  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onDismiss();
      return;
    }
    if (event.key !== "Tab") {
      return;
    }
    const focusable = [...panel.current!.querySelectorAll<HTMLElement>(FOCUSABLE + ", summary")];
    const first = focusable[0]!;
    const last = focusable.at(-1)!;
    const focused = (panel.current!.getRootNode() as ShadowRoot).activeElement;
    if (event.shiftKey && focused === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && focused === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // Keep the sheet in the App's coordinate space so device scaling and Expose remain intact.
  return (
    <div
      className={anchor ? "ios-popover-layer" : "ios-action-sheet-layer"}
      onClick={handleBackdrop}
      onKeyDown={handleKey}
    >
      <div
        ref={panel}
        className={anchor ? "ios-popover" : "ios-action-sheet"}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        {anchor ? (
          <details className="ios-popover-details">
            <summary>{disclosureLabel}</summary>
            <p>{description}</p>
          </details>
        ) : description ? (
          <p className="ios-action-sheet-description">{description}</p>
        ) : null}
        {control ? (
          <div className="ios-action-sheet-group ios-action-sheet-control">{control}</div>
        ) : null}
        <div className={anchor ? "ios-popover-actions" : "ios-action-sheet-group"}>
          {actions.map((action) => (
            <button
              type="button"
              key={action.label}
              className={`ios-action-sheet-action${action.destructive ? " ios-action-sheet-action--destructive" : ""}`}
              disabled={action.disabled}
              onClick={() => choose(action)}
            >
              {action.label}
            </button>
          ))}
        </div>
        <div className={anchor ? "ios-popover-cancel" : "ios-action-sheet-group"}>
          <button
            type="button"
            className="ios-action-sheet-action ios-action-sheet-action--cancel"
            onClick={onDismiss}
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// Measure in the phone's logical pixels, including when the host scales its dialog.
// For a message taller than the visible area, keep the pressed line uncovered.
function positionSheet(panel: HTMLElement, anchor: ActionSheetAnchor) {
  const layer = panel.parentElement!;
  const gap = 8;
  function place() {
    const bounds = layer.getBoundingClientRect();
    if (!bounds.height) {
      return;
    }
    const scale = bounds.height / layer.clientHeight;
    const target = anchor.element.getBoundingClientRect();
    const top = (target.top - bounds.top) / scale;
    const bottom = (target.bottom - bounds.top) / scale;
    const center = (target.left + target.width / 2 - bounds.left) / scale;
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const maxTop = layer.clientHeight - height - gap;
    let y = top - gap - height;
    if (y < gap) {
      y = bottom + gap;
      if (y > maxTop) {
        const pressed = anchor.clientY === undefined ? top : (anchor.clientY - bounds.top) / scale;
        y = pressed < layer.clientHeight / 2 ? maxTop : gap;
      }
    }
    panel.style.top = Math.max(gap, Math.min(y, maxTop)) + "px";
    panel.style.left =
      Math.max(gap, Math.min(center - width / 2, layer.clientWidth - width - gap)) + "px";
  }
  place();
  const observer = new ResizeObserver(place);
  observer.observe(panel);
  observer.observe(layer);
  observer.observe(anchor.element);
  return () => observer.disconnect();
}
