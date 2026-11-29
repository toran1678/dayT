import type { MetadataRoute } from "next";

/**
 * Web App Manifest referencing Android Chrome PWA icons in `public/`.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "DayT — 하루 전체를 책임지는 올인원 데이트 코스",
    short_name: "DayT",
    description:
      "맛집·카페·전시·산책 탐색부터 AI 맞춤 데이트 코스 추천, 동선 지도 시각화, 커플 기록까지 한곳에서 완성하세요.",
    start_url: "/",
    display: "standalone",
    background_color: "#fbfbfa",
    theme_color: "#df5435",
    icons: [
      {
        src: "/android-chrome-192x192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/android-chrome-512x512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}

