# 读心术如何使用 Pi 管理连续对话

2026-12-19 · 读心术与必要的 Phone Core 改动已实施。讨论基于 STE Phone `8589c16` 和 Pi 1.10.0。其他 App 的迁移仅作后续参考。

读心术允许玩家在角色生成回复、查资料或执行动作时继续说话。先用原生 Pi 推导发送、立即打断、Steer、停止和继续这五个操作，再[对照其他 App 的调用方式](#各个-app-实际需要-pi-做什么)，决定 Phone Core 还需要提供什么。本文持续记录讨论，[上次重构方案](../mind-reader-refactor.md)仅供追溯。

## 本次方案

**应用决定如何保存历史、何时创建 Agent，这两个决定彼此独立。** 地图、浏览器和读心术都直接使用 `new Agent()`。地图和浏览器在每条用户指令进入生成时新建实例，读心术在同一段对话中复用实例。六个单次生成入口将来可直接读取 Pi 消息流。保留 `AiTransport.createStream()`，现有 Phone `runAgent()` 进入弃用过渡期。

**插话方式由读心术决定。** 聊天和通过聊天发送的线索，玩家可以选择 Steer 或立即打断。正式回答（含自由回答）、判定猜测和玩家认输一律立即打断。Phone Core 无需识别游戏动作。输入区默认「立即打断」，可选择「等对方说完」。手机设置记住最后一次选择。

**日常输入只发送这次发生的事。** 首次开局或切换模型配置后重建对话时提供角色、玩家、范围和本局公开记录，始终排除封存答案。之后只传聊天、回答、判定或认输等玩家输入。连续输入按顺序各出现一次，可以合并，也可以分成多条消息。无需为了合并而等待。

例如玩家发线索时还没提问，角色在接收线索前调用了 `question`。如果排队的消息里带有旧局面，模型刚从工具结果得知已问一题，又会读到已问零题。只发送线索就没有这处矛盾。动作工具已返回次数、待答项和结果，等确实出现模型忘记局面的情况再考虑只读的 `current_state`。

**保留「Agent 记录」页面，直接展示 Pi 消息。** 取消由 `AgentActivity` 独立维护的整套步骤历史。页面按需观察 Pi 的流式状态，游戏无需逐项登记请求开始、工具完成和运行结束。展示时仍需遮蔽凭据，避免把原始诊断直接铺到页面上。

- `game.events` 供玩家回看和玩法判定使用，只记录实际发生的事。
- `agent.state.messages` 供模型续聊和「Agent 记录」页面使用。系统消息、玩家输入、思考与正文、工具调用及结果、模型、用量和结束原因都可从中读取。生成中可观察 `streamingMessage` 和 `pendingToolCalls`。
- Phone「日志」已有实际请求、响应、重试和失败诊断。一次模型回复可能经历多次 HTTP 请求，不能把助手消息条数当成实际发送次数。

**一条请求路径只启用一套自动重试。** 不再要求所有错误、已有部分输出的断流或达到输出上限的回复都自动重发。停止和取消不能触发自动重试。手动继续必须保留玩家输入和已执行动作，不能重放工具。读心术采用会话层重试，保留两种方案的对照供复审。

## 保留的玩法与会话约束

沿用 [ADR 0006](0006-app-owned-public-interfaces-and-core.md) 的归属划分。读心术维护当前对局、本机存档、玩法和角色工具，Pi 维护连续对话、执行工具并配对结果。连接来源、模型、地址或剧情查询权限改变后，用公开对局重建模型对话，旧查询、思考和签名不带入新对话。单纯更新请求参数无需重建对话。

角色动作工具按顺序执行。规则错误作为工具结果返回，已完成的动作立即生效。混合工具调用的附带正文留在模型历史，完整的纯文本回复才作为发言。胜负确定后仍可聊天。

### 先去掉读心术里的「一轮」

玩家可以在角色生成、执行工具或等待重试时继续说话。一次输入可能只补充线索，也可能让角色接连执行多个动作。游戏只需知道当前在等谁回答、哪些动作已经发生、玩家是否还在等角色回应。Pi 的 Turn 仍表示一次模型回复及其同批工具，供 Pi 决定何时接收 Steer。读心术无需再划分自己的轮次。

此前尝试把 Pi 取走一批玩家消息定为新一轮，主要为了沿用[游戏设置](../../src/frontend/games/agent-settings.tsx)里的「每轮模型请求上限」。这会让两条线索能用多少次请求取决于 Pi 恰好分几次取走它们。当前方案先去掉这项上限和相应计数，也不换成每次 `prompt()`、每次 `continue()` 或整局的上限。正式提问和猜测仍按[玩法规则](../../src/apps/mind-reader/mind-reader.ts)计数。

旧的请求次数上限[默认不限](../../src/apps/settings/game-preferences.ts)。读心术已移除这项限制，游戏共用的请求设置也不再显示它。保留已有存储字段兼容旧配置，手动设过上限的玩家仍可用「停止」中止工具循环。

## 直接从 `new Agent()` 开始

**已移除每次回应前的 `#connect()`。** [ReaderConversation](../../src/apps/mind-reader/mind-reader-agent.ts) 只在需要新对话时创建 Agent。游戏选定参与者、模型和工具，Pi 每次要请求模型时才调用同一个 `streamFn`。两者之间无需再做一次连接。

下面用现有 Phone 接口表达方案，只展示 Agent 的构造。`selected` 是游戏已选的连接摘要，`opening` 是一条包含本局公开记录的 Pi 用户消息，`story` 是启用剧情查询时提供的角色、参与者、资料范围和会话取消信号。

```ts
const tools = createGameTools(move);
if (story) {
  tools.push(...createStoryTools(story));
}

const agent = new Agent({
  initialState: {
    model: createCompletionModel(selected.model),
    systemPrompt: instructions,
    messages: [opening],
    tools,
  },
  steeringMode: "all",
  toolExecution: "sequential",
  streamFn(model, context, options) {
    const connection = connections.getConnection(selected.id);
    const { maxTokens } = preferences.getAgentOptions();
    const send = transport.createStream(connection, { app: "games", operation: "读心术" });
    return send(model, context, { ...options, maxTokens: maxTokens ?? undefined, maxRetries: 0 });
  },
  finishTurn({ message }, signal) {
    if (signal?.aborted || message.stopReason === "length") {
      return { action: "end" };
    }
    const text = finalSpeech(message);
    if (text) {
      move({ type: "say", text });
    }
  },
});
```

### 连开局也可以用 `continue()`

Pi 1.10.0 会把系统提示词和工具声明放到 `initialState.messages` 前面。只有系统消息时不能直接 `continue()`，预置公开局面后就可以。实测开局和带已有问答的重建，两种场景下用 `prompt(公开局面)` 或预置消息后 `continue()`，首次请求与工具执行后的请求体分别完全相同。预置消息已经在历史里，不会再发一次 `message_end`。

处理玩家输入时先用 `play()` 更新对局。已有 Agent 就把刚记录的输入交给 `steer()`。若旧 Agent 已被丢弃，等开始回应时用更新后的对局创建 Agent，这条输入已经在公开记录里。开局、接收插话后的重启、手动继续和自动重试都可以从同一处调用 `agent.continue()`。正常运行中的 Steer 由 Pi 自己接收。

### 哪些变化需要重建 Agent？

| 发生变化的内容                                  | 建议处理                                                                                                                                                         |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 游戏选定的连接 ID、模型、上游地址、剧情查询权限 | 沿用 [watchReaderModels](../../src/apps/mind-reader/game-data.ts) 取消旧运行和等待，释放旧 Agent，下一次回应只用公开记录重建。删除所选连接时不自动换用其他连接。 |
| 同一连接的密钥、自定义请求头、单次输出设置      | 已发出的请求沿用自己的快照。下次请求读新值，即使仍在同一次 `continue()` 内。                                                                                     |
| 同一资料实例的人物资料                          | 参与者 ID 不变。[剧情工具](../../src/apps/data-source/agent-tools/index.ts) 在查询时读取新版本，已进入 Pi 历史的资料仍保留。                                     |
| 换聊天、换资料实例、退出读心术                  | 释放当前 Agent。重新打开时按 ST 聊天文件、资料来源和稳定空间标识恢复最近一局。                                                                                   |

**人物被移除要单独考虑。** [newGame](../../src/apps/mind-reader/game-records.ts) 已校验两名参与者。每次启动回应前，服务从当前名单检查参与者，找不到时直接提示。重建 Agent 时使用最新姓名。只靠 `get_participants` 检查会漏掉模型没有调用它的情形。

### 刷新后继续同一局

为保留工具查询、推理签名和等待送达的插话，读心术将对局、Pi 消息、插话队列和模型配置标识作为一条记录写入 IndexedDB。每个聊天的每个资料空间保留最近一局，开新局覆盖，清除本局删除。封存答案只在对局里，存档不包含连接密钥、请求头或工具执行函数。

玩家发消息时保存输入，Pi 接收完同批插话后再次保存，避免把部分出队的中间状态写入存档。工具调用与各步结果按顺序保存。已完成的正文在发言生效后保存，失败或截断的输出不作为模型历史。恢复时对最后一批缺失的工具结果补上取消标记，已生效的动作不重放。

同一模型配置下用原消息初始化 Agent，待送达的输入按原顺序交还给 Pi。若仍欠玩家回复，恢复到暂停状态。页面加载本身不会发送请求。连接、地址、模型或剧情查询权限发生变化时，保留对局，下一次互动按公开记录重建模型上下文。

### 为什么要在 `streamFn` 里读连接？

[设置](../../src/apps/settings/settings-service.ts) 的 `getConnection(id)` 和 [ST 传输](../../src/infrastructure/host/ai-transport.ts) 的 `createStream()` 都会复制连接配置。`createStream()` 只创建发送函数，调用这个函数才会发请求。Pi 在一次运行开始时取出 `streamFunction`，本次工具循环后续请求继续调用它。

模拟第一次请求发出后更新密钥、请求头和最大输出，再让角色调用工具。三种写法都只使用一个 Agent。

| 写法                                    | 第一次请求 | 工具后的请求 | 下一次启动 Pi |
| --------------------------------------- | ---------- | ------------ | ------------- |
| 创建 Agent 时固定发送函数与参数         | 旧         | 旧           | 旧            |
| 设置变化时替换 `agent.streamFunction`   | 旧         | 旧           | 新            |
| 固定 `streamFn`，调用时按已选 ID 读快照 | 旧         | 新           | 新            |

第三种不需要临时修改 Agent。它会让参数比现有实现更早生效，采用这一生效时机。Pi 的 `getApiKey` 只提供密钥，当前 ST 传输要求鉴权和请求头来自同一份连接快照，直接通过该钩子传密钥会在发送前被拒绝。

## 五个操作如何配合

一次 `prompt()` 或 `continue()` 可以跨越多个 Turn。玩家看到的发言、Pi 的 Turn、底层 HTTP 请求，三者的次数都可能不同。

已有对话的后续输入共用 Pi 的 Steering 队列。每条输入单独成消息，Pi 一次取走当时排队的全部消息。

| 玩家操作   | 游戏与 Pi 各做什么                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------- |
| 空闲时发送 | 调用 `steer(消息)` 入队，再调用 `continue()`。空闲时单独调用 `steer()` 不会发起请求。                |
| 立即打断   | 新消息入队，取消正在进行的请求或等待。等旧运行退出、工具结果配齐后，接着回应。                       |
| Steer      | 只入队。让模型说完当前这句话、执行完同批工具，再由 Pi 在下一次请求前接收插话。                       |
| 停止       | 记录玩家要暂停，取消当前运行或等待。保留已发生的动作和已提交的输入，不再自动发起请求。               |
| 继续       | 恢复回应，沿用已有输入和工具结果，连同仍在队列中的消息一起继续。无需再发一条内容为“继续”的玩家消息。 |

**为什么空闲时也考虑走队列？** 玩家在生成中插话 A，点停止，此时 A 仍在队列，接着又发送 B。实测 `prompt(B)` 会先写 B，再取走 A，模型读到的顺序为 B、A。改用 `steer(B)` 加 `continue()`，顺序为 A、B。队列为空时正常使用 `prompt(B)` 也成立。

**为什么还需要区分停止和立即打断？** 都会调用 `abort()`，区别在于退出后玩家是否还在等回复。实测在首个请求发出前就取消，Pi 已经把输入写入历史，队列为空，HTTP 请求数却是零。单凭 `hasQueuedMessages()` 无法决定要不要继续。反过来，玩家停止时即使队列非空也不能自动重启。

### 一段对话只由一处启动 Pi

读心术已有的 `phase` 表示玩家是否还在等回复。另需知道上一次回应是否还在进行，包括 Pi 运行、清理失败消息和等待重试。两个事实不能合并。玩家点停止时已经暂停，Pi 可能还在为工具补结果。等待重试时玩家仍在等回复，Pi 却已经空闲。

只在没有任务时启动回应。任务还在时，Steer 只入队，立即打断再取消当前请求或等待，停止则先把状态改成暂停再取消。由原任务等 Pi 结束并清理历史。如果玩家已点继续，或打断后还有输入需要回答，就由它继续。这样连续插话不必给每条消息各排一个 `#reply()`。单独使用 Pi 的 `waitForIdle()` 会漏掉会话自己的清理和等待。

实测在 503 后的等待期间用 Steer 连发 A、B，原定等待结束后只发一次请求。若 A 之后立即打断两次，等待立刻取消，下一次请求依次包含 A、B、C。停止后保持暂停，停止后立即点继续也只有一处发起请求。这里暂按 Steer 保留原定等待时间推导。

### 每个 Turn 的结果

在创建 Agent 时提供 Pi 的 `finishTurn`，就能在同批工具执行完、下一批 Steer 输入被取走前处理发言。游戏无需另订阅 `turn_end`。工具动作仍在 [execute](../../src/apps/mind-reader/mind-reader-tools.ts) 当场生效，[finalSpeech](../../src/apps/mind-reader/mind-reader-agent.ts) 只选完整纯文本。

停止时先让 Pi 为未执行工具补齐取消结果，再阻止它继续取队列。实测文本截断时若队列里还有 A，Pi 默认会把半截正文和 A 一起送入下一次请求。`error` 和 `aborted` 本身会让 Pi 退出。

**两份记录可以有不同的顺序。** 角色正在生成第一句话时，玩家用 Steer 补充 A、B。实测一次 `prompt()` 产生两句完整发言，只在整个运行结束时取最后一句会漏掉第一句。

```text
对局记录的发生顺序   A → B → 第一句 → 第二句
Pi 实际看到的顺序    第一句 → A → B → 第二句
```

第一句生成时还没读到 A、B。按实际发生顺序展示对局，按 Pi 接收顺序续聊，两边都准确。只有重建对话时才用公开记录重新交代发生过的事。

### 手动继续和会话层重试可以共用同一个恢复步骤

末尾是 `user` 或有效的 `toolResult` 时可直接继续。末尾是失败的 `assistant` 且没有排队消息时，直接 `continue()` 会被拒绝。即使关闭所有自动重试，玩家手动继续时也要解决这个问题。

可以在运行退出后检查最后一条助手消息。以下两种情况都可能发生在刚执行完 `say` 之后。

```text
工具执行期间停止     user → assistant(say) → toolResult
下一次回复被截断     user → assistant(say) → toolResult → assistant(length) → 未执行的工具结果
```

第一行完整保留。第二行从 `assistant(length)` 起移除，保留前面的发言和结果。原生 Pi 会给截断回复中的工具补上未执行结果，单删末尾一条可能留下半截调用。实测对 `error`、`aborted`、带两个工具的 `length` 以及工具执行期间停止，按最后一条助手消息的结束原因处理后再 `continue()`，发言都只执行了一次。失败原因留给页面和日志。

这个做法以旧运行已经完全退出、后续输入仍由 Pi 队列保管为前提。它有机会省掉每次进入 `streamFn` 时记录消息长度的工作。能手动继续的情况中，只有一部分适合自动重试。

### 游戏规则会影响插话方式

模拟角色在一条回复中依次提问、查询、猜测。玩家在查询期间正式回答，`play()` 立即解除了待答状态。若只用 Steer，旧回复里预先生成的猜测此时就能通过校验，模型却要等猜测执行后才看到玩家的回答。立即打断则只保留提问，后面的猜测不会消耗次数。

这就是正式回答、判定和认输固定为立即打断的原因。只有聊天按玩家选择处理。

## 503 之后，角色应该先回答哪一句？

**当前推导采用会话层重试。** 读心术调用传输时关闭底层自动重试，其他 App 可以继续使用原有策略。旧版 `runWithRetries` 同样会关闭传输重试，该函数现已随读心术迁出 `runAgent` 一并删除。

设玩家先说 X「它是动物」。角色调用 `say` 说「让我想想」，下一次请求收到 503。等待期间，玩家用 Steer 补充 A「它喜欢吃鱼」。以下是两条路径的实测结果。

| 对比项                 | 请求层重试                                                    | 会话层重试                                                      |
| ---------------------- | ------------------------------------------------------------- | --------------------------------------------------------------- |
| 等待发生在哪里         | 同一次 `streamFn` 调用内，Pi 仍在运行                         | Pi 已因错误退出，会话等待后调用 `continue()`                    |
| 恢复后的第一份请求     | 重发含 X 的原请求，A 还在队列                                 | 沿用 X 和已有工具结果，Pi 一并取出 A                            |
| 模型接下来只回纯文本时 | 先回应 X，再回应 A。含最初的工具请求和 503，共 4 次 HTTP 请求 | 直接回应 X 和 A。含最初的工具请求和 503，共 3 次 HTTP 请求      |
| 等待期间点停止         | `agent.abort()` 可以取消传输的等待                            | 会话还要取消自己的等待，此时 `agent.abort()` 没有活动运行可取消 |
| 对玩家的含义           | 保留原先这次提问的输入，成功后再听插话                        | 失败结束了本次 Turn，恢复时可以听取新线索                       |

没有插话时，两边都用相同请求体恢复。改成立即打断时，两边都能取消等待，直接带上 A。两种情况下「让我想想」都只执行一次。表中请求数取决于这个例子的模型输出，不能据此推断普遍的费用差异。

请求层做法适合要求原样重发的场景。会话层做法能在恢复时使用新输入，也便于按具体错误决定如何继续。无论选哪一层，重试次数和间隔都只由该层执行。工具校验失败由 Pi 作为结果交回模型。

Pi 1.10.0 的 [Coding Agent 设置](https://github.com/earendil-works/pi/blob/v1.10.0/packages/coding-agent/docs/settings.md#network-and-retries) 默认开启会话层重试，关闭 Provider 重试。[AgentSession](https://github.com/earendil-works/pi/blob/v1.10.0/packages/coding-agent/src/core/agent-session.ts) 负责判断错误、排除失败尝试、等待和继续。Phone 的 [ST 传输](../../src/infrastructure/host/ai-transport.ts) 已另有用法，在 `streamFn` 内调用 Pi AI 的 `retryAssistantCall()`，只为尚无输出的部分临时故障重试，底层 Provider 重试仍关闭。

## 去掉轮次后，重试怎么算？

**自动重试只数连续失败。** 模型成功返回正文或工具调用，就在已有的 `finishTurn` 中清零。假设允许自动重试一次，角色要先调用 `say`，再根据结果生成下一句。

```text
请求 1   503 → 重试成功 → say 执行一次
请求 2   503 → 重试成功 → 完整发言
```

实测直接把整段 `prompt()` 和后续 `continue()` 交给同一次 `retryAssistantCall()`，第 3 次 HTTP 请求就失败退出。第一次重试成功后，Pi 会执行工具并请求下一句，等 `continue()` 返回时看到的是第二个 503。改为在模型成功返回时清零，两次失败都能恢复，共发出 4 次 HTTP 请求，工具只执行一次。无需用 `prepareRequest` 计数、比较消息对象或识别新一轮开始的时机。

**等待期间收到 Steer 不重置次数。** Steer 只追加输入，保留原定等待和已用的重试次数。假设只允许重试一次，首次 503 后玩家补充 A、B，恢复时模型能看到两条线索。若仍收到 503，就报告失败，玩家可以手动继续。这样连续补充线索不会让一个持续报错的服务反复获得重试机会。直接打断和手动继续则结束上一次尝试，重新计算。

实验仅对没有生成内容、且 Pi AI 的 `isRetryableAssistantError` 判为临时错误的回复自动重试。部分输出断流和截断保留手动继续的机会。等待可复用 Phone 的 [delay](../../src/core/ai/delay.ts)，与活动请求一起接受打断和停止。

## 各个 App 实际需要 Pi 做什么？

重构前 9 个生产调用点都创建 `Agent` 并调用 Phone 的 [runAgent](../../src/core/ai/agent-run.ts)。如果从每个功能想得到的结果出发，6 个入口只要一条模型回复，2 个要执行一项带工具的任务，只有读心术要在运行结束后保留同一个 Agent。下表列出各入口的原有设置和建议的调用方式。此次只迁移读心术。

| 调用入口                                                         | 需要的结果与过程                                 | 现有输出上限 / 超时 | 调用方式 |
| ---------------------------------------------------------------- | ------------------------------------------------ | ------------------- | -------- |
| [微信回复](../../src/apps/wechat/wechat-generation.ts)           | 单聊和群聊一次生成，拿到完整回复后再解析         | 10240 / 300 秒      | 消息流   |
| [微信其他生成](../../src/apps/wechat/wechat-ai-output.ts)        | 朋友圈、配图描述等，由各功能校验输出             | 10240 / 300 秒      | 消息流   |
| [校园社区](../../src/apps/campus-community/campus-generation.ts) | 发帖或互动，一次拿到整批结果                     | 10240 / 300 秒      | 消息流   |
| [日记](../../src/apps/diary/diary-generation.ts)                 | 感知思考开始，完整生成正文或配图描述             | 均由日记设置提供    | 消息流   |
| [备忘录](../../src/apps/notes/notes-generation.ts)               | 边生成边显示正文，最后检查完整性                 | 4096 / 未指定       | 消息流   |
| [连接测试](../../src/apps/settings/model-connection-test.ts)     | 流式显示问候，允许展示截断文本                   | 64 / 默认 60 秒     | 消息流   |
| [浏览器](../../src/apps/browser/browser-generation.ts)           | 串行读写作品副本，展示步骤，成功后返回作品       | 32768 / 未指定      | `Agent`  |
| [地图](../../src/apps/map/map-generation.ts)                     | 装入已保存的历史，在草稿上执行工具，保留有效消息 | 均未指定            | `Agent`  |
| [读心术](../../src/apps/mind-reader/game-service.ts)             | 对局内连续对话，生成中插话，停止后恢复           | 游戏设置 / 未指定   | `Agent`  |

### 一次生成只取一条消息

Pi 的 `StreamFn` 已经返回可迭代的消息流。只想要最终结果时直接等待 `result()`。需要显示过程时先消费 `text_delta` 或 `thinking_delta`。这里的 `signal` 已包含调用方要求的取消和超时。

```ts
const send = transport.createStream(connection, { app, operation });
const context = normalizeContext({
  systemPrompt,
  messages: [{ role: "user", content: prompt, timestamp: Date.now() }],
});
const stream = await send(createCompletionModel(connection.model), context, { signal, maxTokens });
if (onUpdate) {
  for await (const event of stream) {
    if (!signal.aborted) onUpdate(event);
  }
}
const reply = await stream.result();
```

这段重复工作可以在 Core 写成一个普通函数，接收明确的连接、输入和请求参数，返回 Pi 的 `AssistantMessage` 和是否超时。实验用 `AbortSignal.any` 合并调用方信号和已有的超时信号，只设置一次超时。这样也能取消只监听 `signal` 的预览传输。

仍由应用检查结束原因、意外工具、空正文和业务格式。Pi 已有 `contentText(reply.content, "")`，显式传空分隔符可保持目前拼接正文的行为。连接测试接受带正文的 `length`，日记和微信则拒绝保存，公共函数不能替它们决定。

**空工具列表仍然会进入工具循环。** 用当前备忘录代码模拟模型第一次返回未注册的工具，第二次返回正文。Pi 把工具错误送回模型，备忘录发出两次请求并接受了第二次正文。换成直接读取消息流，只发一次，备忘录原有的结果校验随即拒绝工具调用。其余五个入口也可以在拿到结果后检查工具，省去监听 `message_end` 并抢先 `abort()` 的逻辑。

### 地图和浏览器每条用户指令创建一个 Agent

这里的一次生成从用户提交一条有效指令、应用开始调用模型算起，到这条指令完成、失败或被取消为止。同一条指令内的多次请求、工具调用和自动重试都复用该实例。下一条指令重新创建 Agent 和工作副本。这样做沿用当前实现，Pi 也允许复用实例。

例如用户在地图里说「在学校旁加一家书店」，模型先读地图、修改草稿、检查结果，再返回提案，全程共用一个 Agent。接着说「把书店移到街对面」，[地图服务](../../src/apps/map/map-service.ts)重新装入历史和当前草稿。浏览器同理，[一次生成](../../src/apps/browser/browser-service.ts)可以连续读写多个文件。

[地图现有代码](../../src/apps/map/map-generation.ts)已经把 `input.history` 放进 `initialState.messages`。Pi 用它初始化本次运行，应用选择写回哪些消息。下次换一份草稿和工具，仍可以继续上次的对话。是否使用 Steer 不影响这个选择。

```ts
const agent = new Agent({
  initialState: {
    model: createCompletionModel(input.connection.model),
    systemPrompt: mapAgentSystemPrompt,
    messages: input.history,
    tools: draft.tools,
  },
  toolExecution: "sequential",
  streamFn: input.transport.createStream(input.connection, {
    app: "map",
    operation: "地图提案",
    maxRetries: 1,
  }),
  prepareRequest,
  finishTurn,
});

// 此处省略外部取消和进度订阅的接线。
await agent.prompt(input.prompt);
```

- 地图在 `prepareRequest` 记录已配齐工具结果的有效历史。成功时从 `agent.state.messages` 去掉初始系统消息和传入历史，保存本次新增消息。失败时保留最后一次有效记录，过滤掉未完成的工具调用。
- 浏览器保存作品、指令和回复摘要，每次把选定的历史编进新提示词。它继续使用独立的工作副本。截断时用 `finishTurn` 结束循环，省掉 `truncated` 标记和下一次请求前的拦截。
- 两者都由 Pi 执行工具和维护当前运行的消息。应用在 `catch` 与 `finally` 中处理失败和清理，决定是否提交草稿。

直接调用 `runAgentLoop()` 也通过了实验，但需要应用自行组织系统消息、工具声明和消息转换。保留 `Agent` 可以沿用 Pi 的初始化与异常处理，也和读心术使用同一套 API。

### 读心术要保留同一个 Agent

读心术需要在模型生成时调用 `steer()`、观察流式状态、停止后继续。直接使用 `Agent` 就能保留这些能力。换成底层循环要自己提供插话队列、历史和运行状态，得不偿失。

## Phone Core 需要提供什么？

**保留 `AiTransport.createStream(connection, options)` 返回原生 `StreamFn`。** 本次无需扩展接口。迁移地图和浏览器时可考虑支持 `maxTokens` 和 `maxRetries`，作为这次绑定的默认请求参数。调用 `StreamFn` 时显式传值优先，包含 `maxRetries: 0`。取消信号由每次调用传递。生产和[预览](../ui/preview-ai-transport.ts)沿用同一接口。

Pi 1.10.0 的 `Agent` 构造选项没有这两个参数。浏览器可以把已有的 32768 和 1 交给 `createStream`，地图只传原有的 `maxRetries: 1`。二者无需再包装发送函数。读心术在调用时读取动态设置，显式关闭传输重试。Core 不选择连接，也不依赖设置 App。六个单次生成入口可以共用一个普通函数，直接调用现有传输。

读心术直接使用 Pi 的 `Agent`、消息类型、队列、工具循环和取消信号。创建这个 Agent 只用到 Phone 的两项能力。

- [createCompletionModel](../../src/core/ai/agent-run.ts) 把游戏选定的模型 ID 转成 Pi 需要的模型描述。它可以独立于 `runAgent` 使用。
- [AiTransport.createStream](../../src/core/ai/public.ts) 接收明确的连接快照，返回 Pi 能调用的 `StreamFn`。ST 适配器负责鉴权、协议转换、取消传递、请求日志和诊断。[游戏中心](../../src/apps/game-center/game-models.ts) 负责选哪个连接，[设置](../../src/apps/settings/public.ts) 负责按 ID 提供快照。Core 无需读取游戏偏好。

这里还有一项公共能力值得从 [AgentActivity](../../src/core/ai/agent-activity.ts) 留下来。展示错误时要按**实际发送请求的那份凭据**遮蔽密钥和请求头值。实验模拟请求发出后更新密钥，旧请求的错误正文回显了旧凭据。若报错时重新查询设置，现有 `requestError` 就遮不住旧值。本次保留传输的原始错误契约，读心术在 `finishTurn` 用本次请求的快照遮蔽提示中的凭据，随后释放快照。原始诊断仍留在日志中。

会话层重试可以复用 Pi AI 的错误判断和 Phone 的可取消等待。游戏决定是否继续、等待多久、哪种输入要打断。先复用现有接口，暂不引入通用会话类或统一的 Agent 工厂。

### 将 Phone 的 `runAgent` 标为弃用

已给[现有函数](../../src/core/ai/agent-run.ts)加上 [TypeScript 支持的 JSDoc 标记](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-0.html#deprecated-support)。它提示调用者迁移，不改变运行行为，也不会单独导致编译失败。

```ts
/**
 * @deprecated 单次生成使用消息流。需要工具或持续对话时，直接使用 Pi Agent。
 */
```

已有调用可以继续运行，新增功能不再依赖它。六个单次生成入口暂时沿用原调用，读心术直接使用 `continue()`、`steer()` 和 `abort()`。地图和浏览器保留 `new Agent()`，迁移时直接调用 `prompt()`。

`agent.prompt()` 没有外部 `signal` 参数。地图和浏览器仍需在发起前检查取消，运行中把外部取消转给 `agent.abort()`，停止转发迟到进度，结束后解除监听。等两个调用点迁完，再看是否值得共享这几行。先不另造一个同职责的运行函数。旧引用清空后再删除 `runAgent`，保留独立的 `createCompletionModel`。

## 本次落地

- [MindReaderService](../../src/apps/mind-reader/game-service.ts) 直接把校验通过的输入交给 Pi。删除了 `#dispatch()`、`#reply()`、`#connect()`、按输入串联的任务、消息游标和确认写入的订阅。由 `#respond()` 统一启动回应并处理退出。
- [ReaderConversation](../../src/apps/mind-reader/mind-reader-agent.ts) 复用一个 Pi Agent，按请求读取连接配置。清除不完整回复后，自动重试和手动继续都从有效消息恢复。玩法无需维护轮次或给继续操作编造新输入。
- [Agent 记录页面](../../src/frontend/agent/agent-history.tsx) 只观察当前 Agent 的消息和队列，重建后展示新对话。实际请求次数和失败详情从 Phone 日志核对。

## 讨论阶段的验证依据

**精简运行函数的对照实验。** 此实验仍调用精简版 `runAgent`，未覆盖地图和浏览器移除该函数后的接线。 在 Node 进程内替换 8 个调用点。六个入口直接使用消息流，地图和浏览器保留 `new Agent()`，改用精简的 `runAgent` 和带默认请求参数的发送函数。12 个测试文件共 180 项通过，其中单次生成相关 136 项，工具任务相关 44 项。为尚未迁移的读心术和旧运行测试保留原函数时，内存原型也通过了项目 TypeScript 检查。这组测试不含读心术和旧运行函数自身。

**底层循环的对照实验。** 原实现和直接使用 `runAgentLoop` 的版本也通过了同一组 180 项测试。保留 `new Agent()` 的依据是历史管理和代码可读性。可对照[浏览器测试](../../src/apps/browser/browser-service.test.ts)、[地图工具测试](../../src/apps/map/map-tools.test.ts)和[地图历史测试](../../src/apps/map/map-service.test.ts)。

使用本地 Pi 1.10.0、Phone ST 传输和模拟 HTTP 响应，在内存中对比请求、Pi 消息顺序和工具执行次数。另用 Phone 设置服务、`watchReaderModels` 和剧情工具验证连接变更。一次实验在提问后改地址并提交回答，新请求只含公开记录，回答出现一次，旧资料和迟到发言未带入。随后关闭剧情查询，重建后仅保留 6 个动作工具。

截断工具和本地异常另用模拟 `streamFn` 验证。请求层使用现有传输重试。会话层按 Pi 的做法模拟，关闭传输重试，用测试控制等待结束的时机，再从有效历史继续。未运行完整 Coding Agent，也未请求真实模型。

关键入口为 Pi 的 [Agent](https://github.com/earendil-works/pi/blob/v1.10.0/packages/agent/src/agent.ts) 和 [工具与消息循环](https://github.com/earendil-works/pi/blob/v1.10.0/packages/agent/src/agent-loop.ts)。本次更新了[对局测试](../../src/apps/mind-reader/game-service.test.ts)和[旧调用方测试](../../src/infrastructure/host/ai-agent-run.test.ts)，沿用[传输测试](../../src/infrastructure/host/ai-exchange.test.ts)。连续输入验证顺序和次数，截断及部分输出断流验证手动继续。
