/** 资料来源公开的字段、显示策略与只读查询结构，记录按需获取。 */
export interface SourceField {
  readonly [key: string]: unknown;
  readonly id: string;
  readonly tableId: string;
  readonly key: string;
  readonly name: string;
  readonly type:
    | "short_text"
    | "long_text"
    | "short_text_list"
    | "integer"
    | "decimal"
    | "boolean"
    | "date"
    | "datetime"
    | "single_select"
    | "multi_select"
    | "single_reference"
    | "multi_reference";
  readonly enabled: boolean;
  readonly position: number;
  readonly referenceTableId: string | null;
}

export interface SourceTable {
  readonly [key: string]: unknown;
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly displayStrategy:
    | { readonly type: "field"; readonly fieldId: string }
    | { readonly type: "template"; readonly template: string }
    | null;
}

export type SqlValue = string | number | null;
export interface DatabaseColumn {
  readonly name: string;
  readonly type: "TEXT" | "INTEGER" | "REAL";
  readonly description: string;
  readonly field?: SourceField;
  readonly reference?: {
    readonly table: string;
    readonly column: string;
    readonly multiple: boolean;
  };
}
export interface DatabaseObject {
  readonly name: string;
  readonly kind: "table";
  readonly description: string;
  readonly columns: readonly DatabaseColumn[];
  readonly table?: SourceTable;
}
export interface DatabaseSchema {
  readonly sourceId: string;
  /** 当前实例空间，用于查询请求归属。 */
  readonly scopeId: string;
  /** 跨导入、分支保留的空间身份，用于持久业务引用。 */
  readonly stableScopeId: string;
  readonly name: string;
  readonly schemaVersion: 1;
  readonly schemaKey: string;
  readonly databaseKey: string;
  readonly objects: readonly DatabaseObject[];
}
export interface QueryResult {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly SqlValue[])[];
  readonly elapsedMs: number;
  readonly truncated: boolean;
  readonly maxRows: number;
}
/** SQLite 标识符引用。保留来源原始 key，双引号是 key 的一部分时按 SQL 规则转义。 */
export function quoteIdentifier(value: string): string {
  if (!value || value.includes("\0")) {
    throw new Error("SQLite 对象名不能为空或包含 NUL");
  }
  return `"${value.replaceAll('"', '""')}"`;
}

/** SQLite 仅对 ASCII 大小写折叠；碰撞判断与原生标识符一致。 */
export function identifierKey(value: string): string {
  return value.replace(/[A-Z]/g, (character) => character.toLowerCase());
}
