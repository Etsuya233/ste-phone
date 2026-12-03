import { useId, useState, useSyncExternalStore } from "react";
import type { PhoneSettingsService } from "../../settings/public.ts";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import {
  speechVoices,
  type SpeechConnection,
  type SpeechTransport,
  type VoiceOptions,
} from "../../../core/speech/public.ts";
import { useSpeechPreview } from "./use-speech-preview.ts";
import { SteVoiceConnectionFields } from "./speech-connection-fields.tsx";
import { PlaybackControls, VoiceControls } from "./voice-controls.tsx";
import { VoicePlayer } from "./voice-player.tsx";

export function VoicePlaygroundApp({
  settings,
  transport,
  active,
  onHome,
  onSettings,
}: {
  settings: PhoneSettingsService;
  transport: SpeechTransport;
  active: boolean;
  onHome: () => void;
  onSettings: () => void;
}) {
  const connection = useSyncExternalStore(settings.subscribe, settings.getSpeechConnection);
  const [text, setText] = useState("");
  return (
    <Page
      navBar={
        <NavBar
          title="声乐园"
          back={{ label: "主屏幕", onClick: onHome }}
          right={<Button onClick={onSettings}>设置</Button>}
        />
      }
    >
      {connection ? (
        <VoiceSession
          key={connection.provider ?? "openai"}
          connection={connection}
          transport={transport}
          active={active}
          text={text}
          onTextChange={setText}
        />
      ) : (
        <GroupedList description="先选择语音服务并配置连接，再回来生成语音。">
          <ListCell title="配置语音连接" onClick={onSettings} />
        </GroupedList>
      )}
    </Page>
  );
}

function VoiceSession({
  connection,
  transport,
  active,
  text,
  onTextChange,
}: {
  connection: SpeechConnection;
  transport: SpeechTransport;
  active: boolean;
  text: string;
  onTextChange: (text: string) => void;
}) {
  const [overrides, setOverrides] = useState<Partial<VoiceOptions>>({});
  const scriptId = useId();
  const { preview, generate, cancel } = useSpeechPreview(transport);
  const steVoice = useSyncExternalStore(transport.steVoice.subscribe, transport.steVoice.getStatus);
  const options =
    connection.provider === "ste-voice"
      ? { ...connection, ...overrides }
      : {
          ...connection,
          ...overrides,
          voice: speechVoices(connection).some(({ id }) => id === overrides.voice)
            ? (overrides.voice ?? connection.voice)
            : connection.voice,
        };
  const unavailable = options.provider === "ste-voice" && !steVoice.available;
  const changeVoice = (change: Partial<VoiceOptions>) =>
    setOverrides((previous) => ({ ...previous, ...change }));

  return (
    <>
      <GroupedList
        description={
          options.provider === "ste-voice"
            ? undefined
            : options.provider === "elevenlabs"
              ? "ElevenLabs"
              : "OpenAI 兼容"
        }
      >
        <div className="ios-text-field voice-text-field">
          <div className="ios-text-field-label voice-script-label">
            <label htmlFor={scriptId}>台词</label>
            <output htmlFor={scriptId}>{Array.from(text).length} / 4096</output>
          </div>
          <textarea
            id={scriptId}
            maxLength={4096}
            rows={4}
            value={text}
            onChange={(event) => onTextChange(event.target.value)}
          />
        </div>
      </GroupedList>
      {options.provider === "ste-voice" ? <SteVoiceConnectionFields status={steVoice} /> : null}
      <GroupedList title={options.provider === "ste-voice" ? "本次播放设置" : "本次声音设置"}>
        {options.provider === "ste-voice" ? (
          <PlaybackControls options={options} onChange={changeVoice} />
        ) : (
          <VoiceControls options={options} onChange={changeVoice} />
        )}
        {Object.keys(overrides).length ? (
          <ListCell title="恢复默认" onClick={() => setOverrides({})} />
        ) : null}
      </GroupedList>
      <GroupedList>
        {preview.status === "pending" ? (
          <ListCell title="停止等待" onClick={cancel} />
        ) : (
          <ListCell
            title="生成语音"
            disabled={unavailable || !text.trim()}
            onClick={() => void generate(options, text)}
          />
        )}
      </GroupedList>
      {preview.status === "error" ? (
        <p className="voice-message" role="alert">
          {preview.message}
        </p>
      ) : null}
      {preview.status === "ready" ? (
        <GroupedList
          title="试听"
          description={
            preview.speed === undefined
              ? preview.voice
              : `${preview.voice} · 合成语速 ${preview.speed.toFixed(2)}×`
          }
        >
          <div className="voice-audio">
            <VoicePlayer url={preview.url} active={active} options={options} />
            <a href={preview.url} download={`声乐园.${preview.format}`}>
              下载 {preview.format.toUpperCase()}
            </a>
          </div>
        </GroupedList>
      ) : null}
    </>
  );
}
