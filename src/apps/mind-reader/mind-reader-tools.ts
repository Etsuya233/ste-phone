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
    action("say", "向玩家发送聊天消息的唯一方式。每次调用发送一条独立消息，可以连续调用。"),
    action("thought", "以角色的口吻写一段没说出口的内心独白。玩家会在对话里看到它。"),
    action("expression", "更新名字下方的简短表情或状态，例如「得意」「挑眉」。再次更新前会保留。"),
    action(
      "question",
      "正式提出一个是非问题，消耗一次提问机会。问题直接展示给玩家，无需再用 say 复述。",
    ),
    action("guess", "正式猜测一次，消耗一次猜测机会。text 只填一个具体答案，直接展示给玩家判定。"),
    action("requestHint", "向玩家要一条提示，text 会直接展示给玩家。"),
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
