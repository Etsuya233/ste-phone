import type { StoryContext, StoryEntry } from "./story-model.ts";

/** 只格式化已有分组，不通过标题解析或推断覆盖关系。 */
export function formatStoryContext(story: StoryContext): string {
  const sections: string[] = [];
  if (story.recap) {
    sections.push("【前情提要】\n" + story.recap.content);
  }
  function section(title: string, entries: readonly StoryEntry[]) {
    if (entries.length) {
      const text = entries.map((entry) =>
        [entry.title, [entry.startTime, entry.endTime].filter(Boolean).join(" — "), entry.content]
          .filter(Boolean)
          .join("\n"),
      );
      sections.push(`【${title}】\n${text.join("\n\n")}`);
    }
  }
  section(story.recap ? "未覆盖的剧情总结" : "已总结剧情", story.summaries);
  section("后续纪要", story.chronicles);
  return sections.join("\n\n");
}
