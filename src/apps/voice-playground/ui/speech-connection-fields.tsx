import { useEffect, useRef, useState } from "react";
import {
  elevenLabsSpeechModels,
  validateElevenLabsApiKey,
  voiceNames,
  type ElevenLabsSpeechConnection,
  type OpenAiSpeechConnection,
  type SpeechTransport,
  type SpeechFieldError,
  type SteVoiceStatus,
} from "../../../core/speech/public.ts";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { SelectField } from "../../../frontend/foundation/select-field.tsx";
import { TextField } from "../../../frontend/foundation/text-field.tsx";

export function SteVoiceConnectionFields({ status }: { status: SteVoiceStatus }) {
  return (
    <GroupedList title="STE Voice" description={status.available ? undefined : status.message}>
      {status.available ? (
        <>
          <ListCell title="音色 ID" value={status.voiceId} />
          <ListCell title="模型" value={status.model} />
        </>
      ) : (
        <ListCell title="当前不可用" />
      )}
    </GroupedList>
  );
}

export function OpenAiConnectionFields({
  draft,
  error,
  onChange,
}: {
  draft: OpenAiSpeechConnection;
  error?: SpeechFieldError;
  onChange: (change: Partial<OpenAiSpeechConnection>) => void;
}) {
  return (
    <GroupedList title="连接配置" description="使用 Realtime 适配器时，API Key 填写 BRIDGE_TOKEN。">
      <TextField
        label="Speech 接口"
        error={error?.field === "endpoint" ? error.message : undefined}
        type="url"
        placeholder="https://example.com/v1/audio/speech"
        value={draft.endpoint}
        onChange={(event) => onChange({ endpoint: event.target.value })}
      />
      <TextField
        label="模型"
        error={error?.field === "model" ? error.message : undefined}
        value={draft.model}
        onChange={(event) => onChange({ model: event.target.value })}
      />
      <TextField
        label="可用音色（逗号分隔）"
        error={error?.field === "voices" ? error.message : undefined}
        value={draft.voices}
        onChange={(event) => {
          const voices = event.target.value;
          const names = voiceNames(voices);
          onChange({ voices, voice: names.includes(draft.voice) ? draft.voice : (names[0] ?? "") });
        }}
      />
      <TextField
        label="语音 API Key"
        error={error?.field === "apiKey" ? error.message : undefined}
        type="password"
        autoComplete="new-password"
        value={draft.apiKey ?? ""}
        onChange={(event) => onChange({ apiKey: event.target.value })}
      />
    </GroupedList>
  );
}

export function ElevenLabsConnectionFields({
  draft,
  error: validation,
  onChange,
  transport,
}: {
  draft: ElevenLabsSpeechConnection;
  error?: SpeechFieldError;
  onChange: (change: Partial<ElevenLabsSpeechConnection>) => void;
  transport: SpeechTransport;
}) {
  const request = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => request.current?.abort(), []);

  async function loadVoices() {
    const apiKey = draft.apiKey.trim();
    try {
      validateElevenLabsApiKey(apiKey);
    } catch (failure) {
      setError((failure as Error).message);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const voices = await transport.listElevenLabsVoices(apiKey, controller.signal);
      if (!controller.signal.aborted) {
        onChange({ voices });
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError((failure as Error).message);
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }

  return (
    <>
      <GroupedList title="连接配置" description="可以读取账号的音色列表，也可以手填音色 ID。">
        <TextField
          label="ElevenLabs API Key"
          error={
            validation
              ? validation.field === "apiKey"
                ? validation.message
                : undefined
              : error || undefined
          }
          type="password"
          autoComplete="new-password"
          value={draft.apiKey}
          onChange={(event) => {
            request.current?.abort();
            request.current = null;
            setLoading(false);
            setError("");
            onChange({ apiKey: event.target.value, voices: [] });
          }}
          accessory={
            <Button disabled={loading} onClick={() => void loadVoices()}>
              {loading ? "读取中…" : "读取音色"}
            </Button>
          }
        />
        <SelectField
          label="模型"
          value={draft.model}
          onChange={(event) => onChange({ model: event.target.value })}
        >
          {elevenLabsSpeechModels.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </SelectField>
        <TextField
          label="音色 ID"
          error={validation?.field === "voice" ? validation.message : undefined}
          value={draft.voice}
          onChange={(event) => onChange({ voice: event.target.value })}
        />
      </GroupedList>
    </>
  );
}
