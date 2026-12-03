import { useId } from "react";
import {
  speechVoices,
  synthesisSpeedRange,
  type DirectSpeechConnection,
  type PlaybackOptions,
  type VoiceOptions,
} from "../../../core/speech/public.ts";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";
import { SelectField } from "../../../frontend/foundation/select-field.tsx";
import { Switch } from "../../../frontend/foundation/switch.tsx";

export function VoiceControls({
  options,
  onChange,
}: {
  options: DirectSpeechConnection;
  onChange: (change: Partial<VoiceOptions>) => void;
}) {
  const voices = speechVoices(options);
  const speed = synthesisSpeedRange(options);
  return (
    <>
      <SelectField
        label="音色"
        value={options.voice}
        onChange={(event) => onChange({ voice: event.target.value })}
      >
        {options.voice ? null : <option value="">选择音色</option>}
        {voices.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </SelectField>
      {options.provider !== "elevenlabs" ? (
        <label className="ios-text-field voice-text-field">
          <span className="ios-text-field-label">朗读风格</span>
          <textarea
            rows={2}
            maxLength={1000}
            value={options.instructions ?? ""}
            placeholder="例如：压低声音，放慢停顿"
            onChange={(event) => onChange({ instructions: event.target.value })}
          />
        </label>
      ) : null}
      {speed ? (
        <VoiceRange
          label="合成语速"
          display={`${options.speed.toFixed(2)}×`}
          {...speed}
          step={0.05}
          value={options.speed}
          onChange={(value) => onChange({ speed: value })}
        />
      ) : null}
      <PlaybackControls options={options} onChange={onChange} />
    </>
  );
}

export function PlaybackControls({
  options,
  onChange,
}: {
  options: PlaybackOptions;
  onChange: (change: Partial<PlaybackOptions>) => void;
}) {
  return (
    <>
      <VoiceRange
        label="播放速度"
        display={`${options.playbackRate.toFixed(2)}×`}
        min={0.5}
        max={2}
        step={0.05}
        value={options.playbackRate}
        onChange={(value) => onChange({ playbackRate: value })}
      />
      <VoiceRange
        label="音量"
        display={`${Math.round(options.volume * 100)}%`}
        min={0}
        max={1}
        step={0.01}
        value={options.volume}
        onChange={(value) => onChange({ volume: value })}
      />
      <ListCell
        title={
          <Switch
            label="变速时保留音高"
            checked={options.preservePitch}
            onCheckedChange={(preservePitch) => onChange({ preservePitch })}
          />
        }
      />
    </>
  );
}

function VoiceRange({
  label,
  display,
  onChange,
  ...range
}: {
  label: string;
  display: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="ios-text-field voice-range">
      <div className="ios-text-field-label">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{display}</output>
      </div>
      <input
        {...range}
        id={id}
        type="range"
        aria-valuetext={display}
        onChange={(event) => onChange(event.target.valueAsNumber)}
      />
    </div>
  );
}
