import {
  AppPage,
  EmptyState,
  GroupedList,
  Notice,
  Switch,
} from "../../../frontend/foundation/foundation.tsx";
import { useRef } from "react";
import type { WechatPageProps } from "./wechat-page.tsx";

export function WechatStickers({ stickers, stickerState, navigation }: WechatPageProps) {
  const input = useRef<HTMLInputElement>(null);
  const { packs, importing, error } = stickerState;
  return (
    <AppPage
      title="表情包"
      back={{ label: "返回", onClick: navigation.pop }}
      actions={{
        label: "表情包操作",
        items: [
          {
            label: "导入表情包",
            icon: "add",
            busy: importing,
            disabled: importing,
            navContent: importing ? "导入中…" : "＋",
            onClick: () => input.current?.click(),
          },
        ],
      }}
    >
      <input
        ref={input}
        className="wechat-sticker-file"
        type="file"
        accept=".zip,application/zip"
        aria-label="导入 st-emote ZIP"
        disabled={importing}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) {
            void stickers.importArchive(file);
          }
        }}
      />
      <p className="wechat-notice">
        导入 st-emote 导出的 ZIP。关闭表情包后，聊天中的表情显示原始标记；用户和 AI
        共用已开启的表情包。
      </p>
      {error && <Notice tone="error">{error}</Notice>}
      {importing && <Notice>正在导入表情包…</Notice>}
      {!packs.length && !importing && (
        <EmptyState title="还没有表情包">选择「导入表情包」添加 ZIP 文件。</EmptyState>
      )}
      {packs.map((pack) => (
        <GroupedList key={pack.name}>
          <div className="wechat-pack-heading">
            <Switch
              label={`${pack.name}（${pack.stickers.length}）`}
              checked={pack.enabled}
              onCheckedChange={(enabled) => stickers.setEnabled(pack.name, enabled)}
            />
          </div>
          <div className="wechat-sticker-grid wechat-sticker-grid--preview">
            {pack.stickers.map((sticker, index) => (
              <div className="wechat-sticker-tile" key={index} title={sticker.description}>
                {sticker.image ? (
                  <img
                    src={stickers.imageUrl(sticker.image)}
                    alt={sticker.label || "未命名表情"}
                    loading="lazy"
                  />
                ) : (
                  <span>缺少图片</span>
                )}
                <small>{sticker.label || "未命名"}</small>
              </div>
            ))}
          </div>
        </GroupedList>
      ))}
    </AppPage>
  );
}
