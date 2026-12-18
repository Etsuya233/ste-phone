import { readGameData, type GameStorage } from "../../apps/mind-reader/game-records.ts";
import type { StChatMetadataStorage } from "./chat-metadata-storage.ts";

function readSpaces(value: unknown): Record<string, unknown> {
  if (value === undefined) {
    return {};
  }
  if (
    !value ||
    typeof value !== "object" ||
    !("version" in value) ||
    value.version !== 1 ||
    !("spaces" in value) ||
    !value.spaces ||
    typeof value.spaces !== "object" ||
    Array.isArray(value.spaces)
  ) {
    throw new Error("读心术存储格式无效");
  }
  return value.spaces as Record<string, unknown>;
}

export function createStGameStorage(metadata: StChatMetadataStorage): GameStorage {
  return {
    read(chatId, space) {
      const spaces = readSpaces(metadata.read(chatId, "games", "读心术"));
      return Object.hasOwn(spaces, space) ? readGameData(spaces[space]) : null;
    },
    async write(chatId, space, data) {
      const saved = readGameData(data);
      await metadata.write({
        chatId,
        key: "games",
        label: "读心术",
        // 同一聊天可能加载不同资料空间，排到写入时再与其他空间的最新记录合并。
        update: (previous) => ({ version: 1, spaces: { ...readSpaces(previous), [space]: saved } }),
      });
    },
  };
}
