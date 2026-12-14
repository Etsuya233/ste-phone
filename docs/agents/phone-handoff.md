# STE Phone 开发交接 · 2026-12-14

两轮 UI、交互和性能优化已经收尾，开发停在 `main`。本次仅同步源码和文档，没有发布新版本或部署到 SillyTavern。换机后先复现基准，优先确认窄屏 WebKit 的输入表现。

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

第二轮通过 445 项测试、类型检查、ESLint、改动文件格式检查和生产构建。以下为桌面浏览器独立预览结果，真实酒馆与移动真机尚未复测。

- Edge 390px 在 5,000 条历史消息的对照场景中，连续输入 10 个普通字符，气泡渲染调用从 160 次降至 0 次。[自动基准](../../scripts/benchmark-ui.ts) 使用另一组 10,000 条消息，首屏挂载 19 个气泡，键入期间渲染调用为 0。320px 下 Twitter、朋友圈、日志从中段详情返回后保留了滚动位置和焦点。
- **优先复查 WebKit 320×568。** 有一次在第 3、4 个字符之间出现 33 次额外气泡渲染，输入框高度和距底距离未变。390px 稳定后为 0。自动基准只跑 Chromium 系浏览器。复查时可复用脚本中的预览计数器，分别测量聚焦后立即输入和页面稳定后输入，记录图片加载、滚动和行高变化，再判断是否由草稿更新触发。
- **随后验证真机和酒馆。** 重点检查软键盘避让、输入法组合输入、带未保存草稿的侧滑返回、长按菜单与文字选择。群聊的 `phone-context-test=demo` 样例有旧聊天键，之前测试仅在临时环境映射并切到「小红」。若打开后显示帐号选择，先核对 [样例数据](../ui/preview-phone-context.ts) 与 [聊天上下文](../ui/preview-chat-context.ts)。
- **后续候选**包括多次切换应用后的内存占用、三种系统主题的视觉差异。当前尚未开始。继续以 UI、UX、性能和代码质量为范围，逐项实现、复查并验证，避免扩展业务功能。

## 建议技能与协作方式

可用时，复现问题用 `diagnosing-bugs`，视觉调整用 `frontend-design`，每项完成后用 `code-review` 复查。用户希望由主代理按优先级指挥子代理，涉及美术的部分明确指定 Astra，工程任务可用 Sol。新机器上先确认代理是否可用。

## 可直接用于新会话的提示

> 请先读 AGENTS.md、README.md 和 docs/agents/phone-handoff.md，按文档复现现有基准，再从 WebKit 320px 微信输入的额外刷新开始排查。沿用子代理分工，涉及美术用 Astra。每项完成后复查代码、验证并说明结果，先不扩展业务功能。
