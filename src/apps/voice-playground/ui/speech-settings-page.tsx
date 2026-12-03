import { useState } from "react";
import type { PhoneSettingsService } from "../../settings/public.ts";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { SelectField } from "../../../frontend/foundation/select-field.tsx";
import {
  defaultElevenLabsSpeechConnection,
  defaultSpeechConnection,
  validateSpeechConnection,
  type SpeechConnection,
  type SpeechProvider,
  type SpeechTransport,
} from "../../../core/speech/public.ts";
import { ElevenLabsConnectionFields, OpenAiConnectionFields } from "./speech-connection-fields.tsx";
import { useSpeechPreview } from "./use-speech-preview.ts";
import { VoiceControls } from "./voice-controls.tsx";
import { VoicePlayer } from "./voice-player.tsx";

export function SpeechSettingsPage({
  settings,
  transport,
  active,
  onBack,
}: {
  settings: PhoneSettingsService;
  transport: SpeechTransport;
  active: boolean;
  onBack: () => void;
}) {
  const [provider, setProvider] = useState<SpeechProvider>(
    () => settings.getState().speechProvider ?? "openai",
  );
  const [openAi, setOpenAi] = useState(
    () => settings.getState().speechConnection ?? defaultSpeechConnection,
  );
  const [elevenLabs, setElevenLabs] = useState(
    () => settings.getState().elevenLabsSpeechConnection ?? defaultElevenLabsSpeechConnection,
  );
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const { preview, generate, cancel } = useSpeechPreview(transport);
  const draft = provider === "elevenlabs" ? elevenLabs : openAi;

  function submit(test: boolean) {
    setNotice("");
    setError("");
    const connection: SpeechConnection =
      draft.provider === "elevenlabs"
        ? { ...draft, apiKey: draft.apiKey.trim(), voice: draft.voice.trim() }
        : {
            ...draft,
            endpoint: draft.endpoint.trim(),
            model: draft.model.trim(),
            apiKey: draft.apiKey?.trim(),
          };
    try {
      validateSpeechConnection(connection);
      if (test) {
        void generate(connection, "你好，这里是声乐园。");
      } else {
        settings.saveSpeechConnection(connection);
        setNotice("语音连接已保存");
      }
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <Page
      navBar={
        <NavBar
          title="语音连接"
          back={{ label: "设置", onClick: onBack }}
          right={<Button onClick={() => submit(false)}>保存</Button>}
        />
      }
    >
      <GroupedList description="保存后，声乐园使用选中的服务。">
        <SelectField
          label="语音服务"
          value={provider}
          onChange={(event) => {
            cancel();
            setProvider(event.target.value === "elevenlabs" ? "elevenlabs" : "openai");
            setNotice("");
            setError("");
          }}
        >
          <option value="openai">OpenAI 兼容</option>
          <option value="elevenlabs">ElevenLabs</option>
        </SelectField>
      </GroupedList>
      {provider === "elevenlabs" ? (
        <ElevenLabsConnectionFields
          draft={elevenLabs}
          transport={transport}
          onChange={(change) => setElevenLabs((previous) => ({ ...previous, ...change }))}
        />
      ) : (
        <OpenAiConnectionFields
          draft={openAi}
          onChange={(change) => setOpenAi((previous) => ({ ...previous, ...change }))}
        />
      )}
      <GroupedList title="默认声音">
        <VoiceControls
          options={draft}
          onChange={(change) =>
            provider === "elevenlabs"
              ? setElevenLabs((previous) => ({ ...previous, ...change }))
              : setOpenAi((previous) => ({ ...previous, ...change }))
          }
        />
      </GroupedList>
      <GroupedList>
        <ListCell
          title={preview.status === "pending" ? "停止等待" : "测试并试听"}
          onClick={preview.status === "pending" ? cancel : () => submit(true)}
        />
        {preview.status === "ready" ? (
          <div className="voice-audio">
            <VoicePlayer url={preview.url} active={active} options={draft} />
          </div>
        ) : null}
      </GroupedList>
      {notice ? (
        <p className="voice-message" role="status">
          {notice}
        </p>
      ) : null}
      {error || preview.status === "error" ? (
        <p className="voice-message" role="alert">
          {error || (preview.status === "error" ? preview.message : "")}
        </p>
      ) : null}
    </Page>
  );
}
