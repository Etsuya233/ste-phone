import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "typebox";
import type { Game, PartnerEvent } from "./game-records.ts";
import { inspectGame, moveLabels, type Move } from "./mind-reader.ts";

const text = Type.Object({ text: Type.String() });

/** Pi 依次调用 execute。每一步都以当下的局面为准，规则错误直接交给 Pi 返回模型。 */
export function createGameTools(play: (action: Move) => Game): AgentTool[] {
  function perform(action: Move, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const game = play(action);
    const { questions, guesses, pending } = inspectGame(game);
    const details = { questions, guesses, pending, result: game.result };
    return { content: [{ type: "text" as const, text: JSON.stringify(details) }], details };
  }
  function action(name: PartnerEvent["type"], description: string): AgentTool<typeof text> {
    return {
      name,
      label: moveLabels[name],
      description,
      parameters: text,
      async execute(_id, { text }, signal) {
        return perform({ type: name, text }, signal);
      },
    };
  }

  return [
    action("say", "立即对玩家说一句话，之后还可以继续行动。"),
    action("expression", "展示简短表情，例如「得意」「困惑」。"),
    action("question", "正式提出一个是非问题，等待玩家回答。"),
    action("guess", "正式猜测一次，text 只填一个具体答案，等待玩家判定。"),
    action("requestHint", "向玩家要一条提示。"),
    {
      name: "resign",
      label: moveLabels.resign,
      description: "认输，玩家获胜。",
      parameters: Type.Object({}),
      async execute(_id, _args, signal) {
        return perform({ type: "resign" }, signal);
      },
    },
  ];
}
