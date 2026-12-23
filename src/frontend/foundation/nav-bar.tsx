import { useContext } from "react";
import { SystemPresentation } from "../system/presentation.ts";
import { backAction, type BackAction } from "./back-action.ts";
import type { ReactNode } from "react";
import { Button } from "./button.tsx";
import { Icon } from "./icon.tsx";
/** Related actions share one material surface, with independent buttons and focus. */
export function NavBarActionGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ios-nav-actions" role="group" aria-label={label}>
      {children}
    </div>
  );
}

export function NavBar({
  title,
  center,
  back,
  right,
}: {
  title?: string;
  center?: ReactNode;
  back?: BackAction & { label: string };
  right?: ReactNode;
}) {
  const { navigation } = useContext(SystemPresentation);
  return (
    <header className="ios-nav" ref={backAction(back)}>
      <div className="ios-nav-side">
        {back && !navigation.systemBack ? (
          <Button
            className="ios-nav-back"
            aria-label={back.label}
            onClick={back.onClick}
            disabled={back.disabled}
          >
            <Icon>
              <svg viewBox="0 0 12 22">
                <path d="m10 2-8 9 8 9" />
              </svg>
            </Icon>
            <Icon className="ios-nav-back-arrow">
              <svg viewBox="0 0 24 24">
                <path d="M20 12H4m7-7-7 7 7 7" />
              </svg>
            </Icon>
            <span className="ios-nav-back-label">{back.label}</span>
          </Button>
        ) : null}
      </div>
      {center ??
        (title === undefined ? <div aria-hidden="true" /> : <h1 title={title}>{title}</h1>)}
      <div className="ios-nav-side ios-nav-side--right">{right}</div>
    </header>
  );
}
