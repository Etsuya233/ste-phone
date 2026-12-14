# STE Phone 开发交接 · 2026-12-14

当前在 `main`。第三轮已复查窄屏 WebKit 输入和隔离酒馆宿主，未发布或部署。下一步优先用移动真机验证软键盘、输入法和侧滑手势。

## 在新电脑上接手

在仓库根目录阅读 [AGENTS.md](../../AGENTS.md)、[README 的开始章节](../../README.md#开始) 和 [前端开发规范](../ui/frontend-development.md)。使用 [mise.toml](../../mise.toml) 固定的 Node.js 24.18.0 和 pnpm 11.17.0。已有对应版本可以跳过第一行。

```sh
mise install
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm bench:ui
pnpm exec playwright install webkit
pnpm bench:ui --webkit
```

Windows 的基准默认使用 Edge，其他平台先执行 `pnpm exec playwright install chromium`。手动验收用 `pnpm preview:frontend`，打开 [窄屏微信长会话](http://127.0.0.1:18826/?wechat=1&wechat-test=long&responsive=1)，进入「小蓝」。结束后用 Ctrl+C 停掉预览服务。独立预览使用模拟数据，接入本机酒馆时才需要根据 [.env.example](../../.env.example) 配置本机路径。个人技能、代理配置、酒馆数据和本地截图不会随 Git 同步。

## 定位改动

| 需要了解的内容                     | 从哪里读起                                                                                                                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 窄屏布局、应用切换、图库和按需加载 | `git show --stat 923767f` 和 [前端开发与验收](../ui/frontend-preview.md)                                                                                                             |
| 输入订阅与保存失败恢复             | `git show --stat e74329a`、[输入栏](../../src/apps/wechat/ui/wechat-chat-composer.tsx) 和 [提交逻辑](../../src/apps/wechat/wechat-submission.ts)                                     |
| 长列表和焦点恢复                   | [PageList](../../src/frontend/foundation/page-list.tsx) 和 [NavigationStack](../../src/frontend/foundation/navigation-stack.tsx)                                                     |
| 返回、Home 和消息菜单              | [边缘手势](../../src/frontend/foundation/use-back-swipe.ts)、[Home 预览](../../src/frontend/device/home-preview.ts) 和 [ActionSheet](../../src/frontend/foundation/action-sheet.tsx) |

## 验证基线与下一步

第二轮通过 445 项测试、类型检查、ESLint、改动文件格式检查和生产构建。第二轮使用桌面浏览器独立预览，第三轮增加了隔离酒馆验收。

- Edge 390px 在 5,000 条历史消息的对照场景中，连续输入 10 个普通字符，气泡渲染调用从 160 次降至 0 次。[自动基准](../../scripts/benchmark-ui.ts) 使用另一组 10,000 条消息，首屏挂载 19 个气泡，键入期间渲染调用为 0。320px 下 Twitter、朋友圈、日志从中段详情返回后保留了滚动位置和焦点。
- **第三轮复查。** WebKit 320×568 复现了虚拟窗口从 12 行缩到 11 行时保留的 11 个气泡一起更新。行高、图片加载和滚动位置没有变化。消息行现按属性复用，菜单回调在行内绑定消息身份。Edge 与桌面 WebKit 两种宽度下，立即输入和稳定后输入均为 0 次额外渲染。首次挂载还会等待 Shadow DOM 样式生效，避免慢加载时按未受限容器测量整段历史。复查步骤见[前端验收](../ui/frontend-preview.md)。
- **随后验证真机。** 隔离的 SillyTavern 1.18.0 使用合成聊天数据，已检查魔法棒入口、模拟键盘避让、Home 草稿恢复和长按菜单。真机仍需测中文输入法、键盘收起、长按选词和带草稿侧滑。桌面 WebKit 从列表留白开始短拖会意外选中多行，下一次拖动变成拖拽选区。已在列表容器阻止从留白开始的选择，气泡正文仍可选字。自动基准覆盖短拖后长拖返回和草稿恢复。群聊预览已复用当前聊天的存储，空数据首次打开默认小红，已有微信记录保持原样。
- **后续候选**包括多次切换应用后的内存占用、三种系统主题的视觉差异。当前尚未开始。继续以 UI、UX、性能和代码质量为范围，逐项实现、复查并验证，避免扩展业务功能。

## 建议技能与协作方式

可用时，复现问题用 `diagnosing-bugs`，视觉调整用 `frontend-design`，每项完成后用 `code-review` 复查。用户希望由主代理按优先级指挥子代理，涉及美术的部分明确指定 Astra，工程任务可用 Sol。新机器上先确认代理是否可用。

## 可直接用于新会话的提示

> 请先读 AGENTS.md、README.md 和 docs/agents/phone-handoff.md，复跑 Edge 和 WebKit 基准，优先对照移动真机的输入与手势。沿用子代理分工，涉及美术用 Astra。每项完成后复查代码、验证并说明结果，先不扩展业务功能。
