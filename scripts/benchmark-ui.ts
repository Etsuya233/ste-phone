import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { build, type Plugin } from "esbuild";
import { chromium, type Page } from "playwright";
import ts from "typescript";
import { createBuildOptions, PACKAGE_ROOT } from "./build-lib.ts";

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
        contents: text.slice(0, start) + 'performance.mark("bubble-render");' + text.slice(start),
      };
    });
  },
};

async function servePreview(page: Page) {
  const { outputFiles } = await build({
    ...createBuildOptions(false),
    entryPoints: { index: "docs/ui/frontend-preview.tsx", style: "src/frontend/theme.css" },
    write: false,
    plugins: [countBubbles],
    logLevel: "error",
  });
  const files = new Map(outputFiles.map((file) => ["/" + path.basename(file.path), file.contents]));
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://localhost") {
      return route.abort();
    }
    if (url.pathname === "/") {
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><meta charset="utf-8"><body><script type="module" src="/index.js"></script>',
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
  });
}

async function open(page: Page, query: string) {
  await page.goto("http://localhost/?responsive=1&" + query);
  await page.locator(".phone-launcher").click();
}

async function checkTyping(page: Page) {
  await open(page, "wechat=1&wechat-test=stress");
  await page.getByText("小蓝", { exact: true }).first().click();
  const draft = page.locator(".wechat-composer textarea");
  await draft.focus();
  await page.locator(".wechat-message-bubble p").filter({ hasText: "历史消息 9999" }).waitFor();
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
  await page.evaluate(() => {
    if (!performance.getEntriesByName("bubble-render").length) {
      throw new Error("消息渲染计数器未生效");
    }
    performance.clearMarks("bubble-render");
  });
  await draft.pressSequentially("abcdefghij", { delay: 25 });
  assert.equal(await draft.inputValue(), "abcdefghij");
  const renders = await page.evaluate(() => performance.getEntriesByName("bubble-render").length);
  console.log({ mounted, renders });
  assert.equal(renders, 0, "单行草稿输入触发了气泡渲染");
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

const browser = await chromium.launch({
  channel:
    process.env.PHONE_BROWSER_CHANNEL ?? (process.platform === "win32" ? "msedge" : undefined),
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(10_000);
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await servePreview(page);
  await checkTyping(page);
  await checkList(page, "twitter=1&campus-test=stress", ".campus-card");
  await checkList(page, "wechat=1&wechat-test=stress", ".wechat-moment");
  await checkList(page, "logs=1&logs-test=stress", ".logs-row");
  await checkList(page, "gallery=1&image-test=stress", ".image-grid button");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
