import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";

// 只看 backdrop-filter 会漏掉滚动视口被应用自己的 CSS 裁短的情况。
export async function checkScrollBounds(content: Locator) {
  const result = await content.evaluate((node) => {
    const page = node.parentElement!;
    const nav = page.querySelector<HTMLElement>(".ios-nav")!;
    const footer = page.querySelector<HTMLElement>(
      ":scope > .ios-footer, :scope > .ios-safe-area",
    )!;
    const style = getComputedStyle(node);
    const bottom = page.clientHeight - footer.offsetTop;
    return {
      fullHeight:
        node instanceof HTMLElement &&
        node.offsetTop === 0 &&
        node.offsetHeight === page.clientHeight,
      firstRow: parseFloat(style.paddingTop) >= nav.offsetHeight,
      lastRow: parseFloat(style.paddingBottom) >= bottom,
      focus:
        parseFloat(style.scrollPaddingTop) >= nav.offsetHeight &&
        parseFloat(style.scrollPaddingBottom) >= bottom,
    };
  });
  assert.deepEqual(
    result,
    { fullHeight: true, firstRow: true, lastRow: true, focus: true },
    content.toString(),
  );
}

export async function checkOverlayBars(
  page: Page,
  open: (page: Page, query: string) => Promise<void>,
) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await open(page, "settings=1");
  await button("外观").click();
  await page.getByRole("radio", { name: "iPhone 17" }).check();
  await page.getByRole("radio", { name: "iOS 26" }).check();
  await checkScrollBounds(page.locator(".appearance-page > .ios-page-content"));

  await open(page, "notes=1&notes-test=demo");
  const note = page.locator(".notes-entry-list button").first();
  await note.waitFor();
  await checkScrollBounds(page.locator(".notes-list-page > .ios-page-content"));
  await note.click();
  await checkScrollBounds(page.locator(".notes-edit-page > .ios-page-content"));

  await open(page, "browser=1&browser-test=demo");
  await button("新建").click();
  await checkScrollBounds(page.locator(".browser-new-page > .ios-page-content"));

  await open(page, "map=1");
  await page.getByLabel("搜索地图").fill("图书馆");
  await page
    .getByRole("button", { name: /市立图书馆/ })
    .first()
    .click();
  await page.getByRole("heading", { name: "市立图书馆" }).waitFor();
  await button("全屏").click();
  await button("半屏").click();
  await button("查看全图").click();
  assert(
    await page.locator(".map-app").evaluate((app) => {
      const rect = (selector: string) => app.querySelector(selector)!.getBoundingClientRect();
      const canvas = rect(".map-canvas");
      const nav = rect(".ios-nav");
      const panel = rect(".map-agent");
      return (
        canvas.top <= nav.top &&
        canvas.bottom >= panel.bottom &&
        rect(".map-fit").top >= nav.bottom &&
        rect(".ol-zoom").bottom <= panel.top
      );
    }),
    "画布铺满屏幕，缩放和全图按钮留在可见区域",
  );
}
