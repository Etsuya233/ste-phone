import { useEffect, useState, type ComponentType } from "react";
import { NavBar } from "../foundation/nav-bar.tsx";
import { Page } from "../foundation/page.tsx";
import { Button } from "../foundation/button.tsx";

/** Keep services available at startup. Only fetch the heavy UI on first launch. */
export function deferredApp<Props extends { active: boolean; onHome: () => void }>(
  title: string,
  load: () => Promise<ComponentType<Props>>,
) {
  let loaded: ComponentType<Props> | undefined;
  return function DeferredApp(props: Props) {
    const [App, setApp] = useState(() => (props.active ? loaded : undefined));
    const [failed, setFailed] = useState(false);
    useEffect(() => {
      // Do not start a hidden map or editor when a slow download finishes after Home.
      if (App || failed || !props.active) {
        return;
      }
      if (loaded) {
        setApp(() => loaded);
        return;
      }
      let mounted = true;
      void load().then(
        (component) => {
          loaded = component;
          if (mounted) {
            setApp(() => component);
          }
        },
        (error: unknown) => {
          console.error(`[STE Phone] ${title}加载失败`, error);
          if (mounted) {
            setFailed(true);
          }
        },
      );
      return () => {
        mounted = false;
      };
    }, [App, failed, props.active]);
    if (App) {
      return <App {...props} />;
    }
    return (
      <Page navBar={<NavBar title={title} back={{ label: "主屏幕", onClick: props.onHome }} />}>
        <p className="image-message" role="status">
          {failed ? "加载失败，请检查连接或刷新酒馆。" : `正在打开${title}…`}
        </p>
        {failed && <Button onClick={() => setFailed(false)}>重试</Button>}
      </Page>
    );
  };
}
