import type { CSSProperties } from "react";
import type { GalleryImage } from "../../gallery/public.ts";
import { ProfileAvatar } from "../../../frontend/images/profile-avatar.tsx";
import type { WechatPreferences, WechatSendMode } from "../../settings/public.ts";
import type { Navigation } from "../../../frontend/foundation/navigation-stack.tsx";
import type { WechatService } from "../wechat-service.ts";
import type { WechatSnapshot } from "../wechat.ts";
import type { WechatMoment } from "../wechat-moments.ts";
import type { WechatStickerLibrary } from "../wechat-sticker-library.ts";

export type WechatRoute =
  | { page: "home" | "accounts" | "stickers" | "settings" | "intents" }
  | { page: "chat" | "person" | "reply-guidance" | "group-chat" | "group-round"; id: string }
  | { page: "group-details"; id?: string }
  | { page: "chat-image"; id: string; messageId?: string }
  | { page: "chat-payment-compose"; id: string; kind: "redPacket" | "transfer" }
  | { page: "chat-payment"; id: string; messageId: string }
  | { page: "moments"; scopeId: string }
  | { page: "moment-compose" | "moment-ai-author"; scopeId: string; onPublished(): void }
  | { page: "moment-detail"; scopeId: string; id: string; showComments?: boolean }
  | { page: "moment-photos"; media: WechatMoment["media"]; index: number }
  | { page: "moment-image"; scopeId: string; id: string; index: number }
  | { page: "moment-image-view"; imagePath: string; description: string }
  | {
      page: "moment-image-picker";
      selectedKey?: string;
      onSelect(image: GalleryImage): Promise<void>;
    }
  | {
      page: "moment-participants";
      scopeId: string;
      id: string;
      onInteracted(ids: readonly string[]): void;
    };
export interface WechatPageProps {
  wechat: WechatService;
  preferences: WechatPreferences;
  sendMode: WechatSendMode;
  state: WechatSnapshot;
  navigation: Navigation<WechatRoute>;
  stickers: WechatStickerLibrary;
  stickerState: ReturnType<WechatStickerLibrary["getSnapshot"]>;
}
export function PersonAvatar({ name, path }: { name: string; path?: string }) {
  // Names with the same first character should still be distinguishable without a photo.
  const letters = Array.from(name);
  const hue = letters.reduce((value, letter) => (value * 31 + letter.codePointAt(0)!) % 360, 0);
  return (
    <ProfileAvatar
      className="wechat-avatar"
      path={path}
      style={
        {
          "--avatar-background": `hsl(${hue} 40% 90%)`,
          "--avatar-color": `hsl(${hue} 42% 30%)`,
        } as CSSProperties
      }
    >
      {letters[0]}
    </ProfileAvatar>
  );
}
