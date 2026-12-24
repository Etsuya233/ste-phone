import { useLayoutEffect, useRef, useState } from "react";

// A newer copy or a change of source invalidates both the pending write and its feedback.
export function useCopyText(source: unknown) {
  const [result, setResult] = useState<{ message: string } | { error: string }>();
  const request = useRef(0);
  useLayoutEffect(() => {
    setResult(undefined);
    return () => {
      request.current++;
    };
  }, [source]);

  async function copy(text: string, message: string) {
    const id = ++request.current;
    setResult(undefined);
    try {
      await navigator.clipboard.writeText(text);
      if (id === request.current) {
        setResult({ message });
      }
    } catch (error) {
      if (id === request.current) {
        setResult({ error: "复制失败，" + String(error) });
      }
    }
  }
  return {
    copy,
    toast: result && "message" in result ? result : undefined,
    error: result && "error" in result ? result.error : undefined,
  };
}
