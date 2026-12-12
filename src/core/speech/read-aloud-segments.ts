const segmentLimit = 300;
const sentences = new Intl.Segmenter("zh", { granularity: "sentence" });

export interface ReadAloudSegmentRange {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

export function readAloudSegments(text: string): string[] {
  const segments: string[] = [];
  for (const paragraph of text.split(/\r?\n/u)) {
    let current = "";
    for (const { segment } of sentences.segment(paragraph.trim())) {
      const characters = Array.from(segment);
      if (Array.from(current).length + characters.length <= segmentLimit) {
        current += segment;
        continue;
      }
      if (current.trim()) {
        segments.push(current.trim());
      }
      current = splitLongSentence(characters, segments);
    }
    if (current.trim()) {
      segments.push(current.trim());
    }
  }
  return segments;
}

/** 分段来自原文裁剪，按顺序回查可得到日记正文的高亮区间。 */
export function readAloudSegmentRanges(text: string): ReadAloudSegmentRange[] {
  let cursor = 0;
  return readAloudSegments(text).map((segment) => {
    const start = text.indexOf(segment, cursor);
    if (start < 0) {
      throw new Error("朗读分段无法定位到正文");
    }
    cursor = start + segment.length;
    return { text: segment, start, end: cursor };
  });
}

function splitLongSentence(characters: string[], segments: string[]): string {
  let start = 0;
  while (characters.length - start > segmentLimit) {
    let end = start + segmentLimit;
    // 超长单句优先在后半段的分句标点或词间断开，避免产生过多短音频。
    const boundary = characters
      .slice(start + segmentLimit / 2, end)
      .findLastIndex((character) => /[，、；：,;:\s]/u.test(character));
    if (boundary >= 0) {
      end = start + segmentLimit / 2 + boundary + 1;
    }
    const segment = characters.slice(start, end).join("").trim();
    if (segment) {
      segments.push(segment);
    }
    start = end;
  }
  return characters.slice(start).join("");
}
