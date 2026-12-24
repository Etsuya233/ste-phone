import { useCopyText } from "../../../frontend/foundation/use-copy-text.ts";
import { useEffect, useState } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { Notice } from "../../../frontend/foundation/notice.tsx";
import { quoteIdentifier, type QueryResult } from "../../data-source/public.ts";
import type { DatabaseWorkspace } from "../database-workspace.ts";

type Preview = { result: QueryResult } | { error: string };

// 预览随当前路由销毁。查询只读当前资料，不触碰编辑器的 SQL、执行状态和结果。
export function TablePreview({
  database,
  name,
  onBack,
}: {
  database: DatabaseWorkspace;
  name: string;
  onBack(): void;
}) {
  const sql = `SELECT * FROM ${quoteIdentifier(name)} LIMIT 50;`;
  const [preview, setPreview] = useState<Preview | null>(null);
  const clipboard = useCopyText(sql);
  useEffect(() => {
    let active = true;
    void database.query(sql).then(
      (result) => {
        if (active) {
          setPreview({ result });
        }
      },
      (error: Error) => {
        if (active) {
          setPreview({ error: error.message });
        }
      },
    );
    return () => {
      active = false;
    };
  }, [database, sql]);
  return (
    <AppPage
      toast={clipboard.toast}
      title="数据预览"
      back={{ label: "结构", onClick: onBack }}
      actions={{
        label: "预览操作",
        items: [
          {
            label: "复制 SQL",
            icon: "copy",
            onClick: () => void clipboard.copy(sql, "查询已复制"),
          },
        ],
      }}
    >
      <div className="database-heading">
        <strong>{name}</strong>
        <p>只读快照 · 最多 50 行</p>
      </div>
      {clipboard.error && <Notice tone="error">{clipboard.error}</Notice>}
      {!preview ? (
        <p role="status" className="database-empty">
          正在查询…
        </p>
      ) : "error" in preview ? (
        <Notice tone="error">{preview.error}</Notice>
      ) : (
        <DatabaseResults copy={clipboard.copy} result={preview.result} />
      )}
    </AppPage>
  );
}

export function DatabaseResults({
  result,
  stale,
  copy,
}: {
  result: QueryResult;
  stale?: boolean;
  copy: (text: string, message: string) => Promise<void>;
}) {
  return (
    <div className="database-results">
      <div className="database-result-caption">
        <p role="status">
          {result.rows.length} 行 · {result.elapsedMs.toFixed(1)} ms
          {result.truncated ? ` · 已截断（上限 ${result.maxRows} 行）` : " · 完整结果"}
        </p>
        <Button
          onClick={() => {
            void copy(
              JSON.stringify({ columns: result.columns, rows: result.rows }, null, 2),
              "已复制 JSON",
            );
          }}
        >
          复制 JSON
        </Button>
      </div>
      {stale !== undefined && (
        <p className="database-result-hint">
          {stale ? "来源已更新，请重新执行。" : "上次成功执行的结果"}
        </p>
      )}
      <div
        className="database-result-scroll"
        role="region"
        tabIndex={0}
        aria-label="SQL 查询结果，可横向滚动"
      >
        <table>
          <thead>
            <tr>
              {result.columns.map((column, index) => (
                <th scope="col" key={index}>
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row, index) => (
              <tr key={index}>
                {row.map((value, column) => (
                  <td key={column}>
                    {value === null ? <span className="database-null">NULL</span> : String(value)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
