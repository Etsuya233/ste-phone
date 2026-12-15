import type {
  DataAppPublic,
  DataSourceSnapshot,
  StoryContext,
} from "../../src/apps/data-source/public.ts";
export function storyWithSummary(content?: string): StoryContext {
  return {
    recapAvailable: true,
    recap: null,
    chronicles: [],
    summaries: content ? [{ id: "1", title: "记录", content, startTime: null, endTime: null }] : [],
  };
}
/** 应用测试只模拟公开查询；未声明的源表、浏览和索引访问应立刻失败。 */
export function appData(overrides: Partial<DataAppPublic>): DataAppPublic {
  const unused = (): never => {
    throw new Error("意外的资料读取");
  };
  const snapshot: DataSourceSnapshot = {
    sourceId: "memory",
    context: {
      sourceName: "Memory",
      available: true,
      chatIdentity: "chat",
      scopeId: "instance",
      chatName: "聊天",
      spaceName: "剧情",
      message: null,
    },
    revision: 1,
    status: "ready",
    stale: false,
    error: null,
    loadedAt: null,
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
    identity: unused,
    directory: unused,
    records: unused,
    catalog: unused,
    browse: unused,
    readChronicles: unused,
    readChronicleIndex: unused,
    readRelationships: unused,
    readLocations: unused,
    readItems: unused,
    readImportantEvents: unused,
    readPlotSummaries: unused,
    readPlotRecap: unused,
    readInformationGaps: unused,
    readCharacters: unused,
    readRelatedBackground: unused,
    readStoryContext: async () => storyWithSummary(),
    readWorldState: async () => [],
    readRecentChat: async (scope) => ({
      chatIdentity: scope.chatIdentity!,
      cleaning: { enabled: false, ruleId: null, ruleName: null },
      messages: [],
    }),
    captureVersion() {
      const { revision, characterRevision = 0 } = this.getSnapshot();
      return { revision, characterRevision, hostGeneration: 0 };
    },
    assertVersion(scope, previous) {
      const next = this.captureVersion(scope);
      if (
        next.revision !== previous.revision ||
        next.characterRevision !== previous.characterRevision
      ) {
        throw new Error("取材期间资料已变化");
      }
    },
    readActiveInformationGaps: async () => ({
      available: true,
      records: [
        {
          id: "gift",
          name: "生日",
          fact: "甲准备礼物",
          knowledge: "乙不知道礼物",
          status: "有效",
          characterIds: ["a", "b"],
        },
      ],
    }),
    ...overrides,
  };
}
