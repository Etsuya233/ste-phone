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
  await button("普通").click();
  await button("底栏操作").click();
  const outputs = page.locator(".foundation-app-buttons + output, .foundation-app-footer output");
  assert.equal(await outputs.count(), 2);
  for (const output of await outputs.all()) {
    assert.match(await output.innerText(), /已执行 1 次/);
    assert(await output.evaluate((node) => node.getBoundingClientRect().bottom <= innerHeight));
  }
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
