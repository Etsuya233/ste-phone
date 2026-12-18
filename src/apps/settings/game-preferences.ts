import type { GameModelPreference, ModelPreference } from "./public.ts";
import type { PhoneSettings } from "./ports/settings-storage.ts";
import { validateGameRequestLimit } from "./settings-migrations.ts";

export function gamePreferences(
  defaults: ModelPreference,
  read: () => PhoneSettings,
  save: (settings: PhoneSettings) => void,
): GameModelPreference {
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
    storyToolsEnabled: () => read().gameStoryTools ?? true,
    setStoryTools: (enabled) => save({ ...read(), gameStoryTools: enabled }),
    getRequestLimit() {
      // 旧设置沿用每轮 6 次，只有主动选择“不限”才保存 null。
      const limit = read().gameRequestLimit;
      return limit === undefined ? 6 : limit;
    },
    setRequestLimit(limit) {
      validateGameRequestLimit(limit);
      save({ ...read(), gameRequestLimit: limit });
    },
  };
}
