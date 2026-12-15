import { PhotoViewer as SharedViewer } from "../../../frontend/images/photo-viewer.tsx";
import { useState } from "react";
import { Button } from "../../../frontend/foundation/button.tsx";

import { GalleryPhoto } from "../../../frontend/images/gallery-photo.tsx";
import type { MomentMedia } from "../wechat-moments.ts";
import type { WechatPageProps } from "./wechat-page.tsx";

interface Photo {
  imagePath: string;
  description: string;
}

export function MomentPhoto({
  imagePath,
  description,
  mode,
}: Photo & { mode: "preview" | "detail" | "viewer" }) {
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  if (status === "failed") {
    return (
      <span className="wechat-photo-message">
        图片不可用
        {mode === "viewer" ? <Button onClick={() => setStatus("loading")}>重新加载</Button> : null}
      </span>
    );
  }
  return (
    <>
      {status === "loading" ? (
        <span className="wechat-photo-loading" aria-label="图片加载中" role="status" />
      ) : null}
      <GalleryPhoto
        className="wechat-moment-photo"
        mode={mode === "preview" ? "preview" : "full"}
        loading={mode === "viewer" ? "eager" : "lazy"}
        path={imagePath}
        alt={description}
        onLoad={() => setStatus("ready")}
        onError={() => setStatus("failed")}
      />
    </>
  );
}

export function WechatMomentPhotos({
  media,
  index,
  navigation,
}: Pick<WechatPageProps, "navigation"> & { media: MomentMedia; index: number }) {
  // 媒体位置包含视频、待配图以及重复图片，不能用图片路径反查当前页。
  const photos = media.flatMap((item, slot) =>
    item.type === "image" && item.image
      ? [{ slot, imagePath: item.image.imagePath, description: item.description }]
      : [],
  );
  return (
    <PhotoViewer
      navigation={navigation}
      photos={photos}
      initialIndex={photos.findIndex((photo) => photo.slot === index)}
    />
  );
}

export function PhotoViewer({
  navigation,
  photos,
  initialIndex,
}: Pick<WechatPageProps, "navigation"> & { photos: readonly Photo[]; initialIndex: number }) {
  return (
    <SharedViewer
      photos={photos}
      initialIndex={initialIndex}
      active={navigation.current}
      onBack={navigation.pop}
    />
  );
}
