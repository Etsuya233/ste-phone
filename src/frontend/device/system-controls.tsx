import { useLayoutEffect } from "react";
import { currentBack } from "../foundation/back-action.ts";
import type { SystemNavigation } from "../system/presentation.ts";
import { useButtonHold } from "./use-button-hold.ts";
import { useHomeControl, type HomeControl } from "./use-home-control.ts";

interface Controls extends Omit<HomeControl, "gestures"> {
  navigation: SystemNavigation["id"];
  onScreen: boolean;
  power(): void;
  onSearch(): void;
}

function useSystemBack({
  workspace,
  sessionKey,
  lockState,
  visible,
  editingHome,
  onHome,
}: Controls) {
  function back() {
    if (!visible || lockState !== "unlocked") {
      return false;
    }
    const scope = workspace.current!;
    if (sessionKey === "expose") {
      onHome();
      return true;
    }
    const action =
      currentBack(scope, "dialog") ?? currentBack(scope, "menu") ?? currentBack(scope, "page");
    if (action) {
      if (!action.disabled) {
        action.onClick();
      }
      return true;
    }
    if (sessionKey === "home" && !editingHome) {
      return false;
    }
    // Exiting pages are inert until their animation ends. Do not skip a page or a draft guard.
    if (!scope.querySelector(".app-layer:not([hidden]) .navigation-entry--beneath")) {
      onHome();
    }
    return true;
  }
  // Native dialog cancellation is only reached when the focused control did not consume Escape.
  useLayoutEffect(() => {
    const panel = workspace.current!.closest("dialog")!;
    const cancel = (event: Event) => {
      if (back()) {
        event.preventDefault();
      }
    };
    panel.addEventListener("cancel", cancel);
    return () => panel.removeEventListener("cancel", cancel);
  });
  return back;
}

function MetroKeys({
  onBack,
  onExpose,
  onSearch,
  onHome,
  visible,
  sessionKey,
  lockState,
}: Controls & { onBack: () => void }) {
  const enabled = visible && lockState === "unlocked";
  const back = useButtonHold({ enabled, sessionKey, onPress: onBack, onHold: onExpose });
  return (
    <nav className="metro-keys" aria-label="系统导航" inert={!enabled} aria-hidden={!enabled}>
      <button
        type="button"
        aria-label="返回"
        aria-description="长按查看后台"
        data-system-back=""
        onMouseDown={(event) => event.preventDefault()}
        {...back}
      >
        <svg viewBox="0 0 28 28" aria-hidden="true">
          <path d="M25 14H4m9-9-9 9 9 9" />
        </svg>
      </button>
      <button type="button" aria-label="开始" onClick={onHome}>
        <svg viewBox="0 0 28 28" aria-hidden="true">
          <path
            fill="currentColor"
            stroke="none"
            d="M2 5.8 11.6 4.5V13H2zM13.2 4.2 26 2.4V13H13.2zM2 14.6h9.6v8.9L2 22.2zM13.2 14.6H26v11l-12.8-1.8z"
          />
        </svg>
      </button>
      <button type="button" aria-label="搜索" onClick={onSearch}>
        <svg viewBox="0 0 28 28" aria-hidden="true">
          <circle cx="16.5" cy="11.5" r="8.4" />
          <path d="m10.5 17.5-8 8" />
        </svg>
      </button>
    </nav>
  );
}

function HomeKey(props: Controls) {
  const gestures = props.navigation === "gestures";
  const home = useHomeControl({ ...props, gestures });
  const label =
    props.lockState === "unlocked"
      ? gestures
        ? "Home，上滑返回主屏幕，上滑停留查看后台；也可单击返回、双击查看后台"
        : "Home，单击返回主屏幕，双击查看后台"
      : gestures
        ? "Home，向上滑动解锁"
        : "Home，短按唤醒，长按解锁";
  return (
    <>
      {!gestures && props.onScreen && (
        <button
          type="button"
          className="software-lock"
          aria-label="锁屏"
          onMouseDown={(event) => event.preventDefault()}
          onClick={props.power}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="5" y="10" width="14" height="11" rx="2" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" />
          </svg>
        </button>
      )}
      <button
        type="button"
        className={props.onScreen ? "software-home-button" : "device-home"}
        aria-label={label}
        {...home}
      >
        {props.onScreen && <span />}
      </button>
    </>
  );
}

const controls = { "home-button": HomeKey, gestures: HomeKey, metro: MetroKeys };
export function SystemControls(props: Controls) {
  const back = useSystemBack(props);
  const Keys = controls[props.navigation];
  return <Keys {...props} onBack={back} />;
}
