import type { AppId } from "../../../core/launcher/catalog.ts";

const paths: Record<AppId, string> = {
  wechat:
    "M12 13.5H8l-4 2 .9-3.7A6 6 0 0 1 2 7.7C2 .5 16 .2 17 7 M22 14.5c0-7-12-7-12 0 0 3.2 3 5.3 6.9 5l4 1.5-.8-3a5 5 0 0 0 1.9-3.5 M7 7h.3m4 0h.3M14 14h.2m3.5 0h.2",
  gallery: "M2 4h20v16H2z M2 17l6-6 5 5 3-3 6 6 M18 9a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 1 1 3.2 0",
  diary: "M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3z M12 6v15 M6 9h3m-3 4h3m6-4h3m-3 4h3",
  "campus-community":
    "M22 4.2l-2.6 1A4.5 4.5 0 0 0 12 9.5C8 9.5 5 7.4 3 5 1 9 4 10.5 4 10.5L2.5 10c0 3 3 4 3 4H4c.5 2 3.5 3 3.5 3S5 19 2 18.5C12 24 21 16 20.5 8z",
  settings:
    "M10 2h4l.6 3 2.2 1.1 2.7-1.2 2 3.6-2.1 2.1v2.8l2.1 2.1-2 3.6-2.7-1.2-2.2 1.1-.6 3h-4l-.6-3-2.2-1.1-2.7 1.2-2-3.6 2.1-2.1v-2.8L2.5 8.5l2-3.6 2.7 1.2L9.4 5z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  map: "M12 22S4.5 13 4.5 9A7.5 7.5 0 0 1 19.5 9C19.5 13 12 22 12 22ZM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  browser: "M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20",
  notes: "M4 2h16v13l-7 7H4zM13 22v-7h7M8 7h8m-8 4h6",
  games: "M7 6h10q3 0 4 5l1 6q-1 5-6-1H8q-5 6-6 1l1-6q1-5 4-5ZM5 11h5m-2.5-2.5v5M15 12h.5M18 10h.5",
  "image-playground":
    "M2 21l13-13 3 3L5 24zM12 11l3 3M6 2v6M3 5h6M18 1v5m-2.5-2.5h5M19 15v6m-3-3h6",
  "voice-playground": "M9 5a3 3 0 0 1 6 0v6a3 3 0 1 1-6 0zM5 10v1a7 7 0 1 0 14 0v-1M12 18v4m-4 0h8",
  "data-source": "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0Z",
  "app-store": "M3 7h18v15H3zM8 9V6a4 4 0 0 1 8 0v3M12 11v7m-3-3 3 3 3-3",
  stopwatch: "M20.5 13.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 1 1 17 0M12 5V2M9 2h6M12 9v5l4 2M18 7l2-2",
  database: "M3 6c0-5 18-5 18 0S3 11 3 6v12c0 5 18 5 18 0V6M3 12c0 5 18 5 18 0",
  poker: "M12 2 4 11c-4 6 3 10 7 6l-2 5h6l-2-5c4 4 11 0 7-6Z",
  logs: "M3 5h2m3 0h13M3 12h2m3 0h13M3 19h2m3 0h13",
  foundation: "M2 2h8v8H2zM14 2h8v8h-8zM2 14h8v8H2zM14 14h8v8h-8z",
  "mind-reader": "M1 12Q12-4 23 12 12 28 1 12ZM16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
};
export function MetroGlyph({ app }: { app: AppId }) {
  return (
    <svg
      className="metro-glyph"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill={app === "campus-community" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={app === "campus-community" ? 0 : 1.65}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[app]} />
    </svg>
  );
}
