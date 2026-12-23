import { useState } from "react";
import { AppPage } from "../../../frontend/foundation/app-page.tsx";
import { Button } from "../../../frontend/foundation/button.tsx";
import { NavBar } from "../../../frontend/foundation/nav-bar.tsx";
import { Page } from "../../../frontend/foundation/page.tsx";
import { GalleryPhoto } from "../../../frontend/images/gallery-photo.tsx";
import { ImageGrid } from "../../../frontend/images/image-views.tsx";
import { useGalleryImages } from "../../../frontend/images/use-gallery-images.ts";
import {
  galleryImageReference,
  gallerySourceLabels,
  type GalleryImage,
  type GalleryImageReference,
  type GalleryPublic,
} from "../../gallery/public.ts";

export function NotesImagePickerPage({
  gallery,
  current,
  onBack,
  onChoose,
}: {
  gallery: GalleryPublic;
  current: boolean;
  onBack: () => void;
  onChoose: (image: GalleryImageReference) => void;
}) {
  const { images, errors, loading, ready, refresh } = useGalleryImages(gallery, current);
  const [selected, setSelected] = useState<GalleryImage | null>(null);
  if (selected) {
    return (
      <Page
        className="notes-page notes-image-page"
        navBar={
          <NavBar
            title="预览图片"
            back={{ label: "选图", onClick: () => setSelected(null) }}
            right={<Button onClick={() => onChoose(galleryImageReference(selected))}>插入</Button>}
          />
        }
      >
        <NotesImagePreview
          path={selected.imagePath}
          label={selected.description || gallerySourceLabels[selected.source]}
        />
      </Page>
    );
  }
  return (
    <AppPage
      className="notes-page notes-picker-page"
      title="插入图片"
      back={{ label: "备忘录", onClick: onBack }}
      actions={{
        label: "图库操作",
        items: [
          {
            label: "刷新",
            icon: "refresh",
            disabled: loading,
            busy: loading,
            onClick: () => void refresh({ refresh: true }),
          },
        ],
      }}
    >
      <p className="notes-picker-hint">选择一张图片，插入后会保留在正文光标处。</p>
      {loading && !ready ? (
        <p className="notes-message" role="status">
          正在读取图库…
        </p>
      ) : null}
      {errors.length ? (
        <p className="notes-message notes-notice--error" role="status">
          {errors
            .map(({ source, message }) => `${gallerySourceLabels[source]}：${message}`)
            .join("；")}
        </p>
      ) : null}
      {ready ? <ImageGrid images={images} onOpen={setSelected} empty="图库还没有图片。" /> : null}
    </AppPage>
  );
}

export function NotesImageViewPage({
  image,
  onBack,
}: {
  image: GalleryImageReference;
  onBack: () => void;
}) {
  return (
    <Page
      className="notes-page notes-image-page"
      navBar={<NavBar title="图片" back={{ label: "备忘录", onClick: onBack }} />}
    >
      <NotesImagePreview path={image.imagePath} label={gallerySourceLabels[image.source]} />
    </Page>
  );
}

function NotesImagePreview({ path, label }: { path: string; label: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <figure className="notes-image-preview">
      {failed ? (
        <p className="notes-message" role="status">
          图片不可用
        </p>
      ) : (
        <GalleryPhoto mode="full" path={path} alt={label} onError={() => setFailed(true)} />
      )}
      <figcaption>{label}</figcaption>
    </figure>
  );
}
