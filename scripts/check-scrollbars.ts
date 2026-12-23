import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";

// Check the actual drag target. CSS values alone cannot detect an overlapping bar,
// a captured pointer or a thumb drawn entirely under the next layer.
async function dragThumb(content: Locator, position: "start" | "middle" | "end") {
  const page = content.page();
  const { x, y, before, width, track } = await content.evaluate(async (element, position) => {
    const node = element as HTMLElement;
    // Let ResizeObserver publish the footer height, then wait for the list to lay
    // out the target range after repositioning a virtualized page.
    const frame = () => new Promise(requestAnimationFrame);
    await frame();
    await frame();
    const fraction = { start: 0, middle: 0.5, end: 1 }[position];
    node.scrollTop = (node.scrollHeight - node.clientHeight) * fraction;
    await frame();
    await frame();
    const bounds = node.getBoundingClientRect();
    const css = getComputedStyle(node);
    const scale = bounds.width / node.offsetWidth;
    const top = bounds.top + parseFloat(css.paddingTop) * scale;
    const bottom = bounds.bottom - parseFloat(css.paddingBottom) * scale;
    return {
      x: bounds.right - 4 * scale,
      y:
        position === "start"
          ? top + 9 * scale
          : position === "end"
            ? bottom - 9 * scale
            : (top + bottom) / 2 + 8 * scale,
      before: node.scrollTop,
      width:
        node.offsetWidth -
        node.clientWidth -
        parseFloat(css.borderLeftWidth) -
        parseFloat(css.borderRightWidth),
      track: bottom - top,
    };
  }, position);
  assert.equal(width, 8, content.toString());
  const dy = (position === "end" ? -1 : 1) * Math.min(55, track / 4);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + dy, { steps: 7 });
  const dragged = await content.evaluate((node) => node.scrollTop);
  // Reverse while held to distinguish a thumb drag from a click on the track.
  await page.mouse.move(x, y, { steps: 7 });
  await page.mouse.up();
  const returned = await content.evaluate((node) => node.scrollTop);
  assert(
    (dragged - before) * dy > 0 && (dragged - returned) * dy > 0,
    `${content} ${position} drag at ${x},${y}: ${before} -> ${dragged} -> ${returned}`,
  );
}

export async function checkScrollbars(
  page: Page,
  open: (page: Page, query: string) => Promise<void>,
) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const radio = (name: string) => page.getByRole("radio", { name, exact: true });
  await open(page, "logs=1&logs-test=stress");
  const logs = page.locator(".logs-page .ios-page-content:visible");
  await page.locator(".logs-row").first().waitFor();
  await dragThumb(logs, "start");
  await open(page, "settings=1");
  await button("外观").click();
  const appearance = page.locator(".appearance-page .ios-page-content");
  const ink = () =>
    appearance.evaluate((node) => getComputedStyle(node).getPropertyValue("--scrollbar-ink"));
  await radio("Material 3").check();
  const mint = await ink();
  await radio("紫藤紫").check();
  assert.notEqual(await ink(), mint);
  await radio("Metro").check();
  await dragThumb(appearance, "middle");
  await page.locator(".device-power").click();
  await page.locator(".sleeping-screen").click();
  await page.locator(".lock-screen").press("Enter");
  await page.locator(".phone-screen--unlocked").waitFor();
  await checkChat(page, open);
  await button("开始").click();
  await button("搜索").click();
  await dragThumb(page.locator(".metro-list-body"), "start");
  await open(page, "settings=1");
  await button("外观").click();
  await radio("iOS 26").check();
  await open(page, "logs=1&logs-test=stress");
  await page.locator(".logs-row").first().waitFor();
  await dragThumb(logs, "start");
  await dragThumb(logs, "end");
}

async function checkChat(page: Page, open: (page: Page, query: string) => Promise<void>) {
  await open(page, "wechat=1&wechat-test=long");
  await page.setViewportSize({ width: 320, height: 432 });
  const current = page.locator(".pivot [aria-current]");
  await current.press("ArrowLeft");
  await page.getByRole("button", { name: "我", exact: true }).click();
  await dragThumb(page.locator(".ios-page:has(> .pivot) > .ios-page-content"), "start");
  await current.press("ArrowRight");
  await page.setViewportSize({ width: 384, height: 640 });
  await page.locator(".wechat-row--conversation").first().click();
  const chat = page.locator(".wechat-chat .ios-page-content");
  const input = page.locator(".wechat-composer textarea");
  await input.waitFor();
  await dragThumb(chat, "end");
  const footer = page.locator(".wechat-chat .ios-footer");
  const height = await footer.evaluate((el) => el.clientHeight);
  await input.fill("多行草稿\n".repeat(12));
  await input.blur();
  const before = await chat.evaluate((node) => node.scrollTop);
  await dragThumb(input, "middle");
  assert.equal(await chat.evaluate((node) => node.scrollTop), before);
  assert((await footer.evaluate((el) => el.clientHeight)) > height);
  await dragThumb(chat, "end");
  await page.getByRole("button", { name: "添加附件" }).click();
  await page.locator(".wechat-composer-panel").waitFor();
  await dragThumb(chat, "end");
}
