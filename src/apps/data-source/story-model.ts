import type { DataScope } from "./public.ts";
import type { CharacterProfile } from "./background.ts";
import type { SqlValue } from "./database.ts";

export interface BrowseTable {
  key: string;
  label: string;
  count: number | null;
  error?: string;
}
export interface RecordLink {
  table: string;
  id: string;
  title: string;
}
export interface DisplayField {
  missingLinks?: number;
  key: string;
  label: string;
  value: string | null;
  type: string;
  raw: SqlValue;
  links: readonly RecordLink[];
}
export interface BrowseRecord extends RecordLink {
  text: string;
  fields: readonly DisplayField[];
  person?: CharacterProfile;
}
export interface BrowsePage {
  records: readonly BrowseRecord[];
  nextOffset: number | null;
}
export interface BrowseRequest extends DataScope {
  signal?: AbortSignal;
  table?: string;
  query?: string;
  offset?: number;
  limit?: number;
  /** 同一筛选项中的多个稳定 ID 按任一命中。 */
  id?: string | readonly string[];
  characterId?: string | readonly string[];
}
export interface TablePage {
  table: string;
  limit: number;
  offset: number;
}
export interface SourcePage {
  table: string;
  offset: number;
  nextOffset: number | null;
  rows: Record<string, SqlValue>[];
}

export interface RecordFilter {
  ids?: readonly string[];
  offset?: number;
  limit?: number;
}
export interface ParticipantFilter extends RecordFilter {
  characterIds?: readonly string[];
}
export interface ChronicleFilter extends ParticipantFilter {
  endedBy?: string;
  startedFrom?: string;
  order?: "endTimeDesc";
}
export interface StoryEntry {
  id: string;
  title: string;
  startTime: string | null;
  endTime: string | null;
  content: string;
}
export interface Chronicle extends StoryEntry {
  keyDialogue: string | null;
  characterIds: readonly string[];
  locationIds: readonly string[];
  summaryId: string | null;
}
export interface PlotRecap {
  id: string;
  content: string;
  coveredSummaryId: string | null;
}
export interface StoryContext {
  recap: PlotRecap | null;
  summaries: readonly StoryEntry[];
  chronicles: readonly StoryEntry[];
  recapAvailable: boolean;
}
export interface InformationGap {
  id: string;
  name: string;
  fact: string | null;
  characterIds: readonly string[];
  knowledge: string | null;
  status: string | null;
}
export type ActiveInformationGaps =
  { available: true; records: readonly InformationGap[] } | { available: false; reason: string };
export interface LocationProfile {
  id: string;
  name: string;
  position: string | null;
  details: string | null;
}
export interface ItemProfile {
  id: string;
  name: string;
  holderId: string | null;
  locationId: string | null;
  description: string | null;
  status: string | null;
}
export interface Relationship {
  id: string;
  characterAId: string;
  characterBId: string;
  description: string | null;
  keyFacts: string | null;
}
export interface EventProfile {
  id: string;
  name: string;
  details: string | null;
  startTime: string | null;
  endTime: string | null;
  characterIds: readonly string[];
  locationIds: readonly string[];
  outcome: string | null;
}
export interface WorldState {
  readonly id: string;
  readonly name: string | null;
  readonly worldTime: string | null;
  readonly location: string | null;
  readonly weather: string | null;
  readonly clothing: string | null;
  readonly otherScenes: string | null;
}
