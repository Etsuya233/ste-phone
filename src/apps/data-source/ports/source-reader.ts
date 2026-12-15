import type { DatabaseObject, DatabaseSchema, QueryResult, SqlValue } from "../database.ts";
import type { ChronicleFilter, SourcePage, TablePage, StoryContext } from "../story-model.ts";
import type { ChronicleReference } from "../data-change-monitor.ts";

export type Row = Readonly<Record<string, SqlValue>>;
export interface TableFilter extends ChronicleFilter {
  instanceIds?: readonly string[];
  columns?: readonly string[];
  status?: string;
}
export interface SourceReader {
  readonly schema: DatabaseSchema;
  table(key: string): DatabaseObject;
  count(key: string): Promise<number>;
  page(input: TablePage): Promise<SourcePage>;
  rows(key: string, filter?: TableFilter): Promise<Row[]>;
  story(): Promise<StoryContext>;
  index(endedBy: string): Promise<ChronicleReference[]>;
}
export type ExecuteQuery = (
  sql: string,
  params?: Readonly<Record<string, SqlValue>>,
) => Promise<QueryResult>;
