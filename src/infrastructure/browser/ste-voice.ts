import type {
  SpeechSynthesis,
  SteVoiceProvider,
  SteVoiceStatus,
} from "../../core/speech/public.ts";

type SteVoiceHost = Pick<EventTarget, "addEventListener" | "removeEventListener"> & {
  STE_VOICE_API?: unknown;
};

interface SteVoiceApi {
  apiVersion: 1;
  getStatus(): SteVoiceStatus;
  synthesize(text: string, signal: AbortSignal): Promise<Blob>;
}

interface CacheableSteVoiceApi extends SteVoiceApi {
  getCacheKey(): string | null;
  synthesizeWithCacheKey(text: string, signal: AbortSignal): Promise<SpeechSynthesis>;
}

function hasCacheApi(api: SteVoiceApi): api is CacheableSteVoiceApi {
  const candidate = api as Partial<CacheableSteVoiceApi>;
  return (
    typeof candidate.getCacheKey === "function" &&
    typeof candidate.synthesizeWithCacheKey === "function"
  );
}

const unavailable = {
  available: false,
  message: "请启用支持声乐园的 STE Voice 版本，然后刷新酒馆。",
} as const;
const changeEvent = "ste-voice:changed";

export function createSteVoiceProvider(host: SteVoiceHost): SteVoiceProvider {
  let snapshot: SteVoiceStatus = unavailable;

  function currentApi() {
    const api = host.STE_VOICE_API as Partial<SteVoiceApi> | undefined;
    return api?.apiVersion === 1 &&
      typeof api.getStatus === "function" &&
      typeof api.synthesize === "function"
      ? (api as SteVoiceApi)
      : undefined;
  }

  return {
    getStatus() {
      const status = currentApi()?.getStatus() ?? unavailable;
      // The extension can return a new object on every read. React subscribers use a stable snapshot.
      if (status.available) {
        if (
          !snapshot.available ||
          snapshot.voiceId !== status.voiceId ||
          snapshot.model !== status.model
        ) {
          snapshot = status;
        }
      } else if (snapshot.available || snapshot.message !== status.message) {
        snapshot = status;
      }
      return snapshot;
    },
    subscribe(listener) {
      host.addEventListener(changeEvent, listener);
      return () => host.removeEventListener(changeEvent, listener);
    },
    async getCacheKey() {
      const api = currentApi();
      return api && hasCacheApi(api) ? api.getCacheKey() : null;
    },
    async synthesizeWithCacheKey(text, signal) {
      const api = currentApi();
      if (!api) {
        throw new Error(unavailable.message);
      }
      if (hasCacheApi(api)) {
        return api.synthesizeWithCacheKey(text, signal);
      }
      return { audio: await api.synthesize(text, signal), cacheKey: null };
    },
    async synthesize(text, signal) {
      const api = currentApi();
      if (!api) {
        throw new Error(unavailable.message);
      }
      return api.synthesize(text, signal);
    },
  };
}
