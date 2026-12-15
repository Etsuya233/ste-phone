import { useEffect, useRef, useState } from "react";
import type { WritingContext } from "../notes-generation.ts";
import type { NotesService } from "../notes-service.ts";
import type { NotesRole } from "../notes.ts";

type WritingState =
  { stage: "prompt"; error?: string } | { stage: "generating" | "preview"; text: string };

export function useNotesWriting(notes: NotesService, role: NotesRole, draft = "create") {
  const [instruction, setText] = useState(() => notes.readInstruction(role, draft));
  function setInstruction(text: string) {
    notes.setInstruction(role, draft, text);
    setText(text);
  }
  const [state, setState] = useState<WritingState>({ stage: "prompt" });
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  async function generate(editing?: WritingContext) {
    if (request.current || !instruction.trim()) {
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setState({ stage: "generating", text: "" });
    try {
      const text = await notes.generate(
        role,
        instruction,
        controller.signal,
        (text) => {
          if (!controller.signal.aborted) {
            setState({ stage: "generating", text });
          }
        },
        editing,
      );
      if (!controller.signal.aborted) {
        setState({ stage: "preview", text });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setState({ stage: "prompt", error: (error as Error).message });
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
      }
    }
  }

  function discard() {
    request.current?.abort();
    request.current = null;
    setState({ stage: "prompt" });
  }

  return { instruction, setInstruction, state, generate, discard };
}
