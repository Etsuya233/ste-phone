import { Notice } from "../../../frontend/foundation/notice.tsx";
import { Alert } from "../../../frontend/foundation/alert.tsx";
import { useEffect, useRef, useLayoutEffect, useState, useSyncExternalStore } from "react";
import type { PhoneSettingsService } from "../../settings/public.ts";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { SelectField } from "../../../frontend/foundation/select-field.tsx";
import {
  defaultElevenLabsSpeechConnection,
  defaultSpeechConnection,
  defaultSteVoiceSpeechConnection,
  validateSpeechConnection,
  SpeechFieldError,
  type SpeechConnection,
  type SpeechProvider,
  type SpeechTransport,
  type SteVoiceStatus,
} from "../../../core/speech/public.ts";
import {
  ElevenLabsConnectionFields,
  OpenAiConnectionFields,
  SteVoiceConnectionFields,
} from "./speech-connection-fields.tsx";
import { useSpeechPreview } from "./use-speech-preview.ts";
import { PlaybackControls, VoiceControls } from "./voice-controls.tsx";
import { VoicePlayer } from "./voice-player.tsx";
import type { ReadAloudCache } from "../../../core/speech/read-aloud-cache.ts";
import { ReadAloudCacheSettings } from "./read-aloud-cache-settings.tsx";

export function SpeechSettingsPage({
  settings,
  transport,
  readAloudCache,
  active,
  onBack,
}: {
  settings: PhoneSettingsService;
  transport: SpeechTransport;
  readAloudCache: ReadAloudCache;
  active: boolean;
  onBack: () => void;
}) {
  const [provider, setProvider] = useState<SpeechProvider>(
    () => settings.getState().speechProvider ?? "openai",
  );
  const [drafts, setDrafts] = useState(() => {
    const saved = settings.getState();
    return {
      openai: saved.speechConnection ?? defaultSpeechConnection,
      elevenlabs: saved.elevenLabsSpeechConnection ?? defaultElevenLabsSpeechConnection,
      "ste-voice": saved.steVoiceSpeechConnection ?? defaultSteVoiceSpeechConnection,
    };
  });
  const [baseline, setBaseline] = useState({ provider, drafts });
  const [saved, setSaved] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const fields = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!saved) {
      return;
    }
    const timer = window.setTimeout(() => setSaved(false), 1800);
    return () => window.clearTimeout(timer);
  }, [saved]);
  useLayoutEffect(() => {
    if (!error) {
      return;
    }
    const target = fields.current!.querySelector<HTMLElement>(
      error instanceof SpeechFieldError ? '[aria-invalid="true"]' : ".voice-message",
    )!;
    const row = target.closest(".ios-text-field") ?? target;
    row.scrollIntoView({ block: "center" });
    target.focus({ preventScroll: true });
  }, [error]);
  function back() {
    if (
      provider !== baseline.provider ||
      JSON.stringify(drafts) !== JSON.stringify(baseline.drafts)
    ) {
      setDiscard(true);
    } else {
      onBack();
    }
  }
  const { preview, recording, generate, reset } = useSpeechPreview(transport);
  const steVoice = useSyncExternalStore(transport.steVoice.subscribe, transport.steVoice.getStatus);
  const draft = drafts[provider];
  const unavailable = provider === "ste-voice" && !steVoice.available;

  function submit(test: boolean) {
    setSaved(false);
    setError(null);
    const connection = normalizeSpeechDraft(draft);
    try {
      validateSpeechConnection(connection);
      if (test) {
        reset();
        void generate(connection, "你好，这里是声乐园。");
      } else {
        settings.saveSpeechConnection(connection);
        setDrafts({ ...drafts, [provider]: connection });
        // 每次只保存当前服务。其他服务的改动仍要在返回时提醒用户。
        setBaseline((previous) => ({
          provider,
          drafts: { ...previous.drafts, [provider]: connection },
        }));
        setSaved(true);
      }
    } catch (failure) {
      setError(failure as Error);
    }
  }

  return (
    <>
      <AppPage
        inert={discard}
        title="语音连接"
        back={{ label: "设置", onClick: back }}
        actions={{
          label: "语音操作",
          items: [
            {
              label: saved ? "已保存" : "保存",
              icon: saved ? "done" : "save",
              disabled: unavailable,
              onClick: () => submit(false),
            },
          ],
        }}
      >
        <GroupedList description="保存后，声乐园配音、微信和日记朗读共用所选服务。">
          <SelectField
            label="语音服务"
            value={provider}
            onChange={(event) => {
              reset();
              setProvider(event.target.value as SpeechProvider);
              setSaved(false);
              setError(null);
            }}
          >
            <option value="openai">OpenAI 兼容</option>
            <option value="elevenlabs">ElevenLabs</option>
            <option value="ste-voice">STE Voice</option>
          </SelectField>
        </GroupedList>
        <div ref={fields}>
          {error && !(error instanceof SpeechFieldError) && (
            <Notice className="voice-message" tone="error" tabIndex={-1}>
              {error.message}
            </Notice>
          )}
          <SpeechSettingsFields
            error={error instanceof SpeechFieldError ? error : undefined}
            draft={draft}
            transport={transport}
            steVoice={steVoice}
            onChange={(change) => {
              setSaved(false);
              setError(null);
              setDrafts((previous) => ({
                ...previous,
                [provider]: { ...previous[provider], ...change },
              }));
            }}
          />
        </div>
        <GroupedList>
          <ListCell
            title={preview.status === "pending" ? "停止等待" : "测试并试听"}
            disabled={unavailable && preview.status !== "pending"}
            onClick={preview.status === "pending" ? reset : () => submit(true)}
          />
          {recording ? (
            <div className="voice-audio">
              <VoicePlayer url={recording.url} active={active} options={draft} />
            </div>
          ) : null}
        </GroupedList>
        {preview.status === "error" && (
          <Notice className="voice-message" tone="error">
            {preview.message}
          </Notice>
        )}
        <ReadAloudCacheSettings cache={readAloudCache} active={active} />
      </AppPage>
      {discard && (
        <Alert
          active={active}
          title="舍弃未保存的修改？"
          onDismiss={() => setDiscard(false)}
          actions={[
            { label: "继续编辑", onClick: () => setDiscard(false) },
            { label: "舍弃修改", onClick: onBack, destructive: true },
          ]}
        >
          离开后，未保存的语音服务设置会丢失。
        </Alert>
      )}
    </>
  );
}

function normalizeSpeechDraft(draft: SpeechConnection): SpeechConnection {
  switch (draft.provider) {
    case "ste-voice":
      return draft;
    case "elevenlabs":
      return { ...draft, apiKey: draft.apiKey.trim(), voice: draft.voice.trim() };
    default:
      return {
        ...draft,
        endpoint: draft.endpoint.trim(),
        model: draft.model.trim(),
        apiKey: draft.apiKey?.trim(),
      };
  }
}

function SpeechSettingsFields({
  error,
  draft,
  transport,
  steVoice,
  onChange,
}: {
  error?: SpeechFieldError;
  draft: SpeechConnection;
  transport: SpeechTransport;
  steVoice: SteVoiceStatus;
  onChange: (change: Partial<SpeechConnection>) => void;
}) {
  if (draft.provider === "ste-voice") {
    return (
      <>
        <SteVoiceConnectionFields status={steVoice} />
        <GroupedList title="播放设置">
          <PlaybackControls options={draft} onChange={onChange} />
        </GroupedList>
      </>
    );
  }
  return (
    <>
      {draft.provider === "elevenlabs" ? (
        <ElevenLabsConnectionFields
          error={error}
          draft={draft}
          transport={transport}
          onChange={onChange}
        />
      ) : (
        <OpenAiConnectionFields error={error} draft={draft} onChange={onChange} />
      )}
      <GroupedList title="默认声音">
        <VoiceControls options={draft} onChange={onChange} />
      </GroupedList>
    </>
  );
}
