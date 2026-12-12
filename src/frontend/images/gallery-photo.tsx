import { useContext, useState, type ComponentPropsWithoutRef } from "react";
import { PageVisible } from "../foundation/navigation-stack.tsx";
import { useGallery } from "./gallery-context.ts";

type PhotoProps = Omit<ComponentPropsWithoutRef<"img">, "src" | "srcSet"> & {
  path: string;
  mode?: "preview" | "full" | "neighbor";
};

/** 只在显示时解析缩略图，业务记录和大图始终使用原始路径。 */
export function GalleryPhoto({ path, mode = "preview", onError, ...props }: PhotoProps) {
  const gallery = useGallery();
  const visible = useContext(PageVisible);
  const [missing, setMissing] = useState<string>();
  const thumbnail = mode === "full" ? undefined : gallery.thumbnailUrl?.(path);
  const preview = thumbnail && thumbnail !== missing;
  // 相邻页仅预热缩略图，切换到该页才读取原图。
  if ((!visible || mode === "neighbor") && !preview) {
    return null;
  }
  return (
    <img
      decoding="async"
      loading={mode === "full" ? "eager" : "lazy"}
      {...props}
      src={preview ? thumbnail : gallery.imageUrl(path)}
      onError={(event) => {
        // 旧图可能尚未生成缩略图。只回退一次，原图也失败时交给原有占位逻辑。
        if (preview) {
          setMissing(thumbnail);
        } else {
          onError?.(event);
        }
      }}
    />
  );
}
