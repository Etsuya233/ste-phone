import assert from "node:assert/strict";
import test from "node:test";
import {
  defaultElevenLabsSpeechConnection,
  defaultSpeechConnection,
  defaultSteVoiceSpeechConnection,
  validateSpeechConnection,
} from "../../core/speech/public.ts";
import { createBrowserSpeech } from "./speech.ts";
import { createSteVoiceProvider } from "./ste-voice.ts";

test("speech goes directly to the configured endpoint with its own key and style", async () => {
  const endpoint = "https://speech.example/v1/audio/speech";
  const connection = {
    ...defaultSpeechConnection,
    endpoint,
    apiKey: "bridge-token",
    voice: "cedar",
    speed: 0.9,
    volume: 0.5,
    instructions: "  轻声朗读  ",
  };
  const transport = createBrowserSpeech(async (url, init) => {
    assert.equal(url, endpoint);
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "error");
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer bridge-token");
    assert.deepEqual(JSON.parse(String(init?.body)), {
      model: connection.model,
      input: "测试",
      voice: "cedar",
      speed: 0.9,
      instructions: "轻声朗读",
      response_format: "mp3",
    });
    return new Response("ID3", { headers: { "Content-Type": "audio/mpeg" } });
  });
  assert.equal(
    (await transport.generate(connection, "测试", new AbortController().signal)).type,
    "audio/mpeg",
  );

  const key = await transport.getCacheKey(connection);
  assert.match(key!, /^speech-v1:[0-9a-f]{64}$/);
  assert.equal(
    await transport.getCacheKey({
      ...connection,
      provider: "openai",
      apiKey: "different-token",
      instructions: "轻声朗读",
      playbackRate: 1.25,
      volume: 1,
      preservePitch: false,
      voices: "cedar",
    }),
    key,
  );
  for (const changed of [
    { endpoint: endpoint + "?region=cn" },
    { model: "other-model" },
    { voice: "marin" },
    { speed: 1 },
    { instructions: "另一个风格" },
  ]) {
    assert.notEqual(await transport.getCacheKey({ ...connection, ...changed }), key);
  }
  const result = await transport.generateWithCacheKey(
    connection,
    "测试",
    new AbortController().signal,
  );
  assert.equal(result.cacheKey, key);
  assert.equal(result.audio.type, "audio/mpeg");
});

test("ElevenLabs uses the dedicated key and only sends synthesis speed for models that support it", async () => {
  const connection = {
    ...defaultElevenLabsSpeechConnection,
    apiKey: "eleven-test-key",
    voice: "voice-example",
    speed: 1.15,
    instructions: "不应发给 ElevenLabs",
  };
  const calls: unknown[] = [];
  const transport = createBrowserSpeech(async (url, init) => {
    assert.equal(
      url,
      "https://api.elevenlabs.io/v1/text-to-speech/voice-example?output_format=mp3_44100_128",
    );
    assert.equal(init?.credentials, "omit");
    assert.equal(init?.redirect, "error");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("xi-api-key"), "eleven-test-key");
    assert.equal(headers.get("Authorization"), null);
    calls.push(JSON.parse(String(init?.body)));
    return new Response("ID3", { headers: { "Content-Type": "audio/mpeg" } });
  });
  const signal = new AbortController().signal;
  await transport.generate(connection, "[whispers] 测试", signal);
  await transport.generate({ ...connection, model: "eleven_multilingual_v2" }, "测试", signal);
  assert.deepEqual(calls, [
    { model_id: "eleven_v3", text: "[whispers] 测试" },
    { model_id: "eleven_multilingual_v2", text: "测试", voice_settings: { speed: 1.15 } },
  ]);
  const key = await transport.getCacheKey(connection);
  assert.equal(
    await transport.getCacheKey({ ...connection, speed: 1.05, instructions: "其他" }),
    key,
  );
  assert.notEqual(await transport.getCacheKey({ ...connection, voice: "other-voice" }), key);
  const supported = { ...connection, model: "eleven_multilingual_v2" };
  assert.notEqual(await transport.getCacheKey(supported), key);
  assert.notEqual(
    await transport.getCacheKey({ ...supported, speed: 1.05 }),
    await transport.getCacheKey(supported),
  );
  assert.doesNotThrow(() => validateSpeechConnection(connection));
  assert.throws(
    () => validateSpeechConnection({ ...connection, apiKey: "" }),
    /ElevenLabs API Key/,
  );
  assert.throws(() => validateSpeechConnection({ ...connection, speed: 2 }), /0\.7–1\.2/);
});

test("ElevenLabs retrieves all voice pages with its own key and a cancellable request", async () => {
  const controller = new AbortController();
  let pages = 0;
  const transport = createBrowserSpeech(async (url, init) => {
    const endpoint = new URL(String(url));
    assert.equal(endpoint.origin, "https://api.elevenlabs.io");
    assert.equal(endpoint.pathname, "/v2/voices");
    assert.equal(endpoint.searchParams.get("next_page_token"), pages === 0 ? null : "next");
    assert.equal(new Headers(init?.headers).get("xi-api-key"), "eleven-test-key");
    assert.equal(init?.signal?.aborted, false);
    pages++;
    return Response.json({
      voices: [{ voice_id: `voice-${pages}`, name: `Voice ${pages}` }],
      has_more: pages === 1,
      next_page_token: pages === 1 ? "next" : null,
    });
  });
  const voices = await transport.listElevenLabsVoices("eleven-test-key", controller.signal);
  assert.deepEqual(voices, [
    { id: "voice-1", name: "Voice 1" },
    { id: "voice-2", name: "Voice 2" },
  ]);
});

test("STE Voice is discovered after loading and generates through its public API", async () => {
  const host = new EventTarget() as EventTarget & { STE_VOICE_API?: unknown };
  const bridge = createSteVoiceProvider(host);
  const transport = createBrowserSpeech(async () => {
    throw new Error("Unexpected network request");
  }, bridge);
  const signal = new AbortController().signal;
  assert.equal(bridge.getStatus().available, false);
  host.STE_VOICE_API = { apiVersion: 0 };
  await assert.rejects(
    transport.generate(defaultSteVoiceSpeechConnection, "输入", signal),
    /请启用支持声乐园的 STE Voice/,
  );
  let notifications = 0;
  const unsubscribe = bridge.subscribe(() => {
    notifications++;
  });
  const audio = new Blob(["ID3"], { type: "audio/mpeg" });
  const legacyApi = {
    apiVersion: 1,
    getStatus: () => ({ available: true, voiceId: "shared-voice", model: "eleven_v3" }),
    async synthesize(text: string, requestSignal: AbortSignal) {
      assert.equal(text, "[whispers] 输入");
      assert.equal(requestSignal, signal);
      return audio;
    },
  };
  host.STE_VOICE_API = legacyApi;
  host.dispatchEvent(new Event("ste-voice:changed"));
  assert.equal(notifications, 1);
  assert.deepEqual(bridge.getStatus(), {
    available: true,
    voiceId: "shared-voice",
    model: "eleven_v3",
  });
  assert.equal(bridge.getStatus(), bridge.getStatus());
  assert.equal(
    await transport.generate(defaultSteVoiceSpeechConnection, "[whispers] 输入", signal),
    audio,
  );
  assert.equal(await transport.getCacheKey(defaultSteVoiceSpeechConnection), null);
  assert.deepEqual(
    await transport.generateWithCacheKey(
      defaultSteVoiceSpeechConnection,
      "[whispers] 输入",
      signal,
    ),
    { audio, cacheKey: null },
  );
  host.STE_VOICE_API = {
    ...legacyApi,
    getCacheKey: () => "lookup-key",
    async synthesizeWithCacheKey(text: string, requestSignal: AbortSignal) {
      assert.equal(text, "输入");
      assert.equal(requestSignal, signal);
      return { audio, cacheKey: "actual-key" };
    },
  };
  assert.equal(await transport.getCacheKey(defaultSteVoiceSpeechConnection), "lookup-key");
  assert.deepEqual(
    await transport.generateWithCacheKey(defaultSteVoiceSpeechConnection, "输入", signal),
    { audio, cacheKey: "actual-key" },
  );
  unsubscribe();
  host.dispatchEvent(new Event("ste-voice:changed"));
  assert.equal(notifications, 1);
});
