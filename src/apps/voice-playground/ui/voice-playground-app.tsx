import { Toolbar } from "../../../frontend/foundation/toolbar.tsx";
import {
  useId,
  useState,
  useSyncExternalStore,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import type { PhoneSettingsService } from "../../settings/public.ts";
import { Button } from "../../../frontend/foundation/button.tsx";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import {
  speechVoices,
  type PlaybackOptions,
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
  const session = useSpeechPreview(transport);
  const navBar = (
    <NavBar
      title="声乐园"
      back={{ label: "主屏幕", onClick: onHome }}
      right={<Button onClick={onSettings}>设置</Button>}
    />
  );
  if (!connection) {
    return (
      <Page navBar={navBar}>
        <GroupedList description="先选择语音服务并配置连接，再回来生成语音。">
          <ListCell title="配置语音连接" onClick={onSettings} />
        </GroupedList>
      </Page>
    );
  }
  return (
    <VoiceSession
      key={connection.provider ?? "openai"}
      connection={connection}
      transport={transport}
      navBar={navBar}
      active={active}
      text={text}
      onTextChange={setText}
      session={session}
    />
  );
}

function VoiceSession({
  connection,
  transport,
  active,
  text,
  onTextChange,
  session,
  navBar,
}: {
  connection: SpeechConnection;
  transport: SpeechTransport;
  active: boolean;
  text: string;
  onTextChange: (text: string) => void;
  session: ReturnType<typeof useSpeechPreview>;
  navBar: ReactNode;
}) {
  const [overrides, setOverrides] = useState<Partial<VoiceOptions>>({});
  const scriptId = useId();
  const { preview, generate, cancel } = session;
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
  const pending = preview.status === "pending";
  return (
    <Page
      className="voice-playground"
      navBar={navBar}
      footer={
        <Toolbar variant="action" className="voice-generate">
          {pending ? (
            <Button variant="danger" onClick={cancel}>
              停止等待
            </Button>
          ) : (
            <Button
              variant="filled"
              disabled={unavailable || !text.trim()}
              onClick={() => void generate(options, text)}
            >
              生成语音
            </Button>
          )}
        </Toolbar>
      }
    >
      <GroupedList>
        <div className="ios-text-field voice-text-field">
          <div className="ios-text-field-label voice-script-label">
            <label htmlFor={scriptId}>台词</label>
            <output htmlFor={scriptId}>{text.length} / 4096</output>
          </div>
          <textarea
            id={scriptId}
            maxLength={4096}
            rows={3}
            value={text}
            placeholder="输入想要配音的台词…"
            onChange={(event) => onTextChange(event.target.value)}
          />
        </div>
      </GroupedList>
      <VoiceResult session={session} active={active} text={text} options={options} />
      {options.provider === "ste-voice" ? <SteVoiceConnectionFields status={steVoice} /> : null}
      <GroupedList
        description={
          options.provider === "ste-voice"
            ? undefined
            : options.provider === "elevenlabs"
              ? "ElevenLabs"
              : "OpenAI 兼容"
        }
      >
        <details className="voice-options">
          <summary>
            {options.provider === "ste-voice" ? "播放设置" : "声音设置"}
            <span>
              {options.provider === "ste-voice" ? "STE Voice" : options.voice} · 播放{" "}
              {options.playbackRate.toFixed(2)}×
            </span>
          </summary>
          {options.provider === "ste-voice" ? (
            <PlaybackControls options={options} onChange={changeVoice} />
          ) : (
            <VoiceControls options={options} onChange={changeVoice} />
          )}
          {Object.keys(overrides).length ? (
            <ListCell title="恢复默认" onClick={() => setOverrides({})} />
          ) : null}
        </details>
      </GroupedList>
    </Page>
  );
}

function VoiceResult({
  session,
  active,
  text,
  options,
}: {
  session: ReturnType<typeof useSpeechPreview>;
  active: boolean;
  text: string;
  options: PlaybackOptions;
}) {
  const { preview, recording } = session;
  const pending = preview.status === "pending";
  const result = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (active && (recording || preview.status === "error")) {
      result.current?.scrollIntoView({ block: "nearest" });
    }
  }, [recording, preview.status, active]);
  return (
    <div ref={result} className="voice-result">
      {pending ? (
        <p className="voice-message" role="status">
          正在生成语音…
        </p>
      ) : null}
      {preview.status === "error" ? (
        <p className="voice-message" role="alert">
          {preview.message}
        </p>
      ) : null}
      {recording ? (
        <GroupedList>
          <div className="voice-audio">
            <div className="voice-recording-meta">
              <strong>
                {preview.status !== "idle" || recording.text !== text ? "上次试听" : "试听"}
              </strong>
              <span>
                {recording.voice}
                {recording.speed === undefined ? "" : ` · 合成 ${recording.speed.toFixed(2)}×`}
              </span>
              <a href={recording.url} download={`声乐园.${recording.format}`}>
                下载 {recording.format.toUpperCase()}
              </a>
            </div>
            {recording.text !== text ? <p>{recording.text}</p> : null}
            <VoicePlayer
              key={recording.url}
              url={recording.url}
              active={active}
              options={options}
            />
          </div>
        </GroupedList>
      ) : null}
    </div>
  );
}
