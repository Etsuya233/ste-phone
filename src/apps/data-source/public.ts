import type { CharacterProfile } from "./background.ts";
import type { SourceContext } from "./ports/background-provider.ts";
import type { DatabaseSchema, QueryResult, SqlValue } from "./database.ts";
import type { RecentChatSnapshot } from "./recent-chat.ts";
import type { RelatedBackground, RelatedBackgroundRequest } from "./related-background.ts";
import type { ChronicleReference } from "./data-change-monitor.ts";
import type {
  ActiveInformationGaps,
  BrowseTable,
  BrowsePage,
  BrowseRequest,
  Chronicle,
  ChronicleFilter,
  EventProfile,
  InformationGap,
  ItemProfile,
  LocationProfile,
  ParticipantFilter,
  PlotRecap,
  RecordFilter,
  Relationship,
  SourcePage,
  StoryContext,
  StoryEntry,
  TablePage,
  WorldState,
} from "./story-model.ts";
export {
  readStoryIndex,
  type DataChanges,
  type DataChangeSource,
  type StoryIndex,
  type ChronicleReference,
} from "./data-change-monitor.ts";
export * from "./story-model.ts";
export { formatStoryContext } from "./story-summary.ts";
export { createStoryTools, type StoryToolOptions } from "./agent-tools/index.ts";
export type * from "./related-background.ts";
export type { RecentChatSnapshot, RecentChatMessage } from "./recent-chat.ts";
export type { CharacterProfile } from "./background.ts";
export type { SourceContext } from "./ports/background-provider.ts";
export type {
  DatabaseColumn,
  DatabaseObject,
  DatabaseSchema,
  QueryResult,
  SqlValue,
} from "./database.ts";
export { quoteIdentifier } from "./database.ts";
export interface DataScope {
  readonly chatIdentity: string | null;
  readonly scopeId: string | null;
}
export interface DataQuery extends DataScope {
  readonly sql: string;
  readonly params?: Readonly<Record<string, SqlValue>>;
}
export interface DataSourceSnapshot {
  readonly sourceId: string | null;
  readonly context: SourceContext;
  readonly status: "unavailable" | "idle" | "loading" | "ready" | "error";
  readonly stale: boolean;
  readonly error: string | null;
  readonly loadedAt: string | null;
  readonly revision: number;
  readonly characterRevision?: number;
  readonly hostChatId?: string | null;
}
interface SourceAccess {
  getSnapshot(): DataSourceSnapshot;
  subscribe(listener: () => void): () => void;
}
export interface DatabaseAccess extends SourceAccess {
  describe(request: DataScope, options?: { readonly force?: boolean }): Promise<DatabaseSchema>;
  query(request: DataQuery): Promise<QueryResult>;
}
export type DataIdentity = Omit<DatabaseSchema, "objects">;
export interface DataVersion {
  readonly revision: number;
  readonly characterRevision: number;
  readonly hostGeneration: number;
}
export interface DataAppPublic extends SourceAccess {
  identity(scope: DataScope): Promise<DataIdentity>;
  captureVersion(scope: DataScope): DataVersion;
  assertVersion(scope: DataScope, version: DataVersion): void;
  directory(scope: DataScope): Promise<DatabaseSchema>;
  records(request: DataScope & TablePage): Promise<SourcePage>;
  catalog(scope: DataScope): Promise<readonly BrowseTable[]>;
  browse(request: BrowseRequest): Promise<BrowsePage>;
  readCharacters(request: DataScope, ids?: readonly string[]): Promise<readonly CharacterProfile[]>;
  readChronicles(request: DataScope & ChronicleFilter): Promise<readonly Chronicle[]>;
  readChronicleIndex(
    request: DataScope & { endedBy: string },
  ): Promise<readonly ChronicleReference[]>;
  readRelationships(request: DataScope & ParticipantFilter): Promise<readonly Relationship[]>;
  readLocations(request: DataScope & RecordFilter): Promise<readonly LocationProfile[]>;
  readItems(
    request: DataScope & RecordFilter & { holderIds?: readonly string[] },
  ): Promise<readonly ItemProfile[]>;
  readImportantEvents(request: DataScope & ParticipantFilter): Promise<readonly EventProfile[]>;
  readPlotSummaries(request: DataScope & RecordFilter): Promise<readonly StoryEntry[]>;
  readPlotRecap(request: DataScope): Promise<PlotRecap | null>;
  readStoryContext(request: DataScope): Promise<StoryContext>;
  readInformationGaps(
    request: DataScope & ParticipantFilter & { status?: string },
  ): Promise<readonly InformationGap[]>;
  readActiveInformationGaps(request: DataScope): Promise<ActiveInformationGaps>;
  readRelatedBackground(request: RelatedBackgroundRequest): Promise<RelatedBackground>;
  readWorldState(request: DataScope): Promise<readonly WorldState[]>;
  readRecentChat(request: DataScope & { readonly count: number }): Promise<RecentChatSnapshot>;
}
