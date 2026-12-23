import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";

// 只看 backdrop-filter 会漏掉滚动视口被应用自己的 CSS 裁短的情况。
export async function checkScrollBounds(content: Locator) {
  const result = await content.evaluate(async (node) => {
    // 等待 ResizeObserver 和依赖内容尺寸的滚动定位生效。
    for (let frame = 0; frame < 3; frame++) {
      await new Promise(requestAnimationFrame);
    }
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
      lastRow: parseFloat(style.paddingBottom) >= bottom - 1,
      focus:
        parseFloat(style.scrollPaddingTop) >= nav.offsetHeight &&
        Math.abs(parseFloat(style.scrollPaddingBottom) - bottom) <= 1,
    };
  });
  assert.deepEqual(
    result,
    { fullHeight: true, firstRow: true, lastRow: true, focus: true },
    content.toString(),
  );
}

// 空隙必须透给内容层，只有真实操作组接收点击。
async function checkFloatingTools(toolbar: Locator) {
  const result = await toolbar.evaluate((bar) => {
    const [left, right] = Array.from(bar.children, (child) => child.getBoundingClientRect());
    const group = bar.querySelector('[role="group"]')!;
    const style = getComputedStyle(bar);
    return {
      transparent:
        style.backgroundColor === "rgba(0, 0, 0, 0)" &&
        style.boxShadow === "none" &&
        style.backdropFilter === "none",
      separated: left!.right < right!.left && left!.bottom > right!.top,
      scrollableGap: style.pointerEvents === "none",
      interactive:
        getComputedStyle(group).pointerEvents === "auto" &&
        getComputedStyle(group).backdropFilter !== "none",
    };
  });
  assert.deepEqual(
    result,
    { transparent: true, separated: true, scrollableGap: true, interactive: true },
    toolbar.toString(),
  );
}

type OpenPreview = (page: Page, query: string) => Promise<void>;

export async function checkPokerChat(page: Page, open: OpenPreview) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 844, height: 390 });
  await open(page, "games=poker&games-test=fast");
  await button("选择扑克模型 API").tap();
  await page
    .getByRole("dialog", { name: "扑克 API" })
    .getByRole("button", { name: /^游戏模拟/ })
    .tap();
  await button("房规设置").tap();
  await page.getByRole("radio", { name: "逆时针出牌" }).check();
  await page.locator(".ios-nav-back:visible").tap();
  await page.getByRole("button", { name: /洗牌开局/ }).tap();
  await page.locator('.poker-board [data-clockwise="false"]').waitFor();
  await button("牌桌记录与聊天").tap();
  const input = page.getByRole("textbox", { name: "发言" });
  await input.fill("这手准备怎么出？");

  // 模拟横屏软键盘压缩可见视口。控件被 Home 栏遮住时仍有布局尺寸，需要实际点按。
  await page.setViewportSize({ width: 844, height: 190 });
  await input.tap();
  await button("发送").tap();
  await page.getByRole("log").getByText("这手准备怎么出？", { exact: true }).waitFor();
  assert.equal(await input.inputValue(), "");
  await page.setViewportSize({ width: 844, height: 390 });
  await button("收起侧栏").tap();
  await page.locator(".poker-hand").waitFor();
  // 牌桌横幅只展示其他座位的发言。点击后定位到同一条记录。
  await page.locator(".poker-speech-body").tap();
  const focused = page.locator('.poker-log-say[data-focus="true"][data-own="false"] p');
  await focused.waitFor();
  assert.match(await focused.innerText(), /\S/);
  await page.getByRole("tab", { name: "出牌" }).tap();
  assert.equal(await page.locator(".poker-log-say").count(), 0);
  await button("收起侧栏").tap();

  // 隐藏手机和返回大厅都要保留运行状态，只有显式暂停后才需要点继续。
  await page.locator(".phone-close").tap();
  await page.locator('.phone-launcher[aria-expanded="false"]').tap();
  await button("暂停整桌").waitFor();
  await button("大厅").tap();
  await button("暂停").tap();
  await page.locator(".poker-resume-main").tap();
  await button("继续").waitFor();
}

async function checkComposer(page: Page, open: OpenPreview) {
  await open(page, "wechat=1&wechat-test=long");
  await page.getByText("小蓝", { exact: true }).first().click();
  const content = page.locator(".wechat-chat > .ios-page-content");
  const draft = page.locator(".wechat-composer textarea");
  const toggle = page.getByRole("button", { name: "添加附件" });
  await content.locator(".wechat-timeline-row").last().waitFor({ state: "attached" });
  const checkEnd = async () => {
    await checkScrollBounds(content);
    return content.evaluate((node) => {
      const end = node.scrollHeight - node.clientHeight - node.scrollTop;
      if (Math.abs(end) > 1) {
        throw new Error("输入栏高度变化后末条消息未保持可见");
      }
      return parseFloat(getComputedStyle(node).paddingBottom);
    });
  };
  const initial = await checkEnd();
  await draft.fill("第一行\n第二行\n第三行\n第四行");
  const expanded = await checkEnd();
  assert(expanded > initial);
  await toggle.click();
  assert((await checkEnd()) > expanded);
  await toggle.click();
  await draft.fill("");
  assert.equal(await checkEnd(), initial);
}

async function checkPlayer(page: Page, open: OpenPreview) {
  // 通过预览入口配置模拟语音服务。
  await open(page, "voice-playground=1");
  await open(page, "diary=1&diary-test=demo&data-state=related");
  const pager = page.locator(".diary-book-pager");
  assert.equal(
    await pager.evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgba(0, 0, 0, 0)",
  );
  await page.locator(".diary-book-open[aria-current]").click();
  await page.locator(".diary-entry-list button").first().click();
  const content = page
    .locator(".diary-page > .ios-page-content")
    .filter({ has: page.locator(".diary-reader") });
  await checkScrollBounds(content);
  await page.locator(".diary-more").click();
  await page.getByText("朗读", { exact: true }).click();
  const stop = page.getByRole("button", { name: "结束朗读" });
  await stop.waitFor();
  await checkScrollBounds(content);
  await stop.click();
  await page.locator(".diary-playback").waitFor({ state: "detached" });
  await checkScrollBounds(content);
}

export async function checkOverlayBars(page: Page, open: OpenPreview) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await open(page, "settings=1");
  await button("外观").click();
  await page.getByRole("radio", { name: "iPhone 17" }).check();
  await page.getByRole("radio", { name: "iOS 26" }).check();
  await checkScrollBounds(page.locator(".appearance-page > .ios-page-content"));

  await checkComposer(page, open);
  await checkPlayer(page, open);

  await open(page, "notes=1&notes-test=demo");
  const note = page.locator(".notes-entry-list button").first();
  await note.waitFor();
  await checkScrollBounds(page.locator(".notes-list-page > .ios-page-content"));
  await checkFloatingTools(page.locator(".notes-list-footer"));
  await note.click();
  await checkScrollBounds(page.locator(".notes-edit-page > .ios-page-content"));

  await checkFloatingTools(page.locator(".notes-edit-footer"));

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
