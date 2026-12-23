import { useContext, type ComponentProps } from "react";
import { SystemPresentation } from "../system/presentation.ts";
import { ApplicationBar, NavigationActions, type PageActions } from "./application-bar.tsx";
import { NavBar } from "./nav-bar.tsx";
import { Page } from "./page.tsx";
import { Pivot } from "./pivot.tsx";
import { TabBar, type Tabs } from "./toolbar.tsx";

type AppPageProps<T extends string> = Omit<ComponentProps<typeof Page>, "navBar" | "footer"> & {
  title: string;
  back: ComponentProps<typeof NavBar>["back"];
  actions?: PageActions;
} & (
    | { tabs: Tabs<T> & { appName: string }; footer?: never }
    | { tabs?: never; footer?: ComponentProps<typeof Page>["footer"] }
  );

// A theme may move tools and tabs, but the Page, its scroll layer and the app body stay mounted.
export function AppPage<T extends string>({
  title,
  back,
  tabs,
  actions,
  largeTitle,
  footer,
  ...props
}: AppPageProps<T>) {
  const style = useContext(SystemPresentation);
  const pivot = style.tabs === "pivot" && tabs;
  const appBar = style.actions === "application" && actions;
  const heading =
    !tabs && style.titles === "large" && (!props.layout || props.layout === "scroll")
      ? title
      : largeTitle;
  const bottom = tabs && !pivot ? <TabBar {...tabs} /> : footer;
  return (
    <Page
      {...props}
      largeTitle={heading}
      navBar={
        <>
          <NavBar
            title={pivot ? pivot.appName : title}
            back={back}
            right={actions && !appBar ? <NavigationActions {...actions} /> : undefined}
          />
          {pivot && <Pivot {...pivot} />}
        </>
      }
      footer={
        appBar ? (
          <>
            {bottom}
            <ApplicationBar {...appBar} />
          </>
        ) : (
          bottom
        )
      }
    />
  );
}
