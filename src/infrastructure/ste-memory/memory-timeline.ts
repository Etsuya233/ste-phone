import type {
  StoryEntry,
  StoryContext,
  PlotRecap,
  ChronicleReference,
} from "../../apps/data-source/public.ts";
import type { Row } from "../../apps/data-source/ports/source-reader.ts";
import type { FetchRows } from "./memory-reader.ts";

export function storyEntry(row: Row): StoryEntry {
  if (
    typeof row.$stable_id !== "string" ||
    typeof row.summary !== "string" ||
    typeof row.details !== "string" ||
    !row.details.trim()
  ) {
    throw new Error("剧情总结或纪要的身份、标题或正文格式无效");
  }
  return {
    id: row.$stable_id,
    title: row.summary,
    content: row.details,
    startTime: row.start_time as string | null,
    endTime: row.end_time as string | null,
  };
}

async function boundary(read: FetchRows) {
  const rows = await read(
    `SELECT r."$stable_id", r.details, s."$created_at" AS created, s."$stable_id" AS covered
 FROM plot_recap r LEFT JOIN plot_summaries s ON s."$record_id"=r.covered_summary
 WHERE trim(r.details,char(9,10,13,32,12288))<>''`,
    {},
    0,
    2,
  );
  if (rows.length > 1) {
    throw new Error("存在多条非空前情提要，请检查 " + rows.map((r) => r.$stable_id).join("、"));
  }
  const row = rows[0];
  if (!row) {
    return null;
  }
  if (typeof row.covered !== "string" || typeof row.created !== "string") {
    throw new Error("前情提要缺少有效的覆盖目标：" + row.$stable_id);
  }
  const recap: PlotRecap = {
    id: String(row.$stable_id),
    content: String(row.details),
    coveredSummaryId: row.covered,
  };
  return { recap, created: row.created, covered: row.covered };
}

/** 覆盖边界与剧情记忆预设一致。创建时间并列时，分支克隆后仍以稳定身份排定次序。 */
export async function readTimeline(read: FetchRows, available: boolean): Promise<StoryContext> {
  const [missing] = await read(
    `SELECT c."$stable_id" FROM chronicle c LEFT JOIN plot_summaries s ON s."$record_id"=c.plot_summary
 WHERE c.plot_summary IS NOT NULL AND s."$record_id" IS NULL`,
    {},
    0,
    1,
  );
  if (missing) {
    throw new Error("纪要引用了不存在的剧情总结：" + missing.$stable_id);
  }
  const end = available ? await boundary(read) : null;
  const columns = '"$stable_id",summary,start_time,end_time,details';
  const order = 'ORDER BY "$created_at" COLLATE BINARY,"$stable_id" COLLATE BINARY';
  const where = end
    ? 'WHERE ("$created_at" COLLATE BINARY,"$stable_id" COLLATE BINARY) > (:created,:covered)'
    : "";
  const summaries = await read(
    `SELECT ${columns} FROM plot_summaries ${where} ${order}`,
    end ? { created: end.created, covered: end.covered } : {},
  );
  const chronicles = await read(
    `SELECT ${columns} FROM chronicle WHERE plot_summary IS NULL ${order}`,
  );
  return {
    recap: end?.recap ?? null,
    recapAvailable: available,
    summaries: summaries.map(storyEntry),
    chronicles: chronicles.map(storyEntry),
  };
}

export async function readIndex(read: FetchRows, endedBy: string): Promise<ChronicleReference[]> {
  // 每条纪要只占一行，分页不拆开多人引用。变更监听不拉取正文。
  const rows = await read(
    `SELECT c."$stable_id",c.end_time,c."$updated_at",
 json_group_array(DISTINCT p."$stable_id") FILTER (WHERE j.value IS NOT NULL) AS people
 FROM chronicle c LEFT JOIN json_each(c.related_characters) j
 LEFT JOIN characters p ON p."$record_id"=j.value
 WHERE datetime(c.start_time)<=datetime(c.end_time) AND datetime(c.end_time)<=datetime(:now)
 GROUP BY c."$stable_id" ORDER BY c."$stable_id"`,
    { now: endedBy },
  );
  return rows.map((row) => {
    const ids: unknown = JSON.parse(String(row.people));
    if (!Array.isArray(ids) || ids.some((id) => typeof id !== "string")) {
      throw new Error("纪要引用了不存在的人物：" + row.$stable_id);
    }
    return {
      id: String(row.$stable_id),
      endTime: String(row.end_time),
      updatedAt: String(row.$updated_at),
      characterIds: ids.sort(),
    };
  });
}
