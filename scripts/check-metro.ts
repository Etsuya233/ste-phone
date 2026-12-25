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

// Exercise a real Pivot panel as well as the conventional bottom-tab layout.
// A large-title-only override used to leave this menu with bordered fallback rows.
async function checkProfileMenu(page: Page, metro: boolean) {
  const current = page.locator(".pivot [aria-current]");
  if (metro) {
    await current.press("ArrowLeft");
  } else {
    await page.getByRole("button", { name: "我", exact: true }).tap();
  }
  const row = page.getByRole("button", { name: "切换帐号", exact: true });
  await row.waitFor();
  const metrics = await row.evaluate((node) => {
    const group = getComputedStyle(node.parentElement!);
    const title = node.querySelector(".ios-cell-title")!;
    return {
      border: group.borderTopWidth,
      background: group.backgroundColor,
      radius: parseFloat(group.borderRadius),
      font: parseFloat(getComputedStyle(title).fontSize),
      arrow: getComputedStyle(node.querySelector(".ios-cell-chevron")!).display,
      separator: parseFloat(getComputedStyle(node, "::before").left),
      indent: title.getBoundingClientRect().left - node.getBoundingClientRect().left,
      height: node.clientHeight,
    };
  });
  assert.equal(metrics.border, "0px");
  if (!metro) {
    assert(metrics.radius >= 20 && metrics.height >= 44 && metrics.height <= 54);
    assert.notEqual(metrics.arrow, "none");
    assert(Math.abs(metrics.separator - metrics.indent) < 1);
    return;
  }
  assert.equal(metrics.background, "rgba(0, 0, 0, 0)");
  assert.equal(metrics.arrow, "none");
  assert(metrics.font === 18 && metrics.indent === 16);
  await row.scrollIntoViewIfNeeded();
  const rect = (await row.boundingBox())!;
  const y = rect.y + rect.height / 2;
  await page.mouse.move(rect.x + 45, y);
  await page.mouse.down();
  assert(await row.evaluate((node) => node.hasAttribute("data-tilting")));
  await page.mouse.move(rect.x + 75, y, { steps: 3 });
  assert(!(await row.evaluate((node) => node.hasAttribute("data-tilting"))));
  await page.mouse.move(rect.x + 45, y);
  await page.mouse.up();
  await page.locator(".pivot-preview").waitFor({ state: "detached" });
  assert.equal(await current.innerText(), "我");
  await current.press("ArrowRight");
}

async function checkPivot(page: Page) {
  const bar = page.locator(".application-bar");
  const toggle = bar.getByRole("button", { name: "更多操作" });
  const content = page.locator(".ios-page:has(> .pivot) > .ios-page-content");
  const current = page.locator(".pivot [aria-current]");
  assert.equal(await current.innerText(), "聊天");
  await checkProfileMenu(page, true);
  await toggle.tap();
  await bar.getByRole("button", { name: "切换帐号" }).waitFor();
  await checkScrollBounds(content);
  await page.locator("[data-system-back]").tap();
  await bar.locator('.application-more[aria-expanded="false"]').waitFor();
  await toggle.tap();
  await page.keyboard.press("Escape");
  await bar.locator('.application-more[aria-expanded="false"]').waitFor();
  assert(await toggle.evaluate((button) => button.matches(":focus")));
  // 横滑预览必须展示相邻页，且不能被键盘或读屏焦点选中。
  await page.mouse.move(275, 250);
  await page.mouse.down();
  await page.mouse.move(139, 250, { steps: 6 });
  await page.locator(".pivot-preview[inert] .wechat-search input").waitFor();
  assert.equal(await page.getByRole("searchbox", { name: "搜索联系人" }).count(), 0);
  await page.mouse.move(35, 250, { steps: 4 });
  await page.mouse.up();
  await page.locator(".pivot-preview").waitFor({ state: "detached" });
  const search = page.getByRole("searchbox", { name: "搜索联系人" });
  await search.waitFor();
  await page.getByRole("button", { name: "联系人字母索引" }).tap();
  await page.getByRole("button", { name: "X", exact: true }).tap();
  await page.locator('.wechat-contacts [data-initial="X"]:focus').waitFor();
  await search.fill("小蓝");
  await current.press("ArrowRight");
  await current.filter({ hasText: "发现" }).waitFor();
  await current.press("ArrowLeft");
  await search.waitFor();
  assert.equal(await search.inputValue(), "小蓝");
  assert.equal(await current.innerText(), "通讯录");
  await current.press("ArrowLeft");
  await current.filter({ hasText: "聊天" }).waitFor();
  await page.locator(".wechat-row--conversation").first().tap();
  const composer = page.locator(".wechat-composer textarea");
  await composer.waitFor();
  await page.locator(".navigation-stack--push").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "添加附件" }).tap();
  await page.locator(".wechat-composer-panel").waitFor();
  await page.locator("[data-system-back]").tap();
  await page.locator(".wechat-composer-panel").waitFor({ state: "detached" });
  await composer.fill("留在聊天里的草稿");
  await checkLock(page);
  await composer.blur();
  await swipe(page, 4, 246);
  await composer.waitFor({ state: "detached" });
  await page.locator(".wechat-row--conversation").first().tap();
  assert.equal(await composer.inputValue(), "留在聊天里的草稿");
}

async function checkWechatFields(page: Page, open: OpenPreview) {
  await open(page, "wechat=1&phone-context-test=demo");
  await page.getByRole("button", { name: "发起群聊" }).tap();
  const form = page.locator(".ios-page:has(> .ios-page-content .ios-checkbox)");
  await form.getByRole("textbox", { name: "群名" }).fill("读书会");
  await form.getByRole("textbox", { name: "群说明" }).fill("第一行\n第二行");
  const account = form.getByRole("checkbox", { name: /当前帐号/ });
  assert(await account.isChecked());
  assert(await account.isDisabled());
  const create = form.getByRole("button", { name: "创建", exact: true });
  assert(await create.isDisabled());
  const member = form.locator(".ios-checkbox input:enabled").first();
  await member.check();
  assert(await create.isEnabled());
  await member.uncheck();
  assert(await create.isDisabled());
  assert.equal(await form.getByRole("textbox", { name: "群说明" }).inputValue(), "第一行\n第二行");
}

async function openModelConnectionsWithTilt(page: Page) {
  const row = page.getByRole("button", { name: "模型连接", exact: true });
  await page.locator(".app-layer--entering").waitFor({ state: "detached" });
  await row.scrollIntoViewIfNeeded();
  const rect = await row.boundingBox();
  assert(rect);
  const appearance = () =>
    row.evaluate((el) => {
      const css = getComputedStyle(el);
      return [css.backgroundColor, css.color, css.opacity];
    });
  const normal = await appearance();
  await page.mouse.move(rect.x + 16, rect.y + rect.height / 2);
  await page.mouse.down();
  await row.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  assert.deepEqual(await appearance(), normal);
  assert.notEqual(await row.evaluate((el) => getComputedStyle(el).transform), "none");
  await page.mouse.up();
}

async function checkStandardPages(page: Page, open: OpenPreview) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const bar = page.locator(".application-bar:visible");
  await open(page, "settings=1");
  await openModelConnectionsWithTilt(page);
  await button("添加模型连接").tap();
  await bar.getByRole("button", { name: "保存" }).tap();
  await page.getByRole("alert").filter({ hasText: "请填写连接名称" }).waitFor();
  const name = page.getByPlaceholder("连接名称");
  await name.fill("临时草稿");
  const back = page.locator("[data-system-back]");
  await back.tap();
  const discard = page.getByRole("alertdialog");
  await discard.waitFor();
  await back.tap();
  await discard.waitFor({ state: "detached" });
  assert.equal(await name.inputValue(), "临时草稿");
  await page.keyboard.press("Escape");
  await discard.waitFor();
  await button("继续编辑").tap();
  await name.blur();
  await swipe(page, 4, 246);
  await discard.waitFor();
  await button("舍弃修改").tap();
  await name.waitFor({ state: "detached" });

  await open(page, "voice-playground=1");
  const generate = bar.getByRole("button", { name: "生成语音" });
  await generate.waitFor();
  assert(await generate.isDisabled());
  await page.getByRole("textbox", { name: "台词" }).fill("试音");
  assert(await generate.isEnabled());
  assert.equal(await bar.getByRole("button", { name: "设置" }).count(), 1);
  assert.equal(await page.locator(".voice-generate").count(), 0);

  await open(page, "logs=1&logs-test=demo");
  await bar.getByRole("button", { name: "清除全部" }).waitFor();
  await page.locator(".logs-row").first().tap();
  const copy = bar.getByRole("button", { name: "复制" });
  // Do not touch the host clipboard. The second write exercises the persistent failure path.
  await page.evaluate(() => {
    let writes = 0;
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async () => {
          if (writes++) {
            throw new Error("clipboard unavailable");
          }
        },
      },
    });
  });
  await copy.tap();
  const toast = page.locator(".ios-toast");
  await toast.waitFor();
  assert.equal(await toast.textContent(), "已复制");
  await toast.waitFor({ state: "detached" });
  await copy.tap();
  await page.getByRole("alert").filter({ hasText: "clipboard unavailable" }).waitFor();
  await checkScrollBounds(page.locator(".ios-page-content:has(.logs-detail)"));

  await open(page, "data-source=1&data-state=related");
  await bar.getByRole("button", { name: "刷新" }).waitFor();
  const search = page.getByRole("searchbox", { name: "搜索全部资料" });
  await search.fill("no-match-628");
  await page.getByText("没有匹配的资料").waitFor();
  await button("清空搜索").tap();
  assert.equal(await search.inputValue(), "");
  assert(await search.evaluate((input) => input.matches(":focus")));

  await open(page, "notes=1&notes-test=demo");
  await page.locator(".notes-entry").first().waitFor();
  assert.equal(await page.getByRole("heading", { name: "备忘录", exact: true }).count(), 1);
  assert.equal(await button("新建").count(), 1);
  await checkScrollBounds(page.locator(".notes-list-page > .ios-page-content"));
  await page.getByRole("searchbox", { name: "搜索备忘录" }).fill("no-match-628");
  await page.getByText("没有找到备忘录").waitFor();
  await button("清空搜索").tap();
  await page.locator(".notes-entry").first().waitFor();
  await bar.getByRole("button", { name: "新建", exact: true }).tap();
  await button("完成").waitFor();
  await bar.getByRole("button", { name: "插入图片" }).waitFor();
  await bar.getByRole("button", { name: "AI 写作" }).waitFor();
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
  await button("开始").tap();
  await search.waitFor();
  assert.equal(await search.inputValue(), "微信");
  await button("固定到开始屏幕微信").tap();
  await page.locator("[data-system-back]").tap();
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

async function checkWallpaper(page: Page) {
  const board = page.locator(".metro-scroll");
  const sample = async (end: boolean) =>
    board.evaluate(async (el, end) => {
      el.scrollTop = end ? el.scrollHeight : 0;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const viewport = el.getBoundingClientRect();
      const tiles = Array.from(el.querySelectorAll(".metro-tile"), (tile) => {
        const image = getComputedStyle(tile, "::before");
        const box = tile.getBoundingClientRect();
        return {
          x: box.left - viewport.left + parseFloat(image.left),
          y: box.top - viewport.top + parseFloat(image.top),
          height: parseFloat(image.height),
          size: image.backgroundSize,
        };
      });
      return { tiles, height: el.clientHeight, scroll: el.scrollTop };
    }, end);
  await page.setViewportSize({ width: 320, height: 440 });
  await page.getByRole("button", { name: "开始屏幕设置" }).tap();
  await page.getByRole("button", { name: "4 列" }).tap();
  await page.getByRole("button", { name: "完成", exact: true }).tap();
  await board.evaluate(async (el) => {
    await Promise.all(
      Array.from(el.querySelectorAll(".metro-slot")).flatMap((slot) =>
        slot.getAnimations().map((animation) => animation.finished),
      ),
    );
  });
  const top = await sample(false);
  const bottom = await sample(true);
  assert(bottom.scroll > 0);
  for (const frame of [top, bottom]) {
    const first = frame.tiles[0]!;
    assert(first.height >= frame.height && first.height < frame.height * 1.2);
    for (const tile of frame.tiles) {
      assert(tile.size.startsWith("cover"));
      assert(Math.abs(tile.x - first.x) < 1 && Math.abs(tile.y - first.y) < 1);
      assert(tile.y < 1 && tile.y + tile.height >= frame.height - 1);
    }
  }
  assert(bottom.tiles[0]!.y < top.tiles[0]!.y);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator('.metro-start[data-motion="false"]').waitFor();
  const fixed = await sample(true);
  assert(Math.abs(fixed.tiles[0]!.y - (await sample(false)).tiles[0]!.y) < 1);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 320, height: 568 });
}

async function checkLock(page: Page) {
  const chat = page.locator(".wechat-composer textarea");
  await page.locator(".device-power").tap();
  await page.locator(".sleeping-screen").tap();
  const lock = page.locator(".lock-screen");
  await lock.waitFor();
  assert.equal(await lock.locator(".status-bar time").count(), 0);
  assert.equal(await lock.locator(".lock-calendar span").count(), 2);
  const clock = await lock.locator(".lock-screen-clock").boundingBox();
  const hint = await lock.locator(".lock-screen-hint").boundingBox();
  assert(clock && hint && clock.y + clock.height < hint.y);
  assert.equal(await page.getByRole("navigation", { name: "系统导航" }).count(), 0);
  await page.mouse.move(110, 330);
  await page.mouse.down();
  await page.mouse.move(110, 304, { steps: 3 });
  await page.mouse.up();
  await page.locator(".phone-screen--locked").waitFor();
  await page.mouse.move(110, 330);
  await page.mouse.down();
  await page.mouse.move(110, 205, { steps: 8 });
  await page.locator(".lock-screen--dragging").waitFor();
  assert((await lock.boundingBox())!.y < -90);
  await page.mouse.up();
  await page.locator(".phone-screen--unlocked").waitFor();
  assert.equal(await chat.inputValue(), "留在聊天里的草稿");
  assert(await chat.evaluate((el) => el.matches(":focus")));
}

async function checkLumiaHold(page: Page) {
  const back = page.locator("[data-system-back]");
  for (const part of [
    back,
    page.locator(".phone-screen > .status-bar"),
    page.locator(".device-bottom"),
  ]) {
    assert.equal(
      await part.evaluate(
        (el) =>
          getComputedStyle(el).userSelect ||
          getComputedStyle(el).getPropertyValue("-webkit-user-select"),
      ),
      "none",
    );
  }
  const box = await back.boundingBox();
  assert(box);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  assert(
    await back.evaluate(
      (el) => !el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })),
    ),
  );
  await page.locator(".expose").waitFor();
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.getSelection()?.toString()), "");
  await page.locator(".expose-preview").first().tap();
  await page.locator(".expose").waitFor({ state: "detached" });
}

async function checkNavigation(page: Page) {
  const back = page.locator("[data-system-back]");
  const radio = (name: string) => page.getByRole("radio", { name, exact: true });
  assert.equal(await page.locator(".ios-nav-back:visible").count(), 0);
  await radio("真实手机").check();
  await page.locator(".device-bottom .metro-keys").waitFor();
  await checkLumiaHold(page);
  assert.equal(await page.locator(".software-home").evaluate((el) => el.clientHeight), 0);
  await radio("iPhone 17").check();
  await page.locator(".software-home .metro-keys").waitFor();
  const island = await page.locator(".device-island").boundingBox();
  const signal = await page.locator(".phone-screen > .status-bar .metro-signal").boundingBox();
  const time = await page.locator(".phone-screen > .status-bar time").boundingBox();
  assert(
    island &&
      signal &&
      time &&
      time.x + time.width <= island.x &&
      signal.x >= island.x + island.width,
  );
  await radio("iOS 6").check();
  await page
    .locator('[data-device="iphone-17"][data-navigation="home-button"] .software-home-button')
    .waitFor();
  await radio("Metro").check();
  assert(await radio("iPhone 17").isChecked());
  await radio("跟随系统风格").check();
  await radio("自动").check();
  await page.locator(".software-home .metro-keys").waitFor();
  await page.getByRole("button", { name: "搜索", exact: true }).tap();
  const search = page.getByRole("searchbox", { name: "搜索应用" });
  await search.waitFor();
  assert(await search.evaluate((el) => el.matches(":focus")));
  await page.getByRole("button", { name: "字母索引 A" }).tap();
  await back.tap();
  await page.locator(".metro-index").waitFor({ state: "detached" });
  await search.fill("设置");
  await page.getByRole("button", { name: "打开设置", exact: true }).tap();
  await page.locator(".appearance-page:visible").waitFor();
  await back.press("Space", { delay: 680 });
  await page.locator(".expose").waitFor();
  await page.locator(".expose-preview").first().tap();
  await page.locator(".expose").waitFor({ state: "detached" });
  await page.locator(".appearance-page:visible").waitFor();
  assert(await radio("跟随系统风格").isChecked(), "打开预览时不能点穿到下方的机型选项");
}

async function checkImmersiveStatus(page: Page, open: OpenPreview) {
  await open(page, "games=poker");
  const lobby = page.locator(".poker-lobby");
  const bar = page.locator(".phone-screen > .status-bar");
  const ink = () => bar.evaluate((n) => getComputedStyle(n).color);
  await lobby.waitFor();
  assert.equal(await ink(), "rgb(255, 255, 255)");
  const title = await lobby.locator(".poker-lobby-brand").boundingBox();
  const actions = await lobby.locator(".poker-lobby-actions").boundingBox();
  assert(title && actions && title.x + title.width <= actions.x);
  await page.getByRole("button", { name: "Agent 记录", exact: true }).tap();
  await page.locator(".agent-overview").waitFor();
  assert.equal(await ink(), "rgb(0, 0, 0)");
  await page.locator("[data-system-back]").tap();
  await lobby.waitFor();
  assert.equal(await ink(), "rgb(255, 255, 255)");
  await page.getByRole("button", { name: "开始", exact: true }).tap();
  await page.locator(".metro-start:visible").waitFor();
  assert.equal(await ink(), "rgb(0, 0, 0)");
}

async function checkSwitcher(page: Page, open: OpenPreview) {
  const back = page.locator("[data-system-back]");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const current = page.locator(".expose-preview[aria-current]");
  const draft = page.locator(".wechat-composer textarea");
  await open(page, "wechat=1&wechat-test=long");
  await page.locator(".wechat-row--conversation").first().tap();
  await draft.fill("切换应用后继续写");
  await button("开始").tap();
  await button("打开设置").tap();
  await page.locator(".app-layer--entering").waitFor({ state: "detached" });
  await back.press("Space", { delay: 680 });
  await button("关闭设置").waitFor();
  assert.equal(await page.locator(".status-bar:visible").count(), 1);
  assert.equal(await page.locator(".expose-close").count(), 1);
  assert.equal(await current.getAttribute("data-expose-app"), "settings");
  await swipe(page, 245, 60);
  await button("关闭微信").waitFor();
  await current.press("ArrowLeft");
  await button("关闭设置").tap();
  await page.locator('.app-layer[data-app="settings"]').waitFor({ state: "detached" });
  await button("关闭微信").waitFor();
  assert(await current.evaluate((node) => node.matches(":focus")));
  await current.press("Enter");
  await page.locator(".app-layer--resuming").waitFor({ state: "detached" });
  assert.equal(await draft.inputValue(), "切换应用后继续写");
  await back.press("Space", { delay: 680 });
  await button("关闭微信").waitFor();
  await page.mouse.move(155, 330);
  await page.mouse.down();
  await page.mouse.move(155, 156, { steps: 8 });
  await page.mouse.up();
  await page.locator(".expose").waitFor({ state: "detached" });
  await button("打开微信").waitFor();
  assert.equal(await draft.count(), 0);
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
  await radio("跟随系统风格").check();
  await page.locator('[data-device="lumia"][data-controls="screen"]').waitFor();
  await checkNavigation(page);
  await radio("浅色").check();
  await checkImmersiveStatus(page, open);
  await open(page, "settings=1");
  await button("外观").tap();
  await radio("深色").check();
  await page.locator("[data-system-back]").tap();
  await button("性能").tap();
  await page.getByRole("switch", { name: "系统动画" }).check();
  await page.locator('[data-system-animations="on"]').waitFor();
  await checkSwitcher(page, open);
  await checkWechatFields(page, open);
  await checkStandardPages(page, open);
  await checkStart(page, open);
  await checkWallpaper(page);
  await open(page, "wechat=1&wechat-test=long");
  await checkPivot(page);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator('[data-system-animations="off"]').waitFor();
  await page.locator(".navigation-stack--push").waitFor({ state: "detached" });
  await page.locator("[data-system-back]").tap();
  await button("通讯录").tap();
  const search = page.locator(".wechat-search input");
  await search.fill("小蓝");
  await button("开始").tap();
  await button("打开设置").tap();
  await button("外观").tap();
  await radio("iOS 26").check();
  await page.locator('[data-device="iphone-17"][data-navigation="gestures"]').waitFor();
  assert.equal(await page.locator(".phone-screen > .status-bar .metro-signal").count(), 0);
  assert.equal(await page.locator('[data-switcher="stack"]').count(), 1);
  await button("设置").tap();
  await button("主屏幕").tap();
  await button("打开微信").tap();
  assert.equal(await page.locator(".wechat-tabs [aria-current]").innerText(), "通讯录");
  assert.equal(await search.inputValue(), "小蓝");
  assert.equal(await page.locator(".pivot, .application-bar").count(), 0);
  await checkProfileMenu(page, false);
}
