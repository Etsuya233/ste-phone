import assert from "node:assert/strict";
import { test } from "node:test";
import { createEmptyDiary } from "../../apps/diary/diary.ts";
import { createStCharacterOverrideStorage } from "./character-override-storage.ts";
import { createStDiaryStorage } from "./diary-storage.ts";
import { createStChatMetadataStorage, type StChatSaveContext } from "./chat-metadata-storage.ts";

const overrides = { version: 2 as const, spaces: { stable: { person: { name: "小夏" } } } };

function fixture() {
  const firstResponse = Promise.withResolvers<Response>();
  const calls: {
    id: string;
    force: boolean;
    chat: [{ chat_metadata: Record<string, unknown> }, ...unknown[]];
  }[] = [];
  const context: StChatSaveContext = {
    chatId: "story",
    groupId: "group",
    characters: [],
    chat: [{ name: "人物", mes: "原始正文" }],
    chatMetadata: { integrity: "original", otherPlugin: { value: 1 } },
    getRequestHeaders: () => ({ "Content-Type": "application/json" }),
    eventTypes: { CHAT_CHANGED: "", CHAT_RENAMED: "", CHARACTER_RENAMED: "", GROUP_UPDATED: "" },
    eventSource: { on() {}, removeListener() {} },
  };
  let active = { id: "host-chat-id", name: "story" };
  const metadata = createStChatMetadataStorage(
    () => context,
    { getSnapshot: () => active, subscribe: () => () => {} },
    async (url, init) => {
      assert.equal(url, "/api/chats/group/save");
      calls.push(JSON.parse(init!.body as string));
      return calls.length === 1 ? firstResponse.promise : new Response(null, { status: 200 });
    },
  );
  return {
    context,
    calls,
    firstResponse,
    metadata,
    getTarget: () => active,
    switchAwayAndBack: () => {
      active = { ...active };
    },
    diary: createStDiaryStorage(metadata),
    characters: createStCharacterOverrideStorage(metadata),
  };
}

test("人物资料和日记并发保存时串行合并同一聊天的最新元数据", async () => {
  const { context, calls, firstResponse, diary, characters } = fixture();
  const entry = createEmptyDiary();
  const savingCharacter = characters.write("host-chat-id", overrides);
  const savingDiary = diary.write("host-chat-id", entry);
  assert.equal(calls.length, 1);
  assert.equal(characters.read("host-chat-id"), undefined);
  context.chatMetadata.otherPlugin = { value: 2 };
  firstResponse.resolve(new Response(null, { status: 200 }));
  await Promise.all([savingCharacter, savingDiary]);

  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], {
    id: "story",
    force: false,
    chat: [
      {
        chat_metadata: {
          integrity: "original",
          otherPlugin: { value: 2 },
          ste_phone: { characterOverrides: overrides, diary: entry },
        },
        user_name: "unused",
        character_name: "unused",
      },
      ...context.chat,
    ],
  });
  assert.deepEqual(characters.read("host-chat-id"), overrides);
  assert.deepEqual(diary.read("host-chat-id"), entry);
});

test("备份读取已保存的数据，恢复等待当前保存后覆盖整块并拦住旧页面写入", async () => {
  const { context, calls, firstResponse, metadata, getTarget, diary, characters } = fixture();
  const saving = characters.write("host-chat-id", overrides);
  assert.deepEqual(metadata.readSavedPhone(getTarget()), {});
  const replacement = { unknownApp: { media: "/user/images/original.png", person: "cid" } };
  const restoring = metadata.replaceSavedPhone(getTarget(), replacement);
  await assert.rejects(diary.write("host-chat-id", createEmptyDiary()), /正在恢复/);
  assert.equal(calls.length, 1);
  firstResponse.resolve(new Response(null, { status: 200 }));
  await Promise.all([saving, restoring]);
  assert.deepEqual(calls[1]?.chat[0].chat_metadata, {
    integrity: "original",
    otherPlugin: { value: 1 },
    ste_phone: replacement,
  });
  assert.deepEqual(calls[1]?.chat.slice(1), context.chat);
  assert.deepEqual(metadata.readSavedPhone(getTarget()), replacement);
  await assert.rejects(diary.write("host-chat-id", createEmptyDiary()), /正在恢复/);
});

test("恢复排队期间来回切换聊天会使旧确认失效，并允许继续保存", async () => {
  const { calls, firstResponse, metadata, getTarget, switchAwayAndBack, diary, characters } =
    fixture();
  const saving = characters.write("host-chat-id", overrides);
  const restoring = assert.rejects(metadata.replaceSavedPhone(getTarget(), {}), /当前聊天已变化/);
  switchAwayAndBack();
  firstResponse.resolve(new Response(null, { status: 200 }));
  await Promise.all([saving, restoring]);
  assert.equal(calls.length, 1);
  assert.deepEqual(metadata.readSavedPhone(getTarget()), { characterOverrides: overrides });
  await diary.write("host-chat-id", createEmptyDiary());
  assert.equal(calls.length, 2);
});

test("恢复请求失败时保留已保存数据并允许重试", async () => {
  const { firstResponse, metadata, getTarget, context } = fixture();
  context.chatMetadata.ste_phone = { original: true };
  const failed = assert.rejects(
    metadata.replaceSavedPhone(getTarget(), { fromBackup: true }),
    /409/,
  );
  firstResponse.resolve(new Response(null, { status: 409 }));
  await failed;
  assert.deepEqual(metadata.readSavedPhone(getTarget()), { original: true });
  await metadata.replaceSavedPhone(getTarget(), { fromBackup: true });
  assert.deepEqual(metadata.readSavedPhone(getTarget()), { fromBackup: true });
});

test("恢复等待保存期间新启动的生成任务仍可阻止覆盖", async () => {
  const { calls, firstResponse, metadata, getTarget, characters } = fixture();
  const saving = characters.write("host-chat-id", overrides);
  let generating = false;
  const restoring = assert.rejects(
    metadata.replaceSavedPhone(getTarget(), {}, () => {
      if (generating) {
        throw new Error("微信有任务正在运行");
      }
    }),
    /微信有任务正在运行/,
  );
  generating = true;
  firstResponse.resolve(new Response(null, { status: 200 }));
  await Promise.all([saving, restoring]);
  assert.equal(calls.length, 1);
});

test("队列前一项失败后，提交前仍校验编辑归属并允许新的保存", async () => {
  const { calls, firstResponse, diary, characters } = fixture();
  const first = diary.write("host-chat-id", createEmptyDiary());
  let current = true;
  const stale = characters.write("host-chat-id", overrides, () => {
    if (!current) {
      throw new Error("资料实例已变化");
    }
  });
  assert.equal(calls.length, 1);
  current = false;
  const checkFailure = assert.rejects(first, /409/);
  const checkStale = assert.rejects(stale, /资料实例已变化/);
  firstResponse.resolve(new Response(null, { status: 409 }));
  await Promise.all([checkFailure, checkStale]);
  assert.equal(calls.length, 1);
  assert.equal(diary.read("host-chat-id"), null);
  assert.equal(characters.read("host-chat-id"), undefined);
  await characters.write("host-chat-id", overrides);
  assert.equal(calls.length, 2);
  assert.deepEqual(characters.read("host-chat-id"), overrides);
});
