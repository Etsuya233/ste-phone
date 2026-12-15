import { useEffect, useRef, useState } from "react";
import {
  speechVoices,
  synthesisSpeedRange,
  type SpeechConnection,
  type SpeechTransport,
} from "../../../core/speech/public.ts";

type SpeechPreview = { status: "idle" | "pending" } | { status: "error"; message: string };

export interface SpeechRecording {
  url: string;
  voice: string;
  text: string;
  speed?: number;
  format: "mp3" | "wav";
}

export function useSpeechPreview(transport: SpeechTransport) {
  const [preview, setPreview] = useState<SpeechPreview>({ status: "idle" });
  // 正在生成的任务和上次成功的录音各有生命周期，重试或取消不影响试听。
  const [recording, setRecording] = useState<SpeechRecording | null>(null);
  const request = useRef<AbortController | null>(null);
  const audioUrl = useRef<string | null>(null);

  useEffect(
    () => () => {
      request.current?.abort();
      request.current = null;
      if (audioUrl.current) {
        URL.revokeObjectURL(audioUrl.current);
      }
    },
    [],
  );

  async function generate(connection: SpeechConnection, input: string) {
    if (request.current) {
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setPreview({ status: "pending" });
    try {
      let voice = "STE Voice";
      let speed: number | undefined;
      if (connection.provider === "ste-voice") {
        const status = transport.steVoice.getStatus();
        if (status.available) {
          voice = status.voiceId;
        }
      } else {
        voice =
          speechVoices(connection).find(({ id }) => id === connection.voice)?.name ??
          connection.voice;
        speed = synthesisSpeedRange(connection) ? connection.speed : undefined;
      }
      const blob = await transport.generate(connection, input, controller.signal);
      if (controller.signal.aborted) {
        return;
      }
      const url = URL.createObjectURL(blob);
      if (audioUrl.current) {
        URL.revokeObjectURL(audioUrl.current);
      }
      audioUrl.current = url;
      setPreview({ status: "idle" });
      setRecording({
        text: input,
        url,
        voice,
        speed,
        format: blob.type === "audio/wav" ? "wav" : "mp3",
      });
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      setPreview({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      if (request.current === controller) {
        request.current = null;
      }
    }
  }

  function cancel() {
    request.current?.abort();
    request.current = null;
    setPreview({ status: "idle" });
  }

  function reset() {
    cancel();
    if (audioUrl.current) {
      URL.revokeObjectURL(audioUrl.current);
      audioUrl.current = null;
    }
    setRecording(null);
  }

  return { preview, recording, generate, cancel, reset };
}
