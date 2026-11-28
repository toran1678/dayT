import type { DateTheme } from "@/shared/api/types";

const DATE_THEME_DISPLAY_LABELS: Record<DateTheme, string> = {
  "감성 카페": "카페",
  "맛집 투어": "음식점",
  "전시·문화": "전시·문화",
  "액티비티": "액티비티",
  "산책·야외": "산책·야외",
  "어디든": "어디든",
  "행사·축제": "행사·축제",
};

export function formatDateThemeLabel(theme: string): string {
  if (theme in DATE_THEME_DISPLAY_LABELS) {
    return DATE_THEME_DISPLAY_LABELS[theme as DateTheme];
  }
  return theme;
}

