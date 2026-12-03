import {
  synthesisSpeedRange,
  validateElevenLabsApiKey,
  type SpeechTransport,
  type SpeechVoice,
} from "../../core/speech/public.ts";
import { createSteVoiceProvider } from "./ste-voice.ts";

const elevenLabsOrigin = "https://api.elevenlabs.io";

interface ElevenLabsVoicePage {
  voices: { voice_id: string; name: string }[];
  has_more: boolean;
  next_page_token?: string | null;
}

export function createBrowserSpeech(
  request = fetch,
  steVoice = createSteVoiceProvider(globalThis),
): SpeechTransport {
  return {
    steVoice,
    async generate(connection, input, signal) {
      if (connection.provider === "ste-voice") {
        return steVoice.synthesize(input, signal);
      }
      const headers = new Headers({ "Content-Type": "application/json" });
      let endpoint: URL;
      let body;
      if (connection.provider === "elevenlabs") {
        endpoint = new URL(
          "/v1/text-to-speech/" + encodeURIComponent(connection.voice),
          elevenLabsOrigin,
        );
        endpoint.searchParams.set("output_format", "mp3_44100_128");
        headers.set("xi-api-key", connection.apiKey);
        body = {
          model_id: connection.model,
          text: input,
          voice_settings: synthesisSpeedRange(connection) ? { speed: connection.speed } : undefined,
        };
      } else {
        endpoint = new URL(connection.endpoint);
        if (endpoint.protocol === "http:" && location.protocol === "https:") {
          throw new Error("当前页面使用 HTTPS，请填写 HTTPS 语音接口地址");
        }
        if (connection.apiKey) {
          headers.set("Authorization", `Bearer ${connection.apiKey}`);
        }
        body = {
          model: connection.model,
          voice: connection.voice,
          speed: connection.speed,
          input,
          response_format: "mp3",
          instructions: connection.instructions?.trim() || undefined,
        };
      }
      const response = await requestSpeech(request, endpoint, {
        method: "POST",
        headers,
        signal: AbortSignal.any([signal, AbortSignal.timeout(150000)]),
        body: JSON.stringify(body),
      });
      const audio = await response.blob();
      if (!audio.size || !audio.type.startsWith("audio/")) {
        throw new Error("语音接口未返回可播放的音频");
      }
      return audio;
    },
    async listElevenLabsVoices(apiKey, signal) {
      validateElevenLabsApiKey(apiKey);
      const endpoint = new URL("/v2/voices", elevenLabsOrigin);
      endpoint.searchParams.set("page_size", "100");
      endpoint.searchParams.set("include_total_count", "false");
      const voices = new Map<string, SpeechVoice>();
      const options = {
        headers: { "xi-api-key": apiKey },
        signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      };
      for (;;) {
        const response = await requestSpeech(request, endpoint, options);
        const page = (await response.json()) as ElevenLabsVoicePage;
        for (const { voice_id: id, name } of page.voices) {
          voices.set(id, { id, name });
        }
        if (!page.has_more) {
          return [...voices.values()];
        }
        if (
          !page.next_page_token ||
          endpoint.searchParams.get("next_page_token") === page.next_page_token
        ) {
          throw new Error("ElevenLabs 音色列表的分页信息无效");
        }
        endpoint.searchParams.set("next_page_token", page.next_page_token);
      }
    },
  };
}

async function requestSpeech(request: typeof fetch, endpoint: URL, options: RequestInit) {
  const response = await request(endpoint.href, {
    ...options,
    credentials: "omit",
    redirect: "error",
  }).catch((error: unknown) => {
    if (error instanceof TypeError) {
      throw new Error("无法直连语音接口，请检查地址、HTTPS 证书与 CORS 配置", { cause: error });
    }
    throw error;
  });
  if (!response.ok) {
    const body = (await response.text()).trim();
    const detail = body.startsWith("{") ? body.slice(0, 300) : "";
    throw new Error(`语音请求失败（HTTP ${response.status}）${detail ? ` ${detail}` : ""}`);
  }
  return response;
}
