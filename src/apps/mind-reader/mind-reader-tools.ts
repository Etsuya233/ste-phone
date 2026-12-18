import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "typebox";
import { createStoryTools, type StoryToolOptions } from "../data-source/public.ts";
import type { Game } from "./game-records.ts";
import { moveLabels, readPlan, type ActionPlan } from "./mind-reader.ts";

const parameters = Type.Object({
  actions: Type.Array(
    Type.Object({
      type: Type.String({
        enum: [...Object.keys(moveLabels), "wait"],
      }),
      text: Type.Optional(Type.String({ description: "除 wait、resign 外必填" })),
      seconds: Type.Optional(Type.Number({ description: "wait 的等待秒数" })),
    }),
  ),
  wakeAfter: Type.Optional(Type.Integer({ description: "主动提醒的秒数" })),
});

// 工具只接收本轮计划。校验错误由 Pi 反馈给模型，保存和播放由 GameSession 负责。
export function createDecisionTools(
  game: Game,
  story?: Pick<StoryToolOptions, "data" | "scope" | "signal">,
) {
  let plan: ActionPlan | undefined;
  const tools = story
    ? createStoryTools({
        ...story,
        actorId: game.partner.id,
        participantIds: [game.partner.id, game.player.id],
      })
    : [];
  const submit: AgentTool<typeof parameters> = {
    name: "submit_actions",
    label: "提交游戏动作",
    description: "按顺序一次提交本轮动作。成功后本轮结束。",
    parameters,
    async execute(_id, args) {
      if (plan) {
        throw new Error("本轮动作已提交");
      }
      plan = readPlan(game, args);
      return { content: [{ type: "text", text: "已接收" }], details: undefined };
    },
  };
  return {
    tools: [...tools, submit],
    get plan() {
      return plan;
    },
  };
}
