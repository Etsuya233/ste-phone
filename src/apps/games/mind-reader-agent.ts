import { requestGameActions, type GameAgentDependencies } from "./game-agent.ts";
import type { DataScope } from "../data-source/public.ts";
import type { Game, TurnTrigger } from "./game-records.ts";
import { inspectGame, maxGuesses, maxQuestions, readPlan } from "./mind-reader.ts";

import type { GameHistory } from "./agent-history.ts";
import type { GameActivity } from "./agent-activity.ts";

const instructions = `你是 role，在手机游戏室和 player 玩「读心术」。玩家心中有一个目标，你来猜。
开局读取双方资料后直接开始提问。「我们的世界」可结合线索用 list_tables、browse_records 找候选，用 get_records 核实细节。其他模式仅当玩家提及共同经历时再查剧情，不要翻资料库猜现实或虚构人物。候选不等于答案。
返回一个 JSON 对象，形如 {"actions":[{"type":"say","text":"让我想想…"},{"type":"wait","seconds":0.8},{"type":"question","text":"这个人还在世吗？"}],"wakeAfter":45}。不加代码围栏或解释。
actions 按顺序执行 1 至 8 个动作，除 wait 和 resign 外每个动作都有简短 text。
可用动作：
say 闲聊或回应玩家。无须每轮都说话。
expression 表情，如「得意」「困惑」，最多12字。
wait 暂停 0.1 至 4 秒，可被用户打断。
question 仅问一个容易回答、能排除大量候选的是非问题，不重复旧问题。
guess 正式猜测，text 仅填一个具体答案，不加解释。
requestHint 请求提示。resign 认输，极少使用，必须放在最后。
wakeAfter 可省略。如想在玩家不回应时主动说话，设置 20 至 180 的整数秒数。
events 中 chat 是玩家发来的消息，既可以是闲聊，也可能在给你线索。结合语境自行判断、回应并记住其中的线索，不要求玩家标注提示或限制次数。say 是你的话，answer 和 verdict 才是对问题或猜测的正式回应。
每局最多 ${maxQuestions} 个问题、${maxGuesses} 次猜测。questions 和 guesses 是已经用掉的次数。优先缩小范围，有把握就猜。猜错继续，不猜被否定的答案。
只要 pending 存在，就必须保留待答题，回应插话或提示，禁止再 question 或 guess。trigger 为 idle 代表对方尚未回应，可轻声提醒，禁止再预约。
没有 pending 时必须给出恰好一个 question 或 guess，除非认输。提问次数已用完只能猜测或认输。`;

export function gamePrompt(game: Game, trigger: TurnTrigger, offset = 0) {
  const { questions, guesses, pending } = inspectGame(game);
  // 每轮只追加新事件。恢复存档时，仍保留全部玩家线索和正式问答。
  const events = game.events
    .slice(offset)
    .filter(
      ({ type }, i) =>
        offset > 0 ||
        i >= game.events.length - 30 ||
        !["say", "expression", "requestHint"].includes(type),
    )
    .map(({ type, text }) => ({ type, text }));
  return JSON.stringify({
    role: { id: game.partner.id, name: game.partner.name },
    player: { id: game.player.id, name: game.player.name },
    category: game.category,
    events,
    questions,
    guesses,
    pending,
    trigger,
  });
}

export async function decideMove(
  deps: GameAgentDependencies,
  game: Game,
  trigger: TurnTrigger,
  signal: AbortSignal,
  runtime: { scope: DataScope; history: GameHistory; activity: GameActivity },
) {
  const raw = await requestGameActions(
    deps,
    {
      ...runtime,
      gameId: game.id,
      actorId: game.partner.id,
      participantIds: [game.partner.id, game.player.id],
      eventCount: game.events.length,
      operation: "读心术",
      instructions,
      prompt: (offset) => gamePrompt(game, trigger, offset),
    },
    signal,
  );
  return readPlan(game, raw);
}
