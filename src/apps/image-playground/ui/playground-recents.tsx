import { useState } from "react";
import { GalleryPhoto } from "../../../frontend/images/gallery-photo.tsx";
import type { ImageRecord } from "../../../core/image-hub/public.ts";
import { Button } from "../../../frontend/foundation/button.tsx";
import type { RecentsState } from "./use-playground.ts";

function RecentsThumb({
  image,
  onOpen,
}: {
  image: ImageRecord;
  onOpen: (image: ImageRecord) => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <li>
      <button
        type="button"
        className="playground-recents-button"
        onClick={() => onOpen(image)}
        aria-label={`查看图片：${image.prompt}`}
      >
        {failed ? (
          <span className="playground-recents-missing">图片不可用</span>
        ) : (
          <GalleryPhoto
            path={image.imagePath}
            alt={image.prompt}
            loading="lazy"
            onError={() => setFailed(true)}
          />
        )}
      </button>
    </li>
  );
}

export function PlaygroundRecents({
  recents,
  onOpen,
  onOpenGallery,
  onRefresh,
}: {
  recents: RecentsState;
  onOpen: (image: ImageRecord) => void;
  onOpenGallery: () => void;
  onRefresh: () => void;
}) {
  return (
    <section className="playground-recents" aria-labelledby="playground-recents-title">
      <header className="playground-recents-head">
        <h2 id="playground-recents-title">最近作品</h2>
        <Button disabled={recents.status === "loading"} onClick={onRefresh}>
          {recents.status === "loading" ? "刷新中…" : "刷新图库"}
        </Button>
        <Button onClick={onOpenGallery}>在图库查看</Button>
      </header>
      {recents.status === "loading" && !recents.images.length ? (
        <p className="playground-recents-message" role="status">
          正在读取最近作品…
        </p>
      ) : null}
      {recents.status === "error" ? (
        <div className="playground-recents-error" role="alert">
          <span>{recents.message}</span>
        </div>
      ) : null}
      {recents.images.length > 0 ? (
        <ul className="playground-recents-strip" aria-label="最近作品">
          {recents.images.map((image) => (
            <RecentsThumb key={image.id} image={image} onOpen={onOpen} />
          ))}
        </ul>
      ) : recents.status === "ready" ? (
        <p className="playground-recents-empty">还没有作品，画一张试试。</p>
      ) : null}
    </section>
  );
}
