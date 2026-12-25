import { useContext, useCallback, useRef, type ComponentProps, type ReactNode } from "react";
import { SystemPresentation } from "../system/presentation.ts";
import {
  actionButtons,
  ApplicationBar,
  NavigationActions,
  type PageActions,
} from "./application-bar.tsx";
import { NavBar } from "./nav-bar.tsx";
import { Page } from "./page.tsx";
import { Pivot } from "./pivot.tsx";
import { TabBar, type Tabs } from "./toolbar.tsx";

type AppPageProps<T extends string> = Omit<
  ComponentProps<typeof Page>,
  "navBar" | "footer" | "children" | "contentRef"
> & {
  title: string;
  back: ComponentProps<typeof NavBar>["back"];
  actions?: PageActions;
} & (
    | {
        tabs: Tabs<T> & { appName: string; actionsInTabBar?: boolean };
        footer?: never;
        children: ReactNode | ((value: T) => ReactNode);
      }
    | { tabs?: never; children: ReactNode; footer?: ComponentProps<typeof Page>["footer"] }
  );

// A theme may move tools and tabs, but the Page, its scroll layer and the app body stay mounted.
export function AppPage<T extends string>({
  title,
  children,
  back,
  tabs,
  actions,
  largeTitle,
  footer,
  ...props
}: AppPageProps<T>) {
  const style = useContext(SystemPresentation);
  // Only opt-in panels share scroll history. Virtual lists manage their own anchors.
  const positions = useRef(new Map<T, number>());
  const panel = typeof children === "function" ? tabs!.value : undefined;
  const restore = useCallback(
    (element: HTMLDivElement | null) => {
      if (!element || panel === undefined) {
        return;
      }
      element.scrollTop = positions.current.get(panel) ?? 0;
      const remember = () => positions.current.set(panel, element.scrollTop);
      element.addEventListener("scroll", remember);
      return () => element.removeEventListener("scroll", remember);
    },
    [panel],
  );
  const pivot = style.tabs === "pivot" && tabs;
  const appBar = style.actions === "application" && actions;
  const heading =
    !tabs && style.titles === "large" && (!props.layout || props.layout === "scroll")
      ? title
      : largeTitle;
  const tools = appBar ? (
    <ApplicationBar {...appBar} />
  ) : (
    actions?.toolbar?.render(actionButtons(actions.toolbar.items))
  );
  const tabActions = tabs && !pivot && tabs.actionsInTabBar && actions;
  const bottom =
    tabs && !pivot ? (
      <TabBar {...tabs}>{tabActions && actionButtons(tabActions.items, true)}</TabBar>
    ) : (
      footer
    );
  return (
    <Page
      {...props}
      largeTitle={heading}
      contentRef={panel === undefined ? undefined : restore}
      navBar={
        <>
          <NavBar
            title={pivot ? pivot.appName : title}
            back={back}
            right={
              actions && !tabActions && !appBar && actions.items.length > 0 ? (
                <NavigationActions {...actions} />
              ) : undefined
            }
          />
          {pivot && (
            <Pivot
              {...pivot}
              preview={
                typeof children === "function"
                  ? (name) => (
                      <div
                        key={name}
                        className="ios-page-content pivot-preview-body"
                        ref={(node) => {
                          if (node) {
                            node.scrollTop = positions.current.get(name) ?? 0;
                          }
                        }}
                      >
                        {children(name)}
                      </div>
                    )
                  : undefined
              }
            />
          )}
        </>
      }
      footer={
        tools ? (
          <>
            {bottom}
            {tools}
          </>
        ) : (
          bottom
        )
      }
    >
      {typeof children === "function" ? children(tabs!.value) : children}
    </Page>
  );
}
