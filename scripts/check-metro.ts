import assert from "node:assert/strict";
import type { Page } from "playwright";
import { checkScrollBounds } from "./check-page-layout.ts";

type OpenPreview = (page: Page, query: string) => Promise<void>;

async function swipe(page: Page, from: number, to: number) {
  await page.mouse.move(from, 250);
  await page.mouse.down();
  await page.mouse.move(to, 250, { steps: 9 });
  await page.mouse.up();
}

async function checkPivot(page: Page) {
  const bar = page.locator(".application-bar");
  const toggle = bar.getByRole("button", { name: "更多操作" });
  const content = page.locator(".ios-page:has(> .pivot) > .ios-page-content");
  const current = page.locator(".pivot [aria-current]");
  assert.equal(await current.innerText(), "聊天");
  await toggle.tap();
  await bar.getByRole("button", { name: "切换帐号" }).waitFor();
  await checkScrollBounds(content);
  await page.keyboard.press("Escape");
  await bar.locator('.application-more[aria-expanded="false"]').waitFor();
  assert(await toggle.evaluate((button) => button.matches(":focus")));
  await swipe(page, 275, 35);
  await page.locator(".wechat-search input").waitFor();
  assert.equal(await current.innerText(), "通讯录");
  await current.press("ArrowLeft");
  await current.filter({ hasText: "聊天" }).waitFor();
  await page.locator(".wechat-row--conversation").first().tap();
  const composer = page.locator(".wechat-composer textarea");
  await composer.waitFor();
  await page.locator(".navigation-stack--push").waitFor({ state: "detached" });
  await composer.fill("留在聊天里的草稿");
  await composer.blur();
  await swipe(page, 4, 246);
  await composer.waitFor({ state: "detached" });
  await page.locator(".wechat-row--conversation").first().tap();
  assert.equal(await composer.inputValue(), "留在聊天里的草稿");
}

async function checkStart(page: Page, open: OpenPreview) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await open(page, "wechat-test=long&diary-test=demo");
  const wechat = page.locator('.metro-tile[data-app="wechat"]');
  await wechat.locator(".metro-preview").waitFor();
  assert.match(await wechat.innerText(), /小蓝/);
  assert.match(await page.locator('.metro-tile[data-app="diary"]').innerText(), /小红/);
  assert.equal(await page.locator(".home-dock").count(), 0);
  await page.mouse.move(110, 95);
  await page.mouse.down();
  await button("移动微信").waitFor();
  await page.mouse.move(110, 246, { steps: 7 });
  await page.mouse.up();
  assert.equal(await wechat.evaluate((el) => el.parentElement!.style.getPropertyValue("--y")), "2");
  await button("完成").tap();
  await wechat.press("F2");
  await button("中").tap();
  await button("紫罗兰").tap();
  await button("动态").tap();
  await wechat.press("ArrowRight");
  await wechat.press("Escape");
  await page.locator(".metro-start[data-edit=false]").waitFor();
  assert.equal(await wechat.locator(".metro-preview").count(), 0);
  await open(page, "wechat-test=long&diary-test=demo");
  await page.locator(".metro-start").waitFor();
  const saved = await wechat.evaluate((el) => {
    const slot = el.parentElement!;
    return [
      slot.dataset.size,
      slot.style.getPropertyValue("--x"),
      slot.style.getPropertyValue("--tile-color"),
    ];
  });
  assert.deepEqual(saved, ["medium", "1", "#8b3dff"]);
  await swipe(page, 270, 32);
  await button("字母索引 A").tap();
  await button("W").tap();
  const search = page.getByRole("searchbox", { name: "搜索应用" });
  await search.fill("微信");
  await button("取消固定微信").tap();
  assert.equal(await wechat.count(), 0);
  await button("打开微信").tap();
  await page.locator(".wechat-row--conversation").first().waitFor();
  await button("主屏幕").tap();
  await button("所有应用").tap();
  await search.fill("微信");
  await button("固定到开始屏幕微信").tap();
  await button("返回开始屏幕").tap();
  await button("打开微信").waitFor();
  await button("开始屏幕设置").tap();
  await button("6 列").tap();
  await button("透视壁纸").tap();
  await button("完成").tap();
  await page.locator(".metro-grid[data-wallpaper=true]").waitFor();
  assert.equal(
    await page
      .locator(".metro-start")
      .evaluate((el) => getComputedStyle(el).getPropertyValue("--columns").trim()),
    "6",
  );
}

// Run last: the preview saves appearance and animation choices across navigations.
export async function checkMetro(page: Page, open: OpenPreview) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const radio = (name: string) => page.getByRole("radio", { name, exact: true });
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page, "settings=1");
  await button("外观").tap();
  await radio("Metro").check();
  await page.locator(".appearance-page .ios-page-large-title").waitFor();
  await button("设置").tap();
  await button("性能").tap();
  await page.getByRole("switch", { name: "系统动画" }).check();
  await page.locator('[data-system-animations="on"]').waitFor();
  await checkStart(page, open);
  await open(page, "wechat=1&wechat-test=long");
  await checkPivot(page);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator('[data-system-animations="off"]').waitFor();
  await page.locator(".navigation-stack--push").waitFor({ state: "detached" });
  await page.locator(".ios-nav-back:visible").tap();
  await button("通讯录").tap();
  const search = page.locator(".wechat-search input");
  await search.fill("小蓝");
  await button("主屏幕").tap();
  await button("打开设置").tap();
  await button("外观").tap();
  await radio("iOS 26").check();
  await button("设置").tap();
  await button("主屏幕").tap();
  await button("打开微信").tap();
  assert.equal(await page.locator(".wechat-tabs [aria-current]").innerText(), "通讯录");
  assert.equal(await search.inputValue(), "小蓝");
  assert.equal(await page.locator(".pivot, .application-bar").count(), 0);
}
