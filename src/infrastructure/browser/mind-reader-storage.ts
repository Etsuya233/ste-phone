import type { GameStorage, SavedGame } from "../../apps/mind-reader/game-save.ts";

export function createMindReaderStorage(factory?: IDBFactory): GameStorage {
  let opening: Promise<IDBDatabase> | undefined;
  function database() {
    opening ??= openDatabase(factory ?? indexedDB).then(
      (db) => {
        db.onversionchange = () => {
          db.close();
          opening = undefined;
        };
        db.onclose = () => {
          opening = undefined;
        };
        return db;
      },
      (error) => {
        opening = undefined;
        throw error;
      },
    );
    return opening;
  }

  return {
    async load(key) {
      const db = await database();
      return new Promise<SavedGame | undefined>((resolve, reject) => {
        const request = db.transaction("games").objectStore("games").get(key);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    },
    async save(key, value) {
      const db = await database();
      // 同一对象仓库的读写事务按创建顺序执行。整局与消息同写，切换聊天后立即读回也不会越过之前的写入。
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction("games", "readwrite");
        const games = tx.objectStore("games");
        if (value) {
          games.put(value, key);
        } else {
          games.delete(key);
        }
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error("读心术存档事务中止"));
      });
    },
  };
}

function openDatabase(factory: IDBFactory) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open("ste-phone-mind-reader", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("games");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
