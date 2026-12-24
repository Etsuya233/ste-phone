import { useEffect, useState, type ReactNode, type Ref } from "react";
import { SafeArea } from "./safe-area.tsx";

// 用布局尺寸避开机身缩放。只改变滚动层的留白，底栏本身始终按内容排版。
function observeFooter(footer: HTMLElement) {
  const page = footer.parentElement!;
  const reserve = (height: number) => {
    page.style.setProperty("--page-footer-height", `${height}px`);
  };
  reserve(footer.offsetHeight);
  let frame = 0;
  const observer = new ResizeObserver(([entry]) => {
    const { blockSize, inlineSize } = entry!.borderBoxSize[0]!;
    // 导航栈隐藏页面时保留上次高度，避免丢失滚动位置。
    if (inlineSize > 0) {
      // 下一帧更新同级滚动区，避免在本次尺寸通知中再次触发它的观察器。
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => reserve(blockSize));
    }
  });
  observer.observe(footer, { box: "border-box" });
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    page.style.removeProperty("--page-footer-height");
  };
}

export function Page({
  children,
  contentRef,
  toast,
  navBar,
  largeTitle,
  titleAccessory,
  footer,
  footerLayout = "attached",
  layout = "scroll",
  className = "",
  appearance = "surface",
  lightStatusBar = false,
  inert = false,
}: {
  children: ReactNode;
  contentRef?: Ref<HTMLDivElement>;
  toast?: { message: string };
  navBar?: ReactNode;
  largeTitle?: string;
  titleAccessory?: ReactNode;
  footer?: ReactNode;
  footerLayout?: "attached" | "floating";
  layout?: "scroll" | "viewport" | "immersive";
  className?: string;
  appearance?: "surface" | "wallpaper";
  lightStatusBar?: boolean;
  inert?: boolean;
}) {
  const heading = largeTitle ? <h1 className="ios-page-large-title">{largeTitle}</h1> : null;
  return (
    <section
      inert={inert}
      data-light-status={lightStatusBar || undefined}
      className={`ios-page ios-page--${appearance} ios-page--${layout} ${navBar ? "ios-page--nav" : ""} ${largeTitle ? "ios-page--large-title" : ""} ${className}`}
    >
      {navBar}
      <div className="ios-page-content" ref={contentRef}>
        {titleAccessory ? (
          <div className="ios-page-heading">
            {heading}
            {titleAccessory}
          </div>
        ) : (
          heading
        )}
        {children}
      </div>
      {toast && <Toast notice={toast} />}
      {footer ? (
        <footer ref={observeFooter} className={`ios-footer ios-footer--${footerLayout}`}>
          {footer}
        </footer>
      ) : null}
      {!footer || footerLayout === "floating" ? <SafeArea /> : null}
    </section>
  );
}

// Keep transient feedback outside the scroller. Identical consecutive messages restart the timer.
function Toast({ notice }: { notice: { message: string } }) {
  const [expired, setExpired] = useState<typeof notice>();
  useEffect(() => {
    const timer = window.setTimeout(() => setExpired(notice), 2000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return expired === notice ? null : (
    <div role="status" className="ios-toast">
      {notice.message}
    </div>
  );
}
