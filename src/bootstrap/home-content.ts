import { homeContent, type HomeContent, type HomeItem } from "../core/launcher/home-content.ts";
import type { ImageRecord } from "../core/image-hub/public.ts";
import type { GalleryService } from "../apps/gallery/gallery-service.ts";
import type { WechatService } from "../apps/wechat/wechat-service.ts";
import type { CampusService } from "../apps/campus-community/campus-service.ts";
import type { NotesService } from "../apps/notes/notes-service.ts";
import type { MapService } from "../apps/map/map-service.ts";
import type { DiaryService } from "../apps/diary/diary-service.ts";
import type { BrowserService } from "../apps/browser/browser-service.ts";
import { stableMapKey } from "../apps/map/map-context.ts";
import type { DataAppPublic, DataIdentity } from "../apps/data-source/public.ts";
import { noteTitle, noteSummary } from "../apps/notes/notes.ts";
import { conversationSummary, visibleConversations } from "../apps/wechat/conversation-summary.ts";

type Story = {
  hostChatId: string;
  identity: DataIdentity;
  matches: (person: { scopeId: string; sourceId?: string }) => boolean;
};

// Imported spaces can have a new query id. Resolve the stable identity through
// the shared schema cache and discard pending reads on chat changes or hide.
export function storyContent(
  data: Pick<DataAppPublic, "subscribe" | "getSnapshot" | "identity">,
  matchesMemoryChat: (id: string | null) => boolean,
) {
  return function scoped<T extends object>(
    source: { getSnapshot(): T; subscribe(listener: () => void): () => void },
    read: (state: T, story: Story) => readonly HomeItem[],
  ): HomeContent {
    return (publish) => {
      let revision = 0;
      let story: Story | undefined;
      function update() {
        if (!story) {
          publish([]);
          return;
        }
        const state = source.getSnapshot();
        if ("chatId" in state && state.chatId !== story.hostChatId) {
          publish([]);
          return;
        }
        publish(read(state, story));
      }
      function bind() {
        const ticket = ++revision;
        story = undefined;
        publish([]);
        const { context, hostChatId } = data.getSnapshot();
        if (
          !hostChatId ||
          !context.available ||
          !context.scopeId ||
          !matchesMemoryChat(context.chatIdentity)
        ) {
          return;
        }
        void data.identity(context).then(
          (identity) => {
            if (ticket !== revision) {
              return;
            }
            story = {
              hostChatId,
              identity,
              matches: (p) =>
                p.scopeId === identity.stableScopeId &&
                (!p.sourceId || p.sourceId === identity.sourceId),
            };
            update();
          },
          () => {
            // Binding already cleared the tile. An unavailable source stays empty until its next notification.
          },
        );
      }
      const off = source.subscribe(update),
        offData = data.subscribe(bind);
      bind();
      return () => {
        revision++;
        off();
        offData();
      };
    };
  };
}

export function storyPreviews({
  matchesMemoryChat,
  data,
  wechat,
  gallery,
  notes,
  diary,
  browser,
  campus,
  map,
}: {
  matchesMemoryChat: (id: string | null) => boolean;
  data: DataAppPublic;
  wechat: WechatService;
  gallery: GalleryService;
  notes: NotesService;
  diary: DiaryService;
  browser: BrowserService;
  campus: CampusService;
  map: MapService;
}) {
  const scoped = storyContent(data, matchesMemoryChat);
  const image = (path?: string) =>
    path ? (gallery.thumbnailUrl(path) ?? gallery.imageUrl(path)) : undefined;
  return {
    wechat: scoped(wechat, ({ data, people }, { matches }) => {
      const account = data.account;
      if (!account || !matches(account)) {
        return [];
      }
      return visibleConversations(data)
        .slice(0, 4)
        .map((c) => {
          const text = conversationSummary(c).slice(0, 120);
          if (c.kind === "group") {
            return { title: c.name, text };
          }
          const other = c.people.find((p) => p.id !== account.id)!;
          const person = people.find((p) => p.id === other.id);
          return {
            title: person?.name ?? other.name,
            text,
            avatar: image(person?.avatar?.imagePath),
          };
        });
    }),
    diary: scoped(diary, ({ data }, { matches }) =>
      data.entries
        .filter((e) => matches(e.author))
        .slice(0, 3)
        .map((e) => ({
          title: e.author.name,
          text: e.worldTime.split(" ")[0] + "\n" + e.body.slice(0, 100),
        })),
    ),
    browser: scoped(browser, ({ saved }, { matches }) =>
      saved.works
        .filter((w) => matches(w.author))
        .slice(0, 3)
        .map((w) => ({ title: w.title, text: w.author.name })),
    ),
    notes: scoped(notes, ({ data }, { matches }) =>
      data.entries
        .filter((e) => matches(e.role))
        .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 3)
        .map((e) => ({ title: noteTitle(e.blocks), text: noteSummary(e.blocks).slice(0, 100) })),
    ),
    map: scoped(map, ({ map, scopeKey }, { identity }) => {
      if (scopeKey !== stableMapKey(identity)) {
        return [];
      }
      return map.features
        .filter((f) => f.kind === "place")
        .slice(-4)
        .reverse()
        .map((place) => ({ title: place.name, text: place.description.slice(0, 100) }));
    }),
    campus: scoped(campus, (_state, { hostChatId, identity }) => {
      const data = campus.savedFeed(hostChatId, identity);
      return data
        ? data.posts
            .slice(-4)
            .reverse()
            .map((p) => ({
              title: data.accounts.find((a) => a.id === p.authorId)!.nickname,
              text: p.text.slice(0, 100),
              avatar: image(p.images[0]?.image?.imagePath),
            }))
        : [];
    }),
    data: homeContent(data, ({ context }) =>
      context.available && context.spaceName
        ? [{ title: context.spaceName, text: context.chatName ?? context.sourceName }]
        : [],
    ),
  };
}

// Reuse the bounded results already read by Gallery and Image Playground. Opening
// Start must never enumerate the user's files or start an Image Hub request.
export function imagePreviews(gallery: GalleryService) {
  let recent: readonly ImageRecord[] = [];
  const listeners = new Set<() => void>();
  const onRecent = (images: readonly ImageRecord[]) => {
    recent = images.slice(0, 5);
    listeners.forEach((update) => update());
  };
  const photos = (images: readonly { imagePath: string }[]) =>
    images.map(({ imagePath }) => ({
      image: gallery.thumbnailUrl(imagePath) ?? gallery.imageUrl(imagePath),
    }));
  const playground: HomeContent = (publish) => {
    const update = () => publish(photos(recent));
    update();
    listeners.add(update);
    return () => listeners.delete(update);
  };
  const album: HomeContent = (publish) => {
    const update = () => publish(photos(gallery.recentPhotos));
    update();
    return gallery.subscribePhotos(update);
  };
  return { onRecent, playground, album };
}
