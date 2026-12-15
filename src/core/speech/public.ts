export interface PlaybackOptions {
  playbackRate: number;
  volume: number;
  preservePitch: boolean;
}

export interface VoiceOptions extends PlaybackOptions {
  voice: string;
  speed: number;
  instructions?: string;
}

export interface OpenAiSpeechConnection extends VoiceOptions {
  provider?: "openai";
  endpoint: string;
  model: string;
  voices: string;
  apiKey?: string;
}

export interface SpeechVoice {
  id: string;
  name: string;
}

export interface ElevenLabsSpeechConnection extends VoiceOptions {
  provider: "elevenlabs";
  model: string;
  voices: SpeechVoice[];
  apiKey: string;
}

export interface SteVoiceSpeechConnection extends PlaybackOptions {
  provider: "ste-voice";
}

export type DirectSpeechConnection = OpenAiSpeechConnection | ElevenLabsSpeechConnection;
export type SpeechConnection = DirectSpeechConnection | SteVoiceSpeechConnection;
export type SpeechProvider = NonNullable<SpeechConnection["provider"]>;

export type SteVoiceStatus =
  { available: true; voiceId: string; model: string } | { available: false; message: string };

export interface SpeechSynthesis {
  audio: Blob;
  cacheKey: string | null;
}

export interface SteVoiceProvider {
  getStatus(): SteVoiceStatus;
  subscribe(listener: () => void): () => void;
  synthesize(text: string, signal: AbortSignal): Promise<Blob>;
  getCacheKey(): Promise<string | null>;
  synthesizeWithCacheKey(text: string, signal: AbortSignal): Promise<SpeechSynthesis>;
}

export const defaultSpeechConnection: OpenAiSpeechConnection = {
  endpoint: "",
  model: "gpt-realtime-2.1-mini",
  voices: "marin,cedar,alloy,ash,ballad,coral,echo,sage,shimmer,verse",
  voice: "marin",
  speed: 1,
  playbackRate: 1,
  volume: 1,
  preservePitch: true,
};

export const defaultElevenLabsSpeechConnection: ElevenLabsSpeechConnection = {
  provider: "elevenlabs",
  model: "eleven_v3",
  voices: [],
  voice: "",
  apiKey: "",
  speed: 1,
  playbackRate: 1,
  volume: 1,
  preservePitch: true,
};

export const defaultSteVoiceSpeechConnection: SteVoiceSpeechConnection = {
  provider: "ste-voice",
  playbackRate: 1,
  volume: 1,
  preservePitch: true,
};

export const elevenLabsSpeechModels = [
  { id: "eleven_v3", name: "Eleven v3" },
  { id: "eleven_v4", name: "Eleven v4" },
  { id: "eleven_multilingual_v2", name: "Eleven Multilingual v2" },
  { id: "eleven_flash_v2_5", name: "Eleven Flash v2.5" },
];

export interface SpeechTransport {
  steVoice: SteVoiceProvider;
  /** Identity of the current effective synthesis settings, independent of segment text. */
  getCacheKey(connection: SpeechConnection): Promise<string | null>;
  /** The cache key comes from the same settings snapshot as this audio. */
  generateWithCacheKey(
    connection: SpeechConnection,
    input: string,
    signal: AbortSignal,
  ): Promise<SpeechSynthesis>;
  generate(connection: SpeechConnection, input: string, signal: AbortSignal): Promise<Blob>;
  listElevenLabsVoices(apiKey: string, signal: AbortSignal): Promise<SpeechVoice[]>;
}

export function voiceNames(voices: string): string[] {
  return [
    ...new Set(
      voices
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  ];
}

export function speechVoices(connection: DirectSpeechConnection): SpeechVoice[] {
  if (connection.provider !== "elevenlabs") {
    return voiceNames(connection.voices).map((name) => ({ id: name, name }));
  }
  if (connection.voice && !connection.voices.some(({ id }) => id === connection.voice)) {
    return [{ id: connection.voice, name: connection.voice }, ...connection.voices];
  }
  return connection.voices;
}

export function synthesisSpeedRange(connection: DirectSpeechConnection) {
  if (connection.provider !== "elevenlabs") {
    return { min: 0.25, max: 4 };
  }
  if (["eleven_multilingual_v2", "eleven_flash_v2_5"].includes(connection.model)) {
    return { min: 0.7, max: 1.2 };
  }
}

export class SpeechFieldError extends Error {
  readonly field: "endpoint" | "model" | "voices" | "apiKey" | "voice";
  constructor(field: SpeechFieldError["field"], message: string) {
    super(message);
    this.field = field;
  }
}

export function validateOpenAiSpeechConnection(
  value: unknown,
): asserts value is OpenAiSpeechConnection {
  const connection = value as Partial<OpenAiSpeechConnection> | null;
  if (
    !connection ||
    (connection.provider !== undefined && connection.provider !== "openai") ||
    (connection.instructions !== undefined &&
      (typeof connection.instructions !== "string" || connection.instructions.length > 1000))
  ) {
    throw new Error("请检查语音服务和朗读风格");
  }
  if (typeof connection.endpoint !== "string") {
    throw new SpeechFieldError("endpoint", "请输入完整的 Speech 接口地址");
  }
  let url: URL;
  try {
    url = new URL(connection.endpoint);
  } catch {
    throw new SpeechFieldError("endpoint", "请输入完整的 Speech 接口地址");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new SpeechFieldError(
      "endpoint",
      "Speech 地址须使用 HTTP 或 HTTPS，且不含用户名、密码或片段",
    );
  }
  if (typeof connection.model !== "string" || !connection.model.trim()) {
    throw new SpeechFieldError("model", "请填写模型名");
  }
  if (
    typeof connection.voices !== "string" ||
    typeof connection.voice !== "string" ||
    !voiceNames(connection.voices).includes(connection.voice)
  ) {
    throw new SpeechFieldError("voices", "请填写可用音色，并从中选择默认音色");
  }
  if (
    connection.apiKey !== undefined &&
    (typeof connection.apiKey !== "string" || /[^\x21-\x7e]/.test(connection.apiKey))
  ) {
    throw new SpeechFieldError("apiKey", "请检查语音 API Key 中的空格或特殊字符");
  }
  validatePlaybackOptions(connection);
  if (!inRange(connection.speed, 0.25, 4)) {
    throw new Error("合成语速须为 0.25–4 倍");
  }
}

export function validateElevenLabsApiKey(value: unknown): asserts value is string {
  if (typeof value !== "string" || !/^[\x21-\x7e]+$/.test(value)) {
    throw new SpeechFieldError("apiKey", "请填写有效的 ElevenLabs API Key");
  }
}

export function validateElevenLabsSpeechConnection(
  value: unknown,
): asserts value is ElevenLabsSpeechConnection {
  const connection = value as Partial<ElevenLabsSpeechConnection> | null;
  if (
    connection?.provider !== "elevenlabs" ||
    typeof connection.model !== "string" ||
    !connection.model.trim() ||
    !Array.isArray(connection.voices) ||
    !connection.voices.every(
      (voice) => voice && validVoiceId(voice.id) && typeof voice.name === "string",
    )
  ) {
    throw new Error("ElevenLabs 模型或音色列表无效");
  }
  validateElevenLabsApiKey(connection.apiKey);
  if (!validVoiceId(connection.voice)) {
    throw new SpeechFieldError("voice", "请选择音色或填写有效的 ElevenLabs 音色 ID");
  }
  validatePlaybackOptions(connection);
  // 语速只在支持的模型中参与合成，模型切换时的值仍保存在配置内。
  if (!inRange(connection.speed, 0.7, 1.2)) {
    throw new Error("ElevenLabs 合成语速须为 0.7–1.2 倍");
  }
}

export function validateSteVoiceSpeechConnection(
  value: unknown,
): asserts value is SteVoiceSpeechConnection {
  const connection = value as Partial<SteVoiceSpeechConnection> | null;
  if (connection?.provider !== "ste-voice") {
    throw new Error("STE Voice 连接设置无效");
  }
  validatePlaybackOptions(connection);
}

export function validateSpeechConnection(value: unknown): asserts value is SpeechConnection {
  switch ((value as Partial<SpeechConnection> | null)?.provider) {
    case "ste-voice":
      validateSteVoiceSpeechConnection(value);
      break;
    case "elevenlabs":
      validateElevenLabsSpeechConnection(value);
      break;
    default:
      validateOpenAiSpeechConnection(value);
  }
}

function validVoiceId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]+$/.test(value);
}

function validatePlaybackOptions(connection: Partial<PlaybackOptions>) {
  if (
    typeof connection.preservePitch !== "boolean" ||
    !inRange(connection.playbackRate, 0.5, 2) ||
    !inRange(connection.volume, 0, 1)
  ) {
    throw new Error("请检查播放速度和音量");
  }
}

function inRange(value: unknown, min: number, max: number): boolean {
  return typeof value === "number" && value >= min && value <= max;
}
