import { createRoot } from "react-dom/client";
import type { ComponentProps } from "react";
import { PhoneApp } from "../phone-app.tsx";

export async function mountPhone(options: ComponentProps<typeof PhoneApp>): Promise<void> {
  if (document.getElementById("ste-phone-host")) {
    throw new Error("STE Phone 已挂载，请刷新页面加载新版本");
  }
  const host = document.createElement("div");
  host.id = "ste-phone-host";
  document.body.append(host);
  const shadow = host.attachShadow({ mode: "open" });
  const stylesheet = document.createElement("link");
  stylesheet.rel = "stylesheet";
  // 生产和预览均把 style.css 放在入口 bundle 旁边。
  stylesheet.href = new URL("./style.css", import.meta.url).href;
  const container = document.createElement("div");
  container.className = "phone-root";
  // 虚拟列表首次定位依赖样式限定的滚动区域。样式生效前不开放入口，避免按整段历史的高度测量。
  await new Promise<void>((resolve, reject) => {
    stylesheet.onload = () => resolve();
    stylesheet.onerror = () => {
      host.remove();
      reject(new Error(`无法加载小手机样式：${stylesheet.href}`));
    };
    shadow.append(stylesheet, container);
  });
  createRoot(container).render(<PhoneApp {...options} />);
}
