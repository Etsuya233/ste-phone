import assert from "node:assert/strict";
import type { Page } from "playwright";

export async function checkUtilityApps(
  page: Page,
  open: (page: Page, query: string) => Promise<void>,
) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await open(page, "app-store=1");
  const search = page.getByRole("searchbox", { name: "搜索应用" });
  for (const text of ["照片", "上传", "相册"]) {
    await search.fill(text);
    assert(await button("打开图库").evaluate((node) => node.getBoundingClientRect().height >= 44));
  }
  await search.fill("秒表");
  await button("打开秒表").click();
  await button("开始").click();
  await button("计次").click();
  const laps = page.getByRole("list", { name: "分段用时" }).getByRole("listitem");
  assert.equal(await laps.count(), 2);
  assert.equal(await button("重置").count(), 0);
  const firstLap = await laps.last().innerText();
  await button("暂停").click();
  await button("继续").click();
  await button("计次").click();
  await button("暂停").click();
  assert.equal(await laps.count(), 3);
  assert.equal(await laps.last().innerText(), firstLap);
  await button("重置").click();
  assert.equal(await laps.count(), 0);
  assert.equal(await page.getByRole("timer").innerText(), "00:00.00");

  await open(page, "foundation=1");
  await checkShowcasePreview(page);
  const components = page.getByRole("searchbox", { name: "搜索组件" });
  await button("列表").click();
  await page.getByText(/Button · Switch · RadioCell/).waitFor();
  await button("网格").click();
  await components.fill("未收录");
  await page.getByText("没有匹配的组件").waitFor();
  await components.fill("弹窗");
  await button("提示与弹窗").click();
  await button("确认弹窗").click();
  await button("移出").click();
  await page.getByText("这张示例卡片已移出收藏").waitFor();
  await button("操作菜单").click();
  await button("加入收藏").click();
  await page.getByText("已收藏这张示例卡片").waitFor();
  await button("组件").click();
  assert.equal(await components.inputValue(), "弹窗");
  await components.fill("radiocell");
  await button("按钮与选择").click();
  await page.getByRole("radio", { name: "静音" }).check();
  await button("普通").click();
  await button("底栏操作").click();
  const outputs = page.locator(
    ".ios-group-rows:has(.foundation-app-buttons) + .ios-group-description output, .foundation-app-footer output",
  );
  assert.equal(await outputs.count(), 2);
  for (const output of await outputs.all()) {
    assert.match(await output.innerText(), /已执行 1 次/);
    assert(await output.evaluate((node) => node.getBoundingClientRect().bottom <= innerHeight));
  }
  await button("组件").click();
  await button("清空搜索").click();
  await button("表单输入").click();
  const volume = page.getByRole("slider", { name: "音量" });
  await volume.press("ArrowRight");
  assert.equal(await volume.getAttribute("aria-valuetext"), "55%");
  const note = page.getByRole("textbox", { name: "备注" });
  await note.fill("一段备注");
  assert(await note.getAttribute("aria-describedby"));
  await page.getByText("4 / 80", { exact: true }).waitFor();
  const title = page.getByRole("textbox", { name: "提醒名称" });
  await title.clear();
  assert.equal(await title.getAttribute("aria-invalid"), "true");
  assert.equal(
    await title.evaluate(
      (node) =>
        (node.getRootNode() as ShadowRoot).getElementById(node.getAttribute("aria-describedby")!)!
          .textContent,
    ),
    "请填写提醒名称",
  );
  await title.fill("休息");
  assert.equal(await title.getAttribute("aria-invalid"), null);
  await button("组件").click();
  await button("悬浮输入栏").click();
  const input = page.getByRole("textbox", { name: "示例文本" });
  await input.fill("本地预览");
  await input.press("Shift+Enter");
  assert.equal(await input.inputValue(), "本地预览\n");
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  assert.equal(await input.inputValue(), "本地预览\n");
  await input.press("Enter");
  await page.getByText("本地预览", { exact: true }).waitFor();
}

export async function checkFoundationThemes(
  page: Page,
  open: (page: Page, query: string) => Promise<void>,
) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  for (const [theme, label, height] of [
    ["ios26", "iOS 26", 50],
    ["metro", "Metro", 52],
    ["material3", "Material 3", 56],
  ] as const) {
    await open(page, "settings=1");
    await button("外观").click();
    await page.getByRole("radio", { name: label, exact: true }).check();
    const panel = page.locator('[data-system-style="' + theme + '"]');
    await panel.waitFor();
    await open(page, "foundation=1");
    await button("页面与导航").click();
    const switches = panel.locator(".ios-group-rows > .ios-switch:visible");
    await switches.nth(2).waitFor();
    const rows = await switches.evaluateAll((nodes) =>
      nodes.map((row) => ({
        height: row.clientHeight,
        divider: getComputedStyle(row, "::before").content !== "none",
        left: row.firstElementChild!.getBoundingClientRect().left,
      })),
    );
    assert.deepEqual(
      rows.map((r) => r.divider),
      [false, theme === "ios26", theme === "ios26"],
    );
    assert(rows.every((row) => row.height === height));
    const left = await button("进入导航详情")
      .locator(".ios-cell-title")
      .evaluate((node) => node.getBoundingClientRect().left);
    assert(Math.abs(rows[0]!.left - left) < 1);
    await open(page, "foundation=1");
    await button("悬浮输入栏").click();
    const input = page.getByRole("textbox", { name: "示例文本" });
    await input.fill("示例");
    assert.equal(await input.evaluate((node) => getComputedStyle(node).borderTopWidth), "0px");
    await input.press("Enter");
    await page.getByText("示例", { exact: true }).waitFor();
  }
}

async function checkShowcasePreview(page: Page) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const panel = page.locator(".phone-panel");
  const original = await panel.getAttribute("data-system-style");
  const device = await panel.getAttribute("data-device");
  const theme = page.getByRole("combobox", { name: "预览主题" });
  await page.getByRole("radio", { name: "场景", exact: true }).check();
  await button("编辑日程").click();
  const title = page.getByRole("textbox", { name: "日程名称" });
  await title.fill("主题对比");
  await theme.selectOption("ios26");
  await button("下一个主题").click();
  assert.equal(await panel.getAttribute("data-system-style"), "material3");
  await button("上一个主题").click();
  assert.equal(await panel.getAttribute("data-system-style"), "ios26");
  await theme.selectOption("metro");
  assert.equal(await panel.getAttribute("data-device"), device);
  assert.equal(await title.inputValue(), "主题对比");
  await button("恢复系统主题").click();
  assert.equal(await panel.getAttribute("data-system-style"), original);
  await button("场景").click();
  await page.getByRole("radio", { name: "组件", exact: true }).check();
}
