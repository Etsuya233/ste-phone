import { useEffect, useState } from "react";
import type { ReadAloudCache } from "../../../core/speech/read-aloud-cache.ts";
import { GroupedList } from "../../../frontend/foundation/grouped-list.tsx";
import { ListCell } from "../../../frontend/foundation/list-cell.tsx";

type CacheStats = Awaited<ReturnType<ReadAloudCache["stats"]>>;

export function ReadAloudCacheSettings({
  cache,
  active,
}: {
  cache: ReadAloudCache;
  active: boolean;
}) {
  const [stats, setStats] = useState<CacheStats>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<"closed" | "confirm" | "clearing">("closed");

  useEffect(() => {
    if (!active) {
      return;
    }
    let current = true;
    setStats(undefined);
    setError("");
    cache.stats().then(
      (result) => {
        if (current) {
          setStats(result);
        }
      },
      (cause: unknown) => {
        if (current) {
          setError(String(cause));
        }
      },
    );
    return () => {
      current = false;
    };
  }, [active, cache, revision]);

  async function clearCache() {
    setDialog("clearing");
    try {
      await cache.clear();
      setRevision((previous) => previous + 1);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setDialog("closed");
    }
  }

  return (
    <>
      <GroupedList
        title="朗读缓存"
        description="保存在本机浏览器，包含微信和日记使用过的语音配置。"
      >
        <ListCell
          title={
            stats
              ? `${stats.versions} 个朗读版本 · ${stats.segments} 段音频`
              : error
                ? "无法读取缓存统计"
                : "正在读取…"
          }
          value={stats ? formatBytes(stats.bytes) : undefined}
        />
        {error && (
          <ListCell title="重新读取" subtitle={error} onClick={() => setRevision((v) => v + 1)} />
        )}
        <ListCell
          title="清除全部朗读缓存"
          disabled={!stats?.segments || dialog !== "closed"}
          onClick={() => setDialog("confirm")}
        />
      </GroupedList>
      {dialog !== "closed" && (
        <GroupedList
          title="清除全部朗读缓存？"
          description="将移除本机微信和日记所有配置的朗读音频。下次朗读时会重新获取。"
        >
          <ListCell
            title="取消"
            disabled={dialog === "clearing"}
            onClick={() => setDialog("closed")}
          />
          <ListCell
            title={dialog === "clearing" ? "正在清除…" : "清除"}
            disabled={dialog === "clearing"}
            onClick={() => void clearCache()}
          />
        </GroupedList>
      )}
    </>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 ** 2) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}
