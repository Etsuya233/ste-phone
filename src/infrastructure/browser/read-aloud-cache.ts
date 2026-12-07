import type {
  ReadAloudCache,
  ReadAloudCacheKey,
  ReadAloudCacheStats,
} from "../../core/speech/read-aloud-cache.ts";

const databaseName = "ste-phone-read-aloud-cache";
const audioStore = "audio";
const sizesStore = "sizes";
const metadataStore = "metadata";
const generationKey = "generation";
const allStores = [audioStore, sizesStore, metadataStore];

export function createIndexedDbReadAloudCache(factory?: IDBFactory): ReadAloudCache {
  let opening: Promise<IDBDatabase> | undefined;

  function database() {
    // 同一个工作区内并行读写共享正在打开的连接，失败后允许由后续操作重新打开。
    opening ??= openDatabase(factory ?? indexedDB).then(
      (db) => {
        const release = () => {
          db.close();
          opening = undefined;
        };
        db.onversionchange = release;
        db.onclose = release;
        return db;
      },
      (error: unknown) => {
        opening = undefined;
        throw error;
      },
    );
    return opening;
  }

  return {
    async captureGeneration() {
      const db = await database();
      const tx = db.transaction(metadataStore);
      const request = tx.objectStore(metadataStore).get(generationKey);
      return (await requestResult<number | undefined>(request)) ?? 0;
    },
    async read(key) {
      const db = await database();
      const tx = db.transaction(audioStore);
      const request = tx.objectStore(audioStore).get(segmentKey(key));
      return requestResult<Blob | undefined>(request);
    },
    async write(key, audio, generation) {
      const db = await database();
      const tx = db.transaction(allStores, "readwrite");
      const completion = commit(tx);
      const current = tx.objectStore(metadataStore).get(generationKey);
      // 与清空共享事务范围。先提交的写入会被清除，后执行的旧写入会看到新的代数。
      current.onsuccess = () => {
        if ((current.result ?? 0) === generation) {
          const id = segmentKey(key);
          tx.objectStore(audioStore).put(audio, id);
          tx.objectStore(sizesStore).put(audio.size, id);
        }
      };
      await completion;
    },
    async stats() {
      const db = await database();
      return readStats(db.transaction(sizesStore).objectStore(sizesStore));
    },
    async clear() {
      const db = await database();
      const tx = db.transaction(allStores, "readwrite");
      const completion = commit(tx);
      const metadata = tx.objectStore(metadataStore);
      const current = metadata.get(generationKey);
      current.onsuccess = () => {
        metadata.put((current.result ?? 0) + 1, generationKey);
        tx.objectStore(audioStore).clear();
        tx.objectStore(sizesStore).clear();
      };
      await completion;
    },
  };
}

function openDatabase(factory: IDBFactory) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(databaseName, 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of allStores) {
        db.createObjectStore(store);
      }
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error("朗读缓存数据库正在被其他页面使用。"));
    };
    request.onsuccess = () => {
      if (blocked) {
        request.result.close();
      } else {
        resolve(request.result);
      }
    };
    request.onerror = () => reject(request.error);
  });
}

function segmentKey({ contentId, text, providerKey }: ReadAloudCacheKey): [string, string, string] {
  return [contentId, providerKey, text];
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function commit(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new DOMException("朗读缓存事务中止。", "AbortError"));
  });
}

function readStats(store: IDBObjectStore): Promise<ReadAloudCacheStats> {
  return new Promise((resolve, reject) => {
    const stats = { versions: 0, segments: 0, bytes: 0 };
    let previousContent: string | undefined;
    let previousProvider: string | undefined;
    // 按复合键排序后，同一内容的同一合成配置连续出现。只扫描段大小，避免载入音频。
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(stats);
        return;
      }
      const [contentId, providerKey] = cursor.key as ReturnType<typeof segmentKey>;
      if (contentId !== previousContent || providerKey !== previousProvider) {
        stats.versions++;
        previousContent = contentId;
        previousProvider = providerKey;
      }
      stats.segments++;
      stats.bytes += cursor.value as number;
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
  });
}
