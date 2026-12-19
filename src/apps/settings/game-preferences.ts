import type { GameModelPreference, ModelPreference } from "./public.ts";
import type { PhoneSettings } from "./ports/settings-storage.ts";
import { validateGameAgent } from "./settings-migrations.ts";

export function gamePreferences(
  defaults: ModelPreference,
  read: () => PhoneSettings,
  save: (settings: PhoneSettings) => void,
): GameModelPreference {
  function getAgentOptions() {
    const settings = read();
    return (
      settings.gameAgent ?? {
        requestLimit: settings.gameRequestLimit ?? null,
        maxTokens: null,
        retries: 3,
        retrySeconds: 2,
      }
    );
  }
  return {
    ...defaults,
    getOverride: (app) => read().gameModelOverrides?.[app] ?? null,
    setOverride(app, id) {
      const settings = read();
      const overrides = { ...settings.gameModelOverrides };
      if (id === null) {
        delete overrides[app];
      } else {
        if (!settings.modelConnections.some((connection) => connection.id === id)) {
          throw new Error("游戏模型连接不存在");
        }
        overrides[app] = id;
      }
      save({ ...settings, gameModelOverrides: overrides });
    },
    mindReaderChatMode: () => read().mindReaderChatMode ?? "interrupt",
    setMindReaderChatMode(mode) {
      save({ ...read(), mindReaderChatMode: mode });
    },
    mindReaderStoryTools: () => read().mindReaderStoryTools ?? read().gameStoryTools ?? true,
    setMindReaderStoryTools(enabled) {
      const settings = { ...read(), mindReaderStoryTools: enabled };
      delete settings.gameStoryTools;
      save(settings);
    },
    getAgentOptions,
    setAgentOptions(change) {
      const gameAgent = { ...getAgentOptions(), ...change };
      validateGameAgent(gameAgent);
      const settings = { ...read(), gameAgent };
      delete settings.gameRequestLimit;
      save(settings);
    },
  };
}
