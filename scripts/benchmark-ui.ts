import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { build, type Plugin } from "esbuild";
import { chromium, webkit, type Page, type Route } from "playwright";
import ts from "typescript";
import { previewMessageCounts } from "../docs/ui/preview-wechat-long.ts";
import { createBuildOptions, PACKAGE_ROOT } from "./build-lib.ts";
import { checkScrollbars } from "./check-scrollbars.ts";
import { checkMetro } from "./check-metro.ts";
import { checkWechatMoments } from "./check-wechat-moments.ts";
import { checkProtectedActions } from "./check-protected-actions.ts";
import { checkOverlayBars, checkPokerChat, checkScrollBounds } from "./check-page-layout.ts";
import { checkFoundationThemes, checkUtilityApps } from "./check-utility-apps.ts";

// Count function calls in the preview bundle only. No instrumentation ships to ST.
const countBubbles: Plugin = {
  name: "count-bubble-renders",
  setup(builder) {
    builder.onLoad({ filter: /wechat-message-bubble\.tsx$/ }, ({ path }) => {
      const text = readFileSync(path, "utf8");
      const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest);
      const component = source.statements.find(
        (node) => ts.isFunctionDeclaration(node) && node.name?.text === "WechatMessageBubble",
      );
      assert(component && ts.isFunctionDeclaration(component) && component.body);
      const start = component.body.getStart(source) + 1;
      return {
        loader: "tsx",
        contents:
          text.slice(0, start) +
          'performance.mark("bubble-render", { detail: index });' +
          text.slice(start),
      };
    });
  },
};

async function buildPreview() {
  const { outputFiles } = await build({
    ...createBuildOptions(false),
    entryPoints: { index: "docs/ui/frontend-preview.tsx", style: "src/frontend/theme.css" },
    plugins: [countBubbles],
    logLevel: "error",
  });
  const files = new Map(outputFiles.map((file) => ["/" + path.basename(file.path), file.contents]));
  return (route: Route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://localhost") {
      return route.abort();
    }
    if (url.pathname === "/") {
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body><script type="module" src="/index.js"></script>',
      });
    }
    if (url.pathname === "/sqlite3.wasm") {
      return route.fulfill({
        contentType: "application/wasm",
        path: path.join(PACKAGE_ROOT, "node_modules/@sqlite.org/sqlite-wasm/dist/sqlite3.wasm"),
      });
    }
    const file = files.get(url.pathname);
    assert(file, url.pathname);
    return route.fulfill({
      contentType: url.pathname.endsWith(".css") ? "text/css" : "text/javascript",
      body: Buffer.from(file),
    });
  };
}

async function open(page: Page, query: string) {
  await page.goto("http://localhost/?responsive=1&" + query);
  await page.locator(".phone-launcher").click();
  // 独立预览的外观面板与设置页有同名按钮，验收只操作手机本身。
  await page
    .locator(".preview-appearance")
    .evaluateAll((nodes) => nodes.forEach((node) => node.setAttribute("hidden", "")));
}

async function checkDisplayModes(page: Page) {
  await open(page, "settings=1");
  await page.getByRole("button", { name: "外观", exact: true }).click();
  const radio = (name: string) => page.getByRole("radio", { name, exact: true });
  const panel = page.locator(".phone-panel");
  const frame = page.locator(".device-top");
  const backdrop = () => panel.evaluate((el) => getComputedStyle(el, "::backdrop").backdropFilter);
  assert(await radio("自动").isChecked());
  await frame.waitFor({ state: "hidden" });
  assert.equal(await backdrop(), "none");
  await radio("真实手机").click();
  await frame.waitFor({ state: "visible" });
  assert.equal(await backdrop(), "blur(5px)");
  const bounds = await panel.boundingBox();
  assert(bounds && bounds.x > 0 && bounds.y > 0);
  await page.setViewportSize({ width: 481, height: 900 });
  await radio("全屏").click();
  await frame.waitFor({ state: "hidden" });
  assert.deepEqual(await panel.boundingBox(), { x: 0, y: 0, width: 481, height: 900 });
  await radio("自动").click();
  await frame.waitFor({ state: "visible" });
  await page.setViewportSize({ width: 480, height: 900 });
  await frame.waitFor({ state: "hidden" });
  assert(await radio("自动").isChecked());
  await page.locator(".phone-close").click();
  await page.locator('.phone-launcher[aria-expanded="false"]').waitFor();
  const closedStyle = await panel.getAttribute("style");
  await page.setViewportSize({ width: 720, height: 540 });
  await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  assert.equal(await panel.getAttribute("style"), closedStyle, "关窗后无需调整机身尺寸");
  await page.locator(".phone-launcher").click();
  await frame.waitFor({ state: "visible" });
  assert(await radio("自动").isChecked());
  const reopened = await panel.boundingBox();
  assert(reopened && reopened.y > 0 && reopened.y + reopened.height < 540);
}

async function checkTyping(page: Page, mode: keyof typeof previewMessageCounts) {
  const count = previewMessageCounts[mode];
  await open(page, "wechat=1&wechat-test=" + mode);
  await page.getByText("小蓝", { exact: true }).first().click();
  const draft = page.locator(".wechat-composer textarea");
  const last = page.getByRole("button", { name: `消息 ${count} 操作`, exact: true });
  await last.waitFor({ state: "attached" });
  await draft.evaluate((input) => {
    performance.clearMarks("bubble-render");
    input.focus();
  });
  await page.keyboard.type("abcdefghij", { delay: 25 });
  assert.equal(await draft.inputValue(), "abcdefghij");
  const immediateRenders = await page.evaluate(
    () => performance.getEntriesByName("bubble-render").length,
  );
  await draft.fill("");
  // Exclude navigation and the initial scroll to the newest message from the typing sample.
  await page.locator(".wechat-composer").evaluate(async (composer) => {
    const stack = composer.closest(".navigation-stack")!;
    await Promise.allSettled(
      stack
        .getAnimations({ subtree: true })
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished),
    );
  });
  const mounted = await page.locator(".wechat-message-bubble").count();
  assert(mounted > 0 && mounted < 60, `聊天气泡数量 ${mounted}`);
  await page.evaluate(() => performance.clearMarks("bubble-render"));
  await draft.pressSequentially("klmnopqrst", { delay: 25 });
  assert.equal(await draft.inputValue(), "klmnopqrst");
  const settledRenders = await page.evaluate(
    () => performance.getEntriesByName("bubble-render").length,
  );
  console.log({ viewport: page.viewportSize(), mounted, immediateRenders, settledRenders });
  assert.equal(immediateRenders, 0, "聚焦后立即输入时出现气泡渲染");
  assert.equal(settledRenders, 0, "页面稳定后输入时出现气泡渲染");
  await checkTimelineScroll(page, count - 1);
  assert.equal(await last.count(), 1, "滚动样本必须保留末条消息");
}

async function checkTimelineScroll(page: Page, lastIndex: number) {
  // Change the virtual window while keeping the last bubble inside its overscan.
  const scroller = page.locator(".navigation-entry--current .ios-page-content").last();
  const first = await scroller.evaluate((element) => {
    performance.clearMarks("bubble-render");
    const index = Number(element.querySelector(".wechat-timeline-row")!.getAttribute("data-index"));
    element.scrollTop -= 240;
    return index;
  });
  await scroller
    .locator(`.wechat-timeline-row[data-index="${first - 1}"]`)
    .waitFor({ state: "attached" });
  const calls = await page.evaluate(() =>
    performance.getEntriesByName("bubble-render").map((mark) => (mark as PerformanceMark).detail),
  );
  assert(calls.length > 0, "滚动后未记录新挂载的消息");
  assert(!calls.includes(lastIndex), "虚拟列表滚动时重复渲染了保留的消息");
}

async function checkMessageSheet(page: Page) {
  const trigger = page.getByRole("button", {
    name: `消息 ${previewMessageCounts.long - 1} 操作`,
    exact: true,
  });
  await trigger.press("Enter");
  const menu = page.getByRole("dialog", { name: "消息操作" });
  await menu.getByText("记忆屏障说明").click();
  await menu.getByRole("button", { name: "删除消息" }).press("Enter");
  const confirm = page.getByRole("dialog", { name: "删除消息？" });
  const cancel = confirm.getByRole("button", { name: "取消" });
  assert(await cancel.evaluate((button) => button.matches(":focus")), "删除确认默认聚焦取消");
  await cancel.click();
  assert(
    await trigger.evaluate((button) => button.matches(":focus")),
    "取消删除后焦点应回到原消息",
  );
}

async function checkBackSwipe(page: Page) {
  const draft = page.locator(".wechat-composer textarea");
  await draft.blur();
  // A short drag from the empty gutter must not select text and turn the next swipe into a drag.
  const start = { x: 4, y: 242 };
  const inGutter = await page.locator(".wechat-messages").evaluate((list, { x, y }) => {
    return (list.getRootNode() as ShadowRoot).elementFromPoint(x, y) === list;
  }, start);
  assert(inGutter, "侧滑起点必须位于消息列表留白");
  const drag = async (end: number, x = start.x) => {
    await page.mouse.move(x, start.y);
    await page.mouse.down();
    await page.mouse.move(end, start.y + 1, { steps: 9 });
    await page.mouse.up();
  };
  await drag(20);
  assert(await draft.isVisible());
  assert.equal(await page.evaluate(() => window.getSelection()?.toString()), "");
  await drag(265, 108);
  await draft.waitFor({ state: "hidden" });
  await page.getByText("小蓝", { exact: true }).first().click();
  assert.equal(await draft.inputValue(), "klmnopqrst");
}

async function checkGroupDraft(page: Page) {
  // Failure injection applies to user writes, never to the initial group fixture.
  await open(page, "wechat=1&phone-context-test=demo&wechat-test=save-error");
  await page.getByText("样例群聊", { exact: true }).click();
  await page.getByRole("button", { name: "长按艾特小绿" }).waitFor();
  await page.getByRole("button", { name: "小红将小绿移出群聊", exact: true }).waitFor();
  const draft = page.locator(".wechat-composer textarea");
  await draft.fill("待重试");
  await page.getByRole("button", { name: "加入消息队列" }).click();
  await page.getByText("模拟微信保存失败").waitFor();
  assert.equal(await draft.inputValue(), "待重试");
}

async function checkList(page: Page, query: string, selector: string) {
  await open(page, query);
  if (selector === ".wechat-moment") {
    await page.getByText("发现", { exact: true }).click();
    await page.getByText("朋友圈", { exact: true }).click();
  }
  const rows = page.locator(selector);
  await rows.first().waitFor();
  const scroller = page.locator(".navigation-entry--current .ios-page-content").last();
  assert(
    await scroller.evaluate((element) => element.scrollHeight > 10 * element.clientHeight),
    `${selector} 未加载长列表`,
  );
  await checkScrollBounds(scroller);
  const counts = [];
  for (const fraction of [0, 0.5, 1]) {
    await scroller.evaluate(async (element, fraction) => {
      element.scrollTop = fraction * element.scrollHeight;
      for (let frame = 0; frame < 6; frame++) {
        await new Promise(requestAnimationFrame);
      }
    }, fraction);
    const count = await rows.count();
    assert(count > 0 && count < 80, `${selector} 节点数量 ${count}`);
    assert(
      await rows.evaluateAll((nodes) =>
        nodes.some((node) => {
          const { top, bottom } = node.getBoundingClientRect();
          return top < innerHeight - 100 && bottom > 100;
        }),
      ),
      `${selector} 滚动后没有可见内容`,
    );
    counts.push(count);
  }
  console.log(selector, counts);
}

async function checkTwitter(page: Page) {
  await open(page, "twitter=1");
  const feed = page.locator(".campus-page > .ios-page-content");
  const actions = page.locator(".campus-page .ios-nav-actions");
  for (const name of ["发布", "AI 发帖"]) {
    await actions.getByRole("button", { name, exact: true }).locator("svg").waitFor();
  }
  assert.deepEqual(await page.locator(".campus-tab-bar button").allTextContents(), [
    "首页",
    "关注",
    "我",
  ]);
  assert.equal(await feed.getByRole("button", { name: /切换/ }).count(), 0);
  await page.getByRole("button", { name: "查看 1,001 条评论" }).waitFor();
  // 只检查 backdrop-filter 无法发现玻璃后方的滚动内容被裁掉。
  assert(
    await feed.evaluate((el) => {
      const content = el.getBoundingClientRect();
      const nav = el.parentElement!.querySelector(".ios-nav")!.getBoundingClientRect();
      const tab = el.parentElement!.querySelector(".ios-tab-bar")!.getBoundingClientRect();
      return content.top <= nav.top && content.bottom >= tab.bottom;
    }),
    "Twitter 信息流应延伸到导航栏和标签栏背后",
  );
  await page.getByRole("button", { name: "点赞，1,200 个赞" }).click();
  await page.getByRole("button", { name: "取消点赞，1,201 个赞" }).waitFor();
  await page.getByRole("button", { name: "查看 1,001 条评论" }).click();
  await page.getByRole("heading", { name: "评论 1,001" }).waitFor();
  await page.locator(".ios-footer").getByRole("button", { name: "AI 评论" }).click();
  await page.getByText("1,001 条评论", { exact: true }).waitFor();
}

const useWebkit = process.argv.includes("--webkit");
const browser = useWebkit
  ? await webkit.launch()
  : await chromium.launch({
      ignoreDefaultArgs: ["--hide-scrollbars"],
      channel:
        process.env.PHONE_BROWSER_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined),
    });
try {
  const preview = await buildPreview();
  const errors: Error[] = [];
  if (!useWebkit && !process.argv.includes("--metro")) {
    const desktop = await browser.newPage({ viewport: { width: 384, height: 640 } });
    desktop.on("pageerror", (error) => errors.push(error));
    await desktop.route("**/*", preview);
    await checkScrollbars(desktop, open);
    await desktop.close();
  }
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(10_000);
  page.on("pageerror", (error) => errors.push(error));
  await page.route("**/*", preview);
  if (!process.argv.includes("--metro")) {
    await checkStandardApps(page);
  }
  await checkMetro(page, open);
  if (!process.argv.includes("--metro")) {
    await checkFoundationThemes(page, open);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

async function checkStandardApps(page: Page) {
  await checkTyping(page, "long");
  await checkMessageSheet(page);
  await checkBackSwipe(page);
  await checkGroupDraft(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await checkTyping(page, "stress");
  await checkList(page, "twitter=1&campus-test=stress", ".campus-card");
  await checkList(page, "wechat=1&wechat-test=stress", ".wechat-moment");
  await checkList(page, "logs=1&logs-test=stress", ".logs-row");
  await checkList(page, "gallery=1&image-test=stress", ".image-grid button");
  await page.setViewportSize({ width: 320, height: 568 });
  await checkOverlayBars(page, open);
  await checkTwitter(page);
  await open(page, "wechat=1&wechat-test=group&moments-test=photos&image-test=thumbnails");
  await checkWechatMoments(page);
  await checkProtectedActions(page, open);
  await checkUtilityApps(page, open);
  await checkDisplayModes(page);
  await checkPokerChat(page, open);
}
