import test from "node:test";
import assert from "node:assert/strict";
import { storyContent } from "../src/bootstrap/home-content.ts";
import type { DataIdentity } from "../src/apps/data-source/public.ts";
import type { HomeItem } from "../src/core/launcher/home-content.ts";

test("Start discards late identities and binds imported spaces by stable id", async () => {
  const identity: DataIdentity = {
    sourceId: "memory",
    scopeId: "imported",
    stableScopeId: "original",
    name: "story",
    schemaKey: "schema",
    schemaVersion: 1,
    databaseKey: "db",
  };
  const reads: ((value: DataIdentity) => void)[] = [];
  let chat = "a";
  let change: () => void;
  let refresh: () => void;
  const scoped = storyContent(
    {
      getSnapshot: () => ({
        hostChatId: chat,
        sourceId: "memory",
        status: "ready",
        stale: false,
        error: null,
        loadedAt: null,
        revision: 1,
        context: {
          sourceName: "memory",
          chatIdentity: chat,
          chatName: chat,
          scopeId: "imported",
          spaceName: "story",
          available: true,
          message: null,
        },
      }),
      subscribe: (fn) => {
        change = fn;
        return () => {};
      },
      identity: () => new Promise((resolve) => reads.push(resolve)),
    },
    (id) => id === chat,
  );
  let sourceChat = "a";
  const content = scoped(
    {
      getSnapshot: () => ({ chatId: sourceChat }),
      subscribe: (fn) => {
        refresh = fn;
        return () => {};
      },
    },
    (state, story) =>
      story.matches({ scopeId: "original", sourceId: "memory" }) ? [{ title: state.chatId }] : [],
  );
  let items: readonly HomeItem[] = [];
  const stop = content((value) => {
    items = value;
  });
  chat = "b";
  change!();
  reads[0]!(identity);
  await Promise.resolve();
  assert.deepEqual(items, []);
  reads[1]!(identity);
  await Promise.resolve();
  assert.deepEqual(items, []);
  sourceChat = "b";
  refresh!();
  assert.deepEqual(items, [{ title: "b" }]);
  chat = "c";
  change!();
  assert.deepEqual(items, []);
  stop();
  sourceChat = "c";
  reads[2]!(identity);
  await Promise.resolve();
  assert.deepEqual(items, []);
});
