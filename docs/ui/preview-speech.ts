import type { SpeechTransport } from "../../src/core/speech/public.ts";
import { getDirectSpeechCacheKey } from "../../src/infrastructure/browser/speech.ts";
import { createSteVoiceProvider } from "../../src/infrastructure/browser/ste-voice.ts";

const steVoice = createSteVoiceProvider(globalThis);
let attempts = 0;

export const previewSpeech: SpeechTransport = {
  steVoice,
  async getCacheKey(connection) {
    return connection.provider === "ste-voice"
      ? steVoice.getCacheKey()
      : `preview:${getDirectSpeechCacheKey(connection)}`;
  },
  async generateWithCacheKey(connection, text, signal) {
    if (connection.provider === "ste-voice") {
      return steVoice.synthesizeWithCacheKey(text, signal);
    }
    const cacheKey = `preview:${getDirectSpeechCacheKey(connection)}`;
    return { audio: previewTone(signal), cacheKey };
  },
  async listElevenLabsVoices(_apiKey, signal) {
    signal.throwIfAborted();
    return [
      { id: "previewVoice1", name: "预览音色一" },
      { id: "previewVoice2", name: "预览音色二" },
    ];
  },
  async generate(connection, text, signal) {
    if (connection.provider === "ste-voice") {
      return steVoice.synthesize(text, signal);
    }
    // 连续测试成功、失败、停止等待和再次成功，使用同一份页面试听状态。
    if (new URLSearchParams(location.search).get("speech-test") === "retry") {
      const attempt = ++attempts;
      if (attempt === 2) {
        throw new Error("语音服务暂时不可用，请重试。");
      }
      if (attempt === 3) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 8000);
          signal.addEventListener(
            "abort",
            () => {
              clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
      }
    }
    return previewTone(signal);
  },
};

function previewTone(signal: AbortSignal) {
  signal.throwIfAborted();
  // One short tone exercises the actual player without contacting a provider.
  const rate = 8000;
  const samples = 2400;
  const wav = new DataView(new ArrayBuffer(44 + samples * 2));
  wav.setUint32(0, 0x52494646);
  wav.setUint32(4, wav.byteLength - 8, true);
  wav.setUint32(8, 0x57415645);
  wav.setUint32(12, 0x666d7420);
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true);
  wav.setUint16(22, 1, true);
  wav.setUint32(24, rate, true);
  wav.setUint32(28, rate * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  wav.setUint32(36, 0x64617461);
  wav.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i++) {
    wav.setInt16(
      44 + i * 2,
      3500 * Math.sin((2 * Math.PI * 440 * i) / rate) * Math.sin((Math.PI * i) / samples),
      true,
    );
  }
  return new Blob([wav], { type: "audio/wav" });
}
