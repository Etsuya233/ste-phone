import { useContext, useEffect, useState } from "react";
import { PageVisible } from "../../../frontend/foundation/navigation-stack.tsx";
import type { DataSourceSnapshot } from "../public.ts";

/**
 * 每个导航页拥有自己的请求。换聊天或资料空间后导航栈重建。
 * 同范围变更先标记旧结果，重读失败时仍可查看，但不能基于旧人物编辑。
 */
export function useDataRead<T>(state: DataSourceSnapshot, read: () => Promise<T>, active = true) {
  const visible = useContext(PageVisible) && active;
  const [result, setResult] = useState<{
    version: string;
    value?: T;
    error?: string;
  }>();
  const available = state.context.available;
  const version = JSON.stringify([state.revision, state.characterRevision, available]);
  const loading = available && result?.version !== version;
  useEffect(() => {
    if (!loading || !visible) {
      return;
    }
    let current = true;
    void read().then(
      (value) => {
        if (current) {
          setResult({ version, value });
        }
      },
      (cause) => {
        if (current) {
          const error = cause instanceof Error ? cause.message : String(cause);
          setResult((previous) => ({ version, error, value: previous?.value }));
        }
      },
    );
    return () => {
      current = false;
    };
  }, [version, loading, visible]);
  const error = !loading && available ? result?.error : undefined;
  return {
    value: result?.value,
    loading,
    error,
    stale: result?.value !== undefined && (!available || loading || !!error),
  };
}
