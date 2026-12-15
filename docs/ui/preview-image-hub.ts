import type { ImageHub, ImageRecord } from "../../src/core/image-hub/public.ts";

export function previewImage(index: number, prompt: string, size = 600): ImageRecord {
  const colors = ["#788fa0", "#a58c81", "#7c9a8b"];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 600 600"><rect width="600" height="600" fill="${colors[index % 3]}"/><circle cx="440" cy="155" r="65" fill="#f8dfaa"/><path d="M0 480 180 230 350 410 470 290 600 460V600H0Z" fill="#344d55"/><path d="M0 540 240 400 410 500 600 380V600H0Z" fill="#b8c5bd"/></svg>`;
  return {
    id: `preview-${index}`,
    imagePath: `data:image/svg+xml,${encodeURIComponent(svg)}`,
    prompt,
    startedAt: new Date(1793779200000 + index * 1000).toISOString(),
    savedAt: new Date(1793779201000 + index * 1000).toISOString(),
  };
}

/** 纯本地模拟，无真实模型、网络或 Hub 存储依赖。 */
export function createPreviewImageHub(mode: string | null): ImageHub {
  const images =
    mode === "empty"
      ? []
      : mode === "large" || mode === "stress"
        ? previewLargeGallery(mode === "stress" ? 10_000 : 3_000)
        : [
            previewImage(0, "山间晴日"),
            previewImage(1, "黄昏的远山"),
            previewImage(2, "静静的山谷"),
          ];
  // 用不同的自然尺寸区分信息流缩略图和详情原图，不依赖真实 Hub。
  const thumbnails =
    mode === "thumbnails"
      ? new Map(
          images.map((image, index) => [
            image.imagePath,
            previewImage(index, image.prompt, 96).imagePath,
          ]),
        )
      : undefined;
  return {
    thumbnailUrl: (path) => thumbnails?.get(path),
    async listImages() {
      if (mode === "missing") {
        throw new Error("请安装并启用 ST Image Hub，再刷新 SillyTavern。");
      }
      if (mode === "error") {
        throw new Error("模拟图库读取失败，请刷新重试。");
      }
      return [...images].reverse();
    },
    async generate({ prompt }) {
      if (mode === "missing") {
        throw new Error("请安装并启用 ST Image Hub，再刷新 SillyTavern。");
      }
      await new Promise((resolve) => setTimeout(resolve, mode === "slow" ? 8000 : 600));
      if (mode === "error") {
        throw new Error("模拟生成失败，请重试。");
      }
      const result = [
        previewImage(images.length + 3, prompt),
        previewImage(images.length + 4, prompt),
      ];
      images.push(...result);
      return result;
    },
  };
}

function previewLargeGallery(count: number): ImageRecord[] {
  const now = new Date();
  const samples = [0, 1, 2].map((index) => previewImage(index, ""));
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - Math.floor(index / 1000),
    );
    const savedAt = new Date(day.getTime() + 1000 - (index % 1000)).toISOString();
    return {
      id: `large-${index + 1}`,
      imagePath: samples[index % samples.length]!.imagePath,
      prompt: `样图 ${index + 1}`,
      startedAt: savedAt,
      savedAt,
    };
  }).reverse();
}
