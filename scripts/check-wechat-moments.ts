import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";

/** 使用带缩略图的模拟 Hub，避免只检查导航成功却仍显示预览图。 */
async function checkPhoto(image: Locator, width: number) {
  await image.scrollIntoViewIfNeeded();
  await image.evaluate(async (img: HTMLImageElement) => img.decode());
  assert.equal(await image.evaluate((img: HTMLImageElement) => img.naturalWidth), width);
}

async function checkWechatProfile(page: Page) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("我").click();
  await page.getByText(/^直率，习惯/).waitFor();
  assert.equal(await page.getByText(/(?:aliases|personality|background)[:：]/i).count(), 0);
  await button("个人资料").click();
  const profile = page.locator(".wechat-person-page");
  await profile.getByText("近况", { exact: true }).waitFor();
  assert.deepEqual(await profile.locator(".wechat-field-label").allTextContents(), [
    "别名",
    "性格",
    "背景",
    "近况",
    "身份",
    "外貌",
  ]);
  // 内容应滚入栏后，滚到底时最后一个字段仍完整停在安全区上方。
  assert(
    await profile.evaluate((root) => {
      const content = root.querySelector<HTMLElement>(".ios-page-content")!;
      content.scrollTop = content.scrollHeight;
      const bottom = root.querySelector(":scope > .ios-footer")!.getBoundingClientRect().top;
      return (
        content.offsetTop === 0 &&
        content.offsetHeight === root.clientHeight &&
        root.querySelector(".wechat-field:last-child")!.getBoundingClientRect().bottom <= bottom + 1
      );
    }),
  );
  await profile.getByRole("button", { name: /回复指导/ }).click();
  const input = page.getByRole("textbox", { name: "回复指导" });
  await input.fill("回复简短些");
  await button("资料").click();
  await button("继续编辑").click();
  assert.equal(await input.inputValue(), "回复简短些");
  await button("资料").click();
  await button("舍弃修改").click();
  await profile.getByText("未设置", { exact: true }).waitFor();
  await button("我").click();
}

export async function checkWechatMoments(page: Page) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await checkWechatProfile(page);
  await button("发现").click();
  await button("朋友圈").click();
  assert.equal(await page.getByText("查看动态", { exact: true }).count(), 0);
  await page.getByRole("button", { name: /^视频/ }).click();
  await page.getByRole("heading", { name: "动态详情" }).waitFor();
  await button("返回").click();
  const last = page.getByRole("button", { name: /^查看原图 3/ });
  await checkPhoto(last.locator("img"), 96);
  await last.click();
  await page.getByRole("heading", { name: "2 / 2" }).waitFor();
  const viewer = page.getByRole("region", { name: "原图浏览" });
  await checkPhoto(viewer.getByRole("img", { name: /牛奶/ }), 600);
  assert(
    await viewer.evaluate((track) => {
      const page = track.closest(".ios-page")!;
      return (
        track.clientHeight === page.clientHeight &&
        page.querySelector(".ios-footer .gallery-viewer-controls") !== null
      );
    }),
    "大图应铺满页面，翻页控件应由系统底栏承载",
  );
  await button("上一张").click();
  await checkPhoto(viewer.getByRole("img", { name: /笔记本/ }), 600);
  await page.keyboard.press("ArrowRight");
  await page.getByRole("heading", { name: "2 / 2" }).waitFor();
  await button("返回").click();

  await page.getByRole("button", { name: /^查看动态：今天/ }).click();
  await checkPhoto(last.locator("img"), 600);
  await button("编辑或更换图片 3").waitFor();
  await button("返回").click();
  await button("查看全部 2 条评论").click();
  const reply = button("回复").first();
  await reply.waitFor();
  // 在点击前检查位置，避免自动滚动掩盖评论入口失效。
  assert(await reply.evaluate((node) => node.getBoundingClientRect().bottom < innerHeight));
  await reply.click();
  const input = page.getByRole("textbox", { name: "回复 小蓝" });
  assert(await input.evaluate((node) => node.matches(":focus")));
  await input.fill("评论定位测试");
  await button("发送").click();
  const section = page.getByRole("region", { name: "全部评论" });
  await section.getByText("评论定位测试", { exact: true }).waitFor();
  await button("AI 生成互动").click();
  assert.equal(await page.getByRole("searchbox").count(), 0);
  const participant = page.getByRole("checkbox", { name: /小蓝/ });
  await participant.check();
  await button("清空选择").click();
  assert.equal(await participant.isChecked(), false);
  await page.getByRole("textbox", { name: "本次指引" }).fill("聊聊这一天");
  await button("生成并发布").click();
  await section.getByText("AI 新增了 2 条评论").waitFor();
  await button("返回").click();
  await checkRewrite(page);
}

async function checkRewrite(page: Page) {
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("发布").click();
  await button("AI 生成动态").click();
  await page.getByRole("searchbox").fill("小红");
  assert.equal(await page.getByRole("button", { name: /小红/ }).count(), 2);
  await page.getByRole("button", { name: /小红.*直率/ }).click();
  const instruction = page.getByRole("textbox", { name: /本次指引/ });
  await instruction.fill("散步看晚霞");
  await button("生成草稿").click();
  const draft = page.getByRole("textbox", { name: "正文" });
  await draft.fill("保留手写的正文");
  await button("再写一版").click();
  assert.equal(await instruction.inputValue(), "散步看晚霞");
  await button("生成草稿").click();
  await button("原稿").click();
  assert.equal(await draft.inputValue(), "保留手写的正文");
  await button("发布").click();
  await page.getByRole("button", { name: /查看动态：保留手写的正文/ }).waitFor();
}
