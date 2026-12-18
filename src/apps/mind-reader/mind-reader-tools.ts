import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "typebox";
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

// 这里只接收计划。工具抛出的校验错误由 Pi 作为 toolResult 原样反馈，保存和播放由对局负责。
export function submitActions(
  game: Game,
  accept: (plan: ActionPlan) => void,
): AgentTool<typeof parameters> {
  return {
    name: "submit_actions",
    label: "提交游戏动作",
    description: "按顺序一次提交本轮所有动作。成功后本轮结束。",
    parameters,
    async execute(_id, args) {
      accept(readPlan(game, args));
      return { content: [{ type: "text", text: "已接收" }], details: undefined, terminate: true };
    },
  };
}
