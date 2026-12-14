import { useEffect } from "react";

const stylesheets = {
  system: ["https://fonts.googleapis.com/css2?family=Inter:wght@200;400;500;600;700&display=swap"],
  paper: [
    "https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@400;600&display=swap",
    "https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/lxgwwenkai-regular.css",
  ],
};

/** Shadow DOM 使用文档级字体。首次打开对应界面才请求，日记和图乐园共用同一组。 */
export function usePhoneFonts(kind: keyof typeof stylesheets) {
  useEffect(() => {
    for (const href of stylesheets[kind]) {
      if (!document.head.querySelector(`link[rel="stylesheet"][href="${href}"]`)) {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = href;
        document.head.append(link);
      }
    }
  }, [kind]);
}
