import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";
import { createCompletionModel, runAgent } from "../../core/ai/agent-run.ts";
import type { AiTransport } from "../../core/ai/public.ts";
import { gameModels, type ModelSource } from "./game-models.ts";
import { gameStream } from "./game-stream.ts";
import type { GameActivity } from "./agent-activity.ts";
import type { GameHistory } from "./agent-history.ts";

export interface GameAgentDependencies extends ModelSource {
  transport: AiTransport;
}

interface GameRequest<Plan> {
  gameId: string;
  parse(raw: string): Plan;
  history: GameHistory;
  activity: GameActivity;
  eventCount: number;
  operation: string;
  instructions: string;
  prompt: (offset: number) => string;
  tools: AgentTool[];
}

function createGameAgent<Plan>(
  deps: GameAgentDependencies,
  request: GameRequest<Plan>,
  signal: AbortSignal,
) {
  const { selected } = gameModels(deps);
  if (!selected) {
    throw new Error("请先选择游戏 API");
  }
  const connection = deps.connections.getConnection(selected.id);
  const { activity, tools } = request;
  const turn = request.history.begin(
    request.gameId,
    connection,
    request.eventCount,
    request.prompt,
    tools.map((tool) => tool.name),
  );
  const stream = deps.transport.createStream(connection, {
    app: "games",
    operation: request.operation,
  });
  const agent = new Agent({
    toolExecution: "sequential",
    initialState: {
      messages: turn.messages,
      model: createCompletionModel(connection.model),
      tools,
      systemPrompt: request.instructions,
    },
    streamFn: gameStream(
      stream,
      connection,
      deps.modelPreference.getAgentOptions(),
      activity,
      signal,
    ),
  });
  return { agent, turn };
}

// Pi 负责工具循环。动作无效时追加实际错误，继续同一轮，不向存档写入失败草稿。
export async function requestGameActions<Plan>(
  deps: GameAgentDependencies,
  request: GameRequest<Plan>,
  signal: AbortSignal,
): Promise<Plan> {
  const { agent, turn } = createGameAgent(deps, request, signal);
  const { activity, tools } = request;
  let plan: Plan | undefined;
  const { reply } = await runAgent(agent, turn.input, {
    signal,
    onEvent(event) {
      if (signal.aborted) {
        return;
      }
      activity.observe(event, tools);
      if (event.type !== "turn_end" || event.message.role !== "assistant") {
        return;
      }
      const { message, toolResults } = event;
      if (toolResults.length) {
        turn.recordTools(message, toolResults);
        return;
      }
      if (message.stopReason !== "stop") {
        return;
      }
      const text = message.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("");
      try {
        plan = request.parse(text);
      } catch (error) {
        const content = error instanceof Error ? error.message : String(error);
        activity.correction(content);
        agent.followUp({ role: "user", content, timestamp: Date.now() });
      }
    },
  });
  signal.throwIfAborted();
  if (reply?.role !== "assistant" || plan === undefined) {
    throw new Error(agent.state.errorMessage ?? "模型未返回动作");
  }
  turn.accept(reply);
  return plan;
}
