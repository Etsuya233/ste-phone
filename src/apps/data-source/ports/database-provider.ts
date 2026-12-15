import type { SourceContext } from "./background-provider.ts";
import type { DatabaseSchema, QueryResult, SqlValue } from "../database.ts";
import type { RecentChatSnapshot } from "../recent-chat.ts";
import type { SourceReader, ExecuteQuery } from "./source-reader.ts";
export interface DatabaseProvider {
  openReader(schema: DatabaseSchema, query: ExecuteQuery): SourceReader;
  getContext(): SourceContext;
  subscribe(listener: () => void): () => void;
  readRecentChat?(count: number): Promise<RecentChatSnapshot>;
  describe(): Promise<DatabaseSchema>;
  register(schema: DatabaseSchema): Promise<void>;
  query(
    schema: DatabaseSchema,
    sql: string,
    params?: Readonly<Record<string, SqlValue>>,
  ): Promise<QueryResult>;
}
