import { createStChatContext } from "./chat-context.ts";
import { createStChatMetadataStorage, type StorageApi } from "./chat-metadata-storage.ts";

type Fields = Record<string, unknown>;
type Adapter = Parameters<StorageApi["register"]>[0];

export function storageFixture(phone: Fields = {}, groupId: string | null = null, version = 1) {
  let changed!: () => void;
  const context = {
    chatId: "a",
    characterId: 0,
    groupId,
    characters: [{ avatar: "alice.png" }],
    chatMetadata: { ste_phone: phone, otherPlugin: "keep" } as Fields,
    eventTypes: {
      CHAT_CHANGED: "changed",
      CHAT_RENAMED: "renamed",
      CHARACTER_RENAMED: "character",
      GROUP_UPDATED: "group",
    },
    eventSource: {
      on(event: string, listener: () => void) {
        if (event === "changed") {
          changed = listener;
        }
      },
      removeListener() {},
    },
  };
  const chat = createStChatContext(() => context);
  const metadata = createStChatMetadataStorage(() => context, chat);
  const submitted: Fields[] = [];
  let adapter!: Adapter;
  const actions = {
    beforePublish: () => {},
    backup: async () => {},
    verify: async () => {},
    protect: async () => {},
    assertIdle: () => {},
  };
  metadata.connect(
    {
      version,
      register(client) {
        adapter = client;
        return {
          publish(data, options) {
            actions.beforePublish();
            submitted.push(data);
            Object.assign(context.chatMetadata, data);
            return options?.immediate ? actions.verify() : actions.backup();
          },
          protect: () => actions.protect(),
          dispose() {},
        };
      },
    },
    () => actions.assertIdle(),
  );
  return {
    adapter,
    context,
    actions,
    submitted,
    metadata,
    chat,
    id: chat.getSnapshot()!.id,
    switchChat(name: string, data: Fields = {}) {
      context.chatId = name;
      context.chatMetadata = data;
      changed();
    },
  };
}
