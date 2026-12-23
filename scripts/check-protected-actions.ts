import assert from "node:assert/strict";
import type { Page } from "playwright";

type Open = (page: Page, query: string) => Promise<void>;

export async function checkProtectedActions(page: Page, open: Open) {
  const click = (name: string | RegExp) =>
    page.getByRole("button", { name, exact: typeof name === "string" }).click();
  const tab = (name: string) => page.getByRole("radio", { name, exact: true }).click();
  const input = (name: string) => page.getByRole("textbox", { name, exact: true });
  const dialog = page.getByRole("alertdialog");

  await open(page, "database=1");
  await tab("SQL 查询");
  const sql = "SELECT 42 AS my_draft;";
  await input("SQL 编辑器").fill(sql);
  await click("执行 SQL");
  await page.getByRole("cell", { name: "42" }).waitFor();
  await tab("数据库");
  await page.getByRole("searchbox").fill("characters");
  await click(/characters/);
  await click(/查看数据/);
  await page.locator(".database-result-scroll:visible").last().waitFor();
  await click("结构");
  await click("数据库");
  await tab("SQL 查询");
  assert.equal(await input("SQL 编辑器").inputValue(), sql);
  await page.getByRole("cell", { name: "42" }).waitFor();

  await open(page, "logs=1&logs-test=demo");
  await click(/应用：全部/);
  await click("设置");
  await page.getByRole("button", { name: /应用：设置/ }).waitFor();
  await tab("错误");
  await click("清除全部");
  assert.match(await dialog.innerText(), /包括当前筛选之外的 [1-9]/);
  await click("取消");
  assert.equal(await page.locator(".logs-row").count(), 1);
  await click("主屏幕");
  await click("打开设置");
  await click("性能");
  await input("应用数量上限").fill("1");
  await click("保存");
  assert.match(await dialog.innerText(), /日志/);
  await click("取消");
  await click("保存");
  await dialog.waitFor();
  await click("取消");

  await open(page, "settings=1");
  await click("语音连接");
  const endpoint = input("Speech 接口");
  await endpoint.clear();
  await click("保存");
  await page.locator('[aria-invalid="true"]').waitFor();
  assert(await endpoint.evaluate((element) => element.matches(":focus")));
  const address = "https://draft.invalid/v1/audio/speech";
  await endpoint.fill(address);
  await click("设置");
  await click("继续编辑");
  assert.equal(await endpoint.inputValue(), address);
}
