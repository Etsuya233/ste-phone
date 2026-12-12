export interface ReadAloudCacheKey {
  contentId: string;
  text: string;
  providerKey: string;
}

export interface ReadAloudCacheStats {
  versions: number;
  segments: number;
  bytes: number;
}

export interface ReadAloudCache {
  /** 在发起合成前获取，清空后旧一代的合成结果不能再写入。 */
  captureGeneration(): Promise<number>;
  read(key: ReadAloudCacheKey): Promise<Blob | undefined>;
  write(key: ReadAloudCacheKey, audio: Blob, generation: number): Promise<void>;
  stats(): Promise<ReadAloudCacheStats>;
  clear(): Promise<void>;
}
